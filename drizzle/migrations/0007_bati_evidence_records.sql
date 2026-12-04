CREATE TABLE public.evidence_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES public.organizations(id),
 assessment_id uuid REFERENCES public.assessments(id), control_id uuid REFERENCES public.controls(id),
 reference text NOT NULL, title text NOT NULL, description text NOT NULL DEFAULT '', owner text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Draft', due_date date, file_name text NOT NULL DEFAULT '', file_path text NOT NULL DEFAULT '',
 file_size bigint, mime_type text NOT NULL DEFAULT '', revision integer NOT NULL DEFAULT 1,
 created_by uuid REFERENCES public.profiles(id), updated_by uuid REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (organization_id, reference)
);
GRANT SELECT, INSERT, UPDATE ON public.evidence_records TO authenticated;
GRANT ALL ON public.evidence_records TO service_role;
ALTER TABLE public.evidence_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY evidence_read ON public.evidence_records FOR SELECT TO authenticated USING (public.can_read_org(organization_id));
CREATE POLICY evidence_insert ON public.evidence_records FOR INSERT TO authenticated WITH CHECK (public.can_manage_org_records(organization_id) AND created_by = (select auth.uid()) AND updated_by = (select auth.uid()));
CREATE POLICY evidence_update ON public.evidence_records FOR UPDATE TO authenticated USING (public.can_manage_org_records(organization_id)) WITH CHECK (public.can_manage_org_records(organization_id) AND updated_by = (select auth.uid()));
CREATE INDEX evidence_org_idx ON public.evidence_records (organization_id, updated_at DESC);
CREATE INDEX evidence_assessment_idx ON public.evidence_records (assessment_id);
CREATE INDEX evidence_control_idx ON public.evidence_records (control_id);
CREATE INDEX evidence_creator_idx ON public.evidence_records (created_by);
CREATE INDEX evidence_updater_idx ON public.evidence_records (updated_by);
CREATE TRIGGER evidence_guard BEFORE INSERT OR UPDATE ON public.evidence_records FOR EACH ROW EXECUTE FUNCTION public.operational_record_guard();
CREATE TRIGGER evidence_audit AFTER INSERT OR UPDATE ON public.evidence_records FOR EACH ROW EXECUTE FUNCTION public.record_operational_audit();