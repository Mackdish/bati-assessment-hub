-- 0025_self_service_assessments.sql
--
-- Self-service tenants. Apply after 0024.
--
-- Every organisation can run its own assessments end to end without a
-- platform super administrator:
--   * organisation administrators create, edit, schedule, complete, close and
--     delete their organisation's assessments;
--   * they assign their own members as assessors: anyone whose organisation
--     role allows assessment updates (the Assessor and Administrator roles,
--     or a custom role with that permission);
--   * assigned members score controls, add evidence and enter operational
--     inputs; the rest of the flow (scoring, sign-off, issuing reports) already
--     uses organisation permissions.
--
-- Backspace AI Trust assessors remain available: an organisation can request
-- an independent assessor, and only a platform super administrator can assign
-- one. assessments.assurance_type records which kind of assessment it is:
--   'self'        scored by the organisation's own members
--   'independent' every assigned assessor is a Backspace AI Trust assessor who
--                 holds no other role in the organisation, assigned by a
--                 platform super administrator
-- Organisations cannot change an independent assessment; the label is frozen
-- into every issued report and shown on the public verification page.

-- 1. Assessment columns ---------------------------------------------------------
ALTER TABLE public.assessments
  ADD COLUMN IF NOT EXISTS assurance_type text NOT NULL DEFAULT 'independent'
    CHECK (assurance_type IN ('self', 'independent')),
  ADD COLUMN IF NOT EXISTS independent_requested boolean NOT NULL DEFAULT false;
-- Existing assessments were all run by platform assessors (the only option before
-- this migration). Assessments without any assessor yet count as self-run.
UPDATE public.assessments a SET assurance_type = 'self'
WHERE NOT EXISTS (SELECT 1 FROM public.assessment_assignments x WHERE x.assessment_id = a.id);
ALTER TABLE public.assessments ALTER COLUMN assurance_type SET DEFAULT 'self';

-- 2. Who may be assigned as an assessor --------------------------------------------
-- 'member'   belongs to the organisation with a role that allows assessment updates
--            (other than only the system Assessor role given to Backspace assessors)
-- 'platform' a Backspace AI Trust assessor with no other role in the organisation
-- NULL       not eligible
CREATE OR REPLACE FUNCTION public.bati_assessor_kind(_org uuid, _user uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.organization_members m
      JOIN public.organization_roles r ON r.id = m.role_id AND r.organization_id = m.organization_id
      WHERE m.organization_id = _org AND m.user_id = _user AND r.is_active
        AND NOT (r.slug = 'assessor' AND r.is_system AND public.has_role(_user, 'assessor'))
        AND ('assessment.update' = ANY(r.permissions) OR 'manage_all' = ANY(r.permissions)))
      THEN 'member'
    WHEN public.has_role(_user, 'assessor') THEN 'platform'
    ELSE NULL END;
$$;
REVOKE EXECUTE ON FUNCTION public.bati_assessor_kind(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 3. Creating and managing assessments -------------------------------------------
CREATE OR REPLACE FUNCTION public.manage_bati_assessment(payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  aid uuid;
  vid uuid;
  org uuid;
  lead uuid;
  person uuid;
  kind text;
  kinds text[] := '{}';
  status_value text;
  existing public.assessments;
  caller_super boolean;
  assurance text;
  wants_independent boolean;
  org_name text;
  admin_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to manage assessments'; END IF;
  caller_super := public.has_role(auth.uid(), 'super_admin');
  aid := COALESCE(NULLIF(payload->>'id', '')::uuid, gen_random_uuid());
  org := NULLIF(payload->>'organization_id', '')::uuid;
  lead := NULLIF(payload->>'lead_id', '')::uuid;
  status_value := payload->>'lifecycle_status';
  IF org IS NULL THEN RAISE EXCEPTION 'Choose an organisation'; END IF;

  SELECT * INTO existing FROM public.assessments WHERE id = aid FOR UPDATE;
  IF NOT caller_super THEN
    IF NOT public.is_org_admin(org) THEN
      RAISE EXCEPTION 'Only administrators of this organisation can manage its assessments' USING ERRCODE = '42501';
    END IF;
    IF existing.id IS NOT NULL AND existing.organization_id <> org THEN
      RAISE EXCEPTION 'An assessment cannot be moved to another organisation';
    END IF;
    IF existing.id IS NOT NULL AND existing.assurance_type = 'independent' THEN
      RAISE EXCEPTION 'This assessment is being run by an independent Backspace AI Trust assessor. Contact them to change it.';
    END IF;
  END IF;
  IF existing.id IS NOT NULL AND existing.lifecycle_status = 'Closed' THEN
    RAISE EXCEPTION 'Closed assessments are read only';
  END IF;
  IF status_value IN ('Pending Review', 'Completed') AND (existing.id IS NULL OR existing.progress < 100) THEN
    RAISE EXCEPTION 'Complete all controls before review or completion';
  END IF;
  IF status_value IN ('Scheduled', 'In Progress') AND lead IS NULL THEN
    RAISE EXCEPTION 'Assign an assessment lead before activation';
  END IF;

  -- Every assessor must be eligible; only super administrators may assign Backspace assessors.
  FOR person IN
    SELECT lead WHERE lead IS NOT NULL
    UNION
    SELECT value::uuid FROM jsonb_array_elements_text(COALESCE(payload->'additional_assessors', '[]'::jsonb))
  LOOP
    kind := public.bati_assessor_kind(org, person);
    IF kind = 'platform' AND NOT caller_super THEN kind := NULL; END IF;
    IF kind IS NULL THEN
      RAISE EXCEPTION '%', CASE WHEN caller_super
        THEN 'Assessors must be Backspace AI Trust assessors or members of this organisation whose role allows assessment updates'
        ELSE 'Assessors must be members of this organisation with the Assessor or Administrator role' END;
    END IF;
    kinds := kinds || kind;
  END LOOP;

  assurance := CASE
    WHEN caller_super AND cardinality(kinds) > 0 AND kinds <@ ARRAY['platform'] THEN 'independent'
    WHEN caller_super AND cardinality(kinds) = 0 AND existing.id IS NOT NULL THEN existing.assurance_type
    ELSE 'self' END;
  wants_independent := CASE
    WHEN assurance = 'independent' THEN false
    WHEN caller_super THEN COALESCE(existing.independent_requested, false)
    ELSE COALESCE((payload->>'independent_requested')::boolean, false) END;

  SELECT id INTO vid FROM public.methodology_versions ORDER BY created_at DESC LIMIT 1;
  IF vid IS NULL THEN RAISE EXCEPTION 'No methodology has been imported'; END IF;

  INSERT INTO public.assessments(
    id, organization_id, reference, period, lifecycle_status, status, start_date, end_date,
    reference_date, scope, sector, priority, paused, duplicate_authorized, duplicate_reason,
    methodology_version_id, created_by, updated_by, is_demo, assurance_type, independent_requested)
  VALUES (
    aid, org,
    'BATI-' || extract(year from now())::text || '-' || upper(substr(replace(aid::text, '-', ''), 1, 12)),
    payload->>'period', status_value,
    CASE status_value WHEN 'In Progress' THEN 'In progress' WHEN 'Pending Review' THEN 'Awaiting review'
      WHEN 'Completed' THEN 'Completed' ELSE 'Pending' END,
    (payload->>'start_date')::date, (payload->>'end_date')::date,
    COALESCE(NULLIF(payload->>'reference_date', '')::date, existing.reference_date, current_date),
    payload->>'scope', payload->>'sector', payload->>'priority',
    COALESCE((payload->>'paused')::boolean, false),
    COALESCE((payload->>'duplicate_authorized')::boolean, false),
    COALESCE(payload->>'duplicate_reason', ''),
    vid, auth.uid(), auth.uid(),
    COALESCE((SELECT is_demo FROM public.organizations WHERE id = org), false),
    assurance, wants_independent)
  ON CONFLICT (id) DO UPDATE SET
    organization_id = excluded.organization_id, period = excluded.period,
    lifecycle_status = excluded.lifecycle_status, status = excluded.status,
    start_date = excluded.start_date, end_date = excluded.end_date,
    reference_date = excluded.reference_date, scope = excluded.scope, sector = excluded.sector,
    priority = excluded.priority, paused = excluded.paused,
    duplicate_authorized = excluded.duplicate_authorized, duplicate_reason = excluded.duplicate_reason,
    assurance_type = excluded.assurance_type, independent_requested = excluded.independent_requested,
    updated_by = auth.uid();

  DELETE FROM public.assessment_assignments WHERE assessment_id = aid;
  IF lead IS NOT NULL THEN
    INSERT INTO public.assessment_assignments(assessment_id, assessor_id, is_lead, created_by, updated_by)
    VALUES (aid, lead, true, auth.uid(), auth.uid());
  END IF;
  FOR person IN SELECT value::uuid FROM jsonb_array_elements_text(COALESCE(payload->'additional_assessors', '[]'::jsonb)) LOOP
    IF person IS DISTINCT FROM lead THEN
      INSERT INTO public.assessment_assignments(assessment_id, assessor_id, created_by, updated_by)
      VALUES (aid, person, auth.uid(), auth.uid())
      ON CONFLICT (assessment_id, assessor_id) DO NOTHING;
    END IF;
  END LOOP;

  -- Backspace assessors get the organisation's system Assessor role so they can store
  -- scores, evidence, operational inputs and the assessor sign-off. Members keep theirs.
  INSERT INTO public.organization_members(organization_id, user_id, role_id)
  SELECT org, aa.assessor_id, r.id
  FROM public.assessment_assignments aa
  JOIN public.organization_roles r ON r.organization_id = org AND r.slug = 'assessor' AND r.is_system AND r.is_active
  WHERE aa.assessment_id = aid
  ON CONFLICT (organization_id, user_id) DO NOTHING;

  INSERT INTO public.assessment_history(assessment_id, action, actor_id)
  VALUES (aid, 'Assessor assignments saved', auth.uid());

  -- A newly requested independent assessor: tell the platform administrators.
  IF wants_independent AND NOT COALESCE(existing.independent_requested, false) THEN
    SELECT name INTO org_name FROM public.organizations WHERE id = org;
    FOR admin_id IN SELECT user_id FROM public.user_roles WHERE role = 'super_admin' LOOP
      PERFORM public.bati_notify(admin_id, org, aid, 'assessment_requested',
        format('Independent assessor requested: %s', org_name),
        format('%s requested an independent Backspace AI Trust assessor for its %s assessment. Assign a lead assessor to take it on.',
          org_name, payload->>'period'),
        '/assessments');
    END LOOP;
  END IF;

  RETURN aid;
END
$function$;
REVOKE EXECUTE ON FUNCTION public.manage_bati_assessment(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_bati_assessment(jsonb) TO authenticated, service_role;

-- 4. Scoring: any assigned assessor of an assessment in progress -----------------
CREATE OR REPLACE FUNCTION public.can_evaluate_assessment(_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (SELECT 1 FROM public.assessments a
    WHERE a.id = _id AND a.lifecycle_status = 'In Progress' AND NOT a.paused
      AND (public.has_role(auth.uid(), 'super_admin') OR public.is_assigned(a.id)))
$function$;

-- 5. Deleting: organisation administrators may delete their own self-run assessments.
DO $$
DECLARE def text;
BEGIN
  def := pg_get_functiondef('public.delete_bati_assessment(uuid, text)'::regprocedure);
  def := replace(def,
    $old$IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Platform administrator access required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO target FROM public.assessments WHERE id = _assessment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assessment not found';
  END IF;$old$,
    $new$IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to delete assessments' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO target FROM public.assessments WHERE id = _assessment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assessment not found';
  END IF;
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    IF NOT public.is_org_admin(target.organization_id) THEN
      RAISE EXCEPTION 'Only administrators of this organisation can delete its assessments' USING ERRCODE = '42501';
    END IF;
    IF target.assurance_type = 'independent' THEN
      RAISE EXCEPTION 'Independent assessments can only be deleted by Backspace AI Trust';
    END IF;
  END IF;$new$);
  IF position('Only administrators of this organisation can delete' IN def) = 0 THEN
    RAISE EXCEPTION 'delete_bati_assessment did not match the expected definition';
  END IF;
  EXECUTE def;
END $$;

-- 6. Reports carry the assurance type, frozen at issue time ------------------------
CREATE OR REPLACE FUNCTION public.bati_stamp_report_assurance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $$
DECLARE kind text;
BEGIN
  SELECT assurance_type INTO kind FROM public.assessments WHERE id = NEW.assessment_id;
  NEW.report_data := NEW.report_data || jsonb_build_object('assurance', jsonb_build_object(
    'type', COALESCE(kind, 'self'),
    'label', CASE WHEN kind = 'independent' THEN 'Independent assessment' ELSE 'Self-assessment' END,
    'description', CASE WHEN kind = 'independent'
      THEN 'Scored by an independent Backspace AI Trust assessor.'
      ELSE 'Scored by the organisation''s own assessors, not independently assessed by Backspace AI Trust.' END));
  NEW.report_data_hash := encode(digest(convert_to(NEW.report_data::text, 'UTF8'), 'sha256'), 'hex');
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.bati_stamp_report_assurance() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS stamp_report_assurance ON public.bati_issued_reports;
CREATE TRIGGER stamp_report_assurance BEFORE INSERT ON public.bati_issued_reports
  FOR EACH ROW EXECUTE FUNCTION public.bati_stamp_report_assurance();

CREATE OR REPLACE FUNCTION public.verify_bati_report(_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'verification_code', r.verification_code,
    'report_type', r.report_type,
    'status', CASE WHEN r.status='REVOKED' THEN 'REVOKED'
                   WHEN r.valid_until IS NOT NULL AND r.valid_until < current_date THEN 'EXPIRED'
                   ELSE 'VALID' END,
    'assurance_type', COALESCE(r.report_data->'assurance'->>'type', 'independent'),
    'organization_name', r.report_data->'organization'->>'name',
    'assessment_reference', r.report_data->'assessment'->>'reference',
    'assessment_period', r.report_data->'assessment'->>'period',
    'reference_date', r.report_data->'assessment'->>'reference_date',
    'methodology', r.report_data->'methodology'->>'name',
    'final_score', r.report_data->'result'->'final_score',
    'trust_level', r.report_data->'result'->>'trust_level',
    'confidence_level', r.report_data->'result'->>'confidence_level',
    'issued_at', r.issued_at,
    'valid_until', r.valid_until,
    'revoked_at', r.revoked_at,
    'snapshot_hash', r.snapshot_hash,
    'report_data_hash', r.report_data_hash,
    'signoffs', (SELECT coalesce(jsonb_agg(jsonb_build_object('signer_role',s->>'signer_role','signed_at',s->>'signed_at')
                  ORDER BY (s->>'step_order')::int), '[]'::jsonb)
                 FROM jsonb_array_elements(r.report_data->'signoffs') s))
  FROM public.bati_issued_reports r
  WHERE r.verification_code = upper(btrim(_code))
$$;
REVOKE ALL ON FUNCTION public.verify_bati_report(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_bati_report(text) TO anon, authenticated, service_role;
