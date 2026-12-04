CREATE TABLE public.remediation_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  control_id uuid REFERENCES public.controls(id),
  incident_id uuid REFERENCES public.incidents(id),
  reference text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  owner text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Open',
  risk_level text NOT NULL DEFAULT 'Normal',
  due_date date,
  resolution_notes text NOT NULL DEFAULT '',
  revision integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, reference),
  CHECK (char_length(trim(reference)) > 0 AND char_length(trim(title)) > 0)
);
GRANT SELECT, INSERT, UPDATE ON public.remediation_actions TO authenticated;
GRANT ALL ON public.remediation_actions TO service_role;
ALTER TABLE public.remediation_actions ENABLE ROW LEVEL SECURITY;
CREATE POLICY remediation_read ON public.remediation_actions FOR SELECT TO authenticated USING (public.can_read_org(organization_id));
CREATE POLICY remediation_insert ON public.remediation_actions FOR INSERT TO authenticated WITH CHECK (public.can_manage_org_records(organization_id) AND created_by = (select auth.uid()) AND updated_by = (select auth.uid()));
CREATE POLICY remediation_update ON public.remediation_actions FOR UPDATE TO authenticated USING (public.can_manage_org_records(organization_id)) WITH CHECK (public.can_manage_org_records(organization_id) AND updated_by = (select auth.uid()));
CREATE INDEX remediation_org_idx ON public.remediation_actions (organization_id, updated_at DESC);
CREATE INDEX remediation_control_idx ON public.remediation_actions (control_id);
CREATE INDEX remediation_incident_idx ON public.remediation_actions (incident_id);
CREATE INDEX remediation_creator_idx ON public.remediation_actions (created_by);
CREATE INDEX remediation_updater_idx ON public.remediation_actions (updated_by);
CREATE TRIGGER remediation_guard BEFORE INSERT OR UPDATE ON public.remediation_actions FOR EACH ROW EXECUTE FUNCTION public.operational_record_guard();
CREATE TRIGGER remediation_audit AFTER INSERT OR UPDATE ON public.remediation_actions FOR EACH ROW EXECUTE FUNCTION public.record_operational_audit();
CREATE OR REPLACE FUNCTION public.validate_remediation_incident()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.incident_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.incidents i WHERE i.id = NEW.incident_id AND i.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'The linked incident must belong to the same organisation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER remediation_validate BEFORE INSERT OR UPDATE ON public.remediation_actions FOR EACH ROW EXECUTE FUNCTION public.validate_remediation_incident();