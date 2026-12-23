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
