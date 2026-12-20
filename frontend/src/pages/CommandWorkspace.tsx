import { Button } from "@heroui/react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  FileText,
  LayoutDashboard,
  MapPinned,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import {
  getCaseSummary,
  listCaseClues,
  listCaseMembers,
  listCaseTasks,
  listTaskCollaborationLocations,
  reviewClue,
  type CaseDetail,
  type CaseMapArea,
  type CaseMapItem,
  type CaseMember,
  type CaseSummary,
  type CaseTask,
  type Clue,
  type ClueReviewStatus,
  type TaskCollaborationLocation,
} from "../api/cases";
import { useAuth } from "../auth/useAuth";
import { getClueLocation, getTaskLocationText } from "../caseLocations";
import { StatusTag, statusTone } from "../components/StatusTag";
import { WorkspaceMap } from "../components/WorkspaceMap";
import { WorkspaceDrawer } from "../components/WorkspaceDrawer";
import { useCaseMapView } from "../hooks/useCaseMapView";
import "./CommandWorkspace.css";

const labels: Record<string, string> = {
  active: "进行中",
  ended: "已结束",
  reviewing: "复盘中",
  archived: "已归档",
  resolved: "已找到",
  closed: "已关闭",
  pending_review: "待审核",
  needs_verification: "待核实",
  confirmed: "已确认",
  rejected: "已排除",
  expired: "已失效",
  duplicate: "重复",
  conflicting: "冲突",
  insufficient_information: "信息不足",
  pending_claim: "待申请",
  assigned: "待领取",
  accepted: "已接受",
  blocked: "受阻",
  completed: "已完成",
  cancelled: "已取消",
};
const riskLabels: Record<string, string> = {
  low: "低风险",
  medium: "中风险",
  high: "高风险",
};
const commandModules = [
  { id: "overview", label: "行动总览", Icon: LayoutDashboard },
  { id: "clues", label: "线索核查", Icon: Search },
  { id: "teams", label: "队伍与任务", Icon: Users },
  { id: "tools", label: "案件资料", Icon: FileText },
] as const;
function date(value: string | null | undefined) {
  if (!value) return "未提供";
  const next = new Date(value);
  return Number.isNaN(next.getTime())
    ? "时间无效"
    : next.toLocaleString("zh-CN", { hour12: false });
}
function errorText(error: unknown) {
  return error instanceof Error ? error.message : "暂时无法加载，请重试。";
}

export function CommandWorkspace({
  detail,
  token,
  tools,
  onRefresh,
}: {
  detail: CaseDetail;
  token: string;
  tools: ReactNode;
  onRefresh: () => void;
}) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const activeModule =
    commandModules.find(({ id }) => id === params.get("module"))?.id ??
    (hash === "#case-clues" ? "clues" : "overview");
  function changeModule(next: (typeof commandModules)[number]["id"]) {
    setParams((current) => {
      const updated = new URLSearchParams(current);
      if (next === "overview" && !hash) updated.delete("module");
      else updated.set("module", next);
      return updated;
    });
  }
  const [revision, setRevision] = useState(0);
  const {
    view: mapView,
    loading: mapLoading,
    error: mapError,
    accessDenied: mapDenied,
    refresh: refreshMap,
    publish: publishMap,
  } = useCaseMapView(detail.id, token, `${detail.updated_at}:${revision}`);
  const onMapChanged = (area?: CaseMapArea) => {
    publishMap(area);
    if (!area) setRevision((value) => value + 1);
  };
  const [summary, setSummary] = useState<CaseSummary | null>(null);
  const [tasks, setTasks] = useState<CaseTask[]>([]);
  const [taskTotal, setTaskTotal] = useState(0);
  const [viewport, setViewport] = useState(() => window.innerWidth);
  const toolsRef = useRef<HTMLElement>(null);
  const toolsAnchor = useRef<string | null>(null);
  useEffect(() => {
    const resize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const [members, setMembers] = useState<CaseMember[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("pending_review");
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [queue, setQueue] = useState<{
    items: Clue[];
    total: number;
    page_size: number;
  }>({ items: [], total: 0, page_size: 25 });
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedClue, setSelectedClue] = useState<Clue | null>(null);
  const [panel, setPanel] = useState<"tools" | "clues" | "map" | null>(null);
  const showTools = panel === "tools" || activeModule === "tools";
  useEffect(() => {
    if (!showTools) return;
    toolsRef.current?.focus({ preventScroll: true });
    const target = toolsAnchor.current
      ? document.getElementById(toolsAnchor.current)
      : null;
    target?.scrollIntoView?.({ block: "start" });
    toolsAnchor.current = null;
  }, [showTools]);
  const [notice, setNotice] = useState("");
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrors([]);
    void Promise.allSettled([
      getCaseSummary(token, detail.id),
      listCaseTasks(token, detail.id),
      listCaseMembers(token, detail.id),
    ]).then(([facts, taskPage, people]) => {
      if (!active) return;
      setSummary(facts.status === "fulfilled" ? facts.value : null);
      setTasks(taskPage.status === "fulfilled" ? taskPage.value.items : []);
      setTaskTotal(taskPage.status === "fulfilled" ? taskPage.value.total : 0);
      setMembers(people.status === "fulfilled" ? people.value : []);
      setErrors(
        [facts, taskPage, people].flatMap((result, index) =>
          result.status === "rejected"
            ? [
                `${["实时案情", "当前任务", "成员资料"][index]}：${errorText(result.reason)}`,
              ]
            : [],
        ),
      );
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [token, detail.id, detail.updated_at, revision]);
  useEffect(() => {
    let active = true;
    setQueueLoading(true);
    setQueueError("");
    setQueue({ items: [], total: 0, page_size: 25 });
    void listCaseClues(token, detail.id, {
      status: (status || undefined) as Clue["status"] | undefined,
      source_type: (source || undefined) as Clue["source_type"] | undefined,
      q: query.trim() || undefined,
      page,
      page_size: 25,
      sort: "created_at",
      order: "desc",
    })
      .then((result) => {
        if (active) setQueue(result);
      })
      .catch((cause) => {
        if (active) setQueueError(errorText(cause));
      })
      .finally(() => {
        if (active) setQueueLoading(false);
      });
    return () => {
      active = false;
    };
  }, [detail.id, token, status, source, query, page, revision]);
  const selectMap = useCallback(
    (item: CaseMapItem) => {
      setSelectedId(item.id);
      if (item.object_type === "clue" || item.object_type === "location_clue") {
        const clue =
          detail.clues.find((candidate) => candidate.id === item.id) ?? null;
        setSelectedClue(clue);
        if (!clue) setNotice("此点不在当前案件详情线索中，请刷新案件后重试。");
      }
    },
    [detail.clues],
  );
  const elapsed = Math.max(
    0,
    Math.floor(
      ((detail.status === "active" ? clock : Date.parse(detail.updated_at)) -
        Date.parse(detail.created_at)) /
        60_000,
    ),
  );
  const duration = Number.isFinite(elapsed)
    ? `${Math.floor(elapsed / 60)} 小时 ${elapsed % 60} 分钟`
    : "未提供";
  const currentTasks = tasks.filter(
    (task) => !["completed", "cancelled"].includes(task.status),
  );
  const workspaceErrors =
    activeModule === "overview" && panel !== "map" && mapError
      ? [`地图数据：${mapError.message}`, ...errors]
      : errors;
  const map = mapLoading ? (
    <p role="status">正在加载地图数据…</p>
  ) : (
    <WorkspaceMap
      viewportKey={`command:${detail.id}`}
      items={mapView.items}
      areas={mapView.areas}
      selectedId={selectedId}
      onSelect={selectMap}
      collaboration={{
        caseId: detail.id,
        token,
        role: "commander",
        canWrite:
          !mapDenied &&
          detail.access_role === "commander" &&
          detail.status === "active",
        tasks,
        members,
        clues: detail.clues,
        onChanged: onMapChanged,
        refresh: refreshMap,
        error: panel === "map" ? mapError?.message : undefined,
      }}
    />
  );
  const openTools = () => setPanel("tools");
  const openTaskTools = () => {
    toolsAnchor.current = "task-board";
    openTools();
  };
  const closeTools = () => {
    setPanel(null);
    if (activeModule === "tools") changeModule("overview");
    window.requestAnimationFrame(() =>
      document
        .querySelector<HTMLButtonElement>(
          ".command-case-actions button:last-child",
        )
        ?.focus(),
    );
  };
  const clues = (
    <>
      <div className="command-panel-heading">
        <h2>最新线索</h2>
        <span>匹配 {queue.total} 条</span>
      </div>
      <div className="command-clue-filters">
        <label>
          审核状态
          <select
            aria-label="审核状态筛选"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">全部状态</option>
            {[
              "pending_review",
              "needs_verification",
              "confirmed",
              "rejected",
              "expired",
              "duplicate",
              "conflicting",
              "insufficient_information",
            ].map((value) => (
              <option key={value} value={value}>
                {labels[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          来源
          <select
            aria-label="来源类型筛选"
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              setPage(1);
            }}
          >
            <option value="">全部来源</option>
            <option value="manual_report">人工上报</option>
            <option value="field_report">现场反馈</option>
            <option value="chat_draft">聊天整理草稿</option>
            <option value="ai_draft">智能整理草稿</option>
          </select>
        </label>
        <label className="command-search">
          搜索
          <input
            aria-label="搜索线索"
            type="search"
            value={query}
            maxLength={200}
            placeholder="内容、来源或地点"
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>
      <div className="command-clue-list" aria-busy={queueLoading}>
        {queueLoading ? (
          <p role="status">正在加载审核队列…</p>
        ) : queueError ? (
          <p role="alert">
            {queueError}
            <button
              type="button"
              onClick={() => setRevision((value) => value + 1)}
            >
              重试线索
            </button>
          </p>
        ) : queue.items.length === 0 ? (
          <p>当前筛选下暂无可见线索。</p>
        ) : (
          queue.items.map((clue) => (
            <article
              className={selectedId === clue.id ? "is-selected" : ""}
              key={clue.id}
            >
              <div className="command-clue-meta">
                <StatusTag
                  tone={statusTone(clue.status)}
                  label={labels[clue.status] ?? clue.status}
                />
                <span>{clue.source}</span>
              </div>
              <time dateTime={clue.reported_at}>{date(clue.reported_at)}</time>
              <button
                type="button"
                className="command-clue-summary"
                aria-pressed={selectedId === clue.id}
                onClick={() => {
                  setSelectedId(clue.id);
                  setSelectedClue(clue);
                }}
              >
                {clue.content}
              </button>
              <p>{getClueLocation(clue).location_text || "地点未提供"}</p>
              <small>
                辅助可信度：{clue.confidence ?? "未提供"} · 不替代人工审核
              </small>
              <button
                type="button"
                className="command-text-button"
                onClick={() => {
                  setSelectedId(clue.id);
                  setSelectedClue(clue);
                }}
              >
                查看详情与审核
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </article>
          ))
        )}
      </div>
      {queue.total > queue.page_size && (
        <nav className="command-pagination" aria-label="线索队列分页">
          <button
            type="button"
            disabled={page <= 1 || queueLoading}
            onClick={() => setPage((value) => value - 1)}
          >
            上一页
          </button>
          <span>第 {page} 页</span>
          <button
            type="button"
            disabled={page * queue.page_size >= queue.total || queueLoading}
            onClick={() => setPage((value) => value + 1)}
          >
            下一页
          </button>
        </nav>
      )}
    </>
  );
  return (
    <div className="command-workspace">
      <header className="command-case-header">
        <Link to="/command" aria-label="返回案件列表">
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>
        <div className="command-case-identity">
          <span>{detail.case_code}</span>
          <h1>{detail.elder_profile.display_name}</h1>
        </div>
        <StatusTag
          tone={statusTone(detail.status)}
          label={labels[detail.status]}
        />
        <div className="command-case-context">
          <span>
            {detail.status === "active" ? "建案至今" : "建案至最近更新"}：
            {duration}
          </span>
          <span>当前指挥：{user?.display_name ?? "当前授权账号"}</span>
        </div>
        <div className="command-case-actions">
          <Button
            size="sm"
            variant="ghost"
            onPress={() => {
              setRevision((value) => value + 1);
              onRefresh();
            }}
          >
            <RefreshCw size={16} aria-hidden="true" />
            刷新
          </Button>
          <Button size="sm" variant="secondary" onPress={openTools}>
            案件操作
          </Button>
        </div>
      </header>
      <nav className="command-modules" aria-label="案件模块">
        {commandModules.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={
              (showTools ? "tools" : activeModule) === id ? "page" : undefined
            }
            onClick={() => {
              setPanel(null);
              changeModule(id);
            }}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      {notice && (
        <p className="command-notice" role="status">
          {notice}
        </p>
      )}
      {!showTools && workspaceErrors.length > 0 && (
        <div className="command-notice" role="alert">
          {workspaceErrors.map((error) => (
            <p key={error}>{error}</p>
          ))}
          <button
            type="button"
            onClick={() => setRevision((value) => value + 1)}
          >
            重试工作台数据
          </button>
        </div>
      )}
      {showTools ? (
        <section
          ref={toolsRef}
          tabIndex={-1}
          className="command-tools"
          aria-label="案件操作与完整资料"
        >
          <header className="command-panel-heading">
            <h2>案件操作与完整资料</h2>
            <Button variant="secondary" onPress={closeTools}>
              返回指挥工作台
            </Button>
          </header>
          {tools}
        </section>
      ) : (
        <>
          {activeModule === "overview" && (
            <>
              <div className="command-mobile-priority">
                <AlertTriangle size={18} aria-hidden="true" />
                <span>
                  {currentTasks.some((task) => task.risk_level === "high")
                    ? "存在高风险任务，请核对安全说明。"
                    : "请先核对安全状态，再处理线索与任务。"}
                </span>
              </div>
              <div className="command-map-row">
                <aside className="command-situation" aria-label="实时案情">
                  <div className="command-panel-heading">
                    <h2>实时案情</h2>
                    <button type="button" onClick={openTools}>
                      管理资料
                    </button>
                  </div>
                  <dl className="command-profile">
                    <div>
                      <dt>老人</dt>
                      <dd>
                        {detail.elder_profile.display_name}
                        {detail.elder_profile.age == null
                          ? ""
                          : ` · ${detail.elder_profile.age} 岁`}
                      </dd>
                    </div>
                    <div>
                      <dt>体貌</dt>
                      <dd>
                        {detail.elder_profile.physical_description || "待补充"}
                      </dd>
                    </div>
                    <div>
                      <dt>衣着</dt>
                      <dd>
                        {detail.elder_profile.clothing_description || "待补充"}
                      </dd>
                    </div>
                    <div>
                      <dt>最后出现地点</dt>
                      <dd>
                        {detail.elder_profile.last_seen_location || "待补充"}
                      </dd>
                    </div>
                    <div>
                      <dt>最后出现时间</dt>
                      <dd>{date(detail.elder_profile.last_seen_at)}</dd>
                    </div>
                  </dl>
                  <SituationGroup
                    title="最后确认的信息"
                    entries={
                      summary?.last_confirmed_information
                        ? [summary.last_confirmed_information.content]
                        : []
                    }
                  />
                  <SituationGroup
                    title="当前已确认事实"
                    entries={
                      summary?.confirmed_clues.map((clue) => clue.content) ?? []
                    }
                  />
                  <SituationGroup
                    title="需要进一步核实"
                    entries={
                      summary?.pending_verification.map(
                        (clue) => clue.content,
                      ) ?? []
                    }
                  />
                  <SituationGroup
                    title="当前搜索重点"
                    entries={
                      summary?.current_focus.map(
                        (focus) => `${focus.label}：${focus.detail}`,
                      ) ?? []
                    }
                  />
                </aside>
                {viewport >= 768 && (
                  <section
                    className="command-map-panel"
                    aria-label="地图核心工作区"
                  >
                    <div className="command-panel-heading">
                      <h2>地图态势</h2>
                      <button
                        type="button"
                        className="command-open-clues"
                        onClick={() => setPanel("clues")}
                      >
                        打开线索栏
                      </button>
                    </div>
                    {panel !== "map" && map}
                  </section>
                )}
                {(viewport >= 1200 || viewport < 768) && panel !== "clues" && (
                  <aside className="command-clues" aria-label="线索上下文">
                    {clues}
                  </aside>
                )}
              </div>
              <button
                type="button"
                className="command-mobile-map-entry"
                onClick={() => setPanel("map")}
              >
                <MapPinned size={20} aria-hidden="true" />
                打开案件地图与位置列表
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </>
          )}
          {activeModule === "clues" && (
            <section
              id="case-clues"
              className="command-clues command-clue-module"
              aria-label="线索核查"
            >
              {clues}
            </section>
          )}
          {activeModule !== "clues" && (
            <div
              className={`command-bottom${activeModule === "teams" ? " command-team-module" : ""}`}
            >
              <section className="command-tasks" aria-label="当前任务">
                <div className="command-panel-heading">
                  <h2>当前任务</h2>
                  <button type="button" onClick={openTaskTools}>
                    创建／管理任务
                  </button>
                </div>
                <div className="command-task-list">
                  <p className="command-task-scope">
                    已加载任务 {tasks.length} / {taskTotal}{" "}
                    条；仅展示其中进行中的任务，人员安全也仅覆盖此范围。
                    {taskTotal > tasks.length
                      ? "当前接口仅返回首批任务，不能据此判断全案任务或人员安全。"
                      : ""}
                  </p>
                  {currentTasks.length === 0 ? (
                    <p>
                      {loading
                        ? "正在加载任务…"
                        : "已加载范围内暂无进行中的任务。"}
                    </p>
                  ) : (
                    currentTasks.map((task) => (
                      <article key={task.id}>
                        <div>
                          <strong>{task.title}</strong>
                          <StatusTag
                            tone={statusTone(task.status)}
                            label={labels[task.status]}
                          />
                        </div>
                        <p>{getTaskLocationText(task)}</p>
                        <dl>
                          <div>
                            <dt>负责人</dt>
                            <dd>
                              {members.find(
                                (member) =>
                                  member.user_id ===
                                  task.assigned_volunteer_user_id,
                              )?.display_name ?? "尚未指定／资料未提供"}
                            </dd>
                          </div>
                          <div>
                            <dt>协作人数</dt>
                            <dd>{task.collaborators.length}</dd>
                          </div>
                          <div>
                            <dt>截止</dt>
                            <dd>{date(task.due_at)}</dd>
                          </div>
                        </dl>
                        <p>{task.objective}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(task.id);
                            if (activeModule !== "overview")
                              changeModule("overview");
                            if (viewport < 768) setPanel("map");
                          }}
                        >
                          定位任务区域
                        </button>
                      </article>
                    ))
                  )}
                </div>
              </section>
              <SafetyPanel
                tasks={currentTasks}
                members={members}
                token={token}
                revision={revision}
              />
            </div>
          )}
          {(panel === "clues" || panel === "map") && (
            <WorkspaceDrawer
              title={panel === "clues" ? "线索上下文" : "案件地图"}
              onClose={() => setPanel(null)}
            >
              {panel === "clues" ? (
                clues
              ) : (
                <div className="command-map-drawer">{map}</div>
              )}
            </WorkspaceDrawer>
          )}
          {selectedClue && (
            <ClueReview
              key={selectedClue.id}
              clue={selectedClue}
              candidates={detail.clues}
              token={token}
              onClose={() => setSelectedClue(null)}
              onReviewed={() => {
                setSelectedClue(null);
                setRevision((value) => value + 1);
                setNotice("线索审核已由服务端保存；地图与线索队列已刷新。");
                onRefresh();
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
function SituationGroup({
  title,
  entries,
}: {
  title: string;
  entries: string[];
}) {
  return (
    <section className="command-fact-group">
      <h3>{title}</h3>
      {entries.length ? (
        <ul>
          {entries.map((entry, index) => (
            <li key={index}>{entry}</li>
          ))}
        </ul>
      ) : (
        <p>服务端暂无此项信息。</p>
      )}
    </section>
  );
}
function SafetyPanel({
  tasks,
  members,
  token,
  revision,
}: {
  tasks: CaseTask[];
  members: CaseMember[];
  token: string;
  revision: number;
}) {
  const [locations, setLocations] = useState<TaskCollaborationLocation[]>([]);
  const [error, setError] = useState("");
  const taskIds = tasks.map((task) => task.id).join(",");
  useEffect(() => {
    let active = true;
    setLocations([]);
    setError("");
    if (!taskIds) return;
    void Promise.allSettled(
      taskIds.split(",").map((id) => listTaskCollaborationLocations(token, id)),
    ).then((results) => {
      if (!active) return;
      const latest = new Map<string, TaskCollaborationLocation>();
      for (const result of results)
        if (result.status === "fulfilled")
          for (const location of result.value) {
            const previous = latest.get(location.volunteer_user_id);
            if (!previous || location.captured_at > previous.captured_at)
              latest.set(location.volunteer_user_id, location);
          }
      setLocations([...latest.values()]);
      if (results.some((result) => result.status === "rejected"))
        setError("部分位置回传暂不可用，请通过协作联络核实。");
    });
    return () => {
      active = false;
    };
  }, [taskIds, token, revision]);
  return (
    <section className="command-safety" aria-label="志愿者安全状态">
      <div className="command-panel-heading">
        <h2>
          <ShieldCheck size={18} aria-hidden="true" />
          人员安全
        </h2>
      </div>
      <div className="command-safety-body">
        <p className="command-safety-limit">
          电量、信号与自动告警尚无服务端数据；无回传不代表安全。
        </p>
        {error && <p role="alert">{error}</p>}
        {tasks
          .filter((task) => task.risk_level !== "low")
          .map((task) => (
            <p
              className={
                task.risk_level === "high"
                  ? "command-risk-high"
                  : "command-risk-note"
              }
              key={task.id}
            >
              <AlertTriangle size={16} aria-hidden="true" />
              <span>
                {riskLabels[task.risk_level] ?? task.risk_level} · {task.title}
                <br />
                {task.risk_notes}
                <br />
                {task.safety_briefing}
              </span>
            </p>
          ))}
        {locations.length ? (
          locations.map((location) => (
            <article key={location.volunteer_user_id}>
              <strong>
                {members.find(
                  (member) => member.user_id === location.volunteer_user_id,
                )?.display_name ?? "已授权任务成员"}
              </strong>
              <p>最后位置回传：{date(location.captured_at)}</p>
              <p>定位精度：{location.accuracy_meters} 米 · 不代表实时在线</p>
            </article>
          ))
        ) : (
          <p>暂无可显示的位置回传，请使用协作联络路径核实。</p>
        )}
      </div>
    </section>
  );
}
function ClueReview({
  clue,
  candidates,
  token,
  onClose,
  onReviewed,
}: {
  clue: Clue;
  candidates: Clue[];
  token: string;
  onClose: () => void;
  onReviewed: () => void;
}) {
  const [relatedQuery, setRelatedQuery] = useState("");
  const relatedOptions = candidates.filter(
    (item) =>
      item.id !== clue.id &&
      [
        item.content,
        getClueLocation(item).location_text,
        labels[item.status],
        item.reported_at,
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(relatedQuery.trim().toLocaleLowerCase()),
  );
  const [reason, setReason] = useState("");
  const [relatedId, setRelatedId] = useState("");
  const [status, setStatus] = useState<ClueReviewStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    if (!status || busy) return;
    setBusy(true);
    setError("");
    try {
      await reviewClue(token, clue.id, {
        status,
        reason: reason.trim(),
        related_clue_id: ["duplicate", "conflicting"].includes(status)
          ? relatedId
          : null,
        relationship_type:
          status === "duplicate"
            ? "duplicate_of"
            : status === "conflicting"
              ? "conflicts_with"
              : null,
      });
      onReviewed();
    } catch (cause) {
      setError(errorText(cause));
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <WorkspaceDrawer
      title="线索详情与审核"
      onClose={onClose}
      footer={
        <div className="command-review-actions">
          {clue.status === "pending_review" ? (
            [
              "confirmed",
              "needs_verification",
              "insufficient_information",
              "rejected",
              "duplicate",
              "conflicting",
            ].map((value) => (
              <Button
                key={value}
                size="sm"
                variant={value === "confirmed" ? "primary" : "ghost"}
                isDisabled={
                  busy ||
                  !reason.trim() ||
                  (["duplicate", "conflicting"].includes(value) && !relatedId)
                }
                onPress={() => setStatus(value as ClueReviewStatus)}
              >
                {labels[value]}
              </Button>
            ))
          ) : (
            <Button variant="secondary" onPress={onClose}>
              返回工作台
            </Button>
          )}
        </div>
      }
    >
      <div className="command-clue-detail">
        <StatusTag tone={statusTone(clue.status)} label={labels[clue.status]} />
        <dl>
          <div>
            <dt>来源</dt>
            <dd>{clue.source}</dd>
          </div>
          <div>
            <dt>发生时间</dt>
            <dd>{date(clue.occurred_at)}</dd>
          </div>
          <div>
            <dt>上报时间</dt>
            <dd>{date(clue.reported_at)}</dd>
          </div>
          <div>
            <dt>地点</dt>
            <dd>{getClueLocation(clue).location_text ?? "未提供"}</dd>
          </div>
        </dl>
        <h3>线索原文</h3>
        <p className="command-full-text">{clue.content}</p>
        {clue.raw_record_reference && (
          <p>受控原始记录：{clue.raw_record_reference}</p>
        )}
        {clue.review_reason && <p>审核理由：{clue.review_reason}</p>}
        {clue.status === "pending_review" && (
          <>
            <label>
              审核理由（必填）
              <textarea
                aria-label="审核理由"
                rows={4}
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <label>
              搜索关联线索
              <input
                aria-label="搜索关联线索"
                type="search"
                maxLength={200}
                value={relatedQuery}
                onChange={(event) => setRelatedQuery(event.target.value)}
                placeholder="按内容、状态、地点或时间筛选"
              />
            </label>
            <label>
              关联线索（重复／冲突时必选）
              <select
                aria-label="选择关联线索"
                value={relatedId}
                onChange={(event) => setRelatedId(event.target.value)}
              >
                <option value="">选择同案线索</option>
                {candidates
                  .filter(
                    (item) =>
                      item.id === relatedId || relatedOptions.includes(item),
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {labels[item.status]} · {date(item.reported_at)} ·{" "}
                      {item.content.slice(0, 80)} ·{" "}
                      {getClueLocation(item).location_text || "地点未提供"}
                    </option>
                  ))}
              </select>
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      {status && (
        <WorkspaceDrawer
          centered
          title="确认审核操作"
          onClose={() => {
            if (!busy) setStatus(null);
          }}
          footer={
            <>
              <Button
                variant="ghost"
                isDisabled={busy}
                onPress={() => setStatus(null)}
              >
                取消
              </Button>
              <Button
                variant="primary"
                isDisabled={busy}
                onPress={() => void submit()}
              >
                {busy ? "正在保存…" : "确认提交"}
              </Button>
            </>
          }
        >
          <p>
            将线索从“{labels[clue.status]}”改为“{labels[status]}
            ”。此操作记录审核理由与操作者，并可能改变其他角色可见内容。
          </p>
        </WorkspaceDrawer>
      )}
    </WorkspaceDrawer>
  );
}
