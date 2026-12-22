import { useEffect, useRef, useState } from "react";
import AMapLoader from "@amap/amap-jsapi-loader";
import type { AMap } from "../types/amap";
import { getMapStyle, watchMapStyle } from "../mapColorScheme";

interface UseAMapOptions {
  container: HTMLElement | null;
  center?: [number, number];
  zoom?: number;
  viewMode?: "2D" | "3D";
  waitForTiles?: boolean;
}

interface UseAMapReturn {
  map: AMap.Map | null;
  AMap: typeof AMap | null;
  loading: boolean;
  error: Error | null;
}

/**
 * 高德地图自定义 Hook
 * 负责地图实例的初始化、生命周期管理和清理
 */
export function useAMap({
  container,
  zoom = 12,
  viewMode = "3D",
  center,
  waitForTiles,
}: UseAMapOptions): UseAMapReturn {
  const [longitude, latitude] = center ?? [116.397428, 39.90923];
  const [map, setMap] = useState<AMap.Map | null>(null);
  const [AMapClass, setAMapClass] = useState<typeof AMap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const mapInstanceRef = useRef<AMap.Map | null>(null);

  useEffect(() => {
    if (!container) return;

    let active = true;
    let animationFrameId: number | null = null;
    let tileTimeout: number | null = null;
    let mapInstance: AMap.Map | null = null;
    let stopWatchingMapStyle: (() => void) | undefined;
    setLoading(true);
    setError(null);

    const serviceHost =
      import.meta.env.VITE_AMAP_JS_API_SERVICE_HOST?.trim() || "/_AMapService";
    const securityJsCode = import.meta.env.DEV
      ? import.meta.env.VITE_AMAP_JS_API_SECURITY_CODE?.trim()
      : undefined;
    window._AMapSecurityConfig = {
      serviceHost,
      ...(securityJsCode ? { securityJsCode } : {}),
    };

    const fail = (cause: unknown) => {
      if (!active) return;
      setError(cause instanceof Error ? cause : new Error("高德地图加载失败"));
      setLoading(false);
    };

    AMapLoader.load({
      key: import.meta.env.VITE_AMAP_JS_API_KEY?.trim() || "",
      version: "2.0",
      plugins: ["AMap.Marker", "AMap.InfoWindow"],
    })
      .then((AMap) => {
        // Give React one paint to finish a concurrent route, tab, or case switch.
        // The container may still be connected when the loader resolves but be
        // replaced before the browser paints the next frame.
        animationFrameId = window.requestAnimationFrame(() => {
          if (
            !active ||
            !container.isConnected ||
            !document.contains(container)
          ) {
            return;
          }

          try {
            const instance = new AMap.Map(container, {
              viewMode,
              zoom,
              center: [longitude, latitude],
              mapStyle: getMapStyle(),
            }) as AMap.Map;
            mapInstance = instance;
            stopWatchingMapStyle = watchMapStyle(instance);
            mapInstanceRef.current = instance;
            setAMapClass(AMap);
            if (waitForTiles) {
              const complete = () => {
                instance.off("complete", complete);
                if (tileTimeout !== null) window.clearTimeout(tileTimeout);
                if (active) {
                  setMap(instance);
                  setLoading(false);
                }
              };
              tileTimeout = window.setTimeout(() => {
                instance.off("complete", complete);
                fail(new Error("高德地图底图加载超时"));
              }, 12_000);
              instance.on("complete", complete);
            } else {
              setMap(instance);
              setLoading(false);
            }
          } catch (cause) {
            fail(cause);
          }
        });
      })
      .catch(fail);

    return () => {
      active = false;
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
      }
      if (tileTimeout !== null) window.clearTimeout(tileTimeout);
      stopWatchingMapStyle?.();
      mapInstance?.destroy();
      if (mapInstanceRef.current === mapInstance) {
        mapInstanceRef.current = null;
        setMap(null);
      }
    };
  }, [container, latitude, longitude, viewMode, waitForTiles, zoom]);
  return { map, AMap: AMapClass, loading, error };
}
