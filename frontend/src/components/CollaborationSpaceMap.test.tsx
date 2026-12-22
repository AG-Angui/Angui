import { render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { SpaceLocation, SpaceMember } from "../api/collaborationSpaces";
import { CollaborationSpaceMap } from "./CollaborationSpaceMap";

const sdk = vi.hoisted(() => {
  const map = {
    on: vi.fn(),
    destroy: vi.fn(),
    setCenter: vi.fn(),
    setZoom: vi.fn(),
    setFitView: vi.fn(),
  };
  const marker = {
    setMap: vi.fn(),
    setPosition: vi.fn(),
    setTitle: vi.fn(),
    setLabel: vi.fn(),
  };
  return {
    map,
    marker,
    api: {
      Map: vi.fn(function () {
        return map;
      }),
      Marker: vi.fn(function () {
        return marker;
      }),
    },
  };
});
vi.mock("@amap/amap-jsapi-loader", () => ({ load: async () => sdk.api }));

it("keeps the map and viewport while moving and removing a member marker", async () => {
  vi.stubEnv("VITE_AMAP_JS_API_KEY", "test-map-key");
  const member: SpaceMember = {
    id: "membership",
    user_id: "user",
    display_name: "模拟志愿者",
    role: "volunteer",
    status: "active",
    joined_at: "2026-12-20T03:00:00Z",
    left_at: null,
    location_consent_granted: true,
  };
  const location: SpaceLocation = {
    id: "sample",
    user_id: member.user_id,
    longitude: 116.4,
    latitude: 39.9,
    accuracy_meters: 20,
    captured_at: "2026-12-20T03:00:00Z",
  };
  try {
    const { rerender, unmount } = render(
      <CollaborationSpaceMap members={[member]} locations={[location]} />,
    );
    await waitFor(() =>
      expect(sdk.map.setCenter).toHaveBeenCalledWith([116.4, 39.9]),
    );
    rerender(
      <CollaborationSpaceMap
        members={[{ ...member }]}
        locations={[{ ...location, longitude: 116.5 }]}
      />,
    );
    expect(sdk.marker.setPosition).toHaveBeenCalledWith([116.5, 39.9]);
    expect(sdk.api.Marker).toHaveBeenCalledTimes(1);
    expect(sdk.api.Map).toHaveBeenCalledTimes(1);
    expect(sdk.map.setCenter).toHaveBeenCalledTimes(1);
    expect(sdk.map.setZoom).toHaveBeenCalledTimes(1);
    expect(sdk.map.setFitView).not.toHaveBeenCalled();
    rerender(
      <CollaborationSpaceMap
        members={[{ ...member, status: "left" }]}
        locations={[location]}
      />,
    );
    expect(sdk.marker.setMap).toHaveBeenLastCalledWith(null);
    expect(sdk.map.destroy).not.toHaveBeenCalled();
    unmount();
    expect(sdk.map.destroy).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllEnvs();
  }
});
