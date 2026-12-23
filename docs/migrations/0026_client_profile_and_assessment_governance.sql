-- 0026_client_profile_and_assessment_governance.sql
--
-- Client profile and assessment governance from the BATI v1.2 workbook
-- ("Client Profile & Sign-Off"). Apply after 0025.
--
-- * Organisation profile: legal name, trading name, regulated entity,
--   regulators / licensing bodies and head office. Organisation administrators
--   edit it with update_organisation_profile.
-- * Per assessment: assessment type (Initial, Periodic, Reassessment,
--   Post-Remediation), prior assessment ID and prior BATI score, the assessment
--   team (eight named roles) and the ten-element scope checklist. Saved through
--   manage_bati_assessment with the same permissions as the rest of the form.
-- * Issued reports freeze the profile and these details in report_data
--   ("client_profile" and "governance"), and the report hash covers them.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS legal_name text NOT NULL DEFAULT '' CHECK (length(legal_name) <= 200),
  ADD COLUMN IF NOT EXISTS trading_name text NOT NULL DEFAULT '' CHECK (length(trading_name) <= 200),
  ADD COLUMN IF NOT EXISTS regulated_entity boolean,
  ADD COLUMN IF NOT EXISTS regulators text NOT NULL DEFAULT '' CHECK (length(regulators) <= 500),
  ADD COLUMN IF NOT EXISTS head_office text NOT NULL DEFAULT '' CHECK (length(head_office) <= 300);

ALTER TABLE public.assessments
  ADD COLUMN IF NOT EXISTS assessment_type text NOT NULL DEFAULT 'Initial'
    CHECK (assessment_type IN ('Initial', 'Periodic', 'Reassessment', 'Post-Remediation')),
  ADD COLUMN IF NOT EXISTS prior_assessment_reference text NOT NULL DEFAULT ''
    CHECK (length(prior_assessment_reference) <= 80),
  ADD COLUMN IF NOT EXISTS prior_bati_score numeric(5,2) CHECK (prior_bati_score BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS assessment_team jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(assessment_team) = 'object'),
  ADD COLUMN IF NOT EXISTS scope_checklist jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(scope_checklist) = 'array');

-- Organisation profile ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_organisation_profile(_organization_id uuid, _profile jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_org_admin(_organization_id) THEN
    RAISE EXCEPTION 'Only administrators of this organisation can edit its profile' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_profile) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid profile'; END IF;
  UPDATE public.organizations SET
    legal_name = left(btrim(COALESCE(_profile->>'legal_name', legal_name)), 200),
    trading_name = left(btrim(COALESCE(_profile->>'trading_name', trading_name)), 200),
    regulated_entity = CASE WHEN _profile ? 'regulated_entity'
      THEN (_profile->>'regulated_entity')::boolean ELSE regulated_entity END,
    regulators = left(btrim(COALESCE(_profile->>'regulators', regulators)), 500),
    head_office = left(btrim(COALESCE(_profile->>'head_office', head_office)), 300),
    country = CASE WHEN length(btrim(COALESCE(_profile->>'country', ''))) BETWEEN 1 AND 100
      THEN btrim(_profile->>'country') ELSE country END,
    updated_at = now()
  WHERE id = _organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation not found'; END IF;
  INSERT INTO public.audit_logs(actor_id, organization_id, action)
  VALUES (auth.uid(), _organization_id, 'Updated organisation profile');
END $$;
REVOKE EXECUTE ON FUNCTION public.update_organisation_profile(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_organisation_profile(uuid, jsonb) TO authenticated, service_role;

-- Assessments: governance details saved with the rest of the form -------------------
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
  a_type text;
  prior_ref text;
  prior_score numeric;
  team jsonb;
  scope_items jsonb;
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

  -- Client assessment governance details (workbook "Client Profile & Sign-Off").
  a_type := COALESCE(NULLIF(payload->>'assessment_type', ''), existing.assessment_type, 'Initial');
  IF a_type NOT IN ('Initial', 'Periodic', 'Reassessment', 'Post-Remediation') THEN
    RAISE EXCEPTION 'Assessment type must be Initial, Periodic, Reassessment or Post-Remediation';
  END IF;
  prior_ref := left(btrim(COALESCE(payload->>'prior_assessment_reference', existing.prior_assessment_reference, '')), 80);
  prior_score := CASE WHEN payload ? 'prior_bati_score'
    THEN NULLIF(payload->>'prior_bati_score', '')::numeric ELSE existing.prior_bati_score END;
  IF prior_score IS NOT NULL AND (prior_score < 0 OR prior_score > 100) THEN
    RAISE EXCEPTION 'The prior BATI score must be between 0 and 100';
  END IF;
  team := COALESCE(payload->'assessment_team', existing.assessment_team, '{}'::jsonb);
  IF jsonb_typeof(team) <> 'object' OR EXISTS (
       SELECT 1 FROM jsonb_each(team) t
       WHERE t.key NOT IN ('assessment_lead', 'independent_reviewer', 'management_sponsor', 'model_risk_owner',
                           'ciso', 'dpo', 'compliance_lead', 'board_chair')
          OR jsonb_typeof(t.value) <> 'string' OR length(t.value #>> '{}') > 160) THEN
    RAISE EXCEPTION 'The assessment team contains an unknown role or a name longer than 160 characters';
  END IF;
  scope_items := COALESCE(payload->'scope_checklist', existing.scope_checklist, '[]'::jsonb);
  IF jsonb_typeof(scope_items) <> 'array' OR jsonb_array_length(scope_items) > 20 OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(scope_items) e
       WHERE jsonb_typeof(e) <> 'object'
          OR (e->>'element') NOT IN ('AI Systems / Use Cases', 'AI Models', 'GenAI Applications', 'Agentic AI',
               'Third-Party AI', 'Customer-impacting AI', 'Personal Data Processing', 'Regulatory Obligations',
               'AI Incidents / Events', 'Remediation Programme')
          OR jsonb_typeof(e->'included') NOT IN ('boolean', 'null')
          OR length(COALESCE(e->>'notes', '')) > 500) THEN
    RAISE EXCEPTION 'The scope checklist is not valid';
  END IF;

  SELECT id INTO vid FROM public.methodology_versions ORDER BY created_at DESC LIMIT 1;
  IF vid IS NULL THEN RAISE EXCEPTION 'No methodology has been imported'; END IF;

  INSERT INTO public.assessments(
    id, organization_id, reference, period, lifecycle_status, status, start_date, end_date,
    reference_date, scope, sector, priority, paused, duplicate_authorized, duplicate_reason,
    methodology_version_id, created_by, updated_by, is_demo, assurance_type, independent_requested,
    assessment_type, prior_assessment_reference, prior_bati_score, assessment_team, scope_checklist)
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
    assurance, wants_independent,
    a_type, prior_ref, prior_score, team, scope_items)
  ON CONFLICT (id) DO UPDATE SET
    organization_id = excluded.organization_id, period = excluded.period,
    lifecycle_status = excluded.lifecycle_status, status = excluded.status,
    start_date = excluded.start_date, end_date = excluded.end_date,
    reference_date = excluded.reference_date, scope = excluded.scope, sector = excluded.sector,
    priority = excluded.priority, paused = excluded.paused,
    duplicate_authorized = excluded.duplicate_authorized, duplicate_reason = excluded.duplicate_reason,
    assurance_type = excluded.assurance_type, independent_requested = excluded.independent_requested,
    assessment_type = excluded.assessment_type, prior_assessment_reference = excluded.prior_assessment_reference,
    prior_bati_score = excluded.prior_bati_score, assessment_team = excluded.assessment_team,
    scope_checklist = excluded.scope_checklist,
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

-- Issued reports: freeze the profile and governance details --------------------------
CREATE OR REPLACE FUNCTION public.bati_stamp_report_assurance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $$
DECLARE a public.assessments%ROWTYPE; o public.organizations%ROWTYPE; kind text;
BEGIN
  SELECT * INTO a FROM public.assessments WHERE id = NEW.assessment_id;
  SELECT * INTO o FROM public.organizations WHERE id = NEW.organization_id;
  kind := a.assurance_type;
  NEW.report_data := NEW.report_data || jsonb_build_object(
    'assurance', jsonb_build_object(
      'type', COALESCE(kind, 'self'),
      'label', CASE WHEN kind = 'independent' THEN 'Independent assessment' ELSE 'Self-assessment' END,
      'description', CASE WHEN kind = 'independent'
        THEN 'Scored by an independent Backspace AI Trust assessor.'
        ELSE 'Scored by the organisation''s own assessors, not independently assessed by Backspace AI Trust.' END),
    'client_profile', jsonb_build_object(
      'legal_name', COALESCE(o.legal_name, ''), 'trading_name', COALESCE(o.trading_name, ''),
      'regulated_entity', o.regulated_entity, 'regulators', COALESCE(o.regulators, ''),
      'head_office', COALESCE(o.head_office, ''), 'country', COALESCE(o.country, '')),
    'governance', jsonb_build_object(
      'assessment_type', COALESCE(a.assessment_type, 'Initial'),
      'prior_assessment_reference', COALESCE(a.prior_assessment_reference, ''),
      'prior_bati_score', a.prior_bati_score,
      'assessment_team', COALESCE(a.assessment_team, '{}'::jsonb),
      'scope_checklist', COALESCE(a.scope_checklist, '[]'::jsonb)));
  NEW.report_data_hash := encode(digest(convert_to(NEW.report_data::text, 'UTF8'), 'sha256'), 'hex');
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.bati_stamp_report_assurance() FROM PUBLIC, anon, authenticated;
