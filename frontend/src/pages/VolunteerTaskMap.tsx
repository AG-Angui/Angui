import { useCallback, useEffect, useState } from "react";
import { Button } from "@heroui/react";
import { Compass, MapPin } from "lucide-react";
import {
  getTaskNavigation,
  getTaskSafetyBriefing,
  type CaseStatus,
  type CaseTask,
  type CaseMapItem,
  type TaskNavigation,
  type TaskSafetyBriefing,
} from "../api/cases";
import { getTaskLocationText } from "../caseLocations";
import { WorkspaceMap } from "../components/WorkspaceMap";
import { StatusTag, statusTone } from "../components/StatusTag";
import { useCaseMapView } from "../hooks/useCaseMapView";
import { useAuth } from "../auth/useAuth";
import { actionLabel, statusLabels } from "./volunteerTaskPresentation";

export function VolunteerMapView({
  task,
  token,
  busy,
  onPrimary,
  onDetail,
  refreshKey,
  caseStatus,
}: {
  task: CaseTask;
  token: string;
  busy: boolean;
  onPrimary: () => void;
  onDetail: () => void;
  refreshKey?: number;
  caseStatus?: CaseStatus;
}) {
  const { user } = useAuth();
  const {
    view: mapView,
    refresh,
    publish,
    accessDenied: mapDenied,
    error: mapError,
  } = useCaseMapView(
    task.case_id,
    token,
    `${task.updated_at}:${refreshKey ?? 0}`,
  );
  const [selected, setSelected] = useState<string | null>(task.id);
  const [navigation, setNavigation] = useState<TaskNavigation | null>(null);
  const [safety, setSafety] = useState<TaskSafetyBriefing | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      getTaskNavigation(token, task.id),
      getTaskSafetyBriefing(token, task.id),
    ]).then(([route, briefing]) => {
      if (!active) return;
      setNavigation(route.status === "fulfilled" ? route.value : null);
      setSafety(briefing.status === "fulfilled" ? briefing.value : null);
      setError(
        route.status === "rejected" || briefing.status === "rejected"
          ? "导航或安全信息未能加载，可重试或使用文字任务。"
          : "",
      );
    });
    return () => {
      active = false;
    };
  }, [task.id, task.updated_at, token, revision, refreshKey]);
  const onSelect = useCallback((item: CaseMapItem) => setSelected(item.id), []);
  const taskPoint: CaseMapItem = {
    id: task.id,
    object_type: "task",
    display_name: task.title,
    longitude: task.location?.longitude ?? task.longitude,
    latitude: task.location?.latitude ?? task.latitude,
    location_text: getTaskLocationText(task),
    location_precision: task.location?.location_precision ?? "unknown",
    source: "任务资料",
    occurred_at: null,
    reported_at: task.created_at,
    review_status: task.status,
    related_task_id: task.id,
    updated_at: task.updated_at,
  };
  const items = mapView.items.filter(
    (item) => item.object_type !== "task" || item.id === task.id,
  );
  if (!items.some((item) => item.id === task.id)) items.unshift(taskPoint);
  const areas = mapView.areas.filter(
    (area) =>
      area.task_id === task.id ||
      (!area.task_id &&
        area.status === "approved" &&
        ["risk", "rally"].includes(area.area_type)),
  );
  const caseActive =
    !mapDenied && (caseStatus === undefined || caseStatus === "active");
  return (
    <section className="volunteer-map-view">
      <div className="volunteer-map-main">
        <WorkspaceMap
          viewportKey={`volunteer:${task.case_id}:${task.id}`}
          items={items}
          areas={areas}
          selectedId={selected}
          onSelect={onSelect}
          label="本人任务地图"
          collaboration={{
            caseId: task.case_id,
            token,
            role: "volunteer",
            userId: user?.id,
            task,
            canWrite:
              caseActive &&
              ["accepted", "active", "blocked"].includes(task.status),
            canResubmit: caseActive && task.status === "completed",
            onChanged: publish,
            refresh,
            error: mapError?.message,
          }}
        />
      </div>
      <div className="volunteer-map-summary">
        <div>
          <h2>{task.title}</h2>
          <StatusTag
            tone={statusTone(task.status)}
            label={statusLabels[task.status]}
          />
        </div>
        <p>
          <MapPin size={16} aria-hidden="true" />
          {getTaskLocationText(task)}
        </p>
        <p className="volunteer-map-safety">
          {safety?.notices[0] ?? task.safety_briefing}
        </p>
        {navigation && <p>{navigation.route_summary}</p>}
        {error && (
          <p role="alert">
            {error}
            <button
              type="button"
              onClick={() => setRevision((value) => value + 1)}
            >
              重试
            </button>
          </p>
        )}
        {task.status === "active" ? (
          navigation?.navigation_url &&
          /^https:\/\//.test(navigation.navigation_url) ? (
            <a
              className="volunteer-primary-link"
              href={navigation.navigation_url}
              target="_blank"
              rel="noreferrer"
            >
              <Compass size={18} aria-hidden="true" />
              开始导航
            </a>
          ) : (
            <p className="volunteer-navigation-unavailable">
              当前未提供可用导航路线，请按文字任务与指挥要求执行；不绘制推测路线。
            </p>
          )
        ) : (
          <Button variant="primary" isDisabled={busy} onPress={onPrimary}>
            {actionLabel(task.status)}
          </Button>
        )}
        <button type="button" onClick={onDetail}>
          展开完整任务信息
        </button>
      </div>
    </section>
  );
}
