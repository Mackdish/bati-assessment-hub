-- 0024_request_assessment.sql
--
-- Lets an organisation administrator request a new assessment for their own
-- organisation. Apply after 0023.
--
-- request_bati_assessment creates the assessment as a Draft with no assessor.
-- Platform super administrators are notified and remain the only people who
-- assign assessors and move it to Scheduled or In Progress, so scoring stays
-- independent of the organisation being assessed.

CREATE OR REPLACE FUNCTION public.request_bati_assessment(
  _organization_id uuid,
  _period text,
  _scope text,
  _sector text,
  _reference_date date,
  _start_date date,
  _end_date date,
  _priority text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  aid uuid := gen_random_uuid();
  vid uuid;
  org record;
  admin_id uuid;
  ref text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_org_admin(_organization_id) THEN
    RAISE EXCEPTION 'Only organisation administrators can request an assessment' USING ERRCODE = '42501';
  END IF;
  SELECT id, name, is_demo INTO org FROM public.organizations WHERE id = _organization_id;
  IF org.id IS NULL THEN RAISE EXCEPTION 'Organisation not found'; END IF;

  _period := btrim(coalesce(_period, ''));
  _scope := btrim(coalesce(_scope, ''));
  IF length(_period) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'Enter the assessment period (up to 80 characters)'; END IF;
  IF length(_scope) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'Describe the scope of the assessment'; END IF;
  IF _start_date IS NULL OR _end_date IS NULL OR _end_date < _start_date THEN
    RAISE EXCEPTION 'The end date must be on or after the start date';
  END IF;
  IF _reference_date IS NULL THEN RAISE EXCEPTION 'Choose a reference date'; END IF;
  IF _priority NOT IN ('Low', 'Normal', 'High', 'Critical') THEN RAISE EXCEPTION 'Unknown priority'; END IF;
  IF EXISTS (SELECT 1 FROM public.assessments a
             WHERE a.organization_id = _organization_id AND a.period = _period
               AND a.lifecycle_status <> 'Closed') THEN
    RAISE EXCEPTION 'An assessment for % already exists for this organisation', _period;
  END IF;

  SELECT id INTO vid FROM public.methodology_versions ORDER BY created_at DESC LIMIT 1;
  IF vid IS NULL THEN RAISE EXCEPTION 'No methodology has been imported'; END IF;

  ref := 'BATI-' || extract(year from now())::text || '-' || upper(substr(replace(aid::text, '-', ''), 1, 12));
  INSERT INTO public.assessments(
    id, organization_id, reference, period, lifecycle_status, status, start_date, end_date,
    reference_date, scope, sector, priority, methodology_version_id, created_by, updated_by, is_demo)
  VALUES (
    aid, _organization_id, ref, _period, 'Draft', 'Pending', _start_date, _end_date,
    _reference_date, _scope, _sector, _priority, vid, auth.uid(), auth.uid(), coalesce(org.is_demo, false));

  INSERT INTO public.audit_logs(actor_id, organization_id, action)
  VALUES (auth.uid(), _organization_id, format('Requested assessment %s (%s)', ref, _period));

  FOR admin_id IN SELECT user_id FROM public.user_roles WHERE role = 'super_admin' LOOP
    PERFORM public.bati_notify(admin_id, _organization_id, aid, 'assessment_requested',
      format('New assessment requested: %s', org.name),
      format('%s requested a %s assessment (%s, priority %s). Assign a lead assessor and schedule it.',
        org.name, _period, ref, _priority),
      '/assessments');
  END LOOP;

  RETURN aid;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_bati_assessment(uuid, text, text, text, date, date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_bati_assessment(uuid, text, text, text, date, date, date, text) TO authenticated, service_role;
