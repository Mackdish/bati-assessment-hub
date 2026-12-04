CREATE OR REPLACE FUNCTION public.can_manage_org_records(_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'super_admin') OR public.is_member(_org) OR EXISTS (
    SELECT 1 FROM public.assessments a
    JOIN public.assessment_assignments aa ON aa.assessment_id = a.id
    WHERE a.organization_id = _org AND aa.assessor_id = auth.uid()
  )
$$;
REVOKE EXECUTE ON FUNCTION public.can_manage_org_records(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_org_records(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.operational_record_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.organization_id IS DISTINCT FROM OLD.organization_id OR NEW.created_by IS DISTINCT FROM OLD.created_by) THEN
    RAISE EXCEPTION 'Organisation and record creator cannot be changed';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
    NEW.updated_by := auth.uid();
    NEW.revision := 1;
  ELSE
    NEW.revision := OLD.revision + 1;
  END IF;
  NEW.updated_by := auth.uid();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_operational_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.audit_logs (actor_id, action, organization_id)
  VALUES (auth.uid(), initcap(lower(TG_OP)) || ' ' || replace(TG_TABLE_NAME, '_', ' ') || ' ' || COALESCE(NEW.reference, NEW.id::text), NEW.organization_id);
  RETURN NEW;
END;
$$;