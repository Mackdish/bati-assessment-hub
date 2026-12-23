import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { importEvaluations } from "@/features/assessments/data.functions";
import {
  IMPORT_INSTRUCTIONS,
  planImport,
  readImportTable,
  templateRows,
  toCsv,
  type Cell,
  type ImportControl,
  type ImportPlan,
} from "@/features/assessments/import";
import { assessmentWorkspaceQuery, type WorkspaceData } from "@/features/assessments/queries";
import { Panel } from "./primitives";

function download(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

async function readFile(file: File): Promise<Cell[][]> {
  if (file.size > 5 * 1024 * 1024) throw new Error("The file is larger than 5 MB.");
  if (/\.xlsx$/i.test(file.name)) {
    const { default: readXlsxFile } = await import("read-excel-file/browser");
    const sheets = await readXlsxFile(file);
    // Use the sheet that has the template's header; fall back to the first sheet.
    const withHeader = sheets.find((s) =>
      s.data.slice(0, 20).some((row) => row.some((c) => /control\s*code/i.test(String(c ?? "")))),
    );
    return ((withHeader ?? sheets[0])?.data ?? []) as Cell[][];
  }
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return parseText(await file.text());
  throw new Error(
    "Upload an Excel (.xlsx) or CSV file. Older .xls files must be saved as .xlsx first.",
  );
}

async function parseText(content: string): Promise<Cell[][]> {
  const { default: Papa } = await import("papaparse");
  const result = Papa.parse<string[]>(content.replace(/^\uFEFF/, ""), {
    skipEmptyLines: "greedy",
    delimitersToGuess: ["\t", ",", ";", "|"],
  });
  return result.data as Cell[][];
}

/** Assessor tool: bulk-update control evaluations from Excel, CSV or pasted rows. */
export function EvaluationImport({
  data,
  assessment,
}: {
  data: WorkspaceData;
  assessment: { id: string; reference: string; methodology_version_id: string | null };
}) {
  const save = useServerFn(importEvaluations);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [fileName, setFileName] = useState("");
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"check" | "import" | "template" | null>(null);

  const inputs = useMemo(() => {
    const services = new Map(data.services.map((s: any) => [s.id, s.name ?? s.code ?? ""]));
    const controls: ImportControl[] = data.controls
      .filter((c: any) => c.methodology_version_id === assessment.methodology_version_id)
      .map((c: any) => ({
        id: c.id,
        code: c.control_id,
        requirement: c.requirement ?? "",
        service: String(services.get(c.service_id) ?? ""),
        risk_class: c.risk_class ?? "",
      }));
    const evaluations = data.evaluations
      .filter((e: any) => e.assessment_id === assessment.id)
      .map((e: any) => ({
        control_id: e.control_id,
        revision: e.revision ?? 0,
        applicability: e.applicability,
        score: e.score,
        finding_severity: e.finding_severity,
        test_result: e.test_result,
        control_owner: e.control_owner,
        due_date: e.due_date,
        evidence_id: e.evidence_id,
        assessor_notes: e.assessor_notes,
      }));
    const evidence = (data as any).evidenceRecords
      .filter((r: any) => r.assessment_id === assessment.id && r.reference)
      .map((r: any) => ({ id: r.id, reference: r.reference }));
    return { controls, evaluations, evidence };
  }, [data, assessment.id, assessment.methodology_version_id]);

  const baseName = `BATI-${assessment.reference}-controls`;

  async function downloadTemplate(kind: "xlsx" | "csv") {
    setBusy("template");
    setError("");
    try {
      const rows = templateRows(inputs.controls, inputs.evaluations, inputs.evidence);
      if (kind === "csv") {
        download(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }), `${baseName}.csv`);
      } else {
        const { default: writeExcelFile } = await import("write-excel-file/browser");
        const header = rows[0]!.map((value) => ({ value, fontWeight: "bold" as const }));
        // Scores as numbers (column 6) so Excel does not flag them; everything else as text.
        const body = rows
          .slice(1)
          .map((row) =>
            row.map((value, i) =>
              i === 5 && value !== ""
                ? { value: Number(value), type: Number }
                : { value, type: String },
            ),
          );
        const blob = await writeExcelFile([
          {
            data: [header, ...body],
            sheet: "Controls",
            stickyRowsCount: 1,
            columns: [14, 50, 30, 11, 16, 11, 16, 13, 22, 20, 18, 50].map((width) => ({ width })),
          },
          {
            data: IMPORT_INSTRUCTIONS.map((line, i) => [
              { value: line, ...(i === 0 ? { fontWeight: "bold" as const } : {}) },
            ]),
            sheet: "Instructions",
            columns: [{ width: 120 }],
          },
        ] as any).toBlob();
        download(blob, `${baseName}.xlsx`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The template could not be created.");
    } finally {
      setBusy(null);
    }
  }

  async function check(source: { file?: File; text?: string }) {
    setBusy("check");
    setError("");
    setMessage("");
    setPlan(null);
    try {
      const table = source.file ? await readFile(source.file) : await parseText(source.text ?? "");
      const rows = readImportTable(table);
      if (!rows.length) throw new Error("The file has a header row but no control rows.");
      setPlan(planImport(rows, inputs.controls, inputs.evaluations, inputs.evidence));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The file could not be read.");
    } finally {
      setBusy(null);
    }
  }

  async function runImport() {
    if (!plan?.changes.length || plan.errors.length) return;
    setBusy("import");
    setError("");
    try {
      const result = await save({
        data: {
          assessment_id: assessment.id,
          rows: plan.changes.map(({ previous: _previous, ...row }) => row),
        },
      });
      await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      setPlan(null);
      setPasted("");
      setFileName("");
      setMessage(`Imported ${result.saved} controls. The score has been recalculated.`);
    } catch (e) {
      setError(
        `${e instanceof Error ? e.message : "The import failed."} Nothing was saved; check the file again and retry.`,
      );
    } finally {
      setBusy(null);
    }
  }

  if (!open)
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-dashed p-3 text-sm">
        <FileSpreadsheet size={18} className="text-primary" aria-hidden />
        <span className="flex-1">
          Score many controls at once by importing a spreadsheet (Excel or CSV) or pasting rows.
        </span>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          Import from spreadsheet
        </Button>
        {message && <span className="w-full text-emerald-700">{message}</span>}
      </div>
    );

  return (
    <div className="mb-4">
      <Panel
        title="Import scores from a spreadsheet"
        subtitle="Download the template (already filled with the current scores), update it in Excel, then upload it or paste the rows. Nothing is saved until you confirm."
      >
        <div className="panel-body space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void downloadTemplate("xlsx")}
            >
              <FileSpreadsheet /> Download Excel template
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => void downloadTemplate("csv")}
            >
              Download as CSV
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="import-file">
                Upload a file (.xlsx or .csv)
              </label>
              <input
                id="import-file"
                type="file"
                accept=".xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                className="block w-full text-sm"
                disabled={busy !== null}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  setFileName(file.name);
                  void check({ file });
                }}
              />
              {fileName && <p className="text-xs text-muted-foreground">Checked: {fileName}</p>}
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="import-paste">
                Or paste rows copied from Excel (include the header row)
              </label>
              <textarea
                id="import-paste"
                className="h-24 w-full rounded-md border p-2 font-mono text-xs"
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
                placeholder={"Control code\tApplicability\tScore (0-4)\nAI-REG-01\tYes\t3"}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!pasted.trim() || busy !== null}
                onClick={() => {
                  setFileName("");
                  void check({ text: pasted });
                }}
              >
                Check pasted rows
              </Button>
            </div>
          </div>

          {busy === "check" && <p role="status">Checking…</p>}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="text-sm text-emerald-700">
              {message}
            </p>
          )}

          {plan && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-sm">
                <span className="badge">{plan.changes.length} to update</span>
                <span className="badge">{plan.unchanged} unchanged</span>
                <span className="badge">{plan.skipped} skipped (no applicability)</span>
                {plan.errors.length > 0 && (
                  <span className="badge bg-destructive text-destructive-foreground">
                    {plan.errors.length} {plan.errors.length === 1 ? "error" : "errors"}
                  </span>
                )}
              </div>
              {plan.errors.length > 0 && (
                <div className="rounded-md border border-destructive/40 p-3">
                  <p className="mb-2 text-sm font-medium">
                    Fix these rows in the file and check it again. Nothing has been saved.
                  </p>
                  <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
                    {plan.errors.map((issue, i) => (
                      <li key={i}>
                        <strong>Row {issue.row}</strong>
                        {issue.code ? ` (${issue.code})` : ""}: {issue.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {plan.warnings.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer">
                    {plan.warnings.length} {plan.warnings.length === 1 ? "note" : "notes"}
                  </summary>
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                    {plan.warnings.map((issue, i) => (
                      <li key={i}>
                        Row {issue.row} ({issue.code}): {issue.message}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {plan.changes.length > 0 && (
                <div className="max-h-72 overflow-auto rounded-md border">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-card">
                      <tr className="border-b text-left">
                        <th className="p-2">Control</th>
                        <th className="p-2">Applicability</th>
                        <th className="p-2">Score</th>
                        <th className="p-2">Severity</th>
                        <th className="p-2">Test result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.changes.map((c) => (
                        <tr key={c.control_id} className="border-b">
                          <td className="p-2 font-mono text-xs">{c.code}</td>
                          <td className="p-2">
                            {c.previous && c.previous.applicability !== c.applicability
                              ? `${c.previous.applicability} → `
                              : ""}
                            {c.applicability}
                          </td>
                          <td className="p-2">
                            {c.previous && (c.previous.score ?? null) !== c.score
                              ? `${c.previous.score ?? "–"} → `
                              : ""}
                            {c.score ?? "–"}
                          </td>
                          <td className="p-2">{c.finding_severity}</td>
                          <td className="p-2">{c.test_result}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  disabled={!plan.changes.length || plan.errors.length > 0 || busy !== null}
                  onClick={() => void runImport()}
                >
                  <Upload />
                  {busy === "import"
                    ? "Importing…"
                    : `Import ${plan.changes.length} ${plan.changes.length === 1 ? "control" : "controls"}`}
                </Button>
                <span className="text-xs text-muted-foreground">
                  All rows are saved together, or none are. Save or discard any open edit on this
                  page first.
                </span>
              </div>
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}
