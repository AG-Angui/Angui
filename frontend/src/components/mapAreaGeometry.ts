import type { CaseMapArea, CaseMapItem, MapAreaShape } from "../api/cases";
import type { AMap } from "../types/amap";

export type MapCoordinate = [longitude: number, latitude: number];
export interface MapGeometry {
  shape: MapAreaShape;
  path: MapCoordinate[];
  radius: number | null;
}

export const areaLabels: Record<CaseMapArea["area_type"], string> = {
  search: "搜索区",
  searched: "已搜区",
  risk: "风险区",
  rally: "集合区",
};
export const areaStatusLabels: Record<CaseMapArea["status"], string> = {
  candidate: "待审核",
  pending_review: "待审核",
  approved: "已审核",
  rejected: "已退回",
};
export const shapeLabels: Record<MapAreaShape, string> = {
  point: "点",
  polyline: "折线",
  polygon: "多边形",
  circle: "圆",
};
export const areaColors: Record<CaseMapArea["area_type"], string> = {
  search: "#006e65",
  searched: "#25754b",
  risk: "#ad4d24",
  rally: "#2d6491",
};
const minimumVertices: Record<MapAreaShape, number> = {
  point: 1,
  polyline: 2,
  polygon: 3,
  circle: 1,
};
export const objectLabels: Record<CaseMapItem["object_type"], string> = {
  last_seen: "最后出现",
  clue: "线索",
  location_clue: "地点线索",
  place: "地点",
  task: "任务",
};
export const reviewLabels: Record<string, string> = {
  confirmed: "已确认",
  pending_review: "待审核",
  needs_verification: "待核实",
  rejected: "已排除",
  approved: "已审核",
  expired: "已失效",
  duplicate: "重复",
  conflicting: "冲突",
  insufficient_information: "信息不足",
  pending_claim: "待申请",
  assigned: "待领取",
  accepted: "已接受",
  active: "进行中",
  blocked: "受阻",
  completed: "已完成",
  cancelled: "已取消",
};

export function getAreaGeometry(area: CaseMapArea): MapGeometry {
  return {
    shape: area.shape ?? "polygon",
    radius: area.radius_meters ?? null,
    path: [...area.vertices]
      .sort((a, b) => a.vertex_order - b.vertex_order)
      .map(({ longitude, latitude }) => [longitude, latitude]),
  };
}

export function coordinateIsValid([longitude, latitude]: MapCoordinate) {
  return (
    Number.isFinite(longitude) &&
    Math.abs(longitude) <= 180 &&
    Number.isFinite(latitude) &&
    Math.abs(latitude) <= 90
  );
}

export function geometryIsValid({ shape, path, radius }: MapGeometry) {
  const limit = shape === "point" || shape === "circle" ? 1 : 200;
  return (
    path.length >= minimumVertices[shape] &&
    path.length <= limit &&
    path.every(coordinateIsValid) &&
    new Set(path.map((point) => point.join(","))).size >=
      minimumVertices[shape] &&
    (shape !== "circle" ||
      (radius !== null && Number.isFinite(radius) && radius > 0))
  );
}

export function distanceMeters(a: MapCoordinate, b: MapCoordinate) {
  const radians = Math.PI / 180;
  const latitude = (b[1] - a[1]) * radians;
  const longitude = (b[0] - a[0]) * radians;
  const haversine =
    Math.sin(latitude / 2) ** 2 +
    Math.cos(a[1] * radians) *
      Math.cos(b[1] * radians) *
      Math.sin(longitude / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

export function formatDistance(meters: number) {
  return meters >= 1000
    ? `${(meters / 1000).toFixed(2)} 公里`
    : `${Math.round(meters)} 米`;
}

export function formatArea(path: MapCoordinate[]) {
  const radians = Math.PI / 180;
  const sum =
    path.length < 3
      ? 0
      : path.reduce((area, [longitude, latitude], index) => {
          const [nextLongitude, nextLatitude] = path[(index + 1) % path.length];
          const step = ((nextLongitude - longitude + 540) % 360) - 180;
          return (
            area +
            step *
              radians *
              (Math.sin(latitude * radians) + Math.sin(nextLatitude * radians))
          );
        }, 0);
  const squareMeters = (Math.abs(sum) * 6_371_000 ** 2) / 2;
  return squareMeters >= 1_000_000
    ? `${(squareMeters / 1_000_000).toFixed(2)} 平方公里`
    : `${Math.round(squareMeters)} 平方米`;
}

export function createGeometryOverlay(
  provider: typeof AMap,
  { shape, path, radius }: MapGeometry,
  options: {
    color: string;
    label?: string;
    selected?: boolean;
    approved?: boolean;
    bubble?: boolean;
    onSelect?: () => void;
  },
) {
  if (!geometryIsValid({ shape, path, radius })) return null;
  const style: AMap.ShapeStyle = {
    strokeColor: options.color,
    fillColor: options.color,
    fillOpacity: options.selected ? 0.24 : 0.13,
    strokeWeight: options.selected ? 4 : 3,
    strokeStyle: options.approved ? "solid" : "dashed",
    zIndex: options.selected ? 15 : 10,
    bubble: options.bubble,
  };
  switch (shape) {
    case "polyline":
      return new provider.Polyline({ path, ...style });
    case "polygon":
      return new provider.Polygon({ path, ...style });
    case "circle":
      return new provider.Circle({
        center: path[0],
        radius: radius!,
        ...style,
      });
    case "point": {
      const content = document.createElement(
        options.onSelect ? "button" : "span",
      );
      if (content instanceof HTMLButtonElement) {
        content.type = "button";
        content.addEventListener("click", (event) => {
          if (event.detail === 0) options.onSelect?.();
        });
      }
      content.className = `workspace-map-marker marker-area${options.selected ? " is-selected" : ""}`;
      content.style.borderColor = options.color;
      content.textContent = options.label ?? "●";
      return new provider.Marker({
        position: path[0],
        content,
        title: options.label,
        anchor: "center",
        bubble: options.bubble,
      });
    }
  }
}
