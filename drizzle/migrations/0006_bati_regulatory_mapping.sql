CREATE TABLE public.regulatory_mappings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES public.organizations(id), control_id uuid REFERENCES public.controls(id),
 reference text NOT NULL, title text NOT NULL, jurisdiction text NOT NULL DEFAULT '', obligation text NOT NULL DEFAULT '', owner text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Not Assessed', risk_level text NOT NULL DEFAULT 'Not assessed', due_date date, notes text NOT NULL DEFAULT '',
 revision integer NOT NULL DEFAULT 1, created_by uuid REFERENCES public.profiles(id), updated_by uuid REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (organization_id, reference),
 CHECK (char_length(trim(reference)) > 0 AND char_length(trim(title)) > 0)
);
GRANT SELECT, INSERT, UPDATE ON public.regulatory_mappings TO authenticated;
GRANT ALL ON public.regulatory_mappings TO service_role;
ALTER TABLE public.regulatory_mappings ENABLE ROW LEVEL SECURITY;
CREATE POLICY regulations_read ON public.regulatory_mappings FOR SELECT TO authenticated USING (public.can_read_org(organization_id));
CREATE POLICY regulations_insert ON public.regulatory_mappings FOR INSERT TO authenticated WITH CHECK (public.can_manage_org_records(organization_id) AND created_by = (select auth.uid()) AND updated_by = (select auth.uid()));
CREATE POLICY regulations_update ON public.regulatory_mappings FOR UPDATE TO authenticated USING (public.can_manage_org_records(organization_id)) WITH CHECK (public.can_manage_org_records(organization_id) AND updated_by = (select auth.uid()));
CREATE INDEX regulations_org_idx ON public.regulatory_mappings (organization_id, updated_at DESC);
CREATE INDEX regulations_control_idx ON public.regulatory_mappings (control_id);
CREATE INDEX regulations_creator_idx ON public.regulatory_mappings (created_by);
CREATE INDEX regulations_updater_idx ON public.regulatory_mappings (updated_by);
CREATE TRIGGER regulations_guard BEFORE INSERT OR UPDATE ON public.regulatory_mappings FOR EACH ROW EXECUTE FUNCTION public.operational_record_guard();
CREATE TRIGGER regulations_audit AFTER INSERT OR UPDATE ON public.regulatory_mappings FOR EACH ROW EXECUTE FUNCTION public.record_operational_audit();