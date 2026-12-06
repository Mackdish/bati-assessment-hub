-- BATI Reports and Certification module
-- Apply after docs/migrations/0010_organisation_scoped_rbac.sql.
-- Existing operational modules use migrations 0000-0009 in drizzle/migrations.
-- All access is through the caller JWT and existing organisation RLS helpers.

CREATE TABLE public.bati_report_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  reference text NOT NULL,
  title text NOT NULL,
  report_type text NOT NULL DEFAULT 'Governance overview',
  period_start date,
  period_end date,
  generated_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'Generated',
  summary text NOT NULL DEFAULT '',
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  revision integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, reference),
  CHECK (char_length(trim(reference)) > 0 AND char_length(trim(title)) > 0),
  CHECK (period_end IS NULL OR period_start IS NULL OR period_end >= period_start),
  CHECK (jsonb_typeof(snapshot) = 'object')
);
CREATE TABLE public.bati_certifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  report_snapshot_id uuid REFERENCES public.bati_report_snapshots(id),
  reference text NOT NULL,
  title text NOT NULL,
  framework text NOT NULL DEFAULT '',
  scope text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Planning',
  issue_date date,
  expiry_date date,
  certificate_reference text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  revision integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, reference),
  CHECK (char_length(trim(reference)) > 0 AND char_length(trim(title)) > 0),
  CHECK (expiry_date IS NULL OR issue_date IS NULL OR expiry_date >= issue_date)
);
GRANT SELECT, INSERT, UPDATE ON public.bati_report_snapshots, public.bati_certifications TO authenticated;
ALTER TABLE public.bati_report_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bati_certifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY bati_reports_read ON public.bati_report_snapshots FOR SELECT TO authenticated USING (public.can_read_org(organization_id));
CREATE POLICY bati_reports_insert ON public.bati_report_snapshots FOR INSERT TO authenticated WITH CHECK (public.can_manage_org_records(organization_id) AND created_by = (select auth.uid()) AND updated_by = (select auth.uid()));
CREATE POLICY bati_reports_update ON public.bati_report_snapshots FOR UPDATE TO authenticated USING (public.can_manage_org_records(organization_id)) WITH CHECK (public.can_manage_org_records(organization_id) AND updated_by = (select auth.uid()));
CREATE POLICY bati_certifications_read ON public.bati_certifications FOR SELECT TO authenticated USING (public.can_read_org(organization_id));
CREATE POLICY bati_certifications_insert ON public.bati_certifications FOR INSERT TO authenticated WITH CHECK (public.can_manage_org_records(organization_id) AND created_by = (select auth.uid()) AND updated_by = (select auth.uid()));
CREATE POLICY bati_certifications_update ON public.bati_certifications FOR UPDATE TO authenticated USING (public.can_manage_org_records(organization_id)) WITH CHECK (public.can_manage_org_records(organization_id) AND updated_by = (select auth.uid()));
CREATE INDEX bati_reports_org_idx ON public.bati_report_snapshots (organization_id, generated_at DESC);
CREATE INDEX bati_certifications_org_idx ON public.bati_certifications (organization_id, updated_at DESC);
CREATE INDEX bati_certifications_report_idx ON public.bati_certifications (report_snapshot_id);
CREATE TRIGGER bati_reports_guard BEFORE INSERT OR UPDATE ON public.bati_report_snapshots FOR EACH ROW EXECUTE FUNCTION public.operational_record_guard();
CREATE TRIGGER bati_reports_audit AFTER INSERT OR UPDATE ON public.bati_report_snapshots FOR EACH ROW EXECUTE FUNCTION public.record_operational_audit();
CREATE TRIGGER bati_certifications_guard BEFORE INSERT OR UPDATE ON public.bati_certifications FOR EACH ROW EXECUTE FUNCTION public.operational_record_guard();
CREATE TRIGGER bati_certifications_audit AFTER INSERT OR UPDATE ON public.bati_certifications FOR EACH ROW EXECUTE FUNCTION public.record_operational_audit();
CREATE OR REPLACE FUNCTION public.validate_bati_certification_report()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.report_snapshot_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.bati_report_snapshots r
    WHERE r.id = NEW.report_snapshot_id AND r.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'The linked report must belong to the same organisation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER bati_certifications_validate BEFORE INSERT OR UPDATE ON public.bati_certifications
FOR EACH ROW EXECUTE FUNCTION public.validate_bati_certification_report();
