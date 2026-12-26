// Helpers for fast control scoring: views, next unscored control and keyboard shortcuts.
import { isResolved } from "./model";

type Ctl = { id: string; critical?: boolean | null };
type Ev = {
  control_id: string;
  applicability: string;
  score: number | null;
  finding_severity?: string | null;
  evidence_id?: string | null;
  needs_confirmation?: boolean;
};

export const CONTROL_VIEWS = [
  { value: "all", label: "All controls" },
  { value: "outstanding", label: "Outstanding" },
  { value: "missing-evidence", label: "Applicable, missing evidence" },
  { value: "critical", label: "Critical controls" },
  { value: "findings", label: "High or critical findings" },
  { value: "to-confirm", label: "Copied answers to confirm" },
] as const;
export type ControlView = (typeof CONTROL_VIEWS)[number]["value"];

/** Whether a control belongs in a view; evidenced = controls with an evidence record. */
export function inView(view: ControlView, c: Ctl, e: Ev | undefined, evidenced: Set<string>) {
  switch (view) {
    case "outstanding":
      return !isResolved(e);
    case "missing-evidence":
      return e?.applicability === "Yes" && !e.evidence_id && !evidenced.has(c.id);
    case "critical":
      return !!c.critical;
    case "to-confirm":
      return !!e?.needs_confirmation;
    case "findings":
      return ["High", "Critical"].includes(e?.finding_severity ?? "");
    default:
      return true;
  }
}

/** The next unresolved control after the current one (wrapping), or null when all are done. */
export function nextUnresolved(controls: Ctl[], evaluations: Ev[], currentId?: string) {
  const byId = new Map(evaluations.map((e) => [e.control_id, e]));
  const start = Math.max(0, controls.findIndex((c) => c.id === currentId) + 1);
  for (let i = 0; i < controls.length; i++) {
    const c = controls[(start + i) % controls.length]!;
    if (c.id !== currentId && !isResolved(byId.get(c.id))) return c.id;
  }
  return null;
}

export type ShortcutAction =
  | { type: "score"; score: number }
  | { type: "not-applicable" }
  | { type: "next" }
  | { type: "previous" }
  | { type: "next-unscored" }
  | { type: "save" };

/** Maps a key press to a scoring action; ignored while typing in a field. */
export function shortcutFor(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  targetTag?: string;
  targetEditable?: boolean;
}): ShortcutAction | null {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") return { type: "save" };
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const tag = (event.targetTag ?? "").toUpperCase();
  if (event.targetEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return null;
  if (/^[0-4]$/.test(event.key)) return { type: "score", score: Number(event.key) };
  switch (event.key) {
    case "x":
    case "X":
      return { type: "not-applicable" };
    case "ArrowRight":
    case "j":
      return { type: "next" };
    case "ArrowLeft":
    case "k":
      return { type: "previous" };
    case "u":
    case "U":
      return { type: "next-unscored" };
    default:
      return null;
  }
}
