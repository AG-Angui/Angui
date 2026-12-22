import { getSystemColorScheme, watchSystemColorScheme } from "./colorScheme";

export function getMapStyle() {
  return getSystemColorScheme() === "dark"
    ? "amap://styles/dark"
    : "amap://styles/normal";
}

export function watchMapStyle(map: { setMapStyle(style: string): void }) {
  return watchSystemColorScheme(() => map.setMapStyle(getMapStyle()));
}
