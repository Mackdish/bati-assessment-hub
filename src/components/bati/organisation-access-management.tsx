import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Panel, Empty } from "./primitives";
import { AuditLog } from "./audit-log";
import {
  assignOrganisationRole,
  createOrganisationRole,
  getOrganisationAdminData,
  inviteOrganisationMember,
  removeOrganisationMember,
} from "@/features/bati/access.functions";

const permissionGroups = [
  {
    label: "Assessments",
    items: [
      ["assessment.read", "View assessments"],
      ["assessment.create", "Create assessments"],
      ["assessment.update", "Edit assessments"],
      ["assessment.assign", "Assign assessors"],
    ],
  },
  {
    label: "Evidence",
    items: [
      ["evidence.read", "View evidence"],
      ["evidence.create", "Add evidence"],
      ["evidence.update", "Edit evidence"],
      ["evidence.delete", "Delete evidence"],
    ],
  },
  {
    label: "Governance registers",
    items: [
      ["governance.read", "View governance registers"],
      ["governance.create", "Create records"],
      ["governance.update", "Edit records"],
      ["governance.delete", "Delete records"],
    ],
  },
  {
    label: "Organisation",
    items: [
      ["reports.read", "View reports"],
      ["users.read", "View members"],
      ["users.invite", "Invite members"],
      ["users.manage", "Manage members"],
      ["roles.manage", "Manage roles"],
      ["settings.manage", "Manage settings"],
    ],
  },
] as const;

type SelectablePermission = (typeof permissionGroups)[number]["items"][number][0];

export function OrganisationAccessManagement({
  organizations,
}: {
  organizations: Array<{ id: string; name: string }>;
}) {
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const queryClient = useQueryClient();
  const load = useServerFn(getOrganisationAdminData);
  const createRole = useServerFn(createOrganisationRole);
  const assignRole = useServerFn(assignOrganisationRole);
  const removeMember = useServerFn(removeOrganisationMember);
  const invite = useServerFn(inviteOrganisationMember);
  const queryKey = ["bati", "organisation-access", organizationId];
  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => load({ data: { organizationId } }),
    enabled: Boolean(organizationId),
  });
  const [tab, setTab] = useState<"members" | "roles" | "invitations">("members");
  const [email, setEmail] = useState(""),
    [inviteRole, setInviteRole] = useState("");
  const [roleName, setRoleName] = useState(""),
    [roleDescription, setRoleDescription] = useState("");
  const [permissions, setPermissions] = useState<SelectablePermission[]>([
    "assessment.read",
    "evidence.read",
    "reports.read",
  ]);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [failure, setFailure] = useState("");
  const roles = data?.roles ?? [];
  const members = data?.members ?? [];
  const invitations = data?.invitations ?? [];
  const activeRoles = useMemo(() => roles.filter((role) => role.is_active), [roles]);
  async function refresh() {
    await queryClient.invalidateQueries({ queryKey });
    await queryClient.invalidateQueries({ queryKey: ["bati", "workspace"] });
  }
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setFailure("");
    setMessage("");
    try {
      await action();
      setMessage(success);
      await refresh();
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : "The action could not be completed.");
    } finally {
      setBusy(false);
    }
  }
  async function submitRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const slug = roleName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    await run(async () => {
      await createRole({
        data: { organizationId, name: roleName, slug, description: roleDescription, permissions },
      });
      setRoleName("");
      setRoleDescription("");
    }, "Custom role created.");
  }
  async function submitInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!inviteRole) {
      setFailure("Choose a role for this invitation.");
      return;
    }
    await run(async () => {
      await invite({
        data: { organizationId, roleId: inviteRole, email, origin: window.location.origin },
      });
      setEmail("");
    }, "Invitation sent.");
  }
  if (isLoading)
    return (
      <Panel title="Organisation access">
        <p className="text-sm text-muted-foreground">Loading members and roles…</p>
      </Panel>
    );
  if (error)
    return (
      <Panel title="Organisation access">
        <p role="alert" className="form-error">
          {error instanceof Error ? error.message : "Unable to load organisation access."}
        </p>
      </Panel>
    );
  if (!data) return null;
  if (!organizationId)
    return (
      <Panel title="Organisation access">
        <p className="text-sm text-muted-foreground">No organisation is available.</p>
      </Panel>
    );

  return (
    <div className="space-y-6">
      <div className="page-heading">
        <div>
          <h1>Users and access</h1>
          <p>Manage members, invitations and organisation-specific roles.</p>
        </div>
        <label className="field min-w-56">
          Organisation
          <select
            value={organizationId}
            onChange={(event) => setOrganizationId(event.target.value)}
          >
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {failure && (
        <p role="alert" className="form-error">
          {failure}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-emerald-700">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        {(["members", "roles", "invitations"] as const).map((value) => (
          <Button
            key={value}
            size="sm"
            variant={tab === value ? "default" : "outline"}
            onClick={() => setTab(value)}
          >
            {value === "members"
              ? "Members"
              : value === "roles"
                ? "Roles and permissions"
                : "Pending invitations"}
          </Button>
        ))}
      </div>
      {tab === "members" && (
        <Panel
          title={`Organisation members (${members.length})`}
          subtitle="Each member receives one organisation-scoped role."
        >
          {!members.length ? (
            <Empty
              title="No members found"
              description="The organisation creator should appear here as its first administrator."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="p-3">Member</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Joined</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr className="border-b last:border-0" key={member.user_id}>
                      <td className="p-3 font-medium">
                        {member.display_name || "BATI user"}
                        <small className="block text-muted-foreground">{member.user_id}</small>
                      </td>
                      <td className="p-3">
                        <select
                          className="h-9 rounded-md border bg-background px-2"
                          value={member.role_id || ""}
                          disabled={busy || !member.role_id}
                          aria-label={`Role for ${member.display_name}`}
                          onChange={(event) =>
                            void run(
                              () =>
                                assignRole({
                                  data: {
                                    organizationId,
                                    userId: member.user_id,
                                    roleId: event.target.value,
                                  },
                                }),
                              "Member role updated.",
                            )
                          }
                        >
                          <option value="" disabled>
                            Unassigned
                          </option>
                          {activeRoles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3 text-muted-foreground">
                        {new Date(member.created_at).toLocaleDateString()}
                      </td>
                      <td className="p-3 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={
                            busy ||
                            (member.role_slug === "organisation_admin" &&
                              members.filter((item) => item.role_slug === "organisation_admin")
                                .length === 1)
                          }
                          onClick={() => {
                            if (
                              window.confirm(
                                `Remove ${member.display_name || "this member"} from the organisation?`,
                              )
                            )
                              void run(
                                () =>
                                  removeMember({
                                    data: { organizationId, userId: member.user_id },
                                  }),
                                "Member removed.",
                              );
                          }}
                        >
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <form
            onSubmit={submitInvite}
            className="mt-6 grid gap-3 rounded-lg border p-4 md:grid-cols-[1fr_220px_auto] md:items-end"
          >
            <label className="field">
              Invite by email
              <input
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="colleague@company.com"
              />
            </label>
            <label className="field">
              Assign role
              <select
                required
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value)}
              >
                <option value="">Choose a role</option>
                {activeRoles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? "Sending…" : "Send invitation"}
            </Button>
          </form>
        </Panel>
      )}
      {tab === "roles" && (
        <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
          <Panel
            title="Organisation roles"
            subtitle="Default roles are protected. Custom roles belong only to this organisation."
          >
            <div className="space-y-3">
              {roles.map((role) => (
                <article key={role.id} className="rounded-lg border p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <strong>{role.name}</strong>
                      {role.is_system && (
                        <span className="ml-2 rounded bg-muted px-2 py-1 text-xs">Default</span>
                      )}
                      <p className="mt-1 text-sm text-muted-foreground">
                        {role.description || "No description"}
                      </p>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {members.filter((member) => member.role_id === role.id).length} members
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    {role.permissions.includes("manage_all")
                      ? "All organisation permissions"
                      : role.permissions.length + " permissions"}
                  </p>
                </article>
              ))}
            </div>
          </Panel>
          <Panel title="Create custom role" subtitle="Choose only the permissions this role needs.">
            <form className="space-y-4" onSubmit={submitRole}>
              <label className="field">
                Role name
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={roleName}
                  onChange={(event) => setRoleName(event.target.value)}
                  placeholder="Compliance reviewer"
                />
              </label>
              <label className="field">
                Description
                <textarea
                  rows={2}
                  maxLength={500}
                  value={roleDescription}
                  onChange={(event) => setRoleDescription(event.target.value)}
                  placeholder="What this role is responsible for"
                />
              </label>
              <div className="space-y-4">
                {permissionGroups.map((group) => (
                  <fieldset key={group.label} className="space-y-2">
                    <legend className="text-sm font-semibold">{group.label}</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {group.items.map(([key, label]) => (
                        <label key={key} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={permissions.includes(key)}
                            onChange={(event) =>
                              setPermissions((current) =>
                                event.target.checked
                                  ? [...current, key]
                                  : current.filter((item) => item !== key),
                              )
                            }
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
              <Button type="submit" disabled={busy || !roleName.trim() || !permissions.length}>
                {busy ? "Saving…" : "Create role"}
              </Button>
            </form>
          </Panel>
        </div>
      )}
      {tab === "invitations" && (
        <Panel
          title="Pending invitations"
          subtitle="Invitations expire after the configured validity period."
        >
          {invitations.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="p-3">Email</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Sent</th>
                    <th className="p-3">Expires</th>
                  </tr>
                </thead>
                <tbody>
                  {invitations.map((item) => (
                    <tr key={item.id} className="border-b">
                      <td className="p-3">{item.email}</td>
                      <td className="p-3">
                        {roles.find((role) => role.id === item.role_id)?.name || "Role unavailable"}
                      </td>
                      <td className="p-3">{new Date(item.created_at).toLocaleDateString()}</td>
                      <td className="p-3">{new Date(item.expires_at).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title="No pending invitations"
              description="Invitations sent by organisation administrators will appear here."
            />
          )}
        </Panel>
      )}
      {organizationId && <AuditLog scope="organisation" organisationId={organizationId} />}
    </div>
  );
}
