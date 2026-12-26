// Generates BATI report PDFs from the immutable copy stored when a report is issued.
// Pure and deterministic: the same issued report always produces the same document.
import { TEAM_ROLES } from "@/features/assessments/governance";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import QRCode from "qrcode";
import {
  assuranceOf,
  boardDecisions,
  boardIndicators,
  REPORT_LABELS,
  verificationUrl,
  type IssuedReport,
  type ReportData,
  type ScorePart,
} from "./model";

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 48;
const INK = rgb(0.09, 0.11, 0.15);
const MUTED = rgb(0.38, 0.42, 0.48);
const RULE = rgb(0.85, 0.87, 0.9);
const BRAND = rgb(0.05, 0.36, 0.42);
const PANEL = rgb(0.95, 0.97, 0.97);

const REPLACEMENTS: Record<string, string> = {
  "≥": ">=",
  "≤": "<=",
  "→": "->",
  "✓": "v",
  "×": "x",
};

type Fonts = { regular: PDFFont; bold: PDFFont };

/** Keeps text within the standard PDF font's character set (WinAnsi). */
export function pdfSafe(font: PDFFont, text: string): string {
  let out = "";
  for (const ch of String(text ?? "")) {
    const candidate = REPLACEMENTS[ch] ?? ch;
    try {
      font.encodeText(candidate);
      out += candidate;
    } catch {
      out += "?";
    }
  }
  return out;
}

function wrap(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of pdfSafe(font, text).split(/\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= maxWidth || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

const num = (value: unknown, digits = 1) => {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(digits) : "-";
};
const date = (value: string | null | undefined) =>
  value ? new Date(value).toISOString().slice(0, 10) : "-";

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  readonly width = A4[0] - MARGIN * 2;
  constructor(
    readonly doc: PDFDocument,
    readonly fonts: Fonts,
  ) {
    this.newPage();
  }
  newPage() {
    this.page = this.doc.addPage(A4);
    this.pages.push(this.page);
    this.y = A4[1] - MARGIN;
  }
  ensure(height: number) {
    if (this.y - height < MARGIN + 36) this.newPage();
  }
  text(
    value: string,
    opts: { size?: number; bold?: boolean; color?: RGB; gap?: number; indent?: number } = {},
  ) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.fonts.bold : this.fonts.regular;
    const indent = opts.indent ?? 0;
    for (const line of wrap(font, value, size, this.width - indent)) {
      this.ensure(size + 4);
      this.page.drawText(line, {
        x: MARGIN + indent,
        y: this.y - size,
        size,
        font,
        color: opts.color ?? INK,
      });
      this.y -= size + 4;
    }
    this.y -= opts.gap ?? 2;
  }
  heading(value: string) {
    this.ensure(40);
    this.y -= 8;
    this.text(value, { size: 13, bold: true, color: BRAND, gap: 2 });
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: MARGIN + this.width, y: this.y },
      thickness: 0.6,
      color: RULE,
    });
    this.y -= 8;
  }
  table(headers: string[], rows: string[][], widths: number[]) {
    const size = 9;
    const rowHeight = (cells: string[], font: PDFFont) =>
      Math.max(
        ...cells.map((cell, i) => wrap(font, cell, size, widths[i]! * this.width - 6).length),
      ) *
        (size + 3) +
      6;
    const drawRow = (cells: string[], bold: boolean) => {
      const font = bold ? this.fonts.bold : this.fonts.regular;
      const h = rowHeight(cells, font);
      this.ensure(h);
      if (bold)
        this.page.drawRectangle({
          x: MARGIN,
          y: this.y - h,
          width: this.width,
          height: h,
          color: PANEL,
        });
      let x = MARGIN;
      cells.forEach((cell, i) => {
        const colWidth = widths[i]! * this.width;
        wrap(font, cell, size, colWidth - 6).forEach((line, li) => {
          this.page.drawText(line, {
            x: x + 3,
            y: this.y - 4 - size - li * (size + 3),
            size,
            font,
            color: INK,
          });
        });
        x += colWidth;
      });
      this.y -= h;
      this.page.drawLine({
        start: { x: MARGIN, y: this.y },
        end: { x: MARGIN + this.width, y: this.y },
        thickness: 0.4,
        color: RULE,
      });
    };
    // Keep the header with at least the first row.
    this.ensure(
      rowHeight(headers, this.fonts.bold) + (rows[0] ? rowHeight(rows[0], this.fonts.regular) : 0),
    );
    drawRow(headers, true);
    rows.forEach((row) => drawRow(row, false));
    this.y -= 8;
  }
  metrics(items: [string, string][]) {
    const h = 54;
    this.ensure(h + 8);
    const w = this.width / items.length;
    items.forEach(([label, value], i) => {
      const x = MARGIN + i * w;
      this.page.drawRectangle({
        x: x + 2,
        y: this.y - h,
        width: w - 4,
        height: h,
        color: PANEL,
        borderColor: RULE,
        borderWidth: 0.6,
      });
      this.page.drawText(pdfSafe(this.fonts.regular, label), {
        x: x + 10,
        y: this.y - 18,
        size: 8,
        font: this.fonts.regular,
        color: MUTED,
      });
      this.page.drawText(pdfSafe(this.fonts.bold, value), {
        x: x + 10,
        y: this.y - 42,
        size: 16,
        font: this.fonts.bold,
        color: INK,
      });
    });
    this.y -= h + 12;
  }
}

/** Legal name (with trading name) when recorded, otherwise the platform name. */
function displayName(data: ReportData) {
  const p = data.client_profile;
  const legal = p?.legal_name?.trim();
  const trading = p?.trading_name?.trim();
  if (!legal) return data.organization.name;
  return trading && trading !== legal ? `${legal} (trading as ${trading})` : legal;
}

const yesNo = (v: boolean | string | null | undefined) =>
  v == null ? "Not stated" : typeof v === "string" ? v : v ? "Yes" : "No";

function governanceSections(w: Writer, data: ReportData) {
  const p = data.client_profile;
  const g = data.governance;
  if (!p && !g) return;
  w.heading("Client profile and assessment governance");
  const rows: string[][] = [];
  if (p) {
    rows.push(["Legal / registered name", p.legal_name || data.organization.name]);
    if (p.trading_name) rows.push(["Trading name", p.trading_name]);
    rows.push(["Country / jurisdiction", p.country || data.organization.country || "-"]);
    rows.push(["Regulated entity", yesNo(p.regulated_entity)]);
    if (p.regulators) rows.push(["Regulator(s) / licensing body", p.regulators]);
    if (p.head_office) rows.push(["Head office", p.head_office]);
  }
  if (g) {
    rows.push(["Assessment type", g.assessment_type || "Initial"]);
    if (g.prior_assessment_reference || g.prior_bati_score != null) {
      const prior = g.prior_bati_score != null ? Number(g.prior_bati_score) : null;
      const now = Number(data.result.final_score);
      rows.push([
        "Prior assessment",
        `${g.prior_assessment_reference || "-"}${prior != null ? ` · score ${prior.toFixed(1)}` : ""}${
          prior != null && Number.isFinite(now)
            ? ` · movement ${now - prior >= 0 ? "+" : ""}${(now - prior).toFixed(1)}`
            : ""
        }`,
      ]);
    }
  }
  w.table(["Item", "Detail"], rows, [0.35, 0.65]);
  if (g) {
    const team = TEAM_ROLES.filter((r) => g.assessment_team?.[r.key]).map((r) => [
      r.label,
      g.assessment_team[r.key]!,
    ]);
    if (team.length) {
      w.heading("Assessment team");
      w.table(["Role", "Name"], team, [0.45, 0.55]);
    }
    const scope = (g.scope_checklist ?? []).filter((s) => s.included != null || s.notes);
    if (scope.length) {
      w.heading("Scope check");
      w.table(
        ["Scope element", "Included", "Notes"],
        scope.map((s) => [s.element, yesNo(s.included), s.notes || ""]),
        [0.35, 0.15, 0.5],
      );
    }
  }
}

function header(w: Writer, data: ReportData, title: string) {
  w.text("BACKSPACE AI TRUST INDEX (BATI)", { size: 8, bold: true, color: BRAND, gap: 0 });
  w.text(title, { size: 22, bold: true, gap: 0 });
  w.text(displayName(data), { size: 14, gap: 2 });
  w.text(
    `${data.assessment.reference} · ${data.assessment.period} · Reference date ${date(data.assessment.reference_date)} · ${data.methodology.name}`,
    { size: 9, color: MUTED, gap: 4 },
  );
  const assurance = assuranceOf(data);
  w.text(`${assurance.label}: ${assurance.description}`, {
    size: 9,
    bold: true,
    color: assurance.type === "self" ? INK : BRAND,
    gap: 8,
  });
}

function footers(w: Writer, report: IssuedReport, url: string) {
  const total = w.pages.length;
  w.pages.forEach((page, i) => {
    const font = w.fonts.regular;
    page.drawLine({
      start: { x: MARGIN, y: MARGIN + 18 },
      end: { x: A4[0] - MARGIN, y: MARGIN + 18 },
      thickness: 0.4,
      color: RULE,
    });
    const right = `Page ${i + 1} of ${total}`;
    const room = A4[0] - MARGIN * 2 - font.widthOfTextAtSize(right, 7) - 16;
    let left = pdfSafe(font, `Verification code ${report.verification_code} · Verify at ${url}`);
    while (left.length > 8 && font.widthOfTextAtSize(left, 7) > room)
      left = `${left.slice(0, -2)}…`;
    page.drawText(left, { x: MARGIN, y: MARGIN + 6, size: 7, font, color: MUTED });
    page.drawText(right, {
      x: A4[0] - MARGIN - font.widthOfTextAtSize(right, 7),
      y: MARGIN + 6,
      size: 7,
      font,
      color: MUTED,
    });
  });
}

const scoreRows = (parts: ScorePart[]) =>
  parts.map((p) => [
    p.name ?? p.code ?? "-",
    p.weight != null ? `${Math.round(p.weight * 100)}%` : "-",
    num(p.ces),
    num(p.eas),
    num(p.combined),
  ]);

function signoffTable(w: Writer, data: ReportData, withAttestation: boolean) {
  w.table(
    ["Stage", "Role", "Signer", "Signed (UTC)"],
    data.signoffs.map((s) => [
      String(s.step_order),
      s.signer_role,
      s.signer_name,
      new Date(s.signed_at).toISOString().replace("T", " ").slice(0, 16),
    ]),
    [0.1, 0.3, 0.35, 0.25],
  );
  if (withAttestation)
    data.signoffs.forEach((s) =>
      w.text(`${s.signer_role}: “${s.attestation_text}”`, { size: 8, color: MUTED, gap: 2 }),
    );
}

function boardReport(w: Writer, data: ReportData) {
  const r = data.result;
  const board = data.board;
  header(w, data, "Board Report");
  w.metrics([
    ["Final BATI score", `${num(r.final_score)} / 100`],
    ["Trust level", r.trust_level],
    ["Assurance confidence", `${r.confidence_level} (${num(r.confidence, 0)})`],
    ["Trust gap", num(r.trust_gap)],
  ]);
  w.heading("Board executive interpretation");
  const prior = data.governance?.prior_bati_score;
  w.text(
    `${displayName(data)} was assessed against ${data.methodology.name} across ${r.completeness.applicable} applicable controls (${r.completeness.percent}% scored) and reached the ${r.trust_level} trust level with a final BATI score of ${num(r.final_score)}.` +
      (prior != null && prior !== ""
        ? ` This is a movement of ${Number(r.final_score) - Number(prior) >= 0 ? "+" : ""}${num(Number(r.final_score) - Number(prior))} from the prior assessment (${num(Number(prior))}).`
        : "") +
      (Number(r.gate_cap) < 100
        ? ` A gate cap of ${num(r.gate_cap, 0)} applies: ${r.gate_reason ?? "critical control condition"}.`
        : " No critical gate cap applies.") +
      ` Assurance confidence is ${r.confidence_level.toLowerCase()} and the trust gap between control effectiveness and evidence is ${num(r.trust_gap)} points.`,
    { gap: 6 },
  );
  w.heading("BATI score composition");
  w.table(
    ["Component", "Weight", "Score", "Contribution"],
    [
      ["Control Effectiveness (CES)", "70%", num(r.ces), num(0.7 * Number(r.ces))],
      ["Evidence Assurance (EAS)", "20%", num(r.eas), num(0.2 * Number(r.eas))],
      ["Operational Assurance (OAS)", "10%", num(r.oas), num(0.1 * Number(r.oas))],
      ["Raw BATI score", "", "", num(r.raw_score)],
      ["Final BATI score (after any gate cap)", "", "", num(r.final_score)],
    ],
    [0.46, 0.14, 0.18, 0.22],
  );
  if (board) {
    w.heading("Board attention indicators");
    w.table(
      ["Indicator", "Value", "Board interpretation"],
      boardIndicators(board),
      [0.25, 0.15, 0.6],
    );
  }
  w.heading("Five trust dimensions");
  w.table(
    ["Dimension", "Weight", "CES", "EAS", "Combined"],
    scoreRows(r.dimension_scores),
    [0.44, 0.12, 0.14, 0.14, 0.16],
  );
  w.heading("Ten AI trust services");
  w.table(
    ["Service", "Weight", "CES", "EAS", "Combined"],
    scoreRows(r.service_scores),
    [0.44, 0.12, 0.14, 0.14, 0.16],
  );
  if (board) {
    w.heading("Top board priorities");
    if (board.top_priorities.length) {
      w.table(
        ["#", "Control", "Risk", "Score", "Evidence", "Linked AI", "Open rem.", "Index"],
        board.top_priorities.map((p) => [
          String(p.rank),
          `${p.control_id} ${p.control}`,
          p.risk_class,
          String(p.score),
          p.evidence_score == null ? "-" : String(p.evidence_score),
          p.linked_ai.length ? p.linked_ai.map((a) => a.reference || a.title).join(", ") : "-",
          String(p.open_remediation),
          num(Number(p.priority_index), 2),
        ]),
        [0.05, 0.4, 0.09, 0.07, 0.09, 0.14, 0.08, 0.08],
      );
      w.text(
        "Priority Index = (4 - control score) x risk weight x sector multiplier + finding severity + linked AI risk x 1.5 + linked incidents.",
        { size: 8, color: MUTED },
      );
    } else w.text("No scored control has a positive Priority Index.");
  } else {
    w.heading("Matters for the board");
    const weakest = [...r.service_scores].sort((a, b) => a.combined - b.combined).slice(0, 3);
    weakest.forEach((s) =>
      w.text(
        `• ${s.name ?? s.code}: combined ${num(s.combined)} (CES ${num(s.ces)}, EAS ${num(s.eas)})`,
        {
          indent: 6,
        },
      ),
    );
  }
  const incidents = Array.isArray(r.critical_incidents) ? r.critical_incidents.length : 0;
  if ((r.blockers ?? []).length || incidents) {
    w.heading("Other matters for the board");
    (r.blockers ?? []).slice(0, 5).forEach((b) => w.text(`• ${b}`, { indent: 6 }));
    if (incidents) w.text(`• ${incidents} critical incident(s) affect the result.`, { indent: 6 });
  }
  w.heading("Recommended board decisions");
  boardDecisions(data).forEach((d, i) => w.text(`${i + 1}. ${d}`, { indent: 6 }));
  w.heading("Formal sign-off");
  signoffTable(w, data, false);
}

function assessmentReport(w: Writer, data: ReportData) {
  const r = data.result;
  header(w, data, "Assessment Report");
  w.metrics([
    ["Final BATI score", `${num(r.final_score)} / 100`],
    ["Trust level", r.trust_level],
    ["Raw score", num(r.raw_score)],
    ["Trust gap", num(r.trust_gap)],
  ]);
  w.heading("Scope");
  w.text(data.assessment.scope || "Not recorded.");
  w.text(
    `Sector: ${r.sector}. Assessment window: ${date(data.assessment.start_date)} to ${date(data.assessment.end_date)}. Controls: ${r.completeness.scored} of ${r.completeness.applicable} applicable controls scored (${r.completeness.percent}%).`,
    { color: MUTED },
  );
  governanceSections(w, data);
  w.heading("Score composition");
  w.table(
    ["Component", "Weight", "Score"],
    [
      ["Control Effectiveness Score (CES)", "70%", num(r.ces)],
      ["Evidence Assurance Score (EAS)", "20%", num(r.eas)],
      ["Operational Assurance Score (OAS)", "10%", num(r.oas)],
      ["Raw BATI score", "", num(r.raw_score)],
      [`Gate cap${r.gate_reason ? ` (${r.gate_reason})` : ""}`, "", num(r.gate_cap, 0)],
      ["Final BATI score", "", num(r.final_score)],
    ],
    [0.6, 0.15, 0.25],
  );
  if (r.gate_controls?.length)
    w.text(`Gate controls: ${r.gate_controls.join(", ")}`, { color: MUTED });
  w.heading("Services");
  w.table(
    ["Service", "Weight", "CES", "EAS", "Combined"],
    scoreRows(r.service_scores),
    [0.44, 0.12, 0.14, 0.14, 0.16],
  );
  w.heading("Trust dimensions");
  w.table(
    ["Dimension", "Weight", "CES", "EAS", "Combined"],
    scoreRows(r.dimension_scores),
    [0.44, 0.12, 0.14, 0.14, 0.16],
  );
  w.heading("Assurance confidence and open items");
  w.text(`Confidence ${num(r.confidence, 0)} (${r.confidence_level}).`);
  (r.blockers?.length ? r.blockers : ["No open items were recorded."]).forEach((b) =>
    w.text(`• ${b}`, { indent: 6 }),
  );
  w.text(
    Array.isArray(r.critical_incidents) && r.critical_incidents.length
      ? `${r.critical_incidents.length} critical incident(s) were open beyond their containment deadline at the reference date.`
      : "No critical incident gate was triggered.",
  );
  w.heading("Attested sign-off chain");
  signoffTable(w, data, true);
  w.heading("Integrity");
  w.text(`Result snapshot SHA-256: ${data.snapshot_hash}`, { size: 8, color: MUTED });
  w.text(`Methodology source SHA-256: ${data.methodology.source_sha256}`, {
    size: 8,
    color: MUTED,
  });
}

function trustPassport(w: Writer, data: ReportData, report: IssuedReport, url: string) {
  const r = data.result;
  const page = w.page;
  const { regular, bold } = w.fonts;
  page.drawRectangle({
    x: MARGIN - 12,
    y: MARGIN + 28,
    width: A4[0] - (MARGIN - 12) * 2,
    height: A4[1] - MARGIN * 2 - 16,
    borderColor: BRAND,
    borderWidth: 2,
  });
  w.y -= 20;
  w.text("BACKSPACE AI TRUST INDEX (BATI)", { size: 9, bold: true, color: BRAND, gap: 4 });
  w.text("Trust Passport", { size: 30, bold: true, gap: 16 });
  w.text("This passport attests that", { size: 11, color: MUTED, gap: 0 });
  w.text(displayName(data), { size: 20, bold: true, gap: 0 });
  w.text(`${data.organization.sector} · ${data.organization.country}`, {
    size: 10,
    color: MUTED,
    gap: 14,
  });
  const assurance = assuranceOf(data);
  w.text(
    assurance.type === "self"
      ? `completed a self-assessment against ${data.methodology.name} and reported the trust level`
      : `was independently assessed against ${data.methodology.name} and achieved the trust level`,
    { size: 11, color: MUTED, gap: 4 },
  );
  w.text(r.trust_level, { size: 34, bold: true, color: BRAND, gap: 2 });
  w.text(`BATI score ${num(r.final_score)} / 100 · Assurance confidence ${r.confidence_level}`, {
    size: 12,
    gap: 16,
  });
  w.table(
    ["Assessment", "Reference date", "Issued", "Valid until"],
    [
      [
        `${data.assessment.reference}${data.governance ? ` (${data.governance.assessment_type})` : ""}`,
        date(data.assessment.reference_date),
        date(report.issued_at),
        date(report.valid_until),
      ],
    ],
    [0.34, 0.22, 0.22, 0.22],
  );
  w.text(
    `Formally released after four ordered sign-offs: ${data.signoffs.map((s) => s.signer_role).join(", ")}.`,
    { size: 9, color: MUTED, gap: 14 },
  );
  // QR code to the public verification page, drawn as vector modules.
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const modules = qr.modules;
  const qrSize = 128;
  const cell = qrSize / modules.size;
  const qrX = MARGIN;
  const qrY = w.y - qrSize;
  for (let row = 0; row < modules.size; row++)
    for (let col = 0; col < modules.size; col++)
      if (modules.get(row, col))
        page.drawRectangle({
          x: qrX + col * cell,
          y: qrY + (modules.size - 1 - row) * cell,
          width: cell,
          height: cell,
          color: INK,
        });
  const tx = qrX + qrSize + 18;
  page.drawText("Verify this passport", {
    x: tx,
    y: qrY + qrSize - 14,
    size: 12,
    font: bold,
    color: INK,
  });
  page.drawText(pdfSafe(regular, report.verification_code), {
    x: tx,
    y: qrY + qrSize - 36,
    size: 14,
    font: bold,
    color: BRAND,
  });
  wrap(regular, url, 8, A4[0] - MARGIN - tx).forEach((line, i) =>
    page.drawText(line, {
      x: tx,
      y: qrY + qrSize - 54 - i * 11,
      size: 8,
      font: regular,
      color: MUTED,
    }),
  );
  wrap(
    regular,
    `${assurance.type === "self" ? "Self-assessment: scored by the organisation's own assessors, not independently assessed by Backspace AI Trust. " : ""}Scan the code or open the link to confirm this passport is genuine and still valid. This passport reports an assessment result; it is not a regulatory licence or a certification.`,
    8,
    A4[0] - MARGIN - tx,
  ).forEach((line, i) =>
    page.drawText(line, { x: tx, y: qrY + 34 - i * 11, size: 8, font: regular, color: MUTED }),
  );
  w.y = qrY - 12;
}

/** Builds the PDF for an issued report. `origin` is the site origin used in verification links. */
export async function buildReportPdf(report: IssuedReport, origin: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  const data = report.report_data;
  const url = verificationUrl(origin, report.verification_code);
  const issued = new Date(report.issued_at);
  doc.setTitle(`BATI ${REPORT_LABELS[report.report_type]} – ${data.organization.name}`);
  doc.setAuthor("Backspace AI Trust");
  doc.setSubject(`${data.assessment.reference} · verification code ${report.verification_code}`);
  doc.setCreator("BATI Assessment Hub");
  doc.setProducer("BATI Assessment Hub");
  doc.setCreationDate(issued);
  doc.setModificationDate(issued);
  const w = new Writer(doc, fonts);
  if (report.report_type === "board_report") boardReport(w, data);
  else if (report.report_type === "assessment_report") assessmentReport(w, data);
  else trustPassport(w, data, report, url);
  if (report.status === "REVOKED")
    w.pages.forEach((page) =>
      page.drawText("REVOKED", {
        x: 140,
        y: 380,
        size: 96,
        font: fonts.bold,
        color: rgb(0.8, 0.1, 0.1),
        opacity: 0.25,
      }),
    );
  footers(w, report, url);
  return doc.save({ useObjectStreams: false });
}
