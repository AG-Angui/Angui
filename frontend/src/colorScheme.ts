const darkScheme = "(prefers-color-scheme: dark)";

export function getSystemColorScheme(): "dark" | "light" {
  return window.matchMedia?.(darkScheme)?.matches ? "dark" : "light";
}

export function watchSystemColorScheme(update: () => void) {
  const media = window.matchMedia?.(darkScheme);
  media?.addEventListener?.("change", update);
  return () => media?.removeEventListener?.("change", update);
}

export function applySystemColorScheme() {
  const apply = () => {
    document.documentElement.dataset.theme = getSystemColorScheme();
  };
  apply();
  return watchSystemColorScheme(apply);
}
