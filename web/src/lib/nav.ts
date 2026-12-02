import type { NavigateFunction } from "react-router-dom";

// Goes back to the previous in-app page when there is one. A page opened directly (for example from
// a bookmark) has no history to return to, so it goes to the fallback instead.
export function goBack(navigate: NavigateFunction, fallback: string): void {
  const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  if (idx > 0) navigate(-1);
  else navigate(fallback);
}
