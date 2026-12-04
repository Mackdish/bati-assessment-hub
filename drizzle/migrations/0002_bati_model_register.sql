CREATE TABLE public.model_registry (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  ai_system_id uuid REFERENCES public.ai_systems(id),
  reference text NOT NULL,
  title text NOT NULL,
  provider text NOT NULL DEFAULT '',
  version text NOT NULL DEFAULT '',
  model_type text NOT NULL DEFAULT '',
  owner text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Draft',
  risk_level text NOT NULL DEFAULT 'Not assessed',
  due_date date,
  validation_notes text NOT NULL DEFAULT '',
  revision integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, reference),
  CHECK (char_length(trim(reference)) > 0 AND char_length(trim(title)) > 0)
);
GRANT SELECT, INSERT, UPDATE ON public.model_registry TO authenticated;
GRANT ALL ON public.model_registry TO service_role;
ALTER TABLE public.model_registry ENABLE ROW LEVEL SECURITY;
CREATE POLICY models_read ON public.model_registry FOR SELECT TO authenticated USING (public.can_read_org(organization_id));
CREATE POLICY models_insert ON public.model_registry FOR INSERT TO authenticated WITH CHECK (public.can_manage_org_records(organization_id) AND created_by = (select auth.uid()) AND updated_by = (select auth.uid()));
CREATE POLICY models_update ON public.model_registry FOR UPDATE TO authenticated USING (public.can_manage_org_records(organization_id)) WITH CHECK (public.can_manage_org_records(organization_id) AND updated_by = (select auth.uid()));
CREATE INDEX models_org_idx ON public.model_registry (organization_id, updated_at DESC);
CREATE INDEX models_system_idx ON public.model_registry (ai_system_id);
CREATE INDEX models_creator_idx ON public.model_registry (created_by);
CREATE INDEX models_updater_idx ON public.model_registry (updated_by);
CREATE TRIGGER models_guard BEFORE INSERT OR UPDATE ON public.model_registry FOR EACH ROW EXECUTE FUNCTION public.operational_record_guard();
CREATE TRIGGER models_audit AFTER INSERT OR UPDATE ON public.model_registry FOR EACH ROW EXECUTE FUNCTION public.record_operational_audit();
CREATE OR REPLACE FUNCTION public.validate_model_system()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.ai_system_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ai_systems s WHERE s.id = NEW.ai_system_id AND s.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'The linked AI system must belong to the same organisation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER models_validate BEFORE INSERT OR UPDATE ON public.model_registry FOR EACH ROW EXECUTE FUNCTION public.validate_model_system();