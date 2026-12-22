const darkQuery = "(prefers-color-scheme: dark)";
const storageKey = "angui-color-scheme";

export type ColorSchemePreference = "system" | "light" | "dark";

function readPreference(): ColorSchemePreference {
  try {
    const saved = window.localStorage.getItem(storageKey);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

let preference = readPreference();
const listeners = new Set<() => void>();

export function getColorSchemePreference() {
  return preference;
}

export function getResolvedColorScheme(): "light" | "dark" {
  if (preference !== "system") return preference;
  return window.matchMedia?.(darkQuery)?.matches ? "dark" : "light";
}

export function subscribeColorScheme(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function applyColorScheme() {
  document.documentElement.dataset.theme = getResolvedColorScheme();
  listeners.forEach((listener) => listener());
}

export function setColorSchemePreference(value: string) {
  if (value !== "system" && value !== "light" && value !== "dark") return;
  preference = value;
  try {
    window.localStorage.setItem(storageKey, value);
  } catch {
    // Keep the selection for this tab when storage is unavailable.
  }
  applyColorScheme();
}

export function initializeColorScheme() {
  applyColorScheme();
  const media = window.matchMedia?.(darkQuery);
  const onSystemChange = () => {
    if (preference === "system") applyColorScheme();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== storageKey && event.key !== null) return;
    preference = readPreference();
    applyColorScheme();
  };
  media?.addEventListener?.("change", onSystemChange);
  window.addEventListener("storage", onStorage);
  return () => {
    media?.removeEventListener?.("change", onSystemChange);
    window.removeEventListener("storage", onStorage);
  };
}
