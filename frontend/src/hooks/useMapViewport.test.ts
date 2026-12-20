import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { AMap } from "../types/amap";
import { useMapViewport } from "./useMapViewport";

it("fits once and restores the manually moved viewport when the map is rebuilt", () => {
  const listeners = new Map<string, () => void>();
  const map = {
    on: vi.fn((event: string, handler: () => void) =>
      listeners.set(event, handler),
    ),
    off: vi.fn(),
    getCenter: vi.fn(() => ({ lng: 116.5, lat: 40.1 })),
    getZoom: vi.fn(() => 11),
    setCenter: vi.fn(),
    setZoom: vi.fn(),
    setFitView: vi.fn(),
  };
  const key = "test:case";
  const overlays = [{} as AMap.Overlay];
  const first = renderHook(() =>
    useMapViewport(map as unknown as AMap.Map, key),
  );
  act(() => first.result.current(overlays));
  act(() => listeners.get("moveend")?.());
  act(() => first.result.current([...overlays]));
  expect(map.setFitView).toHaveBeenCalledTimes(1);
  first.unmount();

  const second = renderHook(() =>
    useMapViewport(map as unknown as AMap.Map, key),
  );
  act(() => second.result.current(overlays));
  expect(map.setCenter).toHaveBeenCalledWith([116.5, 40.1]);
  expect(map.setZoom).toHaveBeenCalledWith(11);
  expect(map.setFitView).toHaveBeenCalledTimes(1);
  sessionStorage.removeItem(`angui:map-viewport:${key}`);
});
