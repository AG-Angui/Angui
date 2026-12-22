import { useCallback, useEffect, useRef } from "react";
import type { AMap } from "../types/amap";

export function useMapViewport(map: AMap.Map | null, key: string) {
  const initialized = useRef(false);

  useEffect(() => {
    initialized.current = false;
    if (!map) return;
    const storageKey = `angui:map-viewport:${key}`;
    try {
      const view = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      if (
        Array.isArray(view) &&
        view.length === 3 &&
        view.every(Number.isFinite) &&
        Math.abs(view[0]) <= 180 &&
        Math.abs(view[1]) <= 90 &&
        view[2] >= 3 &&
        view[2] <= 20
      ) {
        map.setCenter([view[0], view[1]]);
        map.setZoom(view[2]);
        initialized.current = true;
      }
    } catch {
      // Storage can be disabled without preventing map use.
    }
    const save = () => {
      const center = map.getCenter();
      const view = [center.lng, center.lat, map.getZoom()];
      if (!view.every(Number.isFinite)) return;
      initialized.current = true;
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(view));
      } catch {
        // Keep the live viewport when session storage is unavailable.
      }
    };
    map.on("moveend", save);
    map.on("zoomend", save);
    return () => {
      map.off?.("moveend", save);
      map.off?.("zoomend", save);
    };
  }, [key, map]);

  return useCallback(
    (overlays: AMap.Overlay[]) => {
      if (map && overlays.length && !initialized.current) {
        initialized.current = true;
        map.setFitView(overlays, true);
      }
    },
    [map],
  );
}
