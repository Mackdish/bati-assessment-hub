import { useState, type FormEvent } from "react";
import { EVIDENCE_SCALE } from "@/features/assessments/scales";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { assessmentWorkspaceQuery } from "@/features/assessments/queries";
import type { Assessment, Control } from "@/features/assessments/model";
import { nextReference } from "@/features/governance/references";

const STATUSES = ["Requested", "Received", "Validated", "Rejected", "Expired"];

/** Adds an evidence record for one control, uploads its file and returns the new record's id. */
export function QuickEvidenceDialog({
  assessment,
  control,
  existingReferences,
  close,
  created,
}: {
  assessment: Assessment;
  control: Control;
  existingReferences: string[];
  close: () => void;
  created: (evidenceId: string) => void;
}) {
  const [form, setForm] = useState({
    reference: nextReference("EV", existingReferences),
    title: control.minimum_evidence ?? "",
    status: "Received",
    evidence_score: "",
    review_date: "",
    document_link: "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const client = useQueryClient();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.reference.trim() || !form.title.trim())
      return setError("Enter a reference and a title.");
    if (form.document_link && !/^https?:\/\/\S+$/i.test(form.document_link.trim()))
      return setError("The document link must start with http:// or https://.");
    if (file && file.size > 50 * 1024 * 1024) return setError("Files can be up to 50 MB.");
    setBusy(true);
    setError("");
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Your session has expired. Sign in again.");
      const insert = await (supabase as any)
        .from("evidence_records")
        .insert({
          organization_id: assessment.organization_id,
          assessment_id: assessment.id,
          control_id: control.id,
          reference: form.reference.trim(),
          title: form.title.trim(),
          description: "",
          owner: "",
          status: form.status,
          evidence_score: form.evidence_score === "" ? null : Number(form.evidence_score),
          review_date: form.review_date || null,
          document_link: form.document_link.trim() || null,
          created_by: u.user.id,
          updated_by: u.user.id,
        })
        .select("id")
        .single();
      if (insert.error)
        throw new Error(
          insert.error.code === "23505"
            ? `Evidence reference ${form.reference} already exists. Choose another.`
            : insert.error.message,
        );
      const id = insert.data.id as string;
      if (file) {
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${assessment.organization_id}/${id}/${Date.now()}-${safe}`;
        const upload = await supabase.storage.from("bati-evidence").upload(path, file, {
          upsert: false,
          contentType: file.type || "application/octet-stream",
        });
        if (upload.error)
          throw new Error(
            `The record was saved but the file did not upload: ${upload.error.message}`,
          );
        const upd = await (supabase as any)
          .from("evidence_records")
          .update({
            file_name: file.name,
            file_path: path,
            file_size: file.size,
            mime_type: file.type || "",
          })
          .eq("id", id);
        if (upd.error) throw upd.error;
      }
      await client.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      created(id);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The evidence could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  // Rendered at the end of the page so its form is never nested inside another form.
  return createPortal(
    <div className="assessment-modal-backdrop">
      <section
        className="assessment-modal compact"
        role="dialog"
        aria-modal="true"
        aria-label={`Add evidence for ${control.control_id}`}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Add evidence for {control.control_id}</h2>
          <Button size="icon" variant="ghost" aria-label="Close" onClick={close} disabled={busy}>
            <X />
          </Button>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Minimum evidence: {control.minimum_evidence}
        </p>
        <form className="form-grid" onSubmit={submit}>
          <div className="form-two-columns">
            <label className="field">
              Evidence ID
              <input required maxLength={80} value={form.reference} onChange={set("reference")} />
            </label>
            <label className="field">
              Status
              <select value={form.status} onChange={set("status")}>
                {STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            Evidence description
            <input required maxLength={300} value={form.title} onChange={set("title")} />
          </label>
          <div className="form-two-columns">
            <label className="field">
              Evidence score (0–4)
              <select value={form.evidence_score} onChange={set("evidence_score")}>
                <option value="">Not scored yet</option>
                {EVIDENCE_SCALE.map((v) => (
                  <option key={v.score} value={v.score}>
                    {v.score} · {v.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Expiry / review date
              <input type="date" value={form.review_date} onChange={set("review_date")} />
            </label>
          </div>
          <label className="field">
            Document / link
            <input
              type="url"
              placeholder="https://"
              value={form.document_link}
              onChange={set("document_link")}
            />
          </label>
          <label className="field">
            File (optional, up to 50 MB)
            <input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save and link"}
            </Button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}
