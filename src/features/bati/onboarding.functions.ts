import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { organisationInput } from "./onboarding";

export const createOrganisation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(organisationInput)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("create_bati_organisation", {
      _request_id: data.requestId,
      _name: data.name,
      _sector: data.sector,
      _country: data.country,
    });
    if (result.error) throw new Error(result.error.message);
    return { id: result.data };
  });
