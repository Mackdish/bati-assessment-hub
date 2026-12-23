import { describe, expect, it } from "vitest";
import {
  IMPORT_COLUMNS,
  planImport,
  readImportTable,
  templateRows,
  toCsv,
  type CurrentEvaluation,
  type ImportControl,
} from "./import";

const controls: ImportControl[] = [
  { id: "c1", code: "AI-REG-01", requirement: "Inventory", service: "Reg", risk_class: "Critical" },
  { id: "c2", code: "AI-REG-02", requirement: "Watch", service: "Reg", risk_class: "Standard" },
  { id: "c3", code: "AI-REG-03", requirement: "Systems", service: "Reg", risk_class: "Critical" },
];
const evaluations: CurrentEvaluation[] = [
  {
    control_id: "c1",
    revision: 4,
    applicability: "Yes",
    score: 2,
    finding_severity: "Low",
    test_result: "Pass",
    control_owner: "CRO",
    due_date: null,
    evidence_id: "e1",
    assessor_notes: "ok",
  },
];
const evidence = [{ id: "e1", reference: "EV-001" }];
const header = [...IMPORT_COLUMNS];

function plan(rows: (string | number | Date | null)[][]) {
  return planImport(readImportTable([header, ...rows]), controls, evaluations, evidence);
}

describe("readImportTable", () => {
  it("finds the header below a title row and ignores blank lines", () => {
    const rows = readImportTable([["My export"], header, [], ["AI-REG-02", "", "", "", "Yes", 3]]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.row).toBe(4);
    expect(rows[0]!.values["score"]).toBe(3);
  });
  it("accepts shortened headers in any order", () => {
    const rows = readImportTable([
      ["Score", "Code", "Applicable"],
      [4, "AI-REG-02", "yes"],
    ]);
    expect(rows[0]!.values).toMatchObject({ code: "AI-REG-02", score: 4, applicability: "yes" });
  });
  it("explains when no header is found", () => {
    expect(() => readImportTable([["a", "b"]])).toThrow(/Control code/);
  });
});

describe("planImport", () => {
  it("plans only real changes and keeps the current revision", () => {
    const result = plan([
      ["AI-REG-01", "", "", "", "Yes", 2, "Low", "Pass", "CRO", "", "EV-001", "ok"],
      [
        "AI-REG-02",
        "",
        "",
        "",
        "yes",
        "3",
        "high",
        "partial",
        "Head of Risk",
        "2027-03-31",
        "",
        "",
      ],
      ["AI-REG-03", "", "", "", "", "", "", "", "", "", "", ""],
    ]);
    expect(result.errors).toEqual([]);
    expect(result.unchanged).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]).toMatchObject({
      control_id: "c2",
      expected_revision: 0,
      applicability: "Yes",
      score: 3,
      finding_severity: "High",
      test_result: "Partial",
      due_date: "2027-03-31",
    });
  });
  it("reports every problem with its row number", () => {
    const result = plan([
      ["AI-XXX-99", "", "", "", "Yes", 1],
      ["AI-REG-02", "", "", "", "Maybe", 1],
      ["AI-REG-03", "", "", "", "Yes", 7],
      ["AI-REG-01", "", "", "", "Yes", 2, "", "", "", "31/03/2027"],
    ]);
    expect(result.changes).toEqual([]);
    expect(result.errors.map((e) => [e.row, e.message.split(" ")[0]])).toEqual([
      [2, "Unknown"],
      [3, "Applicability"],
      [4, "Score"],
      [5, "Due"],
    ]);
  });
  it("rejects duplicates and unknown evidence", () => {
    const result = plan([
      ["AI-REG-02", "", "", "", "Yes", 1],
      ["AI-REG-02", "", "", "", "Yes", 2],
      ["AI-REG-03", "", "", "", "Yes", 2, "", "", "", "", "EV-999"],
    ]);
    expect(result.errors[0]!.message).toMatch(/more than once/);
    expect(result.errors[1]!.message).toMatch(/EV-999/);
  });
  it("drops a score on a non-applicable control with a warning", () => {
    const result = plan([["AI-REG-02", "", "", "", "N/A", 3]]);
    expect(result.changes[0]).toMatchObject({ applicability: "No", score: null });
    expect(result.warnings[0]!.message).toMatch(/ignored/);
  });
  it("accepts Excel dates", () => {
    const result = plan([
      ["AI-REG-02", "", "", "", "Yes", 2, "", "", "", new Date(Date.UTC(2027, 2, 31))],
    ]);
    expect(result.changes[0]!.due_date).toBe("2027-03-31");
  });
});

describe("template", () => {
  it("is pre-filled with current values and round-trips without changes", () => {
    const rows = templateRows(controls, evaluations, evidence);
    expect(rows[1]).toEqual([
      "AI-REG-01",
      "Inventory",
      "Reg",
      "Critical",
      "Yes",
      "2",
      "Low",
      "Pass",
      "CRO",
      "",
      "EV-001",
      "ok",
      "",
      "",
    ]);
    const result = planImport(readImportTable(rows), controls, evaluations, evidence);
    expect(result).toMatchObject({ changes: [], unchanged: 1, skipped: 2, errors: [] });
  });
  it("writes CSV that neutralises formulas", () => {
    const csv = toCsv([["a", '=HYPERLINK("x")', 'say "hi"']]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`"say ""hi"""`);
  });
});

describe("primary AI system and model", () => {
  const registers = {
    aiSystems: [{ id: "a1", reference: "AI-001" }],
    models: [
      { id: "m1", reference: "MOD-001", ai_system_id: "a1" },
      { id: "m2", reference: "MOD-002", ai_system_id: "other" },
    ],
    links: [{ control_id: "c1", entity_type: "ai_system", entity_id: "a1" }],
  };
  const row = (code: string, ai: string, model: string, applicability = "") => [
    code,
    "",
    "",
    "",
    applicability,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    ai,
    model,
  ];
  const run = (rows: string[][]) =>
    planImport(readImportTable([header, ...rows]), controls, evaluations, evidence, registers);

  it("adds only new links, even on rows without applicability", () => {
    const result = run([row("AI-REG-01", "ai-001", "MOD-001"), row("AI-REG-02", "AI-001", "")]);
    expect(result.errors).toEqual([]);
    expect(result.links.map((l) => `${l.code}:${l.entity_type}:${l.entity_id}`)).toEqual([
      "AI-REG-01:model:m1",
      "AI-REG-02:ai_system:a1",
    ]);
    expect(result.changes).toEqual([]);
  });

  it("rejects unknown references and warns about a model of another AI system", () => {
    const result = run([row("AI-REG-01", "AI-999", ""), row("AI-REG-02", "AI-001", "MOD-002")]);
    expect(result.errors[0]!.message).toMatch(/AI-999/);
    expect(result.warnings.some((w) => /different AI system/.test(w.message))).toBe(true);
  });

  it("writes existing links into the template", () => {
    const rows = templateRows(controls, evaluations, evidence, registers);
    expect(rows[1]!.slice(-2)).toEqual(["AI-001", ""]);
  });
});
