import { z } from "zod";
export const incidentMapperInput = z.object({
  description: z
    .string()
    .trim()
    .min(20, "Describe the incident in at least 20 characters")
    .max(4000, "Keep the description under 4,000 characters"),
});
export const suggestionSchema = z.object({
  suggestions: z
    .array(
      z.object({
        control_id: z.string(),
        relevance: z.enum(["High", "Medium", "Low"]),
        explanation: z.string(),
      }),
    )
    .max(8),
});
export type ControlSuggestion = z.infer<typeof suggestionSchema>["suggestions"][number] & {
  requirement: string;
  control_area: string;
};
/** Keeps only suggestions that name real controls, once each, with the control's own wording attached. */
export function resolveSuggestions(
  raw: unknown,
  controls: { control_id: string; requirement: string; control_area: string }[],
): ControlSuggestion[] {
  // Open models sometimes return more than eight items or lower-case relevance labels;
  // normalise those before validating so one formatting slip does not discard every match.
  const rawList = (raw as { suggestions?: unknown })?.suggestions;
  const normalised = Array.isArray(rawList)
    ? {
        suggestions: rawList.slice(0, 8).map((item) => {
          const s = (item ?? {}) as Record<string, unknown>;
          const relevance = String(s["relevance"] ?? "");
          return {
            ...s,
            control_id: String(s["control_id"] ?? "")
              .trim()
              .toUpperCase(),
            relevance: relevance.charAt(0).toUpperCase() + relevance.slice(1).toLowerCase(),
          };
        }),
      }
    : raw;
  const parsed = suggestionSchema.safeParse(normalised);
  if (!parsed.success) return [];
  const byCode = new Map(controls.map((c) => [c.control_id, c]));
  const seen = new Set<string>();
  return parsed.data.suggestions.flatMap((s) => {
    const c = byCode.get(s.control_id);
    if (!c || seen.has(c.control_id)) return [];
    seen.add(c.control_id);
    return [{ ...s, requirement: c.requirement, control_area: c.control_area }];
  });
}
