import { Button } from "@heroui/react";
import { MapPin, ShieldCheck } from "lucide-react";
import type { CaseTask, CaseDetail } from "../api/cases";
import { StatusTag, statusTone } from "../components/StatusTag";
import { getTaskLocationText } from "../caseLocations";
import {
  statusLabels,
  riskLabels,
  actionLabel,
} from "./volunteerTaskPresentation";
function date(value: string | null) {
  if (!value) return "未提供";
  const time = new Date(value);
  return Number.isNaN(time.getTime())
    ? "未提供"
    : time.toLocaleString("zh-CN", { hour12: false });
}

export function VolunteerTaskList({
  title,
  tasks,
  selectedId,
  busy,
  onPrimary,
  onDetail,
}: {
  title: string;
  tasks: CaseTask[];
  selectedId?: string;
  busy: boolean;
  onPrimary: (task: CaseTask) => void;
  onDetail: (task: CaseTask) => void;
}) {
  return (
    <section className="volunteer-task-list">
      <h2>
        {title}
        <span>{tasks.length}</span>
      </h2>
      {tasks.length ? (
        tasks.map((task) => (
          <VolunteerTaskCard
            key={task.id}
            task={task}
            selected={task.id === selectedId}
            busy={busy}
            onPrimary={() => onPrimary(task)}
            onDetail={() => onDetail(task)}
          />
        ))
      ) : (
        <p className="volunteer-list-empty">暂无此类任务。</p>
      )}
    </section>
  );
}
function VolunteerTaskCard({
  task,
  selected,
  busy,
  onPrimary,
  onDetail,
}: {
  task: CaseTask;
  selected: boolean;
  busy: boolean;
  onPrimary: () => void;
  onDetail: () => void;
}) {
  return (
    <article
      data-testid="volunteer-task-card"
      className={`volunteer-task-card${selected ? " is-selected" : ""}`}
    >
      <div className="volunteer-task-status">
        <StatusTag
          tone={statusTone(task.status)}
          label={statusLabels[task.status]}
        />
        <span
          className={task.risk_level === "high" ? "volunteer-high-risk" : ""}
        >
          {riskLabels[task.risk_level] ?? task.risk_level}
        </span>
      </div>
      <h3>{task.title}</h3>
      <dl>
        <div>
          <dt>
            <MapPin size={15} aria-hidden="true" />
            任务区域
          </dt>
          <dd>{getTaskLocationText(task) || "未提供"}</dd>
        </div>
        <div>
          <dt>截止时间</dt>
          <dd>{date(task.due_at)}</dd>
        </div>
      </dl>
      <p className="volunteer-task-objective">{task.objective}</p>
      <VolunteerSafetyNotice task={task} compact />
      <div className="volunteer-task-actions">
        <Button variant="primary" isDisabled={busy} onPress={onPrimary}>
          {actionLabel(task.status)}
        </Button>
        <button type="button" onClick={onDetail}>
          完整详情
        </button>
      </div>
    </article>
  );
}
export function VolunteerSafetyNotice({
  task,
  compact = false,
}: {
  task: CaseTask | null;
  compact?: boolean;
}) {
  return (
    <section
      className={`volunteer-safety-notice${compact ? " is-compact" : ""}${task?.risk_level === "high" ? " is-high" : ""}`}
      aria-label="任务安全提醒"
    >
      <ShieldCheck size={18} aria-hidden="true" />
      <div>
        {!compact && <h3>安全提醒</h3>}
        <p>
          {task?.safety_briefing ||
            "行动前先确认任务、风险与联络方式，不擅自进入危险区域。"}
        </p>
        {task?.risk_notes && !compact && <p>{task.risk_notes}</p>}
      </div>
    </section>
  );
}
export function VolunteerTaskDetail({
  task,
  detail,
  busy,
  onPrimary,
}: {
  task: CaseTask;
  detail: CaseDetail | null;
  busy: boolean;
  onPrimary: () => void;
}) {
  return (
    <section className="volunteer-task-detail">
      <StatusTag
        tone={statusTone(task.status)}
        label={statusLabels[task.status]}
      />
      <h2>{task.title}</h2>
      <dl>
        <div>
          <dt>案件</dt>
          <dd>{detail?.case_code ?? "案件摘要加载中"}</dd>
        </div>
        <div>
          <dt>任务区域</dt>
          <dd>{getTaskLocationText(task)}</dd>
        </div>
        <div>
          <dt>截止时间</dt>
          <dd>{date(task.due_at)}</dd>
        </div>
        <div>
          <dt>任务目标</dt>
          <dd>{task.objective}</dd>
        </div>
        <div>
          <dt>背景</dt>
          <dd>{task.background || "未提供"}</dd>
        </div>
        <div>
          <dt>反馈要求</dt>
          <dd>{task.expected_feedback || "未提供"}</dd>
        </div>
      </dl>
      <VolunteerSafetyNotice task={task} />
      <Button variant="primary" isDisabled={busy} onPress={onPrimary}>
        {actionLabel(task.status)}
      </Button>
      <p>负责人联系方式与任务操作仅使用已授权的案件协作工具。</p>
    </section>
  );
}
