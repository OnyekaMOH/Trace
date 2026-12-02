import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import type { Pagination } from "../lib/types";
import { Alert, DataTable, EmptyState, PageHeader, Pager, Spinner, Td, fmtDateTime } from "../components/ui";

interface AuditEvent {
  id: string;
  action: string;
  targetType: string;
  summary: string;
  actorName: string;
  createdAt: string;
}

export function Audit() {
  const { orgId } = useOrg();
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: orgKey(orgId, "audit", page),
    queryFn: () => api<{ events: AuditEvent[]; pagination: Pagination }>(`/orgs/${orgId}/audit?page=${page}&pageSize=50`),
  });

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Changes to products, locations, categories, members and organization settings. Stock movements have their own history."
      />
      {q.isPending && <Spinner />}
      {q.error && <Alert>{q.error.message}</Alert>}
      {q.data && q.data.events.length === 0 && <EmptyState title="No audit events yet" />}
      {q.data && q.data.events.length > 0 && (
        <>
          <DataTable caption="Audit events" head={["When", "Who", "What happened"]}>
            {q.data.events.map((e) => (
              <tr key={e.id}>
                <Td className="whitespace-nowrap text-xs">{fmtDateTime(e.createdAt)}</Td>
                <Td>{e.actorName}</Td>
                <Td>{e.summary}</Td>
              </tr>
            ))}
          </DataTable>
          <Pager page={q.data.pagination.page} totalPages={q.data.pagination.totalPages} total={q.data.pagination.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
