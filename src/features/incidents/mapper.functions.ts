import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { incidentMapperInput, resolveSuggestions, type ControlSuggestion } from "./mapper";
import { sourceMethodology } from "@/features/assessments/model";

export const suggestIncidentControls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => incidentMapperInput.parse(d))
  .handler(
    async ({ data, context }): Promise<{ suggestions: ControlSuggestion[]; error?: string }> => {
      const db = context.supabase as any;
      const [assessor, admin] = await Promise.all([
        db.rpc("has_role", { _user_id: context.userId, _role: "assessor" }),
        db.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
      ]);
      if (!assessor.data && !admin.data) throw new Error("Assessor access required");
      const controls = sourceMethodology.controls.map((c: any) => ({
        control_id: c.control_id as string,
        requirement: c.requirement as string,
        control_area: c.control_area as string,
      }));
      const catalogue = controls
        .map((c) => `${c.control_id} | ${c.control_area} | ${c.requirement}`)
        .join("\n");
      const { runWorkersAiJson, WorkersAiUnavailableError } =
        await import("@/features/ai/workers-ai.server");
      try {
        const parsed = await runWorkersAiJson({
          system:
            "You are a BATI AI-governance assessor assistant. Given an incident description, pick the 3 to 8 BATI controls from the catalogue whose failure or weakness most plausibly contributed to, or should have prevented or detected, the incident. Use only control codes from the catalogue, copied exactly. Explain each match in one or two plain sentences tied to the incident facts. These are suggestions for a human assessor, not findings. Respond only with JSON matching the schema.",
          user: `Control catalogue (code | area | requirement):\n${catalogue}\n\nIncident description:\n${data.description}`,
          schema: {
            type: "object",
            required: ["suggestions"],
            properties: {
              suggestions: {
                type: "array",
                items: {
                  type: "object",
                  required: ["control_id", "relevance", "explanation"],
                  properties: {
                    control_id: { type: "string" },
                    relevance: { type: "string", enum: ["High", "Medium", "Low"] },
                    explanation: { type: "string" },
                  },
                },
              },
            },
          },
        });
        const suggestions = resolveSuggestions(parsed, controls);
        return suggestions.length
          ? { suggestions }
          : {
              suggestions: [],
              error:
                "No matching controls were suggested. Try adding more detail about what happened.",
            };
      } catch (error) {
        if (error instanceof WorkersAiUnavailableError)
          return {
            suggestions: [],
            error:
              "AI suggestions are not configured for this deployment. Ask your administrator to add the Workers AI binding.",
          };
        console.error("incident mapper Workers AI error", error);
        const message = error instanceof Error ? error.message : "";
        return {
          suggestions: [],
          error: /429|rate|capacity|neuron/i.test(message)
            ? "The AI service is busy or its daily allowance is used up. Please try again later."
            : "The AI service could not complete this request. Please try again.",
        };
      }
    },
  );
