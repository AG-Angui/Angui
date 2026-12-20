import { Button } from "@heroui/react";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  ClipboardList,
  MapPin,
  MapPinned,
  RefreshCw,
  Send,
  UserRound,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import {
  getCase,
  listCases,
  listMyTasks,
  updateTaskStatus,
  type CaseDetail,
  type CaseListItem,
  type CaseTask,
  type TaskStatus,
} from "../api/cases";
import { getMyProfile, type UserProfile } from "../api/auth";
import { useAuth } from "../auth/useAuth";
import { getTaskLocationText } from "../caseLocations";
import { WorkspaceDrawer } from "../components/WorkspaceDrawer";
import { ErrorState, LoadingState } from "../components/ContentState";
import { StatusTag, statusTone } from "../components/StatusTag";
import {
  VolunteerTaskList,
  VolunteerSafetyNotice,
  VolunteerTaskDetail,
} from "./VolunteerTaskViews";
import { VolunteerMapView } from "./VolunteerTaskMap";
import { VolunteerReportForm } from "./VolunteerReportForm";
import { VolunteerProfileCard } from "./VolunteerProfileView";
import { statusLabels } from "./volunteerTaskPresentation";
import "./VolunteerWorkbench.css";

type View = "tasks" | "map" | "report" | "profile";
const rank: Record<TaskStatus, number> = {
  active: 0,
  blocked: 1,
  accepted: 2,
  assigned: 3,
  pending_claim: 4,
  completed: 5,
  cancelled: 6,
};
function message(cause: unknown) {
  return cause instanceof Error ? cause.message : "操作暂时未完成，请重试。";
}

export function VolunteerWorkbench({ tools }: { tools: ReactNode }) {
  const { token, user, logout, isLoggingOut } = useAuth();
  const [params, setParams] = useSearchParams();
  const requestedView = params.get("view");
  const view: View =
    requestedView === "map" ||
    requestedView === "report" ||
    requestedView === "profile"
      ? requestedView
      : "tasks";
  const [tasks, setTasks] = useState<CaseTask[]>([]);
  const [memberships, setMemberships] = useState<CaseListItem[]>([]);
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState<"detail" | "tools" | "help" | null>(
    null,
  );
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileError, setProfileError] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [reportVisited, setReportVisited] = useState(view === "report");
  const busyRef = useRef(false);
  const requestedCase = params.get("case");
  const selectedTask =
    tasks.find((task) => task.id === params.get("task")) ??
    [...tasks]
      .filter((task) => !requestedCase || task.case_id === requestedCase)
      .sort((a, b) => rank[a.status] - rank[b.status])[0] ??
    null;
  const caseId =
    selectedTask?.case_id ??
    (memberships.some((item) => item.id === requestedCase)
      ? requestedCase
      : memberships[0]?.id) ??
    null;
  useEffect(() => {
    if (!token) return;
    let active = true;
    void Promise.allSettled([listMyTasks(token), listCases(token)]).then(
      ([mine, cases]) => {
        if (!active) return;
        setTasks(mine.status === "fulfilled" ? mine.value : []);
        setMemberships(
          cases.status === "fulfilled"
            ? cases.value.filter((item) => item.access_role === "volunteer")
            : [],
        );
        const errors = [mine, cases].flatMap((result) =>
          result.status === "rejected" ? [message(result.reason)] : [],
        );
        setFailure(errors.join("；"));
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [token, revision]);
  useEffect(() => {
    let active = true;
    if (!caseId || !token) return;
    void getCase(token, caseId)
      .then((result) => {
        if (active) setDetail(result);
      })
      .catch((cause) => {
        if (active) setNotice(`案件摘要暂不可用：${message(cause)}`);
      });
    return () => {
      active = false;
    };
  }, [caseId, token, revision]);
  useEffect(() => {
    let active = true;
    if (view !== "profile" || !token) return;
    void getMyProfile(token)
      .then((result) => {
        if (active) {
          setProfile(result);
          setProfileError("");
        }
      })
      .catch((cause) => {
        if (active) setProfileError(message(cause));
      });
    return () => {
      active = false;
    };
  }, [view, token, revision]);
  const go = (next: View, task = selectedTask) => {
    setDrawer(null);
    if (next === "report") setReportVisited(true);
    setParams((current) => {
      const nextParams = new URLSearchParams(current);
      nextParams.set("view", next);
      if (task) {
        nextParams.set("task", task.id);
        nextParams.set("case", task.case_id);
      } else {
        nextParams.delete("task");
        if (caseId) nextParams.set("case", caseId);
      }
      return nextParams;
    });
  };
  const changeStatus = async (task: CaseTask, status: TaskStatus) => {
    if (!token || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailure("");
    try {
      const updated = await updateTaskStatus(token, task.id, status);
      setTasks((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setNotice(`任务状态已更新为“${statusLabels[updated.status]}”。`);
    } catch (cause) {
      setFailure(message(cause));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const primary = (task: CaseTask) => {
    if (task.status === "assigned") void changeStatus(task, "accepted");
    else if (task.status === "accepted" || task.status === "blocked")
      void changeStatus(task, "active");
    else if (task.status === "active") go("map", task);
    else {
      go("tasks", task);
      setDrawer("detail");
    }
  };
  const ongoing = tasks
    .filter((task) => task.status === "active" || task.status === "blocked")
    .sort((a, b) => rank[a.status] - rank[b.status]);
  const waiting = tasks
    .filter(
      (task) =>
        task.status === "assigned" ||
        task.status === "accepted" ||
        task.status === "pending_claim",
    )
    .sort((a, b) => rank[a.status] - rank[b.status]);
  const history = tasks.filter(
    (task) => task.status === "completed" || task.status === "cancelled",
  );
  if (!token)
    return (
      <div className="volunteer-workbench">
        <p>请先登录后查看本人任务。</p>
      </div>
    );
  return (
    <div className={`volunteer-workbench volunteer-view-${view}`}>
      <VolunteerHeader
        view={view}
        task={selectedTask}
        canReport={Boolean(caseId)}
        onBack={() => go("tasks")}
        onReport={() => go("report")}
        onRefresh={() => setRevision((value) => value + 1)}
      />
      <VolunteerBottomNavigation view={view} onChange={go} />
      {memberships.length > 1 && (
        <label className="volunteer-case-select">
          当前授权案件
          <select
            aria-label="当前授权案件"
            value={caseId ?? ""}
            onChange={(event) => {
              const id = event.target.value;
              setDrawer(null);
              setParams((current) => {
                const next = new URLSearchParams(current);
                next.delete("task");
                next.set("case", id);
                return next;
              });
            }}
          >
            {memberships.map((item) => (
              <option key={item.id} value={item.id}>
                {item.case_code} · {item.display_name}
              </option>
            ))}
          </select>
        </label>
      )}
      {notice && (
        <p className="volunteer-feedback" role="status">
          {notice}
        </p>
      )}
      {failure && (
        <ErrorState
          message={failure}
          onRetry={() => setRevision((value) => value + 1)}
        />
      )}
      <div className="volunteer-layout">
        <div className="volunteer-main">
          {loading && !tasks.length && !memberships.length ? (
            <LoadingState label="正在加载本人任务" />
          ) : view === "tasks" ? (
            <>
              <section className="volunteer-welcome">
                <p>
                  {user?.display_name ?? "志愿者"}
                  {detail && detail.id === caseId
                    ? ` · ${detail.case_code}`
                    : ""}
                </p>
                {selectedTask ? (
                  <>
                    <div>
                      <h2>{selectedTask.title}</h2>
                      <StatusTag
                        tone={statusTone(selectedTask.status)}
                        label={statusLabels[selectedTask.status]}
                      />
                    </div>
                    <span>
                      <MapPin size={16} aria-hidden="true" />
                      {getTaskLocationText(selectedTask) || "尚未提供任务位置"}
                    </span>
                  </>
                ) : (
                  <h2>当前待命</h2>
                )}
              </section>
              {tasks.length === 0 ? (
                <section className="volunteer-empty">
                  <ClipboardList size={32} aria-hidden="true" />
                  <h2>暂无本人任务</h2>
                  <p>等待指挥分派任务期间，可以阅读搜救手册。</p>
                  <Link to="/learning">前往学习中心</Link>
                  {memberships.length > 0 && (
                    <Button
                      variant="secondary"
                      onPress={() => setDrawer("tools")}
                    >
                      查看开放协作任务
                    </Button>
                  )}
                </section>
              ) : (
                <>
                  <VolunteerTaskList
                    title="执行中的任务"
                    tasks={ongoing}
                    selectedId={selectedTask?.id}
                    busy={busy}
                    onPrimary={primary}
                    onDetail={(task) => {
                      go("tasks", task);
                      setDrawer("detail");
                    }}
                  />
                  <VolunteerTaskList
                    title="待执行任务"
                    tasks={waiting}
                    selectedId={selectedTask?.id}
                    busy={busy}
                    onPrimary={primary}
                    onDetail={(task) => {
                      go("tasks", task);
                      setDrawer("detail");
                    }}
                  />
                  <details
                    className="volunteer-history"
                    open={showHistory}
                    onToggle={(event) =>
                      setShowHistory(event.currentTarget.open)
                    }
                  >
                    <summary>本人任务记录（{history.length}）</summary>
                    <VolunteerTaskList
                      title="历史任务"
                      tasks={history}
                      selectedId={selectedTask?.id}
                      busy={busy}
                      onPrimary={primary}
                      onDetail={(task) => {
                        go("tasks", task);
                        setDrawer("detail");
                      }}
                    />
                  </details>
                </>
              )}
              <div className="volunteer-mobile-safety">
                <VolunteerSafetyNotice task={selectedTask} />
              </div>
              <div className="volunteer-support-links">
                <Link to="/learning">
                  <BookOpen size={18} aria-hidden="true" />
                  任务准备与学习
                </Link>
                {memberships.length > 0 && (
                  <button type="button" onClick={() => setDrawer("tools")}>
                    完整案件协作工具
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
              {selectedTask && (
                <div className="volunteer-desktop-detail">
                  <VolunteerTaskDetail
                    task={selectedTask}
                    detail={detail?.id === caseId ? detail : null}
                    busy={busy}
                    onPrimary={() => primary(selectedTask)}
                  />
                </div>
              )}
            </>
          ) : view === "map" ? (
            selectedTask ? (
              <VolunteerMapView
                key={`${token}:${selectedTask.id}`}
                task={selectedTask}
                token={token}
                refreshKey={revision}
                caseStatus={detail?.id === caseId ? detail?.status : undefined}
                busy={busy}
                onPrimary={() => primary(selectedTask)}
                onDetail={() => setDrawer("detail")}
              />
            ) : (
              <NoTask onBack={() => go("tasks")} />
            )
          ) : view === "report" ? (
            !caseId ? (
              <NoTask onBack={() => go("tasks")} />
            ) : null
          ) : (
            <VolunteerProfileCard
              profile={profile}
              fallbackName={user?.display_name ?? "志愿者"}
              error={profileError}
              onHistory={() => {
                go("tasks");
                setShowHistory(true);
              }}
              onHelp={() => setDrawer("help")}
              onLogout={() => void logout()}
              isLoggingOut={isLoggingOut}
            />
          )}
          {(reportVisited || view === "report") && caseId && (
            <div hidden={view !== "report"}>
              <VolunteerReportForm
                key={`${token}:${caseId}`}
                token={token}
                task={selectedTask}
                caseId={caseId}
                caseStatus={detail?.id === caseId ? detail.status : undefined}
              />
            </div>
          )}
        </div>
        <aside className="volunteer-assistance" aria-label="任务准备辅助信息">
          {detail && detail.id === caseId && (
            <section className="volunteer-search-subject">
              <h2>搜寻对象</h2>
              <div>
                <span className="volunteer-subject-icon">
                  <UserRound size={20} aria-hidden="true" />
                </span>
                <strong>
                  {detail.elder_profile.display_name}
                  {detail.elder_profile.age == null
                    ? ""
                    : ` · ${detail.elder_profile.age} 岁`}
                </strong>
              </div>
              {detail.elder_profile.physical_description && (
                <p>{detail.elder_profile.physical_description}</p>
              )}
              {detail.elder_profile.clothing_description && (
                <p>{detail.elder_profile.clothing_description}</p>
              )}
              {detail.elder_profile.last_seen_location && (
                <p className="volunteer-subject-location">
                  <MapPin size={16} aria-hidden="true" />
                  {detail.elder_profile.last_seen_location}
                </p>
              )}
            </section>
          )}
          <VolunteerSafetyNotice task={selectedTask} />
          {caseId && (
            <section>
              <h3>联系指挥</h3>
              <button type="button" onClick={() => setDrawer("tools")}>
                打开案件协作 <ChevronRight size={16} aria-hidden="true" />
              </button>
            </section>
          )}
          <Link to="/learning">
            <BookOpen size={18} aria-hidden="true" />
            查看搜救手册与案例
          </Link>
        </aside>
      </div>
      {drawer && (
        <WorkspaceDrawer
          title={
            drawer === "detail"
              ? "本人任务详情"
              : drawer === "tools"
                ? "完整案件协作工具"
                : "帮助与安全说明"
          }
          onClose={() => {
            if (drawer === "tools") setRevision((value) => value + 1);
            setDrawer(null);
          }}
        >
          {drawer === "detail" && selectedTask ? (
            <VolunteerTaskDetail
              task={selectedTask}
              detail={detail?.id === caseId ? detail : null}
              busy={busy}
              onPrimary={() => primary(selectedTask)}
            />
          ) : drawer === "tools" ? (
            tools
          ) : (
            <div className="volunteer-help">
              <h3>现场安全优先</h3>
              <p>
                任务风险与操作以指挥和现场规范为准。本工具不能替代专业救援；遇紧急情况请先联系当地紧急服务和指挥。
              </p>
              <p>
                地图或网络不可用时，保留文字任务并通过现有协作渠道联系。定位仅在您明确操作后获取，不自动共享。
              </p>
              <Link to="/profile">账号与个人资料</Link>
            </div>
          )}
        </WorkspaceDrawer>
      )}
    </div>
  );
}
function VolunteerHeader({
  view,
  task,
  canReport,
  onBack,
  onReport,
  onRefresh,
}: {
  view: View;
  task: CaseTask | null;
  canReport: boolean;
  onBack: () => void;
  onReport: () => void;
  onRefresh: () => void;
}) {
  return (
    <header className="volunteer-header">
      <div>
        {view !== "tasks" && (
          <button type="button" aria-label="返回任务首页" onClick={onBack}>
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
        )}
        <div>
          <h1>
            {view === "map"
              ? "任务地图"
              : view === "report"
                ? "上报线索"
                : view === "profile"
                  ? "我的"
                  : "我的任务"}
          </h1>
          {view !== "tasks" && view !== "profile" && task && (
            <span>{task.title}</span>
          )}
        </div>
      </div>
      <div className="volunteer-header-actions">
        <Button
          size="sm"
          variant="ghost"
          isIconOnly
          aria-label="刷新"
          onPress={onRefresh}
        >
          <RefreshCw size={18} aria-hidden="true" />
        </Button>
        {view === "tasks" && canReport && (
          <Button size="sm" variant="primary" onPress={onReport}>
            <Send size={16} aria-hidden="true" />
            上报线索
          </Button>
        )}
      </div>
    </header>
  );
}
function NoTask({ onBack }: { onBack: () => void }) {
  return (
    <section className="volunteer-empty">
      <h2>请先选择本人任务</h2>
      <p>选择一项已分派的任务，查看任务区域和行动要求。</p>
      <Button variant="secondary" onPress={onBack}>
        返回任务首页
      </Button>
    </section>
  );
}
function VolunteerBottomNavigation({
  view,
  onChange,
}: {
  view: View;
  onChange: (view: View) => void;
}) {
  return (
    <nav className="volunteer-bottom-navigation" aria-label="志愿者工作视图">
      {(
        [
          { id: "tasks", text: "任务", icon: ClipboardList },
          { id: "map", text: "地图", icon: MapPinned },
          { id: "report", text: "上报", icon: Send },
          { id: "profile", text: "我的", icon: UserRound },
        ] as const
      ).map(({ id, text, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={view === id ? "page" : undefined}
          onClick={() => onChange(id)}
        >
          <Icon size={20} aria-hidden="true" />
          <span>{text}</span>
        </button>
      ))}
    </nav>
  );
}
