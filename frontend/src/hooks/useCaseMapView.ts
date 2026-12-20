import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCaseMapView,
  type CaseMapArea,
  type CaseMapView,
} from "../api/cases";
import { ApiClientError } from "../api/client";
import { caseLocationsChanged } from "../caseLocations";

const emptyMap: CaseMapView = { items: [], areas: [] };
const channelName = "angui:case-map";

export function useCaseMapView(
  caseId: string,
  token: string | null,
  refreshKey?: string | number,
) {
  const [view, setView] = useState(emptyMap);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [revision, setRevision] = useState(0);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!token) return;
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(channelName);
    channelRef.current = channel;
    const onEvent = (event: Event) => {
      if ((event as CustomEvent<string>).detail === caseId) refresh();
    };
    if (channel)
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (event.data === caseId) refresh();
      };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener(caseLocationsChanged, onEvent);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onVisible, 15_000);
    return () => {
      channel?.close();
      channelRef.current = null;
      window.removeEventListener(caseLocationsChanged, onEvent);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [caseId, refresh, token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void getCaseMapView(token, caseId)
      .then((next) => {
        if (!active) return;
        setView({ items: next.items, areas: next.areas ?? [] });
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (
          cause instanceof ApiClientError &&
          [401, 403, 404].includes(cause.status)
        )
          setView(emptyMap);
        setError(
          cause instanceof Error ? cause : new Error("地图数据暂不可用。"),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [caseId, refreshKey, revision, token]);

  const publish = useCallback(
    (changed?: CaseMapArea) => {
      if (changed)
        setView((current) => {
          const remaining = current.areas.filter(
            (area) => area.id !== changed.id,
          );
          return {
            ...current,
            areas: changed.archived_at ? remaining : [changed, ...remaining],
          };
        });
      refresh();
      channelRef.current?.postMessage(caseId);
    },
    [caseId, refresh],
  );

  const accessDenied =
    error instanceof ApiClientError && [401, 403, 404].includes(error.status);
  return {
    view: token ? view : emptyMap,
    loading: Boolean(token) && loading,
    error,
    accessDenied,
    refresh,
    publish,
  };
}
