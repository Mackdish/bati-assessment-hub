// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const env = {
  url: process.env["SUPABASE_URL"],
  anon: process.env["SUPABASE_ANON_KEY"],
  serviceRole: process.env["SUPABASE_SERVICE_ROLE_KEY"],
  fixtureIds: process.env["BATI_RLS_ORG_B_RESOURCE_IDS"],
  clientEmail: process.env["BATI_RLS_CLIENT_EMAIL"],
  clientPassword: process.env["BATI_RLS_CLIENT_PASSWORD"],
  orgA: process.env["BATI_RLS_ORG_A_ID"],
  orgB: process.env["BATI_RLS_ORG_B_ID"],
  otherUserId: process.env["BATI_RLS_OTHER_USER_ID"],
  soleAdminEmail: process.env["BATI_RLS_SOLE_ADMIN_EMAIL"],
  soleAdminPassword: process.env["BATI_RLS_SOLE_ADMIN_PASSWORD"],
  viewerRoleId: process.env["BATI_RLS_VIEWER_ROLE_ID"],
};
const configured = Object.values(env).every(Boolean);
const resourceIds = env.fixtureIds ? (JSON.parse(env.fixtureIds) as Record<string, string>) : {};
const integration = describe.skipIf(!configured);

let client: SupabaseClient;
let soleAdmin: SupabaseClient;
let fixtureVerifier: SupabaseClient;
beforeAll(async () => {
  if (!configured) return;
  client = createClient(env.url!, env.anon!, { auth: { persistSession: false } });
  soleAdmin = createClient(env.url!, env.anon!, { auth: { persistSession: false } });
  fixtureVerifier = createClient(env.url!, env.serviceRole!, { auth: { persistSession: false } });
  const [clientAuth, adminAuth] = await Promise.all([
    client.auth.signInWithPassword({ email: env.clientEmail!, password: env.clientPassword! }),
    soleAdmin.auth.signInWithPassword({
      email: env.soleAdminEmail!,
      password: env.soleAdminPassword!,
    }),
  ]);
  expect(clientAuth.error).toBeNull();
  expect(adminAuth.error).toBeNull();
});

integration("authenticated organisation isolation (requires dedicated Supabase fixtures)", () => {
  const resources = [
    "assessments",
    "evidence_records",
    "ai_systems",
    "model_registry",
    "vendors",
    "incidents",
    "remediation_actions",
    "regulatory_mappings",
    "bati_report_snapshots",
    "bati_certifications",
  ] as const;

  it.each(resources)("client in org A cannot read or update org B %s", async (table) => {
    const fixtureId = resourceIds[table];
    expect(fixtureId, `Missing seeded org B fixture ID for ${table}`).toBeTruthy();
    const seeded = await (fixtureVerifier as any)
      .from(table)
      .select("id")
      .eq("id", fixtureId)
      .eq("organization_id", env.orgB!)
      .single();
    expect(seeded.error).toBeNull();
    const read = await (client as any)
      .from(table)
      .select("id")
      .eq("id", fixtureId)
      .eq("organization_id", env.orgB!);
    if (read.error) expect(read.error.code).toMatch(/42501|PGRST/);
    else expect(read.data).toEqual([]);

    const write = await (client as any)
      .from(table)
      .update({ updated_at: new Date().toISOString() })
      .eq("id", fixtureId)
      .eq("organization_id", env.orgB!)
      .select("id");
    if (write.error) expect(write.error.code).toMatch(/42501|PGRST/);
    else expect(write.data).toEqual([]);
  });

  it("does not expose other members, invitations, assignments, audit or assessment history to clients", async () => {
    const checks = await Promise.all([
      (client as any)
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", env.orgA!)
        .neq("user_id", (await client.auth.getUser()).data.user!.id),
      (client as any).from("user_invitations").select("id").eq("organization_id", env.orgA!),
      (client as any)
        .from("assessment_assignments")
        .select("id")
        .eq("assessor_id", env.otherUserId!),
      (client as any).from("assessment_history").select("id").eq("actor_id", env.otherUserId!),
      (client as any).from("audit_logs").select("id").eq("organization_id", env.orgA!),
      (client as any).from("profiles").select("id").eq("id", env.otherUserId!),
      (client as any).from("user_roles").select("id").eq("user_id", env.otherUserId!),
    ]);
    for (const result of checks) {
      if (result.error) expect(result.error.code).toMatch(/42501|PGRST/);
      else expect(result.data).toEqual([]);
    }
  });

  it("prevents the sole organisation administrator from demoting or removing themselves", async () => {
    const user = (await soleAdmin.auth.getUser()).data.user;
    expect(user).toBeTruthy();
    const demote = await soleAdmin.rpc("set_organisation_member_role", {
      _organization_id: env.orgA!,
      _user_id: user!.id,
      _role_id: env.viewerRoleId!,
    });
    expect(demote.error).not.toBeNull();
    expect(demote.error?.message).toMatch(/at least one administrator/i);

    const remove = await soleAdmin.rpc("remove_organisation_member", {
      _organization_id: env.orgA!,
      _user_id: user!.id,
    });
    expect(remove.error).not.toBeNull();
    expect(remove.error?.message).toMatch(
      /retain at least one administrator|transfer administrator/i,
    );
  });
});
