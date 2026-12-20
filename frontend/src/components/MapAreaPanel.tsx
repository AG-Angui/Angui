import { useRef, useState, type FormEvent } from "react";
import {
  createCaseMapArea,
  createCaseTask,
  reviewCaseMapArea,
  updateCaseMapArea,
  type CaseMapArea,
  type CaseMember,
  type CaseTask,
  type Clue,
  type CreateTaskPayload,
  type MapAreaPayload,
} from "../api/cases";
import { ApiClientError } from "../api/client";
import { WorkspaceDrawer } from "./WorkspaceDrawer";
import {
  areaLabels,
  areaStatusLabels,
  coordinateIsValid,
  formatDistance,
  geometryIsValid,
  getAreaGeometry,
  shapeLabels,
  type MapCoordinate,
  type MapGeometry,
} from "./mapAreaGeometry";

export interface MapCollaboration {
  caseId: string;
  token: string;
  canWrite: boolean;
  canResubmit?: boolean;
  onChanged: (area?: CaseMapArea) => void;
  refresh: () => void;
  role: "commander" | "volunteer";
  userId?: string;
  tasks?: CaseTask[];
  members?: CaseMember[];
  clues?: Clue[];
  task?: CaseTask;
  error?: string;
}

function canEditArea(context: MapCollaboration | undefined, area: CaseMapArea) {
  if (!context) return false;
  if (context.role === "commander")
    return (
      context.canWrite &&
      area.status === "approved" &&
      area.area_type !== "searched"
    );
  return Boolean(
    (context.canWrite || context.canResubmit) &&
    context.userId &&
    context.userId === area.created_by_user_id &&
    area.task_id === context.task?.id &&
    ["candidate", "pending_review", "rejected"].includes(area.status),
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "暂时无法提交，请重试。";
}

function useAreaAction(refresh: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const run = async (action: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      if (cause instanceof ApiClientError && cause.status === 409) refresh();
      setError(errorMessage(cause));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return { run, busy, error };
}

export function MapAreaDetails({
  area,
  context,
  onClose,
  onEdit,
  onAssign,
}: {
  area: CaseMapArea;
  context?: MapCollaboration;
  onClose: () => void;
  onEdit: () => void;
  onAssign: () => void;
}) {
  const geometry = getAreaGeometry(area);
  const linked =
    context?.tasks?.find((task) => task.id === area.task_id) ?? context?.task;
  const canManage = context?.role === "commander" && context.canWrite;
  const canReview =
    canManage && ["candidate", "pending_review"].includes(area.status);
  const canAssign =
    canManage &&
    area.area_type === "search" &&
    area.status === "approved" &&
    !area.task_id;
  return (
    <WorkspaceDrawer title={area.title} onClose={onClose} centered>
      <div className="map-area-panel">
        <div className="map-area-tags">
          <span>{areaLabels[area.area_type]}</span>
          <span>{shapeLabels[geometry.shape]}</span>
          <strong data-status={area.status}>
            {areaStatusLabels[area.status]}
          </strong>
        </div>
        {area.description && (
          <p className="map-area-description">{area.description}</p>
        )}
        <dl>
          <div>
            <dt>关联任务</dt>
            <dd>
              {area.task_id ? (linked?.title ?? "已关联任务") : "未关联任务"}
            </dd>
          </div>
          <div>
            <dt>更新时间</dt>
            <dd>
              {new Date(area.updated_at).toLocaleString("zh-CN", {
                hour12: false,
              })}
            </dd>
          </div>
          {area.review_reason && (
            <div>
              <dt>审核意见</dt>
              <dd>{area.review_reason}</dd>
            </div>
          )}
          {geometry.radius !== null && (
            <div>
              <dt>半径</dt>
              <dd>{formatDistance(geometry.radius)}</dd>
            </div>
          )}
        </dl>
        {geometry.path.length > 0 && (
          <details className="map-area-coordinate-list">
            <summary>坐标（{geometry.path.length}）</summary>
            <ol>
              {geometry.path.map((point, index) => (
                <li key={index}>
                  {point[0].toFixed(6)}，{point[1].toFixed(6)}
                </li>
              ))}
            </ol>
          </details>
        )}
        {canEditArea(context, area) && (
          <div className="map-area-actions">
            <button type="button" onClick={onEdit}>
              {area.status === "rejected" ? "修改并重新提交" : "编辑图形"}
            </button>
          </div>
        )}
        {canAssign && (
          <div className="map-area-actions">
            <button
              type="button"
              className="map-area-primary"
              onClick={onAssign}
            >
              从搜索区派发任务
            </button>
          </div>
        )}
        {canManage && (
          <AreaReview
            key={`${area.id}:${area.version}`}
            area={area}
            context={context}
            canReview={canReview}
            onArchive={onClose}
          />
        )}
      </div>
    </WorkspaceDrawer>
  );
}

function AreaReview({
  area,
  context,
  canReview,
  onArchive,
}: {
  area: CaseMapArea;
  context: MapCollaboration;
  canReview: boolean;
  onArchive: () => void;
}) {
  const [reason, setReason] = useState("");
  const [archiving, setArchiving] = useState(false);
  const { run, busy, error } = useAreaAction(context.refresh);
  const review = (action: "approve" | "return" | "archive") => {
    if (!reason.trim()) return;
    void run(async () => {
      context.onChanged(
        await reviewCaseMapArea(context.token, context.caseId, area.id, {
          expected_version: area.version,
          action,
          reason: reason.trim(),
        }),
      );
      if (action === "archive") onArchive();
    });
  };
  if (!canReview && !archiving)
    return (
      <div className="map-area-actions">
        <button type="button" onClick={() => setArchiving(true)}>
          归档图形
        </button>
      </div>
    );
  return (
    <section
      className="map-area-review"
      aria-label={archiving ? "归档图形" : "实搜范围审核"}
    >
      <label>
        {archiving ? "归档原因" : "审核意见"}
        <textarea
          required
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="map-area-actions">
        {archiving ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setArchiving(false);
                setReason("");
              }}
            >
              取消归档
            </button>
            <button
              type="button"
              className="map-area-primary"
              disabled={busy || !reason.trim()}
              onClick={() => review("archive")}
            >
              确认归档
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy || !reason.trim()}
              onClick={() => review("return")}
            >
              退回修改
            </button>
            <button
              type="button"
              className="map-area-primary"
              disabled={busy || !reason.trim()}
              onClick={() => review("approve")}
            >
              审核通过
            </button>
          </>
        )}
      </div>
    </section>
  );
}

export function MapAreaEditor({
  area,
  geometry,
  onEditGeometry,
  onSave,
  onClose,
  context,
}: {
  area?: CaseMapArea;
  geometry: MapGeometry;
  onEditGeometry: () => void;
  onSave: (area: CaseMapArea) => void;
  onClose: () => void;
  context: MapCollaboration;
}) {
  const volunteer = context.role === "volunteer";
  const areaType = volunteer ? "searched" : (area?.area_type ?? "search");
  const [coordinates, setCoordinates] = useState(
    geometry.path.map((point) => point.join(", ")).join("\n"),
  );
  const [invalid, setInvalid] = useState("");
  const { run, busy, error } = useAreaAction(context.refresh);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setInvalid("");
    const form = new FormData(event.currentTarget);
    const path: MapCoordinate[] = [];
    for (const line of coordinates
      .split("\n")
      .map((value) => value.trim())
      .filter(Boolean)) {
      const entries = line.split(/[,，]/).map((value) => value.trim());
      const point: MapCoordinate = [Number(entries[0]), Number(entries[1])];
      if (
        entries.length !== 2 ||
        entries.some((entry) => !entry) ||
        !coordinateIsValid(point)
      ) {
        setInvalid("请逐行填写有效的经度和纬度，中间以逗号分隔。");
        return;
      }
      path.push(point);
    }
    const radius =
      geometry.shape === "circle" ? Number(form.get("radius")) : null;
    if (!geometryIsValid({ shape: geometry.shape, path, radius })) {
      setInvalid("请检查图形的坐标数量、重合顶点和圆的半径。");
      return;
    }
    const title = String(form.get("title") ?? "").trim();
    if (!title) {
      setInvalid("请填写名称。");
      return;
    }
    const payload: MapAreaPayload = {
      title,
      area_type: volunteer
        ? "searched"
        : (form.get("areaType") as MapAreaPayload["area_type"]),
      shape: geometry.shape,
      radius_meters: radius,
      vertices: path.map(([longitude, latitude]) => ({ longitude, latitude })),
      description: String(form.get("description") ?? "").trim() || null,
      task_id: volunteer
        ? (context.task?.id ?? null)
        : String(form.get("task") ?? "") || null,
      clue_id: area?.clue_id ?? null,
      starts_at: area?.starts_at ?? null,
      ends_at: area?.ends_at ?? null,
    };
    void run(async () =>
      onSave(
        area
          ? await updateCaseMapArea(context.token, context.caseId, area.id, {
              ...payload,
              expected_version: area.version,
            })
          : await createCaseMapArea(context.token, context.caseId, payload),
      ),
    );
  };
  const existingTask = area?.task_id ?? "";
  return (
    <WorkspaceDrawer
      centered
      title={
        volunteer ? "汇报实际搜索范围" : area ? "编辑地图图形" : "保存地图图形"
      }
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <div className="map-area-actions">
          <button type="button" disabled={busy} onClick={onEditGeometry}>
            返回绘制
          </button>
          <button
            type="submit"
            form="workspace-map-area-form"
            className="map-area-primary"
            disabled={busy}
          >
            {busy ? "提交中…" : volunteer ? "提交指挥审核" : "保存图形"}
          </button>
        </div>
      }
    >
      <form
        id="workspace-map-area-form"
        className="map-area-panel map-area-form"
        onSubmit={submit}
      >
        <label>
          名称
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={
              area?.title ??
              (volunteer ? `${context.task?.title ?? "任务"}实搜范围` : "")
            }
          />
        </label>
        {volunteer ? (
          <p>关联任务 · {context.task?.title}</p>
        ) : (
          <>
            <label>
              图层
              <select name="areaType" defaultValue={areaType}>
                {Object.entries(areaLabels)
                  .filter(
                    ([value]) => value !== "searched" || value === areaType,
                  )
                  .map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              关联已有任务
              <select name="task" defaultValue={existingTask}>
                <option value="">暂不关联</option>
                {existingTask &&
                  !context.tasks?.some((task) => task.id === existingTask) && (
                    <option value={existingTask}>保留当前关联</option>
                  )}
                {context.tasks?.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label>
          {volunteer ? "实搜情况" : "说明"}
          <textarea
            name="description"
            maxLength={4000}
            defaultValue={area?.description ?? ""}
          />
        </label>
        <label>
          {shapeLabels[geometry.shape]}坐标
          <textarea
            required
            value={coordinates}
            onChange={(event) => setCoordinates(event.target.value)}
            rows={Math.min(7, Math.max(2, geometry.path.length))}
            placeholder="经度, 纬度"
            aria-describedby="workspace-map-coordinates-help"
          />
        </label>
        <small id="workspace-map-coordinates-help">
          高德 GCJ-02 坐标。每行填写一个经度、纬度，最多 200 个顶点。
        </small>
        {geometry.shape === "circle" && (
          <label>
            半径（米）
            <input
              name="radius"
              required
              type="number"
              min="0.01"
              step="any"
              defaultValue={geometry.radius ?? ""}
            />
          </label>
        )}
        {(invalid || error) && <p role="alert">{invalid || error}</p>}
      </form>
    </WorkspaceDrawer>
  );
}

export function MapAreaAssignment({
  area,
  context,
  onClose,
  onAssigned,
}: {
  area: CaseMapArea;
  context: MapCollaboration;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const { run, busy, error } = useAreaAction(context.refresh);
  const clues =
    context.clues?.filter((clue) => clue.status === "confirmed") ?? [];
  const volunteers =
    context.members?.filter((member) => member.case_role === "volunteer") ?? [];
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const deadline = new Date(value("due_at"));
    if (!Number.isFinite(deadline.getTime())) return;
    const payload: CreateTaskPayload = {
      map_area_id: area.id,
      map_area_expected_version: area.version,
      source_clue_id: value("source_clue_id"),
      volunteer_user_id: value("volunteer_user_id"),
      title: value("title"),
      objective: value("objective"),
      area_text: area.title,
      latitude: null,
      longitude: null,
      due_at: deadline.toISOString(),
      background: value("background"),
      risk_level: value("risk_level") as CreateTaskPayload["risk_level"],
      risk_notes: value("risk_notes"),
      safety_briefing: value("safety_briefing"),
      expected_feedback: value("expected_feedback"),
    };
    void run(async () => {
      await createCaseTask(context.token, context.caseId, payload);
      onAssigned();
    });
  };
  return (
    <WorkspaceDrawer
      centered
      title="派发搜索任务"
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <div className="map-area-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            返回区域详情
          </button>
          <button
            className="map-area-primary"
            type="submit"
            form="workspace-map-assign-form"
            disabled={busy || !clues.length || !volunteers.length}
          >
            {busy ? "派发中…" : "确认派发"}
          </button>
        </div>
      }
    >
      <form
        id="workspace-map-assign-form"
        className="map-area-panel map-area-form"
        onSubmit={submit}
      >
        <p>搜索区 · {area.title}</p>
        <label>
          关联的已确认线索
          <select name="source_clue_id" required defaultValue="">
            <option value="">
              {clues.length ? "选择已确认线索" : "暂无已确认线索"}
            </option>
            {clues.map((clue) => (
              <option key={clue.id} value={clue.id}>
                {clue.content.slice(0, 80)}
              </option>
            ))}
          </select>
        </label>
        <label>
          接收任务的志愿者
          <select name="volunteer_user_id" required defaultValue="">
            <option value="">
              {volunteers.length ? "选择志愿者" : "暂无可分派志愿者"}
            </option>
            {volunteers.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.display_name}
              </option>
            ))}
          </select>
        </label>
        <label>
          任务标题
          <input
            name="title"
            required
            maxLength={200}
            defaultValue={area.title}
          />
        </label>
        <label>
          任务目标
          <textarea name="objective" required maxLength={4000} />
        </label>
        <label>
          截止时间
          <input name="due_at" required type="datetime-local" />
        </label>
        <label>
          背景说明
          <textarea
            name="background"
            required
            maxLength={10000}
            defaultValue={area.description ?? ""}
          />
        </label>
        <label>
          风险等级
          <select name="risk_level" defaultValue="low">
            <option value="low">低风险</option>
            <option value="medium">中风险</option>
            <option value="high">高风险</option>
          </select>
        </label>
        <label>
          风险说明
          <textarea name="risk_notes" required maxLength={4000} />
        </label>
        <label>
          安全简报
          <textarea name="safety_briefing" required maxLength={4000} />
        </label>
        <label>
          预期反馈
          <textarea name="expected_feedback" required maxLength={4000} />
        </label>
        {error && <p role="alert">{error}</p>}
      </form>
    </WorkspaceDrawer>
  );
}
