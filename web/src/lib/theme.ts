// Light, dark, or system appearance. The choice is a per-browser convenience, so it is kept in
// localStorage (with a safe fallback when storage is blocked). It is not account data.
export type ThemePref = "light" | "dark" | "system";

const STORAGE_KEY = "tracestock-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

export function getThemePref(): ThemePref {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    // Storage unavailable (private window, blocked site data): fall back to system.
  }
  return "system";
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.(DARK_QUERY).matches ?? false;
}

export function applyTheme(pref: ThemePref): void {
  const dark = pref === "dark" || (pref === "system" && systemPrefersDark());
  document.documentElement.classList.toggle("dark", dark);
}

export function setThemePref(pref: ThemePref): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // Ignore: the choice still applies for this page view.
  }
  applyTheme(pref);
}

// Call once at startup. When the preference is "system", follow the operating system live.
export function initTheme(): void {
  applyTheme(getThemePref());
  const query = window.matchMedia?.(DARK_QUERY);
  query?.addEventListener?.("change", () => {
    if (getThemePref() === "system") applyTheme("system");
  });
}
