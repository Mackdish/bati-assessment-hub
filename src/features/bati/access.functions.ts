import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const dbPermissions = [
  "assessment.read",
  "assessment.create",
  "assessment.update",
  "assessment.assign",
  "evidence.read",
  "evidence.create",
  "evidence.update",
  "evidence.delete",
  "governance.read",
  "governance.create",
  "governance.update",
  "governance.delete",
  "reports.read",
  "users.read",
  "users.invite",
  "users.manage",
  "roles.manage",
  "settings.manage",
  "manage_all",
] as const;

export const getOrganisationAdminData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organizationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { data: payload, error } = await (context.supabase as any).rpc(
      "get_organisation_admin_data",
      { _organization_id: data.organizationId },
    );
    if (error) throw new Error(error.message);
    return payload as {
      roles: Array<{
        id: string;
        name: string;
        slug: string;
        description: string;
        permissions: string[];
        is_system: boolean;
        is_active: boolean;
      }>;
      members: Array<{
        user_id: string;
        role_id: string;
        created_at: string;
        display_name: string;
        role_name: string;
        role_slug: string;
      }>;
      invitations: Array<{
        id: string;
        email: string;
        role_id: string;
        expires_at: string;
        created_at: string;
      }>;
    };
  });

export const createOrganisationRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      organizationId: z.string().uuid(),
      name: z.string().trim().min(2).max(80),
      slug: z
        .string()
        .trim()
        .regex(/^[a-z0-9][a-z0-9_-]{1,79}$/),
      description: z.string().trim().max(500).default(""),
      permissions: z.array(z.enum(dbPermissions)).max(dbPermissions.length),
    }),
  )
  .handler(async ({ data, context }) => {
    const { data: id, error } = await (context.supabase as any).rpc("create_organisation_role", {
      _organization_id: data.organizationId,
      _name: data.name,
      _slug: data.slug,
      _description: data.description,
      _permissions: data.permissions,
    });
    if (error) throw new Error(error.message);
    return { id };
  });

export const assignOrganisationRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      organizationId: z.string().uuid(),
      userId: z.string().uuid(),
      roleId: z.string().uuid(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any).rpc("set_organisation_member_role", {
      _organization_id: data.organizationId,
      _user_id: data.userId,
      _role_id: data.roleId,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const removeOrganisationMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organizationId: z.string().uuid(), userId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any).rpc("remove_organisation_member", {
      _organization_id: data.organizationId,
      _user_id: data.userId,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

export const inviteOrganisationMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      organizationId: z.string().uuid(),
      roleId: z.string().uuid(),
      email: z.email().transform((value) => value.toLowerCase()),
      origin: z.url(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { data: allowed, error: permissionError } = await (context.supabase as any).rpc(
      "is_org_admin",
      { _org: data.organizationId, _user: context.userId },
    );
    if (permissionError || !allowed) throw new Error("Organisation administrator access required");
    const { getRequest } = await import("@tanstack/react-start/server");
    const requestOrigin = getRequest().headers.get("origin");
    const origin = new URL(data.origin);
    if (!requestOrigin || origin.origin !== requestOrigin)
      throw new Error("Invalid invitation destination");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const row = await (supabaseAdmin as any)
      .from("user_invitations")
      .insert({
        email: data.email,
        role: "client",
        organization_id: data.organizationId,
        role_id: data.roleId,
        invited_by: context.userId,
      })
      .select("id")
      .single();
    if (row.error) throw new Error(row.error.message);

    const invitation = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, {
      redirectTo: `${origin.origin}/accept-invitation?invitation=${row.data.id}`,
    });
    if (invitation.error) {
      await (supabaseAdmin as any).from("user_invitations").delete().eq("id", row.data.id);
      throw new Error(invitation.error.message);
    }
    await (supabaseAdmin as any).from("audit_logs").insert({
      actor_id: context.userId,
      organization_id: data.organizationId,
      action: "Invited organisation member",
    });
    return { success: true };
  });

export const acceptOrganisationInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ invitationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { data: organizationId, error } = await (context.supabase as any).rpc(
      "accept_organisation_invitation",
      { _invitation_id: data.invitationId },
    );
    if (error) throw new Error(error.message);
    return { organizationId };
  });

const platformRoles = ["super_admin", "assessor", "client"] as const;

export const acceptPlatformInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ invitationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    // The RPC checks the caller's verified email, the invitation's expiry and
    // single use, and grants only what the invitation row says.
    const { data: result, error } = await (context.supabase as any).rpc(
      "accept_platform_invitation",
      { _invitation_id: data.invitationId },
    );
    if (error) throw new Error(error.message);
    const parsed = z
      .object({ role: z.enum(platformRoles), organization_id: z.string().uuid().nullable() })
      .parse(result);
    return { role: parsed.role, organizationId: parsed.organization_id };
  });
