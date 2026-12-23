import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { updateOrganisationRaci } from "@/features/bati/organisation-profile.functions";
import {
  DEFAULT_RACI,
  RACI_ACTIVITIES,
  RACI_ROLES,
  RACI_VALUES,
  effectiveRaci,
  raciIssues,
  type Raci,
  type RaciValue,
} from "@/features/governance/raci";
import { useReportPermissions } from "./formal-reports";
import { Panel } from "./primitives";

/** The workbook's AI governance RACI for an organisation; administrators edit it. */
export function OrganisationRaciPanel({
  organizations,
}: {
  organizations: { id: string; name: string }[];
}) {
  const [orgId, setOrgId] = useState(organizations[0]?.id ?? "");
  const [raci, setRaci] = useState<Raci>(DEFAULT_RACI);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const save = useServerFn(updateOrganisationRaci);
  const { canRevoke: isAdmin } = useReportPermissions(orgId || undefined);

  useEffect(() => {
    if (!orgId) return;
    let active = true;
    setStatus(null);
    setDirty(false);
    void (supabase as any)
      .from("organizations")
      .select("raci")
      .eq("id", orgId)
      .maybeSingle()
      .then(({ data }: { data: { raci?: unknown } | null }) => {
        if (active) setRaci(effectiveRaci(data?.raci));
      });
    return () => {
      active = false;
    };
  }, [orgId]);

  const issues = raciIssues(raci);
  const setCell = (activity: string, role: string, value: RaciValue) => {
    setRaci((r) => ({ ...r, [activity]: { ...r[activity]!, [role]: value } }));
    setDirty(true);
  };

  async function submit() {
    setBusy(true);
    setStatus(null);
    try {
      await save({ data: { organization_id: orgId, raci } });
      setDirty(false);
      setStatus({ ok: true, text: "RACI saved." });
    } catch (e) {
      setStatus({
        ok: false,
        text: e instanceof Error ? e.message : "The RACI could not be saved.",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!organizations.length) return null;
  return (
    <Panel
      title="AI governance RACI"
      subtitle="Who is Responsible, Accountable, Consulted and Informed for each AI governance activity. Starts from the BATI workbook defaults."
    >
      <div className="panel-body space-y-3">
        {organizations.length > 1 && (
          <label className="field max-w-sm">
            Organisation
            <select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
              {organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="p-2 font-medium">Activity</th>
                {RACI_ROLES.map((r) => (
                  <th key={r} className="p-2 text-center text-xs font-medium">
                    {r}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {RACI_ACTIVITIES.map((activity) => (
                <tr key={activity} className="border-b">
                  <td className="p-2">{activity}</td>
                  {RACI_ROLES.map((role) => {
                    const value = raci[activity]?.[role] ?? "";
                    return (
                      <td key={role} className="p-1 text-center">
                        {isAdmin ? (
                          <select
                            aria-label={`${activity}: ${role}`}
                            className="rounded border bg-background px-1 py-0.5 text-xs"
                            value={value}
                            onChange={(e) => setCell(activity, role, e.target.value as RaciValue)}
                          >
                            {RACI_VALUES.map((v) => (
                              <option key={v} value={v}>
                                {v || "–"}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-medium">{value || "–"}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          R Responsible · A Accountable · C Consulted · I Informed · R/A Responsible and
          accountable.
        </p>
        {issues.length > 0 && (
          <ul className="text-sm text-amber-700">
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
        {status && (
          <p
            role={status.ok ? "status" : "alert"}
            className={status.ok ? "text-sm text-emerald-700" : "form-error"}
          >
            {status.text}
          </p>
        )}
        {isAdmin && (
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setRaci(DEFAULT_RACI);
                setDirty(true);
              }}
            >
              Reset to workbook defaults
            </Button>
            <Button disabled={busy || !dirty} onClick={() => void submit()}>
              {busy ? "Saving…" : "Save RACI"}
            </Button>
          </div>
        )}
      </div>
    </Panel>
  );
}
