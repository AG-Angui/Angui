import { Spinner } from "@heroui/react";
import {
  ArrowRight,
  BookOpen,
  ClipboardPlus,
  FileSearch,
  HeartHandshake,
  MessageCirclePlus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router";
import { useEffect, useState } from "react";
import {
  getCasePublicProgress,
  listCases,
  type CaseListItem,
  type CasePublicProgress,
} from "../api/cases";
import { listIntakeSessions, type IntakeSession } from "../api/intake";
import { useAuth } from "../auth/useAuth";
import "./FamilyHomePage.css";

const statusLabels: Record<CaseListItem["status"], string> = {
  active: "正在跟进",
  ended: "已结束",
  reviewing: "复盘中",
  archived: "已归档",
  resolved: "已找到",
  closed: "已结束",
};

function timestamp(value: string) {
  const result = Date.parse(value);
  return Number.isFinite(result) ? result : 0;
}

function PublicUpdate({ token, caseId }: { token: string; caseId: string }) {
  const [progress, setProgress] = useState<CasePublicProgress | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState("loading");
    setProgress(null);
    getCasePublicProgress(token, caseId).then(
      (value) => {
        if (!active) return;
        setProgress(value);
        setState("ready");
      },
      () => {
        if (active) setState("error");
      },
    );
    return () => {
      active = false;
    };
  }, [token, caseId, attempt]);

  // The public DTO exposes review metadata, not clue text or search activity.
  const latest = progress?.confirmed_progress
    .filter((item) => item.review_status === "confirmed")
    .reduce<CasePublicProgress["confirmed_progress"][number] | null>(
      (current, item) =>
        !current || timestamp(item.updated_at) > timestamp(current.updated_at)
          ? item
          : current,
      null,
    );
  const date =
    latest && timestamp(latest.updated_at)
      ? new Intl.DateTimeFormat("zh-CN", {
          month: "numeric",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(new Date(latest.updated_at))
      : null;

  return (
    <div className="family-public-update" aria-live="polite">
      <span className="family-field-label">公开进展</span>
      {state === "loading" ? (
        <p>正在读取公开进展…</p>
      ) : state === "error" ? (
        <div className="family-inline-feedback">
          <p>公开进展暂时无法读取。</p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            aria-label="重试公开进展"
          >
            <RefreshCw size={16} aria-hidden="true" />
            重试
          </button>
        </div>
      ) : latest ? (
        <p>
          有已审核的公开更新
          {date && (
            <>
              {" "}
              · <time dateTime={latest.updated_at}>{date}</time>
            </>
          )}
        </p>
      ) : (
        <p>暂无已审核的公开更新</p>
      )}
    </div>
  );
}

function FamilyCaseCard({
  item,
  token,
}: {
  item: CaseListItem;
  token: string;
}) {
  const path = `/family/cases/${encodeURIComponent(item.id)}`;
  return (
    <article
      className="family-case-card"
      aria-label={`求助记录：${item.display_name || "待完善的老人信息"}`}
    >
      <header>
        <div>
          <h3>{item.display_name || "待完善的老人信息"}</h3>
          <p className="family-case-code">案件编号 {item.case_code}</p>
        </div>
        <span
          className="family-case-status"
          data-active={item.status === "active"}
        >
          {statusLabels[item.status]}
        </span>
      </header>
      <p className="family-last-seen">
        <span className="family-field-label">最后出现</span>
        {item.last_seen_location || "地点尚未补充"}
      </p>
      <PublicUpdate token={token} caseId={item.id} />
      <footer>
        <Link to={path}>
          查看公开进展 <ArrowRight size={16} aria-hidden="true" />
        </Link>
        {item.status === "active" && (
          <Link to={`${path}?section=clue`}>
            <MessageCirclePlus size={17} aria-hidden="true" />
            补充线索
          </Link>
        )}
      </footer>
    </article>
  );
}

export function FamilyHomePage() {
  const { token } = useAuth();
  // Do not retain a previous account's records or draft when its session changes.
  return <FamilyHomeContent key={token} token={token} />;
}

function FamilyHomeContent({ token }: { token: string | null }) {
  const [cases, setCases] = useState<CaseListItem[]>([]);
  const [draftSession, setDraftSession] = useState<IntakeSession | null>(null);
  const [caseState, setCaseState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [draftState, setDraftState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [caseAttempt, setCaseAttempt] = useState(0);
  const [draftAttempt, setDraftAttempt] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setCaseState("loading");
    listCases(token).then(
      (items) => {
        if (!active) return;
        setCases(
          items
            .filter((item) => item.access_role === "family")
            .sort((a, b) => timestamp(b.updated_at) - timestamp(a.updated_at)),
        );
        setCaseState("ready");
      },
      () => {
        if (active) setCaseState("error");
      },
    );
    return () => {
      active = false;
    };
  }, [token, caseAttempt]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setDraftState("loading");
    listIntakeSessions(token).then(
      (sessions) => {
        if (!active) return;
        setDraftSession(sessions[0] ?? null);
        setDraftState("ready");
      },
      () => {
        if (active) setDraftState("error");
      },
    );
    return () => {
      active = false;
    };
  }, [token, draftAttempt]);

  const currentCases = cases.filter((item) => item.status === "active");
  const historyCases = cases.filter((item) => item.status !== "active");
  const intakePath = draftSession
    ? `/family/intake?session_id=${encodeURIComponent(draftSession.id)}`
    : "/family/intake";

  return (
    <div className="family-home">
      <header className="family-page-heading">
        <span>
          <HeartHandshake size={18} aria-hidden="true" />
          家属端
        </span>
        <a href="#family-help">
          <BookOpen size={17} aria-hidden="true" />
          求助说明
        </a>
      </header>
      <div className="family-home-grid">
        <div className="family-primary-column">
          <section
            className="family-start"
            aria-labelledby="family-start-title"
          >
            <p className="family-eyebrow">先从您知道的信息开始</p>
            <h1 id="family-start-title">老人走失了？</h1>
            <p className="family-start-description">
              把已知情况一步步告诉我们，不确定的内容可以之后补充。
            </p>
            <Link className="family-start-link" to={intakePath}>
              <ClipboardPlus size={21} aria-hidden="true" />
              {draftSession ? "继续填写草稿" : "开始求助"}
              <span className="family-start-arrow">
                <ArrowRight size={18} aria-hidden="true" />
              </span>
            </Link>
            <p className="family-start-note">
              {draftSession
                ? "已找到未完成的草稿，可继续核对和填写。"
                : "分步填写 · 提交前由您核对"}
            </p>
            {draftState === "loading" && (
              <p className="family-draft-notice" role="status">
                正在检查是否有未完成的草稿…
              </p>
            )}
            {draftState === "error" && (
              <div
                className="family-inline-feedback family-draft-notice"
                role="alert"
              >
                <p>暂时无法检查草稿，您仍可进入求助流程。</p>
                <button
                  type="button"
                  onClick={() => setDraftAttempt((value) => value + 1)}
                >
                  重试草稿
                </button>
              </div>
            )}
          </section>

          <section
            id="family-cases"
            className="family-cases"
            aria-label="案件列表"
            aria-busy={caseState === "loading"}
          >
            <header className="family-section-heading">
              <h2>我的求助</h2>
              <span>仅展示您作为家属参与的案件</span>
            </header>
            {caseState === "loading" && (
              <div className="family-empty" role="status">
                <Spinner size="sm" aria-label="正在加载案件" />
                正在读取求助记录…
              </div>
            )}
            {caseState === "error" && (
              <div className="family-empty family-inline-feedback" role="alert">
                <p>暂时无法读取案件，请稍后重试。</p>
                <button
                  type="button"
                  onClick={() => setCaseAttempt((value) => value + 1)}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  重试案件
                </button>
              </div>
            )}
            {caseState === "ready" && cases.length === 0 && (
              <div className="family-empty">
                <span className="family-tool-icon">
                  <FileSearch size={21} aria-hidden="true" />
                </span>
                <div>
                  <h3>还没有求助记录</h3>
                  <p>从上方开始填写；未完成的草稿可以继续。</p>
                </div>
              </div>
            )}
            {caseState === "ready" && token && (
              <>
                <div className="family-case-list">
                  {currentCases.map((item) => (
                    <FamilyCaseCard key={item.id} item={item} token={token} />
                  ))}
                </div>
                {historyCases.length > 0 && (
                  <details
                    className="family-history"
                    onToggle={(event) =>
                      setHistoryOpen(event.currentTarget.open)
                    }
                  >
                    <summary>
                      历史求助（{historyCases.length}）
                      <span>查看已结束及归档记录</span>
                    </summary>
                    {historyOpen && (
                      <div className="family-case-list">
                        {historyCases.map((item) => (
                          <FamilyCaseCard
                            key={item.id}
                            item={item}
                            token={token}
                          />
                        ))}
                      </div>
                    )}
                  </details>
                )}
              </>
            )}
          </section>

          <nav className="family-tools" aria-label="家属常用入口">
            <a href="#family-cases">
              <span className="family-tool-icon">
                <FileSearch size={21} aria-hidden="true" />
              </span>
              <span>
                <strong>已有求助</strong>
                <small>查看进展、补充线索</small>
              </span>
            </a>
            <a href="#family-help">
              <span className="family-tool-icon">
                <BookOpen size={21} aria-hidden="true" />
              </span>
              <span>
                <strong>求助说明</strong>
                <small>了解流程与注意事项</small>
              </span>
            </a>
          </nav>
        </div>

        <aside id="family-help" className="family-help" aria-label="求助说明">
          <section
            className="family-help-panel"
            aria-labelledby="family-process-title"
          >
            <h2 id="family-process-title">求助会怎样进行</h2>
            <p className="family-help-intro">不必一次说全，先整理关键情况。</p>
            <ol className="family-process">
              <li>
                <span aria-hidden="true">1</span>
                <div>
                  <h3>填写已知信息</h3>
                  <p>提供老人特征、最后出现信息；不确定时如实说明。</p>
                </div>
              </li>
              <li>
                <span aria-hidden="true">2</span>
                <div>
                  <h3>核对整理的资料</h3>
                  <p>检查资料摘要，补充或更正后再确认。</p>
                </div>
              </li>
              <li>
                <span aria-hidden="true">3</span>
                <div>
                  <h3>提交求助，持续补充</h3>
                  <p>建案后查看已审核的公开进展，新线索提交后仍需人工审核。</p>
                </div>
              </li>
            </ol>
          </section>
          <section
            className="family-emergency"
            aria-labelledby="family-emergency-title"
          >
            <h2 id="family-emergency-title">紧急情况，请及时报警</h2>
            <p>
              如有即时危险，请联系当地警方；在中国大陆可拨打
              110。不要等待线上进展再求助。
            </p>
            <p>安归用于信息整理与协作，不能替代报警和专业救援。</p>
          </section>
          <section
            className="family-privacy"
            aria-labelledby="family-privacy-title"
          >
            <span className="family-tool-icon">
              <ShieldCheck size={21} aria-hidden="true" />
            </span>
            <div>
              <h2 id="family-privacy-title">只查看授权范围内的信息</h2>
              <p>
                进展以人工审核后公开的内容为准。这里不展示内部调度、未经核实的线索或志愿者实时位置。
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
