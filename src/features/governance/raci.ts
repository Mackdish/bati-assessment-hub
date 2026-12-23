// The BATI workbook's AI governance RACI ("RACI" sheet): 13 activities x 9 roles.

export const RACI_ROLES = [
  "Board",
  "Executive AI Committee",
  "Business Owner",
  "Risk/Compliance",
  "Model Risk",
  "CISO/Technology",
  "DPO/Privacy",
  "Procurement",
  "Internal Audit",
] as const;
export const RACI_VALUES = ["", "R", "A", "C", "I", "R/A"] as const;
export type RaciValue = (typeof RACI_VALUES)[number];
export type Raci = Record<string, Record<string, RaciValue>>;

const row = (...values: RaciValue[]) =>
  Object.fromEntries(RACI_ROLES.map((role, i) => [role, values[i] ?? ""])) as Record<
    string,
    RaciValue
  >;

/** Workbook defaults, in the workbook's order. */
export const DEFAULT_RACI: Raci = {
  "Approve AI strategy": row("A", "R", "C", "C", "C", "C", "C", "I", "I"),
  "Approve AI policy": row("A", "R", "C", "R", "C", "C", "C", "I", "I"),
  "Register AI system": row("I", "A", "R", "C", "C", "C", "C", "I", "I"),
  "AI risk classification": row("I", "A", "R", "R", "C", "C", "C", "I", "I"),
  "Material model validation": row("I", "A", "C", "C", "R", "C", "C", "I", "I"),
  "AI impact assessment": row("I", "A", "R", "R", "C", "C", "R", "I", "I"),
  "AI security assessment": row("I", "C", "C", "C", "C", "R/A", "C", "I", "I"),
  "AI vendor due diligence": row("I", "A", "C", "R", "C", "R", "C", "R", "I"),
  "Approve agentic AI": row("A", "R", "R", "R", "C", "R", "C", "I", "I"),
  "AI incident escalation": row("I", "A", "R", "R", "C", "R", "C", "C", "I"),
  "Regulatory notification assessment": row("I", "A", "C", "R", "C", "C", "C", "I", "I"),
  "Board reporting": row("A", "R", "C", "R", "C", "C", "C", "I", "I"),
  "Independent assurance": row("I", "C", "I", "C", "C", "C", "C", "I", "R/A"),
};
export const RACI_ACTIVITIES = Object.keys(DEFAULT_RACI);

/** The organisation's saved matrix over the workbook defaults. */
export function effectiveRaci(saved: unknown): Raci {
  const s = (saved && typeof saved === "object" ? saved : {}) as Raci;
  return Object.fromEntries(
    RACI_ACTIVITIES.map((activity) => [
      activity,
      Object.fromEntries(
        RACI_ROLES.map((role) => {
          const v = s[activity]?.[role];
          return [
            role,
            (RACI_VALUES as readonly string[]).includes(v ?? "x")
              ? v
              : DEFAULT_RACI[activity]![role],
          ];
        }),
      ),
    ]),
  ) as Raci;
}

/** Workbook rule of thumb: each activity has exactly one accountable role (A or R/A). */
export function raciIssues(raci: Raci): string[] {
  return RACI_ACTIVITIES.flatMap((activity) => {
    const accountable = RACI_ROLES.filter((r) => ["A", "R/A"].includes(raci[activity]?.[r] ?? ""));
    const responsible = RACI_ROLES.filter((r) => ["R", "R/A"].includes(raci[activity]?.[r] ?? ""));
    const issues: string[] = [];
    if (accountable.length !== 1)
      issues.push(`${activity}: ${accountable.length} accountable roles (should be exactly one).`);
    if (!responsible.length) issues.push(`${activity}: no responsible role.`);
    return issues;
  });
}
