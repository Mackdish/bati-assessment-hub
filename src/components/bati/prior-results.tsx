import { useEffect, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import type { PriorResult } from "@/features/assessments/history";
import { useReportPermissions } from "./formal-reports";

const TRUST_LEVELS = ["Advanced", "Managed", "Controlled", "Developing", "Initial"];
const CONFIDENCE = ["Very High", "High", "Moderate", "Limited", "Low"];
const EMPTY = {
  assessment_reference: "",
  assessment_date: "",
  period: "",
  methodology_version: "BATI v1.2",
  sector: "",
  bati_score: "",
  trust_level: "",
  confidence: "",
  trust_gap: "",
  release_status: "Issued",
  notes: "",
};

/** Loads the organisation's entered prior results. */
export function usePriorResults(organizationId: string) {
  const [rows, setRows] = useState<PriorResult[]>([]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!organizationId) return setRows([]);
    let active = true;
    void (supabase as any)
      .from("bati_prior_results")
      .select("*")
      .eq("organization_id", organizationId)
      .order("assessment_date")
      .then(({ data }: { data: PriorResult[] | null }) => active && setRows(data ?? []));
    return () => {
      active = false;
    };
  }, [organizationId, version]);
  return { rows, reload: () => setVersion((v) => v + 1) };
}

/** Table of entered prior results, with add and delete for organisation administrators. */
export function PriorResultsSection({
  organizationId,
  rows,
  reload,
}: {
  organizationId: string;
  rows: PriorResult[];
  reload: () => void;
}) {
  const { canRevoke: isAdmin } = useReportPermissions(organizationId || undefined);
  const [form, setForm] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const score = Number(form.bati_score);
    const gap = form.trust_gap === "" ? null : Number(form.trust_gap);
    if (!form.assessment_reference.trim() || !form.assessment_date)
      return setError("Enter the assessment ID and date.");
    if (!Number.isFinite(score) || score < 0 || score > 100)
      return setError("The BATI score must be between 0 and 100.");
    if (gap !== null && (!Number.isFinite(gap) || gap < 0 || gap > 100))
      return setError("The trust gap must be between 0 and 100.");
    setBusy(true);
    setError("");
    const result = await (supabase as any).from("bati_prior_results").insert({
      ...form,
      assessment_reference: form.assessment_reference.trim(),
      organization_id: organizationId,
      bati_score: score,
      trust_gap: gap,
    });
    setBusy(false);
    if (result.error)
      return setError(
        result.error.code === "23505"
          ? "A prior result with that assessment ID already exists."
          : result.error.message,
      );
    setForm(EMPTY);
    setOpen(false);
    reload();
  }

  async function remove(row: PriorResult) {
    if (!window.confirm(`Delete the entered result ${row.assessment_reference}?`)) return;
    const result = await (supabase as any).from("bati_prior_results").delete().eq("id", row.id);
    if (result.error) setError(result.error.message);
    else reload();
  }

  return (
    <div className="mt-6 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-semibold">Prior results entered</h3>
        <span className="text-xs text-muted-foreground">
          Results issued before this platform, entered by the organisation. They are not verified by
          the platform.
        </span>
        {isAdmin && !open && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => setOpen(true)}>
            Add prior result
          </Button>
        )}
      </div>
      {open && (
        <form className="form-grid rounded-md border p-3 md:grid-cols-3" onSubmit={submit}>
          <label className="field">
            Assessment ID
            <input
              required
              maxLength={80}
              value={form.assessment_reference}
              onChange={set("assessment_reference")}
            />
          </label>
          <label className="field">
            Assessment date
            <input
              required
              type="date"
              value={form.assessment_date}
              onChange={set("assessment_date")}
            />
          </label>
          <label className="field">
            Period
            <input
              maxLength={120}
              value={form.period}
              onChange={set("period")}
              placeholder="2025-01-01 to 2025-06-30"
            />
          </label>
          <label className="field">
            BATI score (0–100)
            <input
              required
              inputMode="decimal"
              value={form.bati_score}
              onChange={set("bati_score")}
            />
          </label>
          <label className="field">
            Trust level
            <select value={form.trust_level} onChange={set("trust_level")}>
              <option value="">Not stated</option>
              {TRUST_LEVELS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Confidence
            <select value={form.confidence} onChange={set("confidence")}>
              <option value="">Not stated</option>
              {CONFIDENCE.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Trust gap
            <input inputMode="decimal" value={form.trust_gap} onChange={set("trust_gap")} />
          </label>
          <label className="field">
            Methodology version
            <input
              maxLength={80}
              value={form.methodology_version}
              onChange={set("methodology_version")}
            />
          </label>
          <label className="field">
            Sector
            <input maxLength={80} value={form.sector} onChange={set("sector")} />
          </label>
          <label className="field">
            Release status
            <input maxLength={40} value={form.release_status} onChange={set("release_status")} />
          </label>
          <label className="field md:col-span-2">
            Notes
            <input maxLength={2000} value={form.notes} onChange={set("notes")} />
          </label>
          <div className="col-span-full flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save prior result"}
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                {[
                  "Assessment ID",
                  "Date",
                  "Period",
                  "Methodology",
                  "Score",
                  "Trust level",
                  "Confidence",
                  "Trust gap",
                  "Release status",
                  "",
                ].map((h) => (
                  <th key={h} className="p-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b">
                  <td className="p-2 font-mono text-xs">{r.assessment_reference}</td>
                  <td className="p-2">{r.assessment_date}</td>
                  <td className="p-2">{r.period || "–"}</td>
                  <td className="p-2">{r.methodology_version || "–"}</td>
                  <td className="p-2 tabular-nums">{Number(r.bati_score).toFixed(1)}</td>
                  <td className="p-2">{r.trust_level || "–"}</td>
                  <td className="p-2">{r.confidence || "–"}</td>
                  <td className="p-2 tabular-nums">
                    {r.trust_gap == null ? "–" : Number(r.trust_gap).toFixed(1)}
                  </td>
                  <td className="p-2">{r.release_status || "–"}</td>
                  <td className="p-2 text-right">
                    {isAdmin && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Delete ${r.assessment_reference}`}
                        onClick={() => void remove(r)}
                      >
                        <Trash2 size={15} />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No prior results have been entered.</p>
      )}
    </div>
  );
}
