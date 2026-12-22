import { useEffect, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import type { CaseMapArea, CaseMapItem } from "../api/cases";
import { useAMap } from "../hooks/useAMap";
import { useMapViewport } from "../hooks/useMapViewport";
import type { AMap as MapTypes } from "../types/amap";
import {
  areaColors,
  areaStatusLabels,
  coordinateIsValid,
  createGeometryOverlay,
  getAreaGeometry,
  objectLabels,
  reviewLabels,
  type MapCoordinate,
  type MapGeometry,
} from "./mapAreaGeometry";

interface Props {
  items: CaseMapItem[];
  areas: CaseMapArea[];
  selectedId: string | null;
  selectedAreaId: string | null;
  viewportKey: string;
  satellite: boolean;
  draft: MapGeometry | null;
  measure: MapGeometry | null;
  onSelect: (item: CaseMapItem) => void;
  onSelectArea: (area: CaseMapArea) => void;
  onMapClick: (point: MapCoordinate) => void;
  onMoveVertex: (index: number, point: MapCoordinate) => void;
  onReady: (ready: boolean) => void;
  onError: () => void;
}

export function WorkspaceMapCanvas({
  items,
  areas,
  selectedId,
  selectedAreaId,
  viewportKey,
  satellite,
  draft,
  measure,
  onSelect,
  onSelectArea,
  onMapClick,
  onMoveVertex,
  onReady,
  onError,
}: Props) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const { map, AMap, loading, error } = useAMap({
    container: element,
    viewMode: "2D",
    waitForTiles: true,
  });
  const fitInitially = useMapViewport(map, viewportKey);
  const overlays = useRef<MapTypes.Overlay[]>([]);
  const markers = useRef(new Map<string, MapTypes.Marker>());
  const areaIndex = useRef(new Map<string, MapTypes.Overlay>());
  const previousSelectedId = useRef(selectedId);
  const markerButtons = useRef(new Map<string, HTMLButtonElement>());
  const active = draft !== null || measure !== null;

  useEffect(() => {
    onReady(Boolean(map && !error));
    return () => onReady(false);
  }, [map, error, onReady]);

  useEffect(() => {
    if (error) onError();
  }, [error, onError]);

  useEffect(() => {
    if (!map || !AMap || !satellite) return;
    const imagery = new AMap.TileLayer.Satellite();
    const roadNames = new AMap.TileLayer.RoadNet();
    map.addLayer(imagery);
    map.addLayer(roadNames);
    return () => {
      map.removeLayer(roadNames);
      map.removeLayer(imagery);
    };
  }, [AMap, map, satellite]);

  useEffect(() => {
    if (!map || !AMap) return;
    const live: MapTypes.Overlay[] = [];
    const byObject = markers.current;
    const byLocation = new Map<string, MapTypes.Marker>();
    const buttons = markerButtons.current;
    byObject.clear();
    buttons.clear();
    for (const item of items) {
      if (
        item.longitude == null ||
        item.latitude == null ||
        !coordinateIsValid([item.longitude, item.latitude])
      )
        continue;
      const existing = item.location_id
        ? byLocation.get(item.location_id)
        : undefined;
      if (existing) {
        byObject.set(item.id, existing);
        continue;
      }
      const content = document.createElement("button");
      content.type = "button";
      content.className = `workspace-map-marker marker-${item.object_type}`;
      content.textContent = `${item.object_type === "task" ? "□" : item.object_type === "last_seen" ? "◇" : "○"} ${objectLabels[item.object_type]} · ${reviewLabels[item.review_status] ?? item.review_status}`;
      content.setAttribute(
        "aria-label",
        `${objectLabels[item.object_type]}：${item.display_name ?? item.location_text ?? "未命名"}`,
      );
      content.tabIndex = active ? -1 : 0;
      const marker = new AMap.Marker({
        position: [item.longitude, item.latitude],
        content,
        title: item.display_name ?? objectLabels[item.object_type],
        bubble: active,
      });
      if (!active) {
        marker.on("click", () => onSelect(item));
        content.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect(item);
          }
        });
      }
      buttons.set(item.id, content);
      marker.setMap(map);
      byObject.set(item.id, marker);
      if (item.location_id) byLocation.set(item.location_id, marker);
      live.push(marker);
    }
    return () => {
      live.forEach((overlay) => overlay.setMap(null));
      byObject.clear();
      buttons.clear();
    };
  }, [map, AMap, items, onSelect, active]);

  useEffect(() => {
    markerButtons.current.forEach((button, id) => {
      const selected =
        selectedId !== null &&
        markers.current.get(id) === markers.current.get(selectedId);
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }, [map, AMap, selectedId, items, onSelect, active]);

  useEffect(() => {
    if (!map || !AMap) return;
    const live: MapTypes.Overlay[] = [];
    const index = areaIndex.current;
    for (const area of areas) {
      const onActivate = active ? undefined : () => onSelectArea(area);
      const overlay = createGeometryOverlay(AMap, getAreaGeometry(area), {
        color: areaColors[area.area_type],
        label: `${area.title} · ${areaStatusLabels[area.status]}`,
        selected: area.id === selectedAreaId,
        approved: area.status === "approved",
        bubble: active,
        onSelect: onActivate,
      });
      if (!overlay) continue;
      if (onActivate) overlay.on("click", onActivate);
      overlay.setMap(map);
      live.push(overlay);
      index.set(area.id, overlay);
    }
    overlays.current = live;
    return () => {
      live.forEach((overlay) => overlay.setMap(null));
      overlays.current = [];
      index.clear();
    };
  }, [map, AMap, areas, onSelectArea, selectedAreaId, active]);

  useEffect(() => {
    fitInitially([...new Set(markers.current.values()), ...overlays.current]);
  }, [
    map,
    AMap,
    fitInitially,
    items,
    areas,
    selectedAreaId,
    onSelectArea,
    onSelect,
    active,
  ]);

  useEffect(() => {
    if (!map || selectedId === previousSelectedId.current) return;
    previousSelectedId.current = selectedId;
    if (!selectedId) return;
    const selectedOverlays = areas
      .filter(
        (area) => area.task_id === selectedId && area.area_type === "search",
      )
      .flatMap((area) => areaIndex.current.get(area.id) ?? []);
    if (selectedOverlays.length) map.setFitView(selectedOverlays);
    else {
      const marker = markers.current.get(selectedId);
      if (marker) map.setCenter(marker.getPosition());
    }
  }, [map, selectedId, areas]);

  useEffect(() => {
    if (!map || !active) return;
    const click = ({ lnglat }: MapTypes.MapMouseEvent) => {
      const point: MapCoordinate = [lnglat.lng, lnglat.lat];
      if (coordinateIsValid(point)) onMapClick(point);
    };
    map.on("click", click);
    return () => map.off("click", click);
  }, [map, active, onMapClick]);

  useEffect(() => {
    const geometry = draft ?? measure;
    if (!map || !AMap || !geometry) return;
    const displayGeometry =
      geometry.shape === "polygon" && geometry.path.length < 3
        ? { ...geometry, shape: "polyline" as const }
        : geometry;
    const outline = createGeometryOverlay(AMap, displayGeometry, {
      color: measure ? "#9a5317" : "#006e65",
      selected: true,
      bubble: true,
    });
    outline?.setMap(map);
    const vertices = geometry.path.map((point, index) => {
      const content = document.createElement("span");
      content.className = "workspace-map-vertex";
      content.textContent = String(index + 1);
      const marker = new AMap.Marker({
        position: point,
        content,
        anchor: "center",
        draggable: Boolean(draft),
        bubble: false,
      });
      if (draft)
        marker.on("dragend", () => {
          const next = marker.getPosition();
          onMoveVertex(index, [next.lng, next.lat]);
        });
      marker.setMap(map);
      return marker;
    });
    return () => {
      outline?.setMap(null);
      vertices.forEach((vertex) => vertex.setMap(null));
    };
  }, [AMap, map, draft, measure, onMoveVertex]);

  const reset = () => {
    const visible = [...new Set(markers.current.values()), ...overlays.current];
    if (visible.length) map?.setFitView(visible);
  };
  return (
    <>
      <div
        ref={setElement}
        className={`workspace-map-canvas${active ? " is-drawing" : ""}`}
        data-testid="workspace-map-canvas"
      />
      <div className="workspace-map-controls">
        <button
          type="button"
          aria-label="放大地图"
          disabled={!map}
          onClick={() => {
            if (map) map.setZoom(Math.min(20, map.getZoom() + 1));
          }}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="缩小地图"
          disabled={!map}
          onClick={() => {
            if (map) map.setZoom(Math.max(3, map.getZoom() - 1));
          }}
        >
          <Minus size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="显示全部点位"
          disabled={!map}
          onClick={reset}
        >
          <RotateCcw size={18} aria-hidden="true" />
        </button>
      </div>
      {loading && (
        <p className="workspace-map-loading" role="status">
          正在加载地理底图…
        </p>
      )}
    </>
  );
}
