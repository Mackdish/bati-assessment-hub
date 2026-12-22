import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Building2,
  ClipboardCheck,
  UsersRound,
  BookOpen,
  FolderCheck,
  BrainCircuit,
  Boxes,
  Handshake,
  ShieldAlert,
  Wrench,
  Scale,
  FileBadge,
  SlidersHorizontal,
  Users,
  History,
  Settings,
  Search,
  Bell,
  ChevronDown,
  ChevronRight,
  Menu,
  LogOut,
  X,
  CircleHelp,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Brand } from "./primitives";
import type { DashboardRole } from "@/features/bati/model";
const groups = [
  {
    title: "Overview",
    items: [
      ["dashboard", "Dashboard", LayoutDashboard],
      ["organizations", "Organisations", Building2],
      ["assessments", "Assessments", ClipboardCheck],
      ["history", "History & simulator", History],
      ["assessors", "Assessors", UsersRound],
    ],
  },
  {
    title: "Governance and assurance",
    items: [
      ["control-library", "Control library", BookOpen],
      ["evidence", "Evidence management", FolderCheck],
      ["ai-inventory", "AI inventory", BrainCircuit],
      ["model-register", "Model register", Boxes],
      ["vendors", "Vendor management", Handshake],
      ["incidents", "Incident management", ShieldAlert],
      ["remediation", "Remediation", Wrench],
      ["regulations", "Regulatory mapping", Scale],
      ["reports", "Reports and certification", FileBadge],
    ],
  },
  {
    title: "Platform",
    items: [
      ["configuration", "BATI configuration", SlidersHorizontal],
      ["users", "User management", Users],
      ["audit-logs", "Audit logs", History],
      ["settings", "Settings", Settings],
    ],
  },
] as const;
export function AppLayout({
  role,
  section,
  demo,
  name,
  children,
}: {
  role: DashboardRole;
  section: string;
  demo: boolean;
  name?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false),
    [notifications, setNotifications] = useState(false),
    [search, setSearch] = useState("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const roleLabel =
    role === "admin"
      ? "Super Administrator"
      : role === "assessor"
        ? "Assessor"
        : "Client Organisation";
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }
  return (
    <div className="bati-app">
      <div className={`mobile-overlay ${open ? "open" : ""}`} onClick={() => setOpen(false)} />
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="sidebar-brand">
          <Brand />
        </div>
        <div className="workspace-selector">
          <div className="workspace-icon">
            <Building2 size={16} />
          </div>
          <div>
            <strong>{role === "client" ? "My organisations" : "Backspace AI Trust"}</strong>
            <small>{roleLabel} workspace</small>
          </div>
        </div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {groups.map((group) => (
            <div key={group.title}>
              <p className="nav-label">{group.title}</p>
              {group.items
                .filter(
                  ([key]) =>
                    role === "admin" ||
                    (role === "client" && key === "users") ||
                    !["users", "configuration", "audit-logs", "assessors"].includes(key),
                )
                .filter(([key]) => !demo || key !== "history")
                .filter(
                  ([key, label]) => !search || label.toLowerCase().includes(search.toLowerCase()),
                )
                .map(([key, label, Icon]) => (
                  <Link
                    key={key}
                    to={demo ? "/demo/$role/$section" : "/$role/$section"}
                    params={{ role, section: key }}
                    className={`nav-item ${section === key ? "active" : ""}`}
                    onClick={() => setOpen(false)}
                  >
                    <Icon />
                    <span>{label}</span>
                    {key === "assessments" && demo && <span className="nav-count">5</span>}
                  </Link>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Button variant="ghost" className="w-full justify-start" asChild>
            <Link to="/guide" target="_blank" rel="noreferrer">
              <CircleHelp />
              User guide
            </Link>
          </Button>
          {demo ? (
            <select
              aria-label="Demonstration workspace"
              value={role}
              onChange={(event) =>
                navigate({
                  to: "/demo/$role/$section",
                  params: { role: event.target.value, section: "dashboard" },
                })
              }
            >
              <option value="admin">Super administrator demo</option>
              <option value="client">Client organisation demo</option>
              <option value="assessor">Assessor demo</option>
            </select>
          ) : (
            <Button variant="ghost" className="w-full justify-start" onClick={signOut}>
              <LogOut />
              Sign out
            </Button>
          )}
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-menu"
              aria-label="Open navigation"
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </Button>
            <div className="breadcrumb">
              <span>Workspace</span>
              <ChevronRight size={12} />
              <strong>
                {role === "admin"
                  ? "Platform overview"
                  : role === "assessor"
                    ? "Assessor workspace"
                    : "Organisation overview"}
              </strong>
            </div>
          </div>
          <div className="topbar-actions">
            <label className="search-box">
              <Search size={15} />
              <input
                aria-label="Search navigation"
                placeholder="Search pages"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <Button variant="ghost" size="icon" aria-label="User guide" asChild>
              <Link to="/guide" target="_blank" rel="noreferrer">
                <CircleHelp size={17} />
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              onClick={() => setNotifications(!notifications)}
            >
              <Bell size={17} />
            </Button>
            <span className="topbar-divider" />
            {demo ? (
              <Link to="/auth" className="account">
                <span className="avatar">BS</span>
                <span className="account-details">
                  <strong>Backspace Admin</strong>
                  <small>Viewing demo data</small>
                </span>
                <ChevronDown size={13} />
              </Link>
            ) : (
              <div className="account">
                <span className="avatar">{(name || "Account").slice(0, 2).toUpperCase()}</span>
                <span className="account-details">
                  <strong>{name || "My account"}</strong>
                  <small>{roleLabel}</small>
                </span>
                <Button variant="ghost" size="icon" aria-label="Sign out" onClick={signOut}>
                  <LogOut size={14} />
                </Button>
              </div>
            )}
          </div>
          {notifications && (
            <div className="notice-popover">
              <strong>Notifications</strong>
              <p>
                {demo
                  ? "Demonstration: Nexus Payments is awaiting assessment review."
                  : "You have no new notifications."}
              </p>
            </div>
          )}
        </header>
        <main className="content">
          {children}
          <footer className="app-footer">
            <span>© 2026 Backspace AI Trust</span>
            <span>{demo ? "Demonstration environment, " : ""}BATI v1.2</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
