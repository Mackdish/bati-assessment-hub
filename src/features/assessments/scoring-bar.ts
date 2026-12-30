// The scoring bar on the controls page: progress per service and the live BATI score.
import { completion } from "./model";

type Ctl = { id: string; service_id: string };
type Ev = { control_id: string; revision?: number | null; updated_at?: string | null };

export type ServiceProgress = {
  id: string;
  code: string;
  name: string;
  assessed: number;
  total: number;
  percent: number;
  done: boolean;
};

export function serviceProgress(
  services: { id: string; code: string; name: string }[],
  controls: Ctl[],
  evaluations: Ev[],
): ServiceProgress[] {
  return services.map((s) => {
    const p = completion(controls.filter((c) => c.service_id === s.id) as any, evaluations as any);
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      assessed: p.assessed,
      total: p.total,
      percent: p.percent,
      done: p.total > 0 && p.outstanding === 0,
    };
  });
}

/** Changes whenever any saved answer of the assessment changes. */
export function answersSignature(evaluations: Ev[]): string {
  return evaluations
    .map((e) => `${e.control_id}:${e.revision ?? 0}:${e.updated_at ?? ""}`)
    .sort()
    .join("|");
}

/** "+1.40", "−0.25" or "" when there is nothing to compare. */
export function scoreChange(before: number | null | undefined, after: number | null | undefined) {
  if (before == null || after == null) return "";
  const diff = Math.round((after - before) * 100) / 100;
  if (diff === 0) return "no change";
  return `${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(2)}`;
}
