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
      const { streamResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
      try {
        const stream = await streamResponse({
          model: "openai/gpt-6.1-sol",
          instructions:
            "You are a BATI AI-governance assessor assistant. Given an incident description, pick the 3 to 8 BATI controls from the catalogue whose failure or weakness most plausibly contributed to, or should have prevented or detected, the incident. Use only control codes from the catalogue. Explain each match in one or two plain sentences tied to the incident facts. These are suggestions for a human assessor, not findings.",
          input: [
            {
              role: "user",
              content: `Control catalogue (code | area | requirement):\n${catalogue}\n\nIncident description:\n${data.description}`,
            },
          ],
          text: {
            format: {
              type: "json_schema",
              name: "control_suggestions",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                required: ["suggestions"],
                properties: {
                  suggestions: {
                    type: "array",
                    items: {
                      type: "object",
                      additionalProperties: false,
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
            },
          },
        } as any);
        let text = "";
        for await (const event of stream as AsyncIterable<any>) {
          if (event?.type === "response.output_text.delta" && typeof event.delta === "string")
            text += event.delta;
        }
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = null;
        }
        const suggestions = resolveSuggestions(parsed, controls);
        return suggestions.length
          ? { suggestions }
          : {
              suggestions: [],
              error:
                "No matching controls were suggested. Try adding more detail about what happened.",
            };
      } catch (error) {
        if (error instanceof GatewayError) {
          console.error("incident mapper gateway error", error.code, error.ids);
          const msg =
            error.code === "payment_required"
              ? "AI credits are exhausted for this workspace. Add credits and try again."
              : error.code === "rate_limited"
                ? "The AI service is busy. Please wait a moment and try again."
                : "The AI service could not complete this request. Please try again.";
          return { suggestions: [], error: msg };
        }
        throw error;
      }
    },
  );
