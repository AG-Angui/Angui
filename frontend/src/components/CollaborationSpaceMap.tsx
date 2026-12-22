import { useEffect, useRef, useState } from "react";
import { MapPinned } from "lucide-react";
import { load as loadAmapLibrary } from "@amap/amap-jsapi-loader";
import { getMapStyle, watchMapStyle } from "../mapColorScheme";
import type { SpaceLocation, SpaceMember } from "../api/collaborationSpaces";

type AmapMap = {
  setMapStyle(style: string): void;
  destroy(): void;
  setFitView?(
    overlays?: unknown[],
    immediately?: boolean,
    avoid?: number[],
  ): void;
  setCenter(position: [number, number]): void;
  setZoom(zoom: number): void;
  on(event: "dragstart" | "zoomstart", listener: () => void): void;
};
type AmapMarker = {
  setMap(map: AmapMap | null): void;
  setPosition(position: [number, number]): void;
  setTitle(title: string): void;
  setLabel(label: { content: string; direction: string }): void;
};
type AmapApi = {
  Map: new (
    element: HTMLDivElement,
    options: { center: [number, number]; zoom: number; mapStyle: string },
  ) => AmapMap;
  Marker: new (options: {
    position: [number, number];
    title?: string;
    label?: { content: string; direction?: string };
  }) => AmapMarker;
};

declare global {
  interface Window {
    _AMapSecurityConfig?: { serviceHost?: string; securityJsCode?: string };
  }
}

let amapPromise: Promise<AmapApi> | null = null;
function loadAmap(): Promise<AmapApi> {
  if (amapPromise) return amapPromise;
  const key = import.meta.env.VITE_AMAP_JS_API_KEY?.trim();
  if (!key) return Promise.reject(new Error("地图服务尚未配置"));
  const serviceHost =
    import.meta.env.VITE_AMAP_JS_API_SERVICE_HOST?.trim() || "/_AMapService";
  const securityJsCode = import.meta.env.DEV
    ? import.meta.env.VITE_AMAP_JS_API_SECURITY_CODE?.trim()
    : undefined;
  window._AMapSecurityConfig = {
    serviceHost,
    ...(securityJsCode ? { securityJsCode } : {}),
  };
  amapPromise = loadAmapLibrary({ key, version: "2.0" })
    .then((api) => api as AmapApi)
    .catch((error) => {
      amapPromise = null;
      throw error;
    });
  return amapPromise;
}

export function CollaborationSpaceMap({
  members,
  locations,
}: {
  members: SpaceMember[];
  locations: SpaceLocation[];
}) {
  const element = useRef<HTMLDivElement | null>(null);
  const [mapState, setMapState] = useState<{
    api: AmapApi;
    map: AmapMap;
  } | null>(null);
  const markers = useRef(
    new Map<
      string,
      { marker: AmapMarker; position: [number, number]; name: string }
    >(),
  );
  const hasViewport = useRef(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let cancelled = false;
    let stopWatchingMapStyle: (() => void) | undefined;
    let instance: AmapMap | undefined;
    const mountedMarkers = markers.current;
    hasViewport.current = false;
    void loadAmap()
      .then((api) => {
        if (
          cancelled ||
          !element.current ||
          !element.current.isConnected ||
          !document.contains(element.current)
        )
          return;
        instance = new api.Map(element.current, {
          center: [116.397428, 39.90923],
          zoom: 5,
          mapStyle: getMapStyle(),
        });
        stopWatchingMapStyle = watchMapStyle(instance);
        const preserveViewport = () => {
          hasViewport.current = true;
        };
        instance.on("dragstart", preserveViewport);
        instance.on("zoomstart", preserveViewport);
        setMapState({ api, map: instance });
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setMessage(cause instanceof Error ? cause.message : "地图暂不可用");
      });
    return () => {
      cancelled = true;
      mountedMarkers.forEach(({ marker }) => marker.setMap(null));
      mountedMarkers.clear();
      stopWatchingMapStyle?.();
      instance?.destroy();
    };
  }, []);

  useEffect(() => {
    if (!mapState) return;
    const { api, map } = mapState;
    const locationsByUser = new Map(
      locations.map((location) => [location.user_id, location]),
    );
    const visible = new Set<string>();
    for (const member of members) {
      const location = locationsByUser.get(member.user_id);
      if (member.status !== "active" || !location) continue;
      const position: [number, number] = [
        location.longitude,
        location.latitude,
      ];
      if (!position.every(Number.isFinite)) continue;
      visible.add(member.user_id);
      const name = member.display_name;
      const label = { content: name, direction: "top" };
      const existing = markers.current.get(member.user_id);
      if (!existing) {
        const marker = new api.Marker({ position, title: name, label });
        marker.setMap(map);
        markers.current.set(member.user_id, { marker, position, name });
        continue;
      }
      if (
        position[0] !== existing.position[0] ||
        position[1] !== existing.position[1]
      ) {
        existing.marker.setPosition(position);
        existing.position = position;
      }
      if (name !== existing.name) {
        existing.marker.setTitle(name);
        existing.marker.setLabel(label);
        existing.name = name;
      }
    }
    for (const [userId, { marker }] of markers.current) {
      if (visible.has(userId)) continue;
      marker.setMap(null);
      markers.current.delete(userId);
    }
    const first = markers.current.values().next().value;
    if (!hasViewport.current && first) {
      hasViewport.current = true;
      if (markers.current.size > 1 && map.setFitView) {
        map.setFitView(
          [...markers.current.values()].map(({ marker }) => marker),
          true,
          [40, 40, 40, 40],
        );
      } else {
        map.setCenter(first.position);
        map.setZoom(13);
      }
    }
  }, [locations, members, mapState]);

  return (
    <div
      className="mt-3 overflow-hidden rounded-md border border-slate-200 bg-surface"
      aria-label="协作成员位置地图"
    >
      <div className="flex items-center gap-1 border-b border-slate-200 px-3 py-2 text-xs font-medium text-slate-700">
        <MapPinned size={14} />
        成员位置
      </div>
      <div ref={element} className="h-64 w-full bg-slate-100" />
      {message && (
        <p className="m-0 px-3 py-2 text-xs text-amber-800" role="status">
          {message}
        </p>
      )}
      {locations.length === 0 && !message && (
        <p className="m-0 px-3 py-2 text-xs text-slate-500">
          暂无成员位置；成员开始共享后会显示在地图上。
        </p>
      )}
    </div>
  );
}
