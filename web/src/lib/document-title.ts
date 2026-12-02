import { useEffect } from "react";

const APP_NAME = "TraceStock";

// Sets the browser tab title (and screen reader page title) for the current page.
export function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}
