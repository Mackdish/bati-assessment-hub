import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { suggestIncidentControls } from "@/features/incidents/mapper.functions";
import { Panel } from "./primitives";

export function IncidentControlMapper() {
  const [description, setDescription] = useState("");
  const suggest = useServerFn(suggestIncidentControls);
  const mutation = useMutation({
    mutationFn: (text: string) => suggest({ data: { description: text } }),
  });
  const tooShort = description.trim().length < 20;
  const result = mutation.data;
  return (
    <>
      <div>
        <div>
          <h2 className="text-lg font-semibold">AI incident control mapper</h2>
          <p>
            Describe an incident and get suggested BATI controls to review. Suggestions are a
            starting point for your judgement, not findings.
          </p>
        </div>
      </div>
      <Panel title="Describe the incident">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!tooShort) mutation.mutate(description);
          }}
        >
          <label htmlFor="incident-description" className="text-sm font-medium">
            What happened?
          </label>
          <Textarea
            id="incident-description"
            rows={7}
            maxLength={4000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="For example: a credit-scoring model was retrained on new data without validation and began declining applicants from one region at three times the usual rate…"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              {description.trim().length}/4000 · minimum 20 characters
            </span>
            <Button type="submit" disabled={tooShort || mutation.isPending}>
              {mutation.isPending ? "Analysing…" : "Suggest controls"}
            </Button>
          </div>
        </form>
      </Panel>
      {mutation.isError && (
        <p role="alert" className="text-sm text-destructive">
          The suggestions could not be generated. Your description is kept; please try again.
        </p>
      )}
      {result?.error && (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      )}
      {result && result.suggestions.length > 0 && (
        <Panel title="Suggested controls">
          <ul className="grid gap-3">
            {result.suggestions.map((s) => (
              <li key={s.control_id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{s.control_id}</strong>
                  <span className="text-sm text-muted-foreground">{s.control_area}</span>
                  <span className="ml-auto rounded-full border px-2 py-0.5 text-xs">
                    {s.relevance} relevance
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{s.requirement}</p>
                <p className="mt-2 text-sm">{s.explanation}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
