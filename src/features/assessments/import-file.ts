// Browser helpers for the spreadsheet import: reading uploaded or pasted
// spreadsheets and writing the template. Libraries load only when used.
import { IMPORT_INSTRUCTIONS, toCsv, type Cell } from "./import";

export const IMPORT_FILE_ACCEPT =
  ".xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv";

export function downloadBlob(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Rows of pasted or CSV text; tab, comma, semicolon or pipe separated. */
export async function parseImportText(content: string): Promise<Cell[][]> {
  const { default: Papa } = await import("papaparse");
  const result = Papa.parse<string[]>(content.replace(/^\uFEFF/, ""), {
    skipEmptyLines: "greedy",
    delimitersToGuess: ["\t", ",", ";", "|"],
  });
  return result.data as Cell[][];
}

/** Rows of an uploaded .xlsx or .csv file (the sheet with the template header, if any). */
export async function readImportFile(file: File): Promise<Cell[][]> {
  if (file.size > 5 * 1024 * 1024) throw new Error("The file is larger than 5 MB.");
  if (/\.xlsx$/i.test(file.name)) {
    const { default: readXlsxFile } = await import("read-excel-file/browser");
    const sheets = await readXlsxFile(file);
    const withHeader = sheets.find((s) =>
      s.data.slice(0, 20).some((row) => row.some((c) => /control\s*code/i.test(String(c ?? "")))),
    );
    return ((withHeader ?? sheets[0])?.data ?? []) as Cell[][];
  }
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return parseImportText(await file.text());
  throw new Error(
    "Upload an Excel (.xlsx) or CSV file. Older .xls files must be saved as .xlsx first.",
  );
}

/** Downloads the template (rows from templateRows) as .xlsx or .csv. */
export async function downloadImportTemplate(
  rows: string[][],
  baseName: string,
  kind: "xlsx" | "csv",
) {
  if (kind === "csv") {
    downloadBlob(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }), `${baseName}.csv`);
    return;
  }
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const header = rows[0]!.map((value) => ({ value, fontWeight: "bold" as const }));
  // Scores as numbers (column 6) so Excel does not flag them; everything else as text.
  const body = rows
    .slice(1)
    .map((row) =>
      row.map((value, i) =>
        i === 5 && value !== "" ? { value: Number(value), type: Number } : { value, type: String },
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
  downloadBlob(blob, `${baseName}.xlsx`);
}
