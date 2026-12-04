CREATE POLICY evidence_files_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'bati-evidence' AND public.can_read_org(((storage.foldername(name))[1])::uuid));
CREATE POLICY evidence_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'bati-evidence' AND public.can_manage_org_records(((storage.foldername(name))[1])::uuid));
CREATE POLICY evidence_files_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'bati-evidence' AND public.can_manage_org_records(((storage.foldername(name))[1])::uuid)) WITH CHECK (bucket_id = 'bati-evidence' AND public.can_manage_org_records(((storage.foldername(name))[1])::uuid));
CREATE POLICY evidence_files_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'bati-evidence' AND public.has_role(auth.uid(), 'super_admin'));
CREATE OR REPLACE FUNCTION public.validate_evidence_links()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.assessment_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.assessments a WHERE a.id = NEW.assessment_id AND a.organization_id = NEW.organization_id) THEN
    RAISE EXCEPTION 'The linked assessment must belong to the same organisation';
  END IF;
  IF NEW.control_id IS NOT NULL AND NEW.assessment_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.assessments a WHERE a.id = NEW.assessment_id AND a.methodology_version_id = (SELECT c.methodology_version_id FROM public.controls c WHERE c.id = NEW.control_id)) THEN
    RAISE EXCEPTION 'The linked control must use the assessment methodology';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER evidence_validate BEFORE INSERT OR UPDATE ON public.evidence_records FOR EACH ROW EXECUTE FUNCTION public.validate_evidence_links();
CREATE INDEX ai_systems_creator_idx ON public.ai_systems (created_by);
CREATE INDEX ai_systems_updater_idx ON public.ai_systems (updated_by);