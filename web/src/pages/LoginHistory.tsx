import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { orgKey, useOrg } from "../lib/org-context";
import { describeDevice } from "../components/DevicesCard";
import { Alert, Badge, Card, DataTable, EmptyState, PageHeader, Pager, Spinner, Td, fmtDateTime } from "../components/ui";

interface LoginEvent {
  id: string;
  personName: string;
  email: string;
  succeeded: boolean;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

// Sign-in attempts by people in this organization. Visible to owners and administrators only.
export function LoginHistory() {
  const { orgId } = useOrg();
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: orgKey(orgId, "login-history", page),
    queryFn: () =>
      api<{ events: LoginEvent[]; pagination: { page: number; total: number; totalPages: number } }>(
        `/orgs/${orgId}/login-history?page=${page}&pageSize=25`,
      ),
  });

  return (
    <>
      <PageHeader
        title="Sign-in history"
        description="Every sign-in attempt by people in this organization, with the time, the device and the address. Records cannot be edited or deleted."
      />
      {history.isPending && <Spinner />}
      {history.error && <Alert>{history.error.message}</Alert>}
      {history.data && history.data.events.length === 0 && <EmptyState title="No sign-ins yet">Sign-in attempts by team members will appear here.</EmptyState>}
      {history.data && history.data.events.length > 0 && (
        <Card>
          <DataTable caption="Sign-in attempts" head={["When", "Person", "Email", "Result", "Device", "Address"]}>
            {history.data.events.map((e) => (
              <tr key={e.id}>
                <Td data-label="When" className="whitespace-nowrap text-xs">{fmtDateTime(e.createdAt)}</Td>
                <Td data-label="Person">{e.personName}</Td>
                <Td data-label="Email">{e.email}</Td>
                <Td data-label="Result">
                  {e.succeeded ? <Badge tone="success">Signed in</Badge> : <Badge tone="danger">Failed</Badge>}
                </Td>
                <Td data-label="Device">{describeDevice(e.userAgent)}</Td>
                <Td data-label="Address" className="font-mono text-xs">{e.ipAddress ?? "—"}</Td>
              </tr>
            ))}
          </DataTable>
          <Pager page={history.data.pagination.page} totalPages={history.data.pagination.totalPages} total={history.data.pagination.total} onPage={setPage} />
        </Card>
      )}
    </>
  );
}
