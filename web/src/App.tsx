import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { ApiError } from "./lib/api";
import { useMe } from "./lib/me";
import type { Me } from "./lib/types";
import { AppShell } from "./components/AppShell";
import { Spinner, EmptyState, ButtonLink } from "./components/ui";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { ForgotPassword } from "./pages/ForgotPassword";
import { ResetPassword } from "./pages/ResetPassword";
import { Organizations } from "./pages/Organizations";
import { Dashboard } from "./pages/Dashboard";
import { Products } from "./pages/Products";
import { ProductForm } from "./pages/ProductForm";
import { ProductDetail } from "./pages/ProductDetail";
import { Locations } from "./pages/Locations";
import { Categories } from "./pages/Categories";
import { StockLevels } from "./pages/StockLevels";
import { Operations } from "./pages/Operations";
import { Movements } from "./pages/Movements";
import { LowStock } from "./pages/LowStock";
import { Reports } from "./pages/Reports";
import { Members } from "./pages/Members";
import { Audit } from "./pages/Audit";
import { LoginHistory } from "./pages/LoginHistory";
import { Settings } from "./pages/Settings";
import { NotFound } from "./pages/NotFound";

// Requires a signed-in user. Redirects to /login when the session is missing or expired.
function RequireAuth({ children }: { children: (me: Me) => React.ReactNode }) {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) return <div className="p-8"><Spinner /></div>;
  if (me.error) {
    if (me.error instanceof ApiError && me.error.status === 401) {
      return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    }
    return (
      <div className="p-8">
        <EmptyState title="We could not load your account">
          Check that the TraceStock server is running, then refresh this page.
        </EmptyState>
      </div>
    );
  }
  return <>{children(me.data)}</>;
}

// Loads the organization from the URL. Non-members are shown "not found", the same as the server.
function OrgRoute({ me, children }: { me: Me; children: (orgId: string, role: Me["organizations"][number]["role"]) => React.ReactNode }) {
  const { orgId } = useParams();
  const membership = me.organizations.find((o) => o.id === orgId);
  if (!membership || !orgId) return <NotFound what="Organization" />;
  return <>{children(orgId, membership.role)}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route
        path="/"
        element={
          <RequireAuth>
            {(me) => {
              if (me.organizations.length === 1) return <Navigate to={`/o/${me.organizations[0]!.id}/dashboard`} replace />;
              return <Navigate to="/orgs" replace />;
            }}
          </RequireAuth>
        }
      />

      <Route
        path="/orgs"
        element={
          <RequireAuth>{(me) => <Organizations me={me} />}</RequireAuth>
        }
      />

      <Route
        path="/o/:orgId"
        element={
          <RequireAuth>
            {(me) => (
              <OrgRoute me={me}>
                {(orgId, role) => <AppShell me={me} orgId={orgId} role={role} />}
              </OrgRoute>
            )}
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="products" element={<Products />} />
        <Route path="products/new" element={<ProductForm />} />
        <Route path="products/:productId" element={<ProductDetail />} />
        <Route path="products/:productId/edit" element={<ProductForm />} />
        <Route path="locations" element={<Locations />} />
        <Route path="categories" element={<Categories />} />
        <Route path="stock" element={<StockLevels />} />
        <Route path="record/:kind" element={<Operations />} />
        <Route path="movements" element={<Movements />} />
        <Route path="low-stock" element={<LowStock />} />
        <Route path="reports" element={<Reports />} />
        <Route path="members" element={<Members />} />
        <Route path="audit" element={<Audit />} />
        <Route path="login-history" element={<LoginHistory />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<NotFound what="Page" />} />
      </Route>

      <Route
        path="*"
        element={
          <div className="p-8">
            <EmptyState title="Page not found" action={<ButtonLink to="/">Go to TraceStock</ButtonLink>}>
              The address you opened does not exist.
            </EmptyState>
          </div>
        }
      />
    </Routes>
  );
}
