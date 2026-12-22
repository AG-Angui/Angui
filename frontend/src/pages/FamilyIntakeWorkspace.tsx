import { Check, ChevronLeft, LockKeyhole, UserRound } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import "./FamilyIntakePage.css";

export const intakeGroups = [
  {
    label: "基本信息与照片",
    detail: "称呼、外貌与近期照片",
    fields: ["basic_information"],
  },
  { label: "最后出现", detail: "时间、地点与信息来源", fields: ["last_seen"] },
  {
    label: "走失相关情况",
    detail: "记录担忧，不作事实判断",
    fields: ["suspicious_motive"],
  },
  {
    label: "报警与联系方式",
    detail: "实际报警状态、家属电话",
    fields: ["police_report_status", "family_phone"],
  },
  {
    label: "身体状况",
    detail: "健康与照护注意事项",
    fields: ["health_status"],
  },
  {
    label: "行为与补充线索",
    detail: "习惯、衣着、出行与常去地点",
    fields: [
      "behavior_habits",
      "frequent_locations",
      "belongings",
      "transport_ability",
      "follow_up_clues",
    ],
  },
  {
    label: "确认提交",
    detail: "核对画像与待确认提醒",
    fields: ["confirmation"],
  },
];

export interface IntakePreviewItem {
  label: string;
  value: string;
}

export function IntakePortrait({
  photo,
  items,
  missing,
  candidate = false,
}: {
  photo?: ReactNode;
  items: IntakePreviewItem[];
  missing: string[];
  candidate?: boolean;
}) {
  return (
    <section className="intake-portrait" aria-label="老人画像预览">
      <div className="intake-panel-heading">
        <h2>老人画像预览</h2>
        <span>{candidate ? "待您核对" : "已填写摘要"}</span>
      </div>
      <div className="intake-portrait-photo">
        {photo || (
          <>
            <UserRound size={36} aria-hidden="true" />
            <span>尚未上传照片</span>
          </>
        )}
      </div>
      <p className="intake-muted">
        {candidate
          ? "含系统整理候选，尚未成为正式案件事实。"
          : "仅展示您填写的内容；尚未提交为正式案件。"}
      </p>
      <dl>
        {items.length ? (
          items.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))
        ) : (
          <div>
            <dt>关键资料</dt>
            <dd>填写后在这里汇总</dd>
          </div>
        )}
      </dl>
      {missing.length > 0 && (
        <div className="intake-missing">
          <h3>还可补充的关键资料</h3>
          <ul>
            {missing.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
          <p>不确定的内容请明确标注，不必猜测。</p>
        </div>
      )}
      <p className="intake-privacy">
        <LockKeyhole size={15} aria-hidden="true" />
        照片及联系方式仅用于受控处理，不会自动公开。
      </p>
    </section>
  );
}

export function FamilyIntakeWorkspace({
  children,
  actions,
  portrait,
  currentField,
  completedFields,
  availableFields,
  onSelectField,
  onCancel,
  saveStatus,
  onSave,
  busy,
  started,
  final,
}: {
  children: ReactNode;
  actions: ReactNode;
  portrait: ReactNode;
  currentField: string;
  completedFields: string[];
  availableFields: string[];
  onSelectField: (field: string) => void;
  onCancel: () => void;
  saveStatus: string;
  onSave: () => void;
  busy: boolean;
  started: boolean;
  final: boolean;
}) {
  const currentIndex = intakeGroups.findIndex((group) =>
    group.fields.includes(currentField),
  );
  const currentGroup = intakeGroups[currentIndex];
  const completed = new Set(completedFields);
  const rootRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    const footer = footerRef.current;
    if (!root || !footer) return;
    const measure = () =>
      root.style.setProperty(
        "--intake-action-height",
        `${footer.getBoundingClientRect().height}px`,
      );
    measure();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : null;
    observer?.observe(footer);
    const viewport = window.visualViewport;
    const baseline = window.innerHeight;
    let keyboardWasOpen = false;
    const updateKeyboard = () => {
      if (!viewport) return;
      const editable = document.activeElement?.matches(
        "input, textarea, select",
      );
      const open = Boolean(
        (editable || keyboardWasOpen) &&
        baseline - viewport.height > 150 &&
        window.innerWidth < 768,
      );
      keyboardWasOpen = open;
      root.dataset.keyboardOpen = String(open);
      root.style.setProperty(
        "--intake-keyboard-offset",
        `${open ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0}px`,
      );
    };
    viewport?.addEventListener("resize", updateKeyboard);
    viewport?.addEventListener("scroll", updateKeyboard);
    root.addEventListener("focusin", updateKeyboard);
    root.addEventListener("focusout", updateKeyboard);
    return () => {
      observer?.disconnect();
      viewport?.removeEventListener("resize", updateKeyboard);
      viewport?.removeEventListener("scroll", updateKeyboard);
      root.removeEventListener("focusin", updateKeyboard);
      root.removeEventListener("focusout", updateKeyboard);
    };
  }, []);
  return (
    <div className="family-intake" ref={rootRef}>
      <header className="intake-header">
        <div>
          <button
            type="button"
            className="intake-back"
            onClick={onCancel}
            disabled={busy}
          >
            <ChevronLeft size={18} aria-hidden="true" />
            返回家属首页
          </button>
          <h1>填写求助信息</h1>
          <p>
            先填写您能确认的信息，再核对并提交。紧急情况请优先联系当地警方。
          </p>
        </div>
        <div className="intake-header-status">
          <strong>{currentGroup?.label ?? "问询进行中"}</strong>
          <span>{saveStatus}</span>
        </div>
      </header>
      <div className="intake-mobile-progress" aria-label="当前填写步骤">
        <span>
          {currentGroup
            ? `第 ${currentIndex + 1} 组 / ${intakeGroups.length} 组 · ${currentGroup.label}`
            : "问询进行中"}
        </span>
        <div className="intake-step-segments" aria-hidden="true">
          {intakeGroups.map((group, index) => (
            <i key={group.label} data-current={index === currentIndex} />
          ))}
        </div>
      </div>
      <div className="intake-workspace">
        <nav className="intake-step-nav" aria-label="建案步骤">
          <h2>填写步骤</h2>
          <ol>
            {intakeGroups.map((group, index) => {
              const fields = group.fields.filter((field) =>
                availableFields.includes(field),
              );
              const done =
                fields.length > 0 &&
                fields.every((field) => completed.has(field));
              const active = currentIndex === index;
              const target = group.fields.find((field) => completed.has(field));
              return (
                <li key={group.label}>
                  <button
                    type="button"
                    aria-current={active ? "step" : undefined}
                    disabled={busy || (!target && !active)}
                    onClick={() => onSelectField(target ?? currentField)}
                  >
                    <span className="intake-step-node" data-done={done}>
                      {done && !active ? (
                        <Check size={13} aria-hidden="true" />
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span>
                      <strong>{group.label}</strong>
                      <small>
                        {active ? "当前填写" : done ? "已填写" : "待填写"}
                      </small>
                      <span className="intake-step-detail">{group.detail}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p>不知道或不确定也可以如实标记；具体必填项以当前问题提示为准。</p>
        </nav>
        <div className="intake-main-column">
          {final && <div className="intake-final-portrait">{portrait}</div>}
          <div className="intake-main-panel">{children}</div>
          {!final && (
            <details className="intake-mobile-summary">
              <summary>查看已填写摘要</summary>
              {portrait}
            </details>
          )}
        </div>
        <aside className="intake-preview-column" aria-label="实时填写摘要">
          {portrait}
        </aside>
      </div>
      <footer
        ref={footerRef}
        className="intake-action-bar"
        aria-label="求助填写操作"
      >
        <div className="intake-save">
          <button type="button" onClick={onSave} disabled={busy || !started}>
            保存草稿
          </button>
          <span role="status">{saveStatus}</span>
        </div>
        <div className="intake-actions">{actions}</div>
      </footer>
    </div>
  );
}
