import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  updateOrganisationProfile,
  type OrganisationProfile,
} from "@/features/bati/organisation-profile.functions";
import { useReportPermissions } from "./formal-reports";
import { Panel } from "./primitives";

const EMPTY: OrganisationProfile = {
  legal_name: "",
  trading_name: "",
  country: "",
  regulated_entity: null,
  regulators: "",
  head_office: "",
};

/** Client profile from the BATI workbook; shown on issued reports. */
export function OrganisationProfilePanel({
  organizations,
}: {
  organizations: { id: string; name: string }[];
}) {
  const [orgId, setOrgId] = useState(organizations[0]?.id ?? "");
  const [form, setForm] = useState<OrganisationProfile>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const save = useServerFn(updateOrganisationProfile);
  const { canRevoke: isAdmin } = useReportPermissions(orgId || undefined);

  useEffect(() => {
    if (!orgId) return;
    let active = true;
    setLoading(true);
    setStatus(null);
    void (supabase as any)
      .from("organizations")
      .select("legal_name,trading_name,country,regulated_entity,regulators,head_office")
      .eq("id", orgId)
      .maybeSingle()
      .then(({ data }: { data: Partial<OrganisationProfile> | null }) => {
        if (!active) return;
        setForm({ ...EMPTY, ...(data ?? {}) } as OrganisationProfile);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orgId]);

  const update = (patch: Partial<OrganisationProfile>) => setForm((f) => ({ ...f, ...patch }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      await save({ data: { organization_id: orgId, profile: form } });
      setStatus({ ok: true, text: "Profile saved. It appears on reports issued from now on." });
    } catch (e) {
      setStatus({
        ok: false,
        text: e instanceof Error ? e.message : "The profile could not be saved.",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!organizations.length) return null;
  return (
    <Panel
      title="Client profile"
      subtitle="Legal identity and regulatory context, shown on the Assessment Report and Trust Passport."
    >
      <form className="panel-body form-grid md:grid-cols-2" onSubmit={submit}>
        {organizations.length > 1 && (
          <label className="field col-span-full">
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
        <fieldset disabled={!isAdmin || loading || busy} className="contents">
          <label className="field">
            Legal / registered name
            <input
              maxLength={200}
              value={form.legal_name}
              onChange={(e) => update({ legal_name: e.target.value })}
            />
          </label>
          <label className="field">
            Trading name / brand
            <input
              maxLength={200}
              value={form.trading_name}
              onChange={(e) => update({ trading_name: e.target.value })}
            />
          </label>
          <label className="field">
            Country / jurisdiction
            <input
              required
              maxLength={100}
              value={form.country}
              onChange={(e) => update({ country: e.target.value })}
            />
          </label>
          <label className="field">
            Regulated entity?
            <select
              value={form.regulated_entity == null ? "" : form.regulated_entity ? "yes" : "no"}
              onChange={(e) =>
                update({
                  regulated_entity: e.target.value === "" ? null : e.target.value === "yes",
                })
              }
            >
              <option value="">Not stated</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </label>
          <label className="field">
            Regulator(s) / licensing body
            <input
              maxLength={500}
              value={form.regulators}
              onChange={(e) => update({ regulators: e.target.value })}
              placeholder="e.g. Central Bank of Kenya; ODPC"
            />
          </label>
          <label className="field">
            Head office
            <input
              maxLength={300}
              value={form.head_office}
              onChange={(e) => update({ head_office: e.target.value })}
            />
          </label>
        </fieldset>
        {status && (
          <p
            role={status.ok ? "status" : "alert"}
            className={`col-span-full text-sm ${status.ok ? "text-emerald-700" : "form-error"}`}
          >
            {status.text}
          </p>
        )}
        <div className="col-span-full flex items-center justify-end gap-3">
          {!isAdmin && (
            <span className="text-xs text-muted-foreground">
              Only organisation administrators can edit the profile.
            </span>
          )}
          <Button type="submit" disabled={!isAdmin || loading || busy}>
            {busy ? "Saving…" : "Save profile"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
