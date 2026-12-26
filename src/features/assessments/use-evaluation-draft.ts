import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { saveEvaluation } from "./data.functions";
import { assessmentWorkspaceQuery, type WorkspaceData } from "./queries";
import { controlInput, evaluationSchema, type Evaluation, type EvaluationInput } from "./model";

// One serial writer per mounted control: every queued write uses the latest
// server revision, while edits made during a request remain in the next snapshot.
export function useEvaluationDraft(
  assessmentId: string,
  controlId: string,
  evaluation: Evaluation | undefined,
  editable: boolean,
) {
  const initial = controlInput(assessmentId, controlId, evaluation);
  const [draft, setDraft] = useState(initial);
  const draftRef = useRef(initial),
    revision = useRef(initial.expected_revision);
  const saved = useRef(JSON.stringify(initial));
  const running = useRef<Promise<boolean> | null>(null);
  const [dirty, setDirty] = useState(false),
    [state, setState] = useState<"saved" | "pending" | "saving" | "error">("saved"),
    [error, setError] = useState("");
  const save = useServerFn(saveEvaluation),
    client = useQueryClient();

  const update = useCallback((values: Partial<EvaluationInput>) => {
    // Any change to a row copied from a previous assessment confirms it.
    const next = { ...draftRef.current, needs_confirmation: false, ...values };
    draftRef.current = next;
    setDraft(next);
    setDirty(true);
    setState("pending");
    setError("");
  }, []);

  const flush = useCallback(async (): Promise<boolean> => {
    if (!editable) return true;
    if (running.current) return running.current;
    const write = async () => {
      while (JSON.stringify(draftRef.current) !== saved.current) {
        const snapshot = { ...draftRef.current, expected_revision: revision.current };
        const valid = evaluationSchema.safeParse(snapshot);
        if (!valid.success) {
          setError(valid.error.issues[0]?.message ?? "Check the control input");
          setState("error");
          return false;
        }
        setState("saving");
        try {
          const result = await save({ data: valid.data });
          revision.current = result.revision;
          const nextSaved = { ...snapshot, expected_revision: result.revision };
          saved.current = JSON.stringify(nextSaved);
          const latest = { ...draftRef.current, expected_revision: result.revision };
          draftRef.current = latest;
          setDraft(latest);
          client.setQueryData<WorkspaceData>(assessmentWorkspaceQuery.queryKey, (current) =>
            current
              ? {
                  ...current,
                  evaluations: [...current.evaluations.filter((e) => e.id !== result.id), result],
                }
              : current,
          );
          void client.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
        } catch (e) {
          setError(e instanceof Error ? e.message : "Unable to save this control");
          setState("error");
          return false;
        }
      }
      setDirty(false);
      setState("saved");
      setError("");
      return true;
    };
    running.current = write();
    try {
      return await running.current;
    } finally {
      running.current = null;
    }
  }, [editable, save, client]);

  useEffect(() => {
    if (!dirty || state === "error" || !editable) return;
    const timer = setTimeout(() => {
      void flush();
    }, 650);
    return () => clearTimeout(timer);
  }, [draft, dirty, state, editable, flush]);

  async function reload() {
    await client.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
    const current = client
      .getQueryData<WorkspaceData>(assessmentWorkspaceQuery.queryKey)
      ?.evaluations.find((e) => e.assessment_id === assessmentId && e.control_id === controlId);
    const next = controlInput(assessmentId, controlId, current);
    draftRef.current = next;
    revision.current = next.expected_revision;
    saved.current = JSON.stringify(next);
    setDraft(next);
    setDirty(false);
    setState("saved");
    setError("");
  }
  return { draft, update, flush, reload, dirty, state, error };
}
