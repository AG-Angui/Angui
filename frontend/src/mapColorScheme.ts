import { getResolvedColorScheme, subscribeColorScheme } from "./colorScheme";

export function getMapStyle() {
  return getResolvedColorScheme() === "dark"
    ? "amap://styles/dark"
    : "amap://styles/normal";
}

export function watchMapStyle(map: { setMapStyle(style: string): void }) {
  let currentStyle = getMapStyle();
  return subscribeColorScheme(() => {
    const nextStyle = getMapStyle();
    if (currentStyle === nextStyle) return;
    map.setMapStyle(nextStyle);
    currentStyle = nextStyle;
  });
}
