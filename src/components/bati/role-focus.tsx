import { Link } from "@tanstack/react-router";
import { AlertTriangle, CalendarClock, CheckCircle2, CircleDot, PenLine } from "lucide-react";
import { useMemo } from "react";
import type { DashboardRole } from "@/features/bati/model";
import type { WorkspaceData } from "@/features/assessments/queries";
import { buildFocus, type FocusItem } from "@/features/assessments/focus";
import { Kpi, Panel } from "./primitives";

const ICONS = {
  overdue: { icon: AlertTriangle, cls: "text-destructive" },
  soon: { icon: CalendarClock, cls: "text-amber-600 dark:text-amber-400" },
  action: { icon: PenLine, cls: "text-primary" },
  info: { icon: CircleDot, cls: "text-muted-foreground" },
} as const;

function ItemLink({ item, role }: { item: FocusItem; role: DashboardRole }) {
  const body = (
    <>
      <strong className="block text-sm">{item.title}</strong>
      {item.detail && <span className="text-xs text-muted-foreground">{item.detail}</span>}
    </>
  );
  const t = item.target;
  if (!t) return <div>{body}</div>;
  if (t.to === "section")
    return (
      <Link to="/$role/$section" params={{ role, section: t.section }} className="hover:underline">
        {body}
      </Link>
    );
  return (
    <Link
      to={
        t.to === "controls" ? "/$role/assessments/$id/controls" : "/$role/assessments/$id/results"
      }
      params={{ role, id: t.assessmentId }}
      className="hover:underline"
    >
      {body}
    </Link>
  );
}

/** The role's own dashboard summary: key numbers and a short list of what needs attention. */
export function RoleFocus({ data, role }: { data: WorkspaceData; role: DashboardRole }) {
  const focus = useMemo(() => buildFocus(data as any, role), [data, role]);
  return (
    <section aria-label="Role dashboard" className="mb-6 space-y-4">
      <div className="kpi-grid">
        {focus.cards.map((c) => (
          <Kpi
            key={c.label}
            label={c.label}
            value={c.value}
            foot={c.foot}
            {...(c.alert ? { warning: true, change: "Attention" } : {})}
          />
        ))}
      </div>
      <Panel title={focus.heading}>
        {focus.items.length ? (
          <ul className="divide-y">
            {focus.items.map((item, i) => {
              const { icon: Icon, cls } = ICONS[item.tone];
              return (
                <li key={i} className="flex items-start gap-3 py-3">
                  <Icon className={`mt-0.5 size-4 shrink-0 ${cls}`} aria-hidden />
                  <ItemLink item={item} role={role} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />
            Nothing needs your attention right now.
          </p>
        )}
      </Panel>
    </section>
  );
}
