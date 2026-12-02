import { ButtonLink, EmptyState } from "../components/ui";
import { useDocumentTitle } from "../lib/document-title";

export function NotFound({ what = "Page" }: { what?: string }) {
  useDocumentTitle(`${what} not found`);
  return (
    <div className="p-2">
      <EmptyState title={`${what} not found`} action={<ButtonLink to="/orgs">Back to your organizations</ButtonLink>}>
        It may not exist, or you may not have access to it. TraceStock shows the same message in both cases.
      </EmptyState>
    </div>
  );
}
