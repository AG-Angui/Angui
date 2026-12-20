import { useCallback, useMemo, useState } from "react";
import {
  Circle,
  Layers,
  List,
  MapPin,
  MapPinned,
  Pencil,
  Pentagon,
  RefreshCw,
  Route,
  Ruler,
  Undo2,
} from "lucide-react";
import type { CaseMapArea, CaseMapItem, MapAreaShape } from "../api/cases";
import { MapPointDetails } from "./MapPointDetails";
import {
  MapAreaAssignment,
  MapAreaDetails,
  MapAreaEditor,
  type MapCollaboration,
} from "./MapAreaPanel";
import { WorkspaceMapCanvas } from "./WorkspaceMapCanvas";
import {
  areaColors,
  areaLabels,
  areaStatusLabels,
  coordinateIsValid,
  distanceMeters,
  formatArea,
  formatDistance,
  geometryIsValid,
  getAreaGeometry,
  objectLabels,
  reviewLabels,
  shapeLabels,
  type MapCoordinate,
  type MapGeometry,
} from "./mapAreaGeometry";
import "./WorkspaceMap.css";

interface Props {
  items: CaseMapItem[];
  areas?: CaseMapArea[];
  selectedId: string | null;
  onSelect: (item: CaseMapItem) => void;
  label?: string;
  viewportKey: string;
  collaboration?: MapCollaboration;
}
interface Draft {
  geometry: MapGeometry;
  history: MapGeometry[];
  area?: CaseMapArea;
}
type Measurement = MapGeometry & { shape: "polyline" | "polygon" };

const emptyAreas: CaseMapArea[] = [];
const tools = {
  point: MapPin,
  polyline: Route,
  polygon: Pentagon,
  circle: Circle,
};
const instructions: Record<MapAreaShape, string> = {
  point: "点击地图选点，拖动标记调整位置。",
  polyline: "依次点击地图添加折线节点，拖动节点微调。",
  polygon: "沿边界依次添加至少 3 个顶点，拖动顶点微调。",
  circle: "点击圆心，再点击圆周设置半径。",
};

export function WorkspaceMap({
  items,
  areas = emptyAreas,
  selectedId,
  onSelect,
  label = "案件地图",
  viewportKey,
  collaboration,
}: Props) {
  const [listView, setListView] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [filterState, setFilter] = useState({
    value: "all",
    selection: selectedId,
  });
  const [hiddenAreas, setHiddenAreas] = useState<CaseMapArea["area_type"][]>(
    [],
  );
  const [satellite, setSatellite] = useState(false);
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [showAreaDetails, setShowAreaDetails] = useState(false);
  const [assignArea, setAssignArea] = useState<CaseMapArea | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editor, setEditor] = useState(false);
  const [measure, setMeasure] = useState<Measurement | null>(null);
  const measuring = measure !== null;
  const [notice, setNotice] = useState("");
  const configured = Boolean(import.meta.env.VITE_AMAP_JS_API_KEY?.trim());
  const realMap = configured && !listView && !mapFailed;
  const hasMap = realMap && ready;
  const canWrite = Boolean(collaboration?.canWrite);
  const isVolunteer = collaboration?.role === "volunteer";
  const filter =
    filterState.selection === selectedId ? filterState.value : "all";
  const filtered = useMemo(
    () =>
      items.filter((item) => filter === "all" || item.object_type === filter),
    [filter, items],
  );
  const visibleAreas = useMemo(
    () => areas.filter((area) => !hiddenAreas.includes(area.area_type)),
    [areas, hiddenAreas],
  );
  const overlays = useMemo(
    () =>
      visibleAreas.filter(
        (area) => area.status !== "rejected" && area.id !== draft?.area?.id,
      ),
    [visibleAreas, draft?.area?.id],
  );
  const selectedArea = areas.find((area) => area.id === selectedAreaId);
  const selected = items.find((item) => item.id === selectedId);
  const selectedRecords = !selected
    ? []
    : selected.location_id
      ? items.filter((item) => item.location_id === selected.location_id)
      : [selected];
  const mapError = useCallback(() => setMapFailed(true), []);
  const selectArea = useCallback((area: CaseMapArea) => {
    setSelectedAreaId(area.id);
    setShowAreaDetails(true);
  }, []);

  const onMapClick = useCallback(
    (point: MapCoordinate) => {
      if (measuring) {
        setMeasure((current) =>
          current && current.path.length < 200
            ? { ...current, path: [...current.path, point] }
            : current,
        );
        return;
      }
      setDraft((current) => {
        if (!current) return current;
        const { geometry } = current;
        const { shape, path } = geometry;
        let updated: MapGeometry;
        if (shape === "point") updated = { ...geometry, path: [point] };
        else if (shape === "circle" && path.length)
          updated = {
            ...geometry,
            radius: distanceMeters(path[0], point) || null,
          };
        else {
          if (
            path.length >= 200 ||
            path.some(
              ([longitude, latitude]) =>
                longitude === point[0] && latitude === point[1],
            )
          )
            return current;
          updated = { ...geometry, path: [...path, point] };
        }
        return {
          ...current,
          history: [...current.history, geometry],
          geometry: updated,
        };
      });
    },
    [measuring],
  );

  const onMoveVertex = useCallback((index: number, point: MapCoordinate) => {
    if (!coordinateIsValid(point)) return;
    setDraft((current) => {
      if (!current) return current;
      const path = current.geometry.path.map((previous, position) =>
        position === index ? point : previous,
      );
      return {
        ...current,
        history: [...current.history, current.geometry],
        geometry: { ...current.geometry, path },
      };
    });
  }, []);
  const start = (shape: MapAreaShape, area?: CaseMapArea) => {
    setNotice("");
    setShowAreaDetails(false);
    setMeasure(null);
    setDraft({
      area,
      history: [],
      geometry: area
        ? getAreaGeometry(area)
        : { shape, path: [], radius: null },
    });
    setEditor(!hasMap);
  };
  const stop = () => {
    setEditor(false);
    setDraft(null);
  };
  const undo = () => {
    if (measure) setMeasure({ ...measure, path: measure.path.slice(0, -1) });
    else
      setDraft((current) =>
        current?.history.length
          ? {
              ...current,
              geometry: current.history.at(-1)!,
              history: current.history.slice(0, -1),
            }
          : current,
      );
  };
  const measuredDistance =
    measure?.path.reduce(
      (sum, point, index) =>
        index ? sum + distanceMeters(measure.path[index - 1], point) : sum,
      0,
    ) ?? 0;
  const onSaved = (area: CaseMapArea) => {
    collaboration?.onChanged(area);
    stop();
    setSelectedAreaId(area.id);
    setNotice(isVolunteer ? "实搜范围已提交指挥审核。" : "图形已保存。");
    setShowAreaDetails(true);
  };
  const shapes: MapAreaShape[] = isVolunteer
    ? ["polygon", "circle"]
    : ["point", "polyline", "polygon", "circle"];
  const geometry = draft?.geometry;
  return (
    <div className="workspace-map" aria-label={label}>
      <div className="workspace-map-toolbar">
        <details className="workspace-map-layer-menu">
          <summary>
            <Layers size={16} aria-hidden="true" />
            图层
          </summary>
          <div className="workspace-map-layer-options">
            <label>
              地图对象
              <select
                aria-label="地图对象筛选"
                value={filter}
                onChange={(event) =>
                  setFilter({
                    value: event.target.value,
                    selection: selectedId,
                  })
                }
              >
                <option value="all">全部对象</option>
                {Object.entries(objectLabels).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {hasMap && (
              <label>
                底图
                <select
                  aria-label="底图图层"
                  value={satellite ? "satellite" : "standard"}
                  onChange={(event) =>
                    setSatellite(event.target.value === "satellite")
                  }
                >
                  <option value="standard">标准</option>
                  <option value="satellite">卫星</option>
                </select>
              </label>
            )}
            {Object.entries(areaLabels).map(([value, name]) => {
              const type = value as CaseMapArea["area_type"];
              return (
                <label key={type}>
                  <input
                    type="checkbox"
                    checked={!hiddenAreas.includes(type)}
                    onChange={(event) =>
                      setHiddenAreas(
                        event.target.checked
                          ? hiddenAreas.filter((item) => item !== type)
                          : [...hiddenAreas, type],
                      )
                    }
                  />
                  <i
                    style={{ background: areaColors[type] }}
                    aria-hidden="true"
                  />
                  {name}
                </label>
              );
            })}
          </div>
        </details>
        <button
          type="button"
          aria-pressed={!realMap}
          disabled={!configured}
          onClick={() => {
            if (mapFailed) setMapFailed(false);
            else setListView(!listView);
            setMeasure(null);
          }}
        >
          <List size={16} aria-hidden="true" />
          {realMap || !configured ? "位置列表" : "地图视图"}
        </button>
        {collaboration && (
          <button
            type="button"
            onClick={collaboration.refresh}
            aria-label="刷新地图数据"
          >
            <RefreshCw size={16} aria-hidden="true" />
            刷新
          </button>
        )}
        {hasMap && (
          <button
            type="button"
            aria-pressed={measure !== null}
            disabled={Boolean(draft)}
            onClick={() =>
              setMeasure(
                measure ? null : { shape: "polyline", path: [], radius: null },
              )
            }
          >
            <Ruler size={16} aria-hidden="true" />
            测量
          </button>
        )}
        {canWrite &&
          (isVolunteer ? (
            <button
              className="workspace-map-draw-primary"
              type="button"
              aria-pressed={Boolean(draft)}
              disabled={Boolean(draft)}
              onClick={() => start("polygon")}
            >
              <Pencil size={16} aria-hidden="true" />
              汇报实搜范围
            </button>
          ) : (
            <div
              className="workspace-map-shape-tools"
              role="group"
              aria-label="绘制标记"
            >
              {shapes.map((shape) => {
                const Icon = tools[shape];
                return (
                  <button
                    type="button"
                    key={shape}
                    disabled={Boolean(draft)}
                    aria-pressed={geometry?.shape === shape}
                    aria-label={`绘制${shapeLabels[shape]}`}
                    onClick={() => start(shape)}
                  >
                    <Icon size={16} aria-hidden="true" />
                    {shapeLabels[shape]}
                  </button>
                );
              })}
            </div>
          ))}
      </div>
      <div className="workspace-map-stage">
        {realMap ? (
          <WorkspaceMapCanvas
            key={viewportKey}
            viewportKey={viewportKey}
            items={filtered}
            areas={overlays}
            selectedId={selectedId}
            selectedAreaId={selectedAreaId}
            satellite={satellite}
            draft={geometry ?? null}
            measure={measure}
            onSelect={onSelect}
            onSelectArea={selectArea}
            onMapClick={onMapClick}
            onMoveVertex={onMoveVertex}
            onReady={setReady}
            onError={mapError}
          />
        ) : (
          <div className="workspace-map-fallback">
            <p className="workspace-map-message" role="status">
              <MapPinned size={20} aria-hidden="true" />
              {!configured
                ? "地图服务未配置，以下为授权位置列表。"
                : mapFailed
                  ? "地图服务暂不可用，以下为授权位置列表。"
                  : "授权位置列表"}
            </p>
            <LocationList
              items={filtered}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          </div>
        )}
        {hasMap &&
          !draft &&
          !measure &&
          !filtered.some(
            (item) => item.longitude != null && item.latitude != null,
          ) &&
          !overlays.some((area) => area.vertices.length > 0) && (
            <p className="workspace-map-loading">
              暂无可显示的授权坐标。位置列表包含已有文字地点。
            </p>
          )}
        {geometry && !editor && (
          <div className="workspace-map-tool-card" aria-label="正在绘制">
            <div>
              <strong>{shapeLabels[geometry.shape]}</strong>
              {geometry.radius !== null ? (
                <span>半径 {formatDistance(geometry.radius)}</span>
              ) : (
                <span>{geometry.path.length} 个点</span>
              )}
            </div>
            {hasMap && <p>{instructions[geometry.shape]}</p>}
            {isVolunteer && shapes.length > 1 && !geometry.path.length && (
              <label>
                范围形状
                <select
                  value={geometry.shape}
                  onChange={(event) =>
                    start(event.target.value as MapAreaShape)
                  }
                >
                  {shapes.map((shape) => (
                    <option key={shape} value={shape}>
                      {shapeLabels[shape]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="workspace-map-tool-actions">
              <button type="button" onClick={stop}>
                取消
              </button>
              <button
                type="button"
                disabled={!draft?.history.length}
                onClick={undo}
              >
                <Undo2 size={15} aria-hidden="true" />
                撤销
              </button>
              <button
                type="button"
                className="workspace-map-draw-primary"
                onClick={() => setEditor(true)}
              >
                {geometryIsValid(geometry) ? "填写并保存" : "输入坐标"}
              </button>
            </div>
          </div>
        )}
        {measure && (
          <div className="workspace-map-tool-card" aria-label="测量工具">
            <div>
              <select
                aria-label="测量方式"
                value={measure.shape}
                onChange={(event) =>
                  setMeasure({
                    ...measure,
                    shape:
                      event.target.value === "polygon" ? "polygon" : "polyline",
                  })
                }
              >
                <option value="polyline">直线距离</option>
                <option value="polygon">范围面积</option>
              </select>
              <output aria-live="polite">
                {measure.shape === "polygon"
                  ? formatArea(measure.path)
                  : formatDistance(measuredDistance)}
              </output>
            </div>
            <p>
              {measure.shape === "polygon"
                ? "沿边界依次点击至少 3 个顶点。"
                : "依次点击地图测量分段直线距离。"}
            </p>
            <div className="workspace-map-tool-actions">
              <button
                type="button"
                disabled={!measure.path.length}
                onClick={undo}
              >
                <Undo2 size={15} aria-hidden="true" />
                撤销
              </button>
              <button type="button" onClick={() => setMeasure(null)}>
                关闭测量
              </button>
            </div>
          </div>
        )}
      </div>
      {collaboration?.error && (
        <p className="workspace-map-notice" role="alert">
          地图数据：{collaboration.error}
        </p>
      )}
      {notice && (
        <p className="workspace-map-notice" role="status">
          {notice}
        </p>
      )}
      {selectedRecords.length > 0 && (
        <details className="workspace-map-location-details">
          <summary>
            选中点位 ·{" "}
            {selected?.display_name || selected?.location_text || "未命名地点"}
          </summary>
          <div aria-label="选中点位详情">
            {selectedRecords.map((item) => (
              <details key={item.id} open={item.id === selectedId}>
                <summary>
                  {objectLabels[item.object_type]} ·{" "}
                  {item.display_name || item.location_text || "未命名地点"}
                </summary>
                <MapPointDetails item={item} />
              </details>
            ))}
          </div>
        </details>
      )}
      <div className="workspace-map-footer">
        <div className="workspace-map-legend" aria-label="地图图例">
          <span>○ 线索／地点</span>
          <span>□ 任务</span>
          <span>◇ 最后出现</span>
          {overlays.some((area) => area.status !== "approved") && (
            <span>虚线 · 待审核</span>
          )}
        </div>
        <details className="workspace-map-area-list">
          <summary>区域列表（{visibleAreas.length}）</summary>
          <div>
            {visibleAreas.length === 0 ? (
              <p>当前图层暂无区域。</p>
            ) : (
              visibleAreas.map((area) => (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => selectArea(area)}
                >
                  <i
                    style={{ background: areaColors[area.area_type] }}
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{area.title}</strong>
                    <small>
                      {areaLabels[area.area_type]} ·{" "}
                      {shapeLabels[area.shape ?? "polygon"]}
                    </small>
                  </span>
                  <span data-status={area.status}>
                    {areaStatusLabels[area.status]}
                  </span>
                </button>
              ))
            )}
          </div>
        </details>
      </div>
      {showAreaDetails && selectedArea && !assignArea && (
        <MapAreaDetails
          area={selectedArea}
          context={collaboration}
          onClose={() => setShowAreaDetails(false)}
          onEdit={() => start(selectedArea.shape ?? "polygon", selectedArea)}
          onAssign={() => setAssignArea(selectedArea)}
        />
      )}
      {collaboration && assignArea && (
        <MapAreaAssignment
          area={assignArea}
          context={collaboration}
          onClose={() => setAssignArea(null)}
          onAssigned={() => {
            collaboration.onChanged();
            setAssignArea(null);
            setShowAreaDetails(false);
            setNotice("搜索任务已派发，区域已关联。");
          }}
        />
      )}
      {collaboration && draft && editor && (
        <MapAreaEditor
          geometry={draft.geometry}
          area={draft.area}
          context={collaboration}
          onClose={stop}
          onEditGeometry={() => setEditor(false)}
          onSave={onSaved}
        />
      )}
    </div>
  );
}

function LocationList({
  items,
  selectedId,
  onSelect,
}: Pick<Props, "items" | "selectedId" | "onSelect">) {
  return (
    <div className="workspace-location-list">
      {items.length === 0 ? (
        <p>暂无可显示的位置记录。</p>
      ) : (
        items.map((item) => (
          <button
            key={`${item.object_type}:${item.id}`}
            type="button"
            aria-pressed={selectedId === item.id}
            onClick={() => onSelect(item)}
          >
            <span>
              {objectLabels[item.object_type]} ·{" "}
              {reviewLabels[item.review_status] ?? item.review_status}
            </span>
            <strong>
              {item.display_name || objectLabels[item.object_type]}
            </strong>
            <span>{item.location_text || "文字地点未提供"}</span>
            <small>
              {item.longitude == null || item.latitude == null
                ? "仅文字地点"
                : `已授权坐标：${item.longitude}，${item.latitude}`}
            </small>
          </button>
        ))
      )}
    </div>
  );
}
