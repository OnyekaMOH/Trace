import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useSignOut } from "../lib/session";
import type { Me, Role } from "../lib/types";
import { can, type Permission } from "../lib/permissions";
import { cx } from "./ui";
import { BrandMark } from "./BrandMark";

interface NavItem {
  to: string;
  label: string;
  permission: Permission;
}

const NAV: NavItem[] = [
  { to: "dashboard", label: "Dashboard", permission: "stock:read" },
  { to: "products", label: "Products", permission: "catalog:read" },
  { to: "stock", label: "Stock levels", permission: "stock:read" },
  { to: "movements", label: "Movement history", permission: "stock:read" },
  { to: "low-stock", label: "Low stock", permission: "report:read" },
  { to: "reports", label: "Reports", permission: "report:read" },
  { to: "locations", label: "Locations", permission: "catalog:read" },
  { to: "categories", label: "Categories", permission: "catalog:read" },
  { to: "members", label: "Team & roles", permission: "member:read" },
  { to: "audit", label: "Audit log", permission: "audit:read" },
  { to: "login-history", label: "Sign-in history", permission: "audit:read" },
  { to: "settings", label: "Settings", permission: "catalog:read" },
];

export function AppShell({ me, orgId, role }: { me: Me; orgId: string; role: Role }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const signOut = useSignOut();
  const org = me.organizations.find((o) => o.id === orgId)!;
  const visible = NAV.filter((n) => can(role, n.permission));

  // When the mobile menu opens, move focus into it. Escape closes it and returns focus to the Menu button.
  useEffect(() => {
    if (!menuOpen) return;
    mobileNavRef.current?.querySelector<HTMLAnchorElement>("a")?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {visible.map((item) => (
        <NavLink
          key={item.to}
          to={`/o/${orgId}/${item.to}`}
          onClick={() => setMenuOpen(false)}
          className={({ isActive }) =>
            cx(
              "rounded-md px-3 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1",
              // The current page is a solid teal block with white text and a bold label, so it does not rely on a faint tint.
              isActive ? "bg-teal-700 font-semibold text-white shadow-sm" : "text-slate-800 hover:bg-slate-200 hover:text-slate-900",
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-surface md:flex">
        <div className="border-b border-slate-200 px-4 py-4">
          <Link to="/" className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <BrandMark className="h-7 w-7 shrink-0" />
            TraceStock
          </Link>
          <p className="mt-1 truncate text-xs text-slate-500" title={org.name}>
            {org.name}
          </p>
        </div>
        <div className="flex-1 overflow-y-auto p-3">{nav}</div>
        <div className="border-t border-slate-200 p-4 text-sm">
          <p className="truncate font-medium text-slate-900">{me.user.name}</p>
          <p className="truncate text-xs text-slate-500">{org.roleLabel ?? org.role}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/orgs" className="text-xs font-medium text-teal-800 underline underline-offset-2">
              Switch organization
            </Link>
            <button
              type="button"
              onClick={() => signOut.mutate()}
              className="text-xs font-medium text-slate-700 underline underline-offset-2"
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex items-center justify-between border-b border-slate-200 bg-surface px-4 py-3 md:hidden">
          <div className="min-w-0">
            <Link to="/" className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <BrandMark className="h-6 w-6 shrink-0" />
              TraceStock
            </Link>
            <p className="truncate text-xs text-slate-500">{org.name}</p>
          </div>
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-md border border-slate-500 px-3 py-1.5 text-sm font-medium text-slate-800"
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </header>
        {menuOpen && (
          <div id="mobile-nav" ref={mobileNavRef} className="border-b border-slate-200 bg-surface p-3 md:hidden">
            {nav}
            <div className="mt-3 flex gap-4 border-t border-slate-200 pt-3 text-sm">
              <Link to="/orgs" className="text-teal-800 underline">
                Switch organization
              </Link>
              <button type="button" onClick={() => signOut.mutate()} className="text-slate-700 underline">
                Sign out
              </button>
            </div>
          </div>
        )}

        {me.user.mustChangePassword && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 md:px-8">
            Your password is temporary. Please{" "}
            <Link className="font-medium underline" to={`/o/${orgId}/settings`}>
              change it in Settings
            </Link>{" "}
            now.
          </div>
        )}

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 focus:outline-none md:px-8" key={location.pathname.split("/")[3] ?? "root"}>
          <Outlet context={{ orgId, role }} />
        </main>
      </div>
    </div>
  );
}
