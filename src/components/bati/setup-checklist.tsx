import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Circle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DashboardRole } from "@/features/bati/model";
import type { WorkspaceData } from "@/features/assessments/queries";
import { getSetupChecklist } from "@/features/bati/organisation-profile.functions";
import { setupSteps } from "@/features/bati/setup";
import { Panel, Progress } from "./primitives";

const hiddenKey = (orgId: string) => `bati-setup-hidden-${orgId}`;

/** Getting-started checklist for organisation administrators; ticks itself off. */
export function SetupChecklist({ data, role }: { data: WorkspaceData; role: DashboardRole }) {
  const org = (data as any).myOrganizations?.find((o: any) => o.isAdmin);
  const orgId: string | undefined = org?.id;
  const load = useServerFn(getSetupChecklist);
  const counts = useQuery({
    queryKey: ["bati", "setup-checklist", orgId],
    queryFn: () => load({ data: { organization_id: orgId! } }),
    enabled: !!orgId,
    staleTime: 30000,
  });
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    if (!orgId) return;
    try {
      setHidden(localStorage.getItem(hiddenKey(orgId)) === "1");
    } catch {
      setHidden(false);
    }
  }, [orgId]);
  if (!orgId || !counts.data || hidden) return null;
  const steps = setupSteps(data, orgId, counts.data);
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done);
  const hide = () => {
    try {
      localStorage.setItem(hiddenKey(orgId), "1");
    } catch {
      /* storage unavailable: hide for this visit */
    }
    setHidden(true);
  };
  return (
    <Panel
      title="Get started"
      subtitle={`${done} of ${steps.length} steps done. Each step ticks itself off when it is complete.`}
      action={
        <Button size="icon" variant="ghost" aria-label="Hide the setup checklist" onClick={hide}>
          <X size={16} />
        </Button>
      }
    >
      <div className="panel-body space-y-3">
        <Progress value={Math.round((100 * done) / steps.length)} />
        <ol className="space-y-1">
          {steps.map((s, i) => (
            <li
              key={s.key}
              className={`flex flex-wrap items-center gap-3 rounded-md p-2 ${s === next ? "bg-primary/5" : ""}`}
            >
              {s.done ? (
                <CheckCircle2 size={18} className="text-emerald-700" aria-label="Done" />
              ) : (
                <Circle size={18} className="text-muted-foreground" aria-label="To do" />
              )}
              <div className="min-w-[200px] flex-1">
                <p
                  className={`text-sm font-medium ${s.done ? "text-muted-foreground line-through" : ""}`}
                >
                  {i + 1}. {s.title}
                </p>
                {!s.done && <p className="text-xs text-muted-foreground">{s.detail}</p>}
              </div>
              {!s.done && (
                <Button size="sm" variant={s === next ? "default" : "ghost"} asChild>
                  {s.assessmentId ? (
                    <Link
                      to={
                        s.section === "results"
                          ? "/$role/assessments/$id/results"
                          : "/$role/assessments/$id/controls"
                      }
                      params={{ role, id: s.assessmentId }}
                    >
                      {s.cta}
                    </Link>
                  ) : (
                    <Link to="/$role/$section" params={{ role, section: s.section }}>
                      {s.cta}
                    </Link>
                  )}
                </Button>
              )}
            </li>
          ))}
        </ol>
      </div>
    </Panel>
  );
}
