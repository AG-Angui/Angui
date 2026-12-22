import { useSyncExternalStore } from "react";
import {
  getColorSchemePreference,
  setColorSchemePreference,
  subscribeColorScheme,
} from "../colorScheme";

export function ColorSchemeSelect() {
  const preference = useSyncExternalStore(
    subscribeColorScheme,
    getColorSchemePreference,
  );

  return (
    <select
      aria-label="外观主题"
      className="color-scheme-select"
      value={preference}
      onChange={(event) => setColorSchemePreference(event.currentTarget.value)}
    >
      <option value="system">跟随系统</option>
      <option value="light">浅色</option>
      <option value="dark">深色</option>
    </select>
  );
}
