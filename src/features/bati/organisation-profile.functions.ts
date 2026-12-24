import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const organisationProfileSchema = z.object({
  legal_name: z.string().trim().max(200),
  trading_name: z.string().trim().max(200),
  country: z.string().trim().min(1).max(100),
  regulated_entity: z.boolean().nullable(),
  regulators: z.string().trim().max(500),
  head_office: z.string().trim().max(300),
});
export type OrganisationProfile = z.infer<typeof organisationProfileSchema>;

/** Organisation administrators (or platform super admins) edit the client profile. */
export const updateOrganisationProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organization_id: z.uuid(), profile: organisationProfileSchema }))
  .handler(async ({ data, context }) => {
    const result = await (context.supabase as any).rpc("update_organisation_profile", {
      _organization_id: data.organization_id,
      _profile: data.profile,
    });
    if (result.error) throw new Error(result.error.message);
    return { success: true };
  });

/** Organisation administrators save the AI governance RACI (validated by the database). */
export const updateOrganisationRaci = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      organization_id: z.uuid(),
      raci: z.record(
        z.string().max(80),
        z.record(z.string().max(40), z.enum(["", "R", "A", "C", "I", "R/A"])),
      ),
    }),
  )
  .handler(async ({ data, context }) => {
    const result = await (context.supabase as any).rpc("update_organisation_raci", {
      _organization_id: data.organization_id,
      _raci: data.raci,
    });
    if (result.error) throw new Error(result.error.message);
    return { success: true };
  });

/** Counts behind the organisation setup checklist, read under the caller's row-level security. */
export const getSetupChecklist = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organization_id: z.uuid() }))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const org = data.organization_id;
    const count = async (table: string, filter: (q: any) => any = (q) => q) => {
      const r = await filter(
        db.from(table).select("id", { count: "exact", head: true }).eq("organization_id", org),
      );
      return r.error ? 0 : (r.count ?? 0);
    };
    const [profile, members, invitations, regulations, aiSystems, reports] = await Promise.all([
      db.from("organizations").select("legal_name,country").eq("id", org).maybeSingle(),
      count("organization_members"),
      count("user_invitations"),
      count("regulatory_mappings"),
      count("ai_systems"),
      count("bati_issued_reports"),
    ]);
    return {
      profileComplete: !!profile.data?.legal_name?.trim(),
      teamInvited: members > 1 || invitations > 0,
      regulationsLoaded: regulations > 0,
      aiSystemsAdded: aiSystems > 0,
      reportsIssued: reports > 0,
    };
  });
