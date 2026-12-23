// Spreadsheet import of control evaluations. Pure functions only: the
// browser reads the file, these turn it into checked changes, and the server
// saves them in one transaction with the same rules as manual entry.

export const IMPORT_COLUMNS = [
  "Control code",
  "Control",
  "Service",
  "Risk class",
  "Applicability",
  "Score (0-4)",
  "Finding severity",
  "Test result",
  "Control owner",
  "Due date (YYYY-MM-DD)",
  "Evidence reference",
  "Assessor notes",
  "Primary AI ID",
  "Primary Model ID",
] as const;

export const MAX_IMPORT_ROWS = 500;

const APPLICABILITY = ["Yes", "No", "Not Yet Determined"] as const;
const SEVERITIES = ["None", "Low", "Medium", "High", "Critical"] as const;
const TEST_RESULTS = ["Pass", "Partial", "Fail", "Not Tested", "N/A"] as const;

export type Applicability = (typeof APPLICABILITY)[number];
export type Severity = (typeof SEVERITIES)[number];
export type TestResult = (typeof TEST_RESULTS)[number];
export type Cell = string | number | boolean | Date | null | undefined;

export type ImportControl = {
  id: string;
  code: string;
  requirement: string;
  service: string;
  risk_class: string;
};
export type CurrentEvaluation = {
  control_id: string;
  revision: number;
  applicability: string;
  score: number | null;
  finding_severity: string;
  test_result: string;
  control_owner: string | null;
  due_date: string | null;
  evidence_id: string | null;
  assessor_notes: string | null;
};
export type ImportEvidence = { id: string; reference: string };

export type ImportChange = {
  code: string;
  control_id: string;
  expected_revision: number;
  applicability: Applicability;
  score: number | null;
  finding_severity: Severity;
  test_result: TestResult;
  control_owner: string;
  due_date: string;
  evidence_id: string;
  assessor_notes: string;
  previous: { applicability: string; score: number | null } | null;
};
/** AI system and model registers of the organisation, and the assessment's existing links. */
export type ImportRegisters = {
  aiSystems: { id: string; reference: string }[];
  models: { id: string; reference: string; ai_system_id?: string | null }[];
  links: { control_id: string; entity_type: string; entity_id: string }[];
};
export type ImportLink = {
  code: string;
  control_id: string;
  entity_type: "ai_system" | "model";
  entity_id: string;
  reference: string;
};
export type ImportIssue = { row: number; code: string; message: string };
export type ImportPlan = {
  changes: ImportChange[];
  unchanged: number;
  skipped: number;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  /** Primary AI system / model links to add (existing links are never removed). */
  links: ImportLink[];
};

const norm = (value: unknown) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const text = (value: Cell) => {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
};

/** Which spreadsheet column holds which field, matched on the header text. */
const HEADER_ALIASES: Record<string, string[]> = {
  code: ["controlcode", "code", "controlid", "control"],
  applicability: ["applicability", "applicable"],
  score: ["score04", "score", "controlscore"],
  finding_severity: ["findingseverity", "severity", "finding"],
  test_result: ["testresult", "test", "result"],
  control_owner: ["controlowner", "owner"],
  due_date: ["duedateyyyymmdd", "duedate", "due"],
  evidence: ["evidencereference", "evidenceref", "evidence"],
  notes: ["assessornotes", "notes", "comments"],
  ai: ["primaryaiid", "aiid", "aisystemid", "primaryai"],
  model: ["primarymodelid", "modelid", "primarymodel"],
};

function mapHeader(header: Cell[]): Record<string, number> | null {
  const keys = header.map((cell) => norm(cell));
  const map: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    // Prefer the most specific alias so "Control" (title) is not taken for "Control code".
    for (const alias of aliases) {
      const index = keys.indexOf(alias);
      if (index >= 0 && !Object.values(map).includes(index)) {
        map[field] = index;
        break;
      }
    }
  }
  return map["code"] !== undefined && map["applicability"] !== undefined ? map : null;
}

export type RawImportRow = { row: number; values: Record<string, Cell> };

/** Finds the header row (it must contain "Control code" and "Applicability") and reads the rows below it. */
export function readImportTable(table: Cell[][]): RawImportRow[] {
  for (let h = 0; h < Math.min(table.length, 20); h++) {
    const map = mapHeader(table[h] ?? []);
    if (!map) continue;
    const rows: RawImportRow[] = [];
    for (let r = h + 1; r < table.length; r++) {
      const line = table[r] ?? [];
      if (line.every((cell) => text(cell) === "")) continue;
      const values: Record<string, Cell> = {};
      for (const [field, index] of Object.entries(map)) values[field] = line[index];
      rows.push({ row: r + 1, values });
    }
    return rows;
  }
  throw new Error(
    'No header row found. The first rows must include the columns "Control code" and "Applicability" — download the template to start from.',
  );
}

function pick<T extends string>(
  value: Cell,
  allowed: readonly T[],
  aliases: Record<string, T> = {},
): T | null {
  const key = norm(value);
  if (aliases[key]) return aliases[key]!;
  return allowed.find((option) => norm(option) === key) ?? null;
}

function parseDate(value: Cell): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime()))
    return value.toISOString().slice(0, 10);
  const raw = text(value);
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(`${raw}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === raw ? raw : null;
  }
  // Excel serial date numbers (days since 1899-12-30).
  if (/^\d{5}(\.\d+)?$/.test(raw)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(raw)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

/** Checks every row and works out exactly what will change. Nothing is saved here. */
export function planImport(
  rows: RawImportRow[],
  controls: ImportControl[],
  evaluations: CurrentEvaluation[],
  evidence: ImportEvidence[],
  registers: ImportRegisters = { aiSystems: [], models: [], links: [] },
): ImportPlan {
  const plan: ImportPlan = {
    changes: [],
    unchanged: 0,
    skipped: 0,
    errors: [],
    warnings: [],
    links: [],
  };
  if (rows.length > MAX_IMPORT_ROWS) {
    plan.errors.push({
      row: 0,
      code: "",
      message: `The file has ${rows.length} rows; the maximum is ${MAX_IMPORT_ROWS}.`,
    });
    return plan;
  }
  const byCode = new Map(controls.map((c) => [c.code.toUpperCase(), c]));
  const current = new Map(evaluations.map((e) => [e.control_id, e]));
  const evidenceByRef = new Map(evidence.map((e) => [e.reference.trim().toUpperCase(), e]));
  const seen = new Map<string, number>();
  const aiByRef = new Map(registers.aiSystems.map((r) => [r.reference.trim().toUpperCase(), r]));
  const modelByRef = new Map(registers.models.map((r) => [r.reference.trim().toUpperCase(), r]));
  const linked = new Set(
    registers.links.map((l) => `${l.control_id}:${l.entity_type}:${l.entity_id}`),
  );

  for (const { row, values } of rows) {
    const code = text(values["code"]).toUpperCase();
    const fail = (message: string) => plan.errors.push({ row, code, message });
    const warn = (message: string) => plan.warnings.push({ row, code, message });
    if (!code) {
      fail("Control code is missing.");
      continue;
    }
    const control = byCode.get(code);
    if (!control) {
      fail(`Unknown control code "${code}".`);
      continue;
    }
    if (seen.has(code)) {
      fail(`Control ${code} appears more than once (also on row ${seen.get(code)}).`);
      continue;
    }
    seen.set(code, row);

    // Primary AI system and model: checked on every row, even one with no applicability.
    const aiRef = text(values["ai"]);
    const modelRef = text(values["model"]);
    const ai = aiRef ? aiByRef.get(aiRef.toUpperCase()) : undefined;
    const model = modelRef ? modelByRef.get(modelRef.toUpperCase()) : undefined;
    if (aiRef && !ai) {
      fail(`Primary AI ID "${aiRef}" is not in the organisation's AI inventory.`);
      continue;
    }
    if (modelRef && !model) {
      fail(`Primary Model ID "${modelRef}" is not in the organisation's model register.`);
      continue;
    }
    if (ai && model && model.ai_system_id && model.ai_system_id !== ai.id)
      warn(`Model ${modelRef} is registered against a different AI system than ${aiRef}.`);
    for (const [kind, record, ref] of [
      ["ai_system", ai, aiRef],
      ["model", model, modelRef],
    ] as const)
      if (record && !linked.has(`${control.id}:${kind}:${record.id}`))
        plan.links.push({
          code: control.code,
          control_id: control.id,
          entity_type: kind,
          entity_id: record.id,
          reference: ref,
        });

    if (text(values["applicability"]) === "") {
      plan.skipped++;
      continue;
    }
    const applicability = pick(values["applicability"], APPLICABILITY, {
      y: "Yes",
      true: "Yes",
      applicable: "Yes",
      n: "No",
      false: "No",
      na: "No",
      notapplicable: "No",
      nyd: "Not Yet Determined",
      tbd: "Not Yet Determined",
      notdetermined: "Not Yet Determined",
    });
    if (!applicability) {
      fail(
        `Applicability must be Yes, No or Not Yet Determined (found "${text(values["applicability"])}").`,
      );
      continue;
    }

    let score: number | null = null;
    const rawScore = text(values["score"]);
    if (rawScore !== "") {
      const n = Number(rawScore);
      if (!Number.isInteger(n) || n < 0 || n > 4) {
        fail(`Score must be a whole number from 0 to 4 (found "${rawScore}").`);
        continue;
      }
      score = n;
    }
    if (applicability !== "Yes" && score !== null) {
      warn(`Score ignored because applicability is ${applicability}.`);
      score = null;
    }
    if (applicability === "Yes" && score === null) warn("Applicable but not scored yet.");

    const severity =
      text(values["finding_severity"]) === ""
        ? "None"
        : pick(values["finding_severity"], SEVERITIES);
    if (!severity) {
      fail(`Finding severity must be one of ${SEVERITIES.join(", ")}.`);
      continue;
    }
    const testResult =
      text(values["test_result"]) === ""
        ? "Not Tested"
        : pick(values["test_result"], TEST_RESULTS, { na: "N/A", notapplicable: "N/A" });
    if (!testResult) {
      fail(`Test result must be one of ${TEST_RESULTS.join(", ")}.`);
      continue;
    }
    const owner = text(values["control_owner"]);
    if (owner.length > 200) {
      fail("Control owner is longer than 200 characters.");
      continue;
    }
    const dueDate = parseDate(values["due_date"] ?? null);
    if (dueDate === null) {
      fail(
        `Due date must be a date in the format YYYY-MM-DD (found "${text(values["due_date"])}").`,
      );
      continue;
    }
    const notes = text(values["notes"]);
    if (notes.length > 10000) {
      fail("Assessor notes are longer than 10,000 characters.");
      continue;
    }
    let evidenceId = "";
    const evidenceRef = text(values["evidence"]);
    if (evidenceRef) {
      const found = evidenceByRef.get(evidenceRef.toUpperCase());
      if (!found) {
        fail(`Evidence reference "${evidenceRef}" is not an evidence record of this assessment.`);
        continue;
      }
      evidenceId = found.id;
    }

    const existing = current.get(control.id);
    const change: ImportChange = {
      code: control.code,
      control_id: control.id,
      expected_revision: existing?.revision ?? 0,
      applicability,
      score,
      finding_severity: severity,
      test_result: testResult,
      control_owner: owner,
      due_date: dueDate,
      evidence_id: evidenceId,
      assessor_notes: notes,
      previous: existing ? { applicability: existing.applicability, score: existing.score } : null,
    };
    const same =
      existing &&
      existing.applicability === change.applicability &&
      (existing.score ?? null) === change.score &&
      existing.finding_severity === change.finding_severity &&
      existing.test_result === change.test_result &&
      (existing.control_owner ?? "") === change.control_owner &&
      (existing.due_date ?? "") === change.due_date &&
      (existing.evidence_id ?? "") === change.evidence_id &&
      (existing.assessor_notes ?? "") === change.assessor_notes;
    if (same) plan.unchanged++;
    else plan.changes.push(change);
  }
  return plan;
}

/** Template rows (header first), pre-filled with the current evaluations. */
export function templateRows(
  controls: ImportControl[],
  evaluations: CurrentEvaluation[],
  evidence: ImportEvidence[],
  registers: ImportRegisters = { aiSystems: [], models: [], links: [] },
): string[][] {
  const current = new Map(evaluations.map((e) => [e.control_id, e]));
  const refById = new Map(evidence.map((e) => [e.id, e.reference]));
  const aiRef = new Map(registers.aiSystems.map((r) => [r.id, r.reference]));
  const modelRef = new Map(registers.models.map((r) => [r.id, r.reference]));
  const firstLink = (controlId: string, kind: string, refs: Map<string, string>) => {
    const link = registers.links.find(
      (l) => l.control_id === controlId && l.entity_type === kind && refs.has(l.entity_id),
    );
    return link ? (refs.get(link.entity_id) ?? "") : "";
  };
  return [
    [...IMPORT_COLUMNS],
    ...controls.map((c) => {
      const e = current.get(c.id);
      return [
        c.code,
        c.requirement,
        c.service,
        c.risk_class,
        e?.applicability ?? "",
        e?.score == null ? "" : String(e.score),
        e?.finding_severity ?? "",
        e?.test_result ?? "",
        e?.control_owner ?? "",
        e?.due_date ?? "",
        e?.evidence_id ? (refById.get(e.evidence_id) ?? "") : "",
        e?.assessor_notes ?? "",
        firstLink(c.id, "ai_system", aiRef),
        firstLink(c.id, "model", modelRef),
      ];
    }),
  ];
}

/** CSV text for the template (quotes every cell; safe for Excel). */
export function toCsv(rows: string[][]): string {
  const cell = (value: string) => {
    // Neutralise spreadsheet formulas in exported text.
    const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

export const IMPORT_INSTRUCTIONS = [
  "How to use this template",
  "1. Fill in Applicability for each control you want to update: Yes, No or Not Yet Determined. Rows with an empty Applicability are skipped and not changed.",
  "2. Score applicable controls with a whole number from 0 (not in place) to 4 (fully effective). Leave it empty if not yet scored.",
  `3. Finding severity: ${SEVERITIES.join(", ")} (empty means None).`,
  `4. Test result: ${TEST_RESULTS.join(", ")} (empty means Not Tested).`,
  "5. Due date as YYYY-MM-DD. Evidence reference must match an evidence record of this assessment (for example EV-001).",
  "6. Primary AI ID and Primary Model ID (optional) must match a reference in the AI inventory and model register (for example AI-001, MOD-001). They link the control to that AI system and model; existing links are kept.",
  "7. Do not change the Control code column. Control, Service and Risk class are for reference only and are not imported.",
  "8. Upload the file on the assessment's controls page and choose Check file. Nothing is saved until you confirm the import.",
];
