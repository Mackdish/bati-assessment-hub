import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, RefreshCw, Save, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { inviteUser } from "@/features/bati/data.functions";
import { sourceMethodology } from "@/features/assessments/model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel, Empty } from "./primitives";

type Section = "configuration" | "users" | "audit-logs" | "settings";
type Row = any;
const platformRoles = ["super_admin", "assessor", "client"] as const;
const settingDefaults = [
  {
    key: "platform_name",
    label: "Platform name",
    description: "Name displayed across BATI.",
    value: "Backspace AI Trust",
  },
  {
    key: "support_email",
    label: "Support email",
    description: "Contact address shown to platform users.",
    value: "",
  },
  {
    key: "default_invitation_validity_days",
    label: "Invitation validity (days)",
    description: "Default invitation lifetime.",
    value: "7",
  },
  {
    key: "maintenance_mode",
    label: "Maintenance mode",
    description: "Temporarily show a maintenance notice to users.",
    value: "false",
  },
  {
    key: "notification_email_from",
    label: "Notification email sender",
    description:
      "Sender for notification emails, e.g. BATI <notifications@mail.yourdomain.com>. The domain must be verified in Resend. Leave empty for in-app notifications only.",
    value: "",
  },
  {
    key: "app_base_url",
    label: "Platform address",
    description: "Public address of the platform, used for links in notification emails.",
    value: "https://bati.macknonvulimu.workers.dev",
  },
  {
    key: "allow_self_service_organisations",
    label: "Self-service organisation creation",
    description: "Allow new customers to create their own organisation.",
    value: "true",
  },
];
function Notice({ error, success }: { error: string; success: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm text-emerald-700">
          {success}
        </p>
      )}
    </>
  );
}
function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left">
            {headers.map((h) => (
              <th key={h} className="p-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function PlatformAdminWorkspace({ section }: { section: Section }) {
  const [search, setSearch] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const [inviteEmail, setInviteEmail] = useState(""),
    [inviteRole, setInviteRole] = useState<"super_admin" | "assessor" | "client">("assessor");
  const [settings, setSettings] = useState<Record<string, string>>({});
  const queryClient = useQueryClient();
  const sendInvite = useServerFn(inviteUser);
  const queryKey = ["bati", "platform-admin", section];
  const { data, isLoading, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      if (section === "users") {
        const [profiles, roles] = await Promise.all([
          supabase
            .from("profiles")
            .select("id,display_name,created_at,updated_at")
            .order("created_at", { ascending: false }),
          supabase.from("user_roles").select("user_id,role"),
        ]);
        if (profiles.error) throw profiles.error;
        if (roles.error) throw roles.error;
        return { profiles: profiles.data ?? [], roles: roles.data ?? [] };
      }
      if (section === "audit-logs") {
        const r = await supabase
          .from("audit_logs")
          .select("id,actor_id,organization_id,action,created_at")
          .order("created_at", { ascending: false })
          .limit(500);
        if (r.error) throw r.error;
        return r.data ?? [];
      }
      return null;
    },
    enabled: section === "users" || section === "audit-logs",
    staleTime: 15000,
  });
  useEffect(() => {
    if (section !== "settings") return;
    let active = true;
    (async () => {
      const r = await supabase.from("platform_settings" as any).select("key,value,description");
      if (!active) return;
      if (r.error) {
        setError(r.error.message);
        return;
      }
      const rows = (r.data ?? []) as Row[];
      setSettings(
        Object.fromEntries(
          settingDefaults.map((d) => [
            d.key,
            String(rows.find((x) => x.key === d.key)?.value ?? d.value),
          ]),
        ),
      );
    })();
    return () => {
      active = false;
    };
  }, [section]);
  const users = useMemo(() => {
    const profiles = (data as any)?.profiles ?? [],
      roles = (data as any)?.roles ?? [];
    return profiles
      .map((p: Row) => ({
        ...p,
        roles: roles.filter((r: Row) => r.user_id === p.id).map((r: Row) => r.role),
      }))
      .filter((p: Row) =>
        [p.display_name, p.id, ...p.roles].join(" ").toLowerCase().includes(search.toLowerCase()),
      );
  }, [data, search]);
  const logs = useMemo(
    () =>
      (Array.isArray(data) ? data : []).filter((r: Row) =>
        [r.action, r.actor_id, r.organization_id]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [data, search],
  );
  async function refresh() {
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ["bati", "workspace"] });
  }
  async function invite(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await sendInvite({
        data: { email: inviteEmail, role: inviteRole, origin: window.location.origin },
      });
      setInviteEmail("");
      setSuccess("Invitation sent. The user will receive a secure sign-in link.");
      await refresh();
    } catch (e: any) {
      setError(e.message ?? "Unable to invite user.");
    } finally {
      setBusy(false);
    }
  }
  async function changeRole(userId: string, role: string, checked: boolean) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (checked) {
        const r = await supabase.from("user_roles").insert({ user_id: userId, role: role as any });
        if (r.error) throw r.error;
      } else {
        const r = await supabase
          .from("user_roles")
          .delete()
          .eq("user_id", userId)
          .eq("role", role as any);
        if (r.error) throw r.error;
      }
      setSuccess("Platform role updated.");
      await refresh();
    } catch (e: any) {
      setError(e.message ?? "Unable to update platform role.");
    } finally {
      setBusy(false);
    }
  }
  async function saveSettings() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const { data: userResult, error: authError } = await supabase.auth.getUser();
      if (authError || !userResult.user)
        throw new Error("Your session has expired. Sign in again.");
      const rows = settingDefaults.map((d) => ({
        key: d.key,
        value: settings[d.key] ?? d.value,
        description: d.description,
        updated_by: userResult.user.id,
        updated_at: new Date().toISOString(),
      }));
      const r = await supabase.from("platform_settings" as any).upsert(rows, { onConflict: "key" });
      if (r.error) throw r.error;
      setSuccess("Platform settings saved.");
      await refresh();
    } catch (e: any) {
      setError(
        e.message ??
          "Unable to save settings. Apply migration 0012 first if the settings table is missing.",
      );
    } finally {
      setBusy(false);
    }
  }

  const title =
    section === "configuration"
      ? "BATI configuration"
      : section === "users"
        ? "Platform user management"
        : section === "audit-logs"
          ? "Audit logs"
          : "Platform settings";
  const description =
    section === "configuration"
      ? "Review the active BATI assessment methodology, service areas and control catalogue."
      : section === "users"
        ? "Invite platform users and manage their platform-level roles. Organisation roles remain managed within each organisation."
        : section === "audit-logs"
          ? "Review recent platform and organisation activity recorded by BATI."
          : "Manage global platform defaults and operational preferences.";
  return (
    <div className="space-y-6">
      <div className="page-heading">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {section !== "configuration" && (
          <Button variant="outline" onClick={() => void refresh()} disabled={isLoading}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        )}
      </div>
      <Notice error={error} success={success} />
      {section === "configuration" && <ConfigurationPanel />}
      {section === "users" && (
        <>
          <Panel
            title="Invite platform user"
            subtitle="Invitations are sent by email and recorded in the audit trail."
          >
            <form
              onSubmit={invite}
              className="grid gap-3 md:grid-cols-[1fr_220px_auto] md:items-end"
            >
              <label className="field">
                Email address
                <Input
                  required
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="person@company.com"
                />
              </label>
              <label className="field">
                Platform role
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as any)}>
                  <option value="assessor">Assessor</option>
                  <option value="client">Client</option>
                  <option value="super_admin">Super administrator</option>
                </select>
              </label>
              <Button type="submit" disabled={busy}>
                <UserPlus className="mr-2 h-4 w-4" />
                {busy ? "Sending…" : "Send invitation"}
              </Button>
            </form>
          </Panel>
          <Panel
            title={`Registered users (${users.length})`}
            subtitle="Platform roles grant access to platform-wide workspaces."
          >
            <div className="mb-4 max-w-sm relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search users by name, ID or role"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Loading users…</p>
            ) : users.length ? (
              <Table headers={["User", "Platform roles", "Manage roles"]}>
                {users.map((u: Row) => (
                  <tr key={u.id} className="border-b last:border-0">
                    <td className="p-3">
                      <strong>{u.display_name || "BATI user"}</strong>
                      <small className="block text-muted-foreground">{u.id}</small>
                    </td>
                    <td className="p-3">
                      {u.roles.length ? u.roles.join(", ") : "No platform role"}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-3">
                        {platformRoles.map((role) => (
                          <label key={role} className="flex items-center gap-1.5 text-xs">
                            <input
                              type="checkbox"
                              checked={u.roles.includes(role)}
                              disabled={busy}
                              onChange={(e) => void changeRole(u.id, role, e.target.checked)}
                            />
                            {role.replace("_", " ")}
                          </label>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty
                title="No users found"
                description="Users with a BATI profile will appear here after registration or invitation."
              />
            )}
          </Panel>
        </>
      )}
      {section === "audit-logs" && (
        <Panel
          title={`Activity history (${logs.length})`}
          subtitle="Latest 500 records, newest first. Audit entries are read-only."
        >
          <div className="mb-4 max-w-sm relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search action, actor or organisation"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading audit history…</p>
          ) : logs.length ? (
            <Table headers={["Time", "Action", "Actor", "Organisation"]}>
              {logs.map((r: Row) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="p-3 whitespace-nowrap">
                    {new Date(r.created_at).toLocaleString()}
                  </td>
                  <td className="p-3">{r.action}</td>
                  <td className="p-3 font-mono text-xs">{r.actor_id ?? "System"}</td>
                  <td className="p-3 font-mono text-xs">{r.organization_id ?? "Platform"}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty
              title="No audit events"
              description="Activity will appear here as administrators and users work in BATI."
            />
          )}
        </Panel>
      )}
      {section === "settings" && (
        <>
          <Panel
            title="Platform preferences"
            subtitle="These settings apply across the BATI platform."
          >
            <div className="space-y-5">
              {settingDefaults.map((d) => (
                <div
                  key={d.key}
                  className="grid gap-2 border-b pb-4 last:border-0 md:grid-cols-[minmax(0,1fr)_minmax(240px,360px)] md:items-center"
                >
                  <div>
                    <label className="font-medium" htmlFor={d.key}>
                      {d.label}
                    </label>
                    <p className="text-sm text-muted-foreground">{d.description}</p>
                  </div>
                  {d.key === "maintenance_mode" || d.key === "allow_self_service_organisations" ? (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        id={d.key}
                        type="checkbox"
                        checked={settings[d.key] === "true"}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, [d.key]: String(e.target.checked) }))
                        }
                      />
                      {settings[d.key] === "true" ? "Enabled" : "Disabled"}
                    </label>
                  ) : (
                    <Input
                      id={d.key}
                      type={
                        d.key === "default_invitation_validity_days"
                          ? "number"
                          : d.key === "support_email"
                            ? "email"
                            : "text"
                      }
                      min={d.key === "default_invitation_validity_days" ? 1 : undefined}
                      max={d.key === "default_invitation_validity_days" ? 90 : undefined}
                      value={settings[d.key] ?? ""}
                      onChange={(e) => setSettings((s) => ({ ...s, [d.key]: e.target.value }))}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="mt-5 flex justify-end">
              <Button onClick={saveSettings} disabled={busy}>
                <Save className="mr-2 h-4 w-4" />
                {busy ? "Saving…" : "Save settings"}
              </Button>
            </div>
          </Panel>
          <Panel title="Platform information">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">Application</p>
                <strong>Backspace AI Trust™</strong>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Platform version</p>
                <strong>BATI v1.2</strong>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Authentication</p>
                <strong>Supabase Auth</strong>
              </div>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}

function ConfigurationPanel() {
  const [query, setQuery] = useState(""),
    [expanded, setExpanded] = useState<string | null>(null);
  const services = (sourceMethodology as any).services ?? [],
    controls = (sourceMethodology as any).controls ?? [],
    version = (sourceMethodology as any).version?.name ?? "BATI v1.2";
  const filtered = controls.filter((c: Row) =>
    [c.control_id, c.code, c.control_area, c.name, c.title, c.requirement, c.description, c.service]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <article className="kpi">
          <div className="kpi-top">Methodology version</div>
          <div className="kpi-value">{version}</div>
          <div className="kpi-foot">Current application framework</div>
        </article>
        <article className="kpi">
          <div className="kpi-top">Service areas</div>
          <div className="kpi-value">{services.length || 10}</div>
          <div className="kpi-foot">Defined assessment domains</div>
        </article>
        <article className="kpi">
          <div className="kpi-top">Assessment controls</div>
          <div className="kpi-value">{controls.length || 120}</div>
          <div className="kpi-foot">Controls in source methodology</div>
        </article>
      </div>
      <Panel
        title="Assessment service areas"
        subtitle="The service catalogue currently loaded by the BATI assessment engine."
      >
        {services.length ? (
          <div className="divide-y">
            {services.map((s: any, i: number) => (
              <div
                key={s.id ?? s.code ?? s.name ?? i}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div>
                  <strong>{s.name ?? s.title ?? s}</strong>
                  <p className="text-xs text-muted-foreground">
                    {s.code ?? s.description ?? "BATI assessment service area"}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">Area {i + 1}</span>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title="No service areas found"
            description="The source methodology does not expose a service list in the expected format."
          />
        )}
      </Panel>
      <Panel
        title="Control catalogue"
        subtitle="Search and inspect the active assessment control definitions."
      >
        <div className="mb-4 max-w-md relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search controls by code, title or description"
          />
        </div>
        {filtered.length ? (
          <div className="divide-y">
            {filtered.map((c: Row, i: number) => (
              <article key={c.id ?? c.code ?? i} className="py-3">
                <button
                  className="flex w-full items-start justify-between gap-4 text-left"
                  onClick={() =>
                    setExpanded(expanded === (c.id ?? String(i)) ? null : (c.id ?? String(i)))
                  }
                >
                  <span>
                    <strong className="text-sm">
                      {c.control_id ?? c.code ?? c.reference ?? `Control ${i + 1}`} ·{" "}
                      {c.control_area ?? c.name ?? c.title ?? "Untitled control"}
                    </strong>
                    <small className="mt-1 block text-muted-foreground">
                      {services.find((s: any) => s.id === c.service_id)?.name ??
                        c.service ??
                        c.domain ??
                        "BATI control"}
                    </small>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {expanded === (c.id ?? String(i)) ? "Hide" : "Details"}
                  </span>
                </button>
                {expanded === (c.id ?? String(i)) && (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                    {c.requirement ??
                      c.description ??
                      c.guidance ??
                      "No additional description provided."}
                    {c.minimum_evidence ? `\nMinimum evidence: ${c.minimum_evidence}` : ""}
                    {c.frequency ? `\nReview frequency: ${c.frequency}` : ""}
                    {c.risk_class ? `\nRisk class: ${c.risk_class}` : ""}
                  </p>
                )}
              </article>
            ))}
          </div>
        ) : (
          <Empty title="No matching controls" description="Try another search term." />
        )}
      </Panel>
      <p className="text-xs text-muted-foreground">
        Methodology definitions are currently sourced from the version-controlled BATI framework.
        Editing and publishing a new methodology version requires a versioned framework workflow;
        this screen does not silently modify active assessment criteria.
      </p>
    </>
  );
}
