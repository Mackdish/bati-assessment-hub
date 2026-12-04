CREATE TABLE public.incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  ai_system_id uuid REFERENCES public.ai_systems(id),
  reference text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  owner text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Open',
  risk_level text NOT NULL DEFAULT 'Medium',
  occurred_at date,
  due_date date,
  resolution text NOT NULL DEFAULT '',
  revision integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, reference),
  CHECK (char_length(trim(reference)) > 0 AND char_length(trim(title)) > 0)
);
GRANT SELECT, INSERT, UPDATE ON public.incidents TO authenticated;
GRANT ALL ON public.incidents TO service_role;
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
CREATE POLICY incidents_read ON public.incidents FOR SELECT TO authenticated USING (public.can_read_org(organization_id));
CREATE POLICY incidents_insert ON public.incidents FOR INSERT TO authenticated WITH CHECK (public.can_manage_org_records(organization_id) AND created_by = (select auth.uid()) AND updated_by = (select auth.uid()));
CREATE POLICY incidents_update ON public.incidents FOR UPDATE TO authenticated USING (public.can_manage_org_records(organization_id)) WITH CHECK (public.can_manage_org_records(organization_id) AND updated_by = (select auth.uid()));
CREATE INDEX incidents_org_idx ON public.incidents (organization_id, updated_at DESC);
CREATE INDEX incidents_system_idx ON public.incidents (ai_system_id);
CREATE INDEX incidents_creator_idx ON public.incidents (created_by);
CREATE INDEX incidents_updater_idx ON public.incidents (updated_by);
CREATE TRIGGER incidents_guard BEFORE INSERT OR UPDATE ON public.incidents FOR EACH ROW EXECUTE FUNCTION public.operational_record_guard();
CREATE TRIGGER incidents_audit AFTER INSERT OR UPDATE ON public.incidents FOR EACH ROW EXECUTE FUNCTION public.record_operational_audit();
CREATE TRIGGER incidents_validate BEFORE INSERT OR UPDATE ON public.incidents FOR EACH ROW EXECUTE FUNCTION public.validate_model_system();