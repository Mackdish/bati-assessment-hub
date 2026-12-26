-- 0033_copy_forward_and_risk_class.sql
--
-- Apply after 0032. From the BATI workbook:
-- * Risk class per assessment: the Control Engine lets assessors confirm each control's
--   Risk Class (Critical, High, Standard, Low), which sets its weight (2, 1.5, 1, 0.75).
--   control_assessments.risk_class holds the assessment's choice; NULL means the
--   methodology's class. save_bati_evaluation saves it.
-- * Copy forward: copy_bati_assessment_inputs copies a previous assessment's answers into
--   a new one, flagged needs_confirmation until someone confirms or changes each row.
--   Evidence is not copied: evidence records belong to one assessment.
--   An assessment cannot go to review or completion while copied answers are unconfirmed.
-- * The scope check accepts Yes, No or Partial (as the workbook does).
-- * The spreadsheet import functions are removed (the app no longer imports spreadsheets).

ALTER TABLE public.control_assessments
  ADD COLUMN IF NOT EXISTS risk_class text CHECK (risk_class IN ('Critical', 'High', 'Standard', 'Low')),
  ADD COLUMN IF NOT EXISTS needs_confirmation boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.save_bati_evaluation(payload jsonb)
 RETURNS control_assessments
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE result public.control_assessments; aid uuid; cid uuid; vid uuid; expected integer;
BEGIN
  aid=(payload->>'assessment_id')::uuid; cid=(payload->>'control_id')::uuid;
  expected=(payload->>'expected_revision')::integer;
  IF NOT public.can_evaluate_assessment(aid) THEN
    RAISE EXCEPTION 'This assessment is not editable by your account';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(aid::text||cid::text));
  SELECT methodology_version_id INTO vid FROM public.assessments WHERE id=aid;
  SELECT * INTO result FROM public.control_assessments WHERE assessment_id=aid AND control_id=cid FOR UPDATE;
  IF COALESCE(result.revision,0)<>expected THEN
    RAISE EXCEPTION 'Another assessor updated this control. Reload before saving.';
  END IF;
  INSERT INTO public.control_assessments(assessment_id,control_id,methodology_version_id,applicability,score,
    finding_severity,control_owner,due_date,evidence_id,test_result,assessor_notes,risk_class,
    needs_confirmation,created_by,updated_by)
  VALUES(aid,cid,vid,payload->>'applicability',NULLIF(payload->>'score','')::integer,payload->>'finding_severity',
    payload->>'control_owner',NULLIF(payload->>'due_date','')::date,NULLIF(payload->>'evidence_id','')::uuid,
    payload->>'test_result',payload->>'assessor_notes',NULLIF(payload->>'risk_class',''),
    COALESCE((payload->>'needs_confirmation')::boolean,false),auth.uid(),auth.uid())
  ON CONFLICT(assessment_id,control_id) DO UPDATE SET applicability=excluded.applicability,score=excluded.score,
    finding_severity=excluded.finding_severity,control_owner=excluded.control_owner,due_date=excluded.due_date,
    evidence_id=excluded.evidence_id,test_result=excluded.test_result,assessor_notes=excluded.assessor_notes,
    risk_class=excluded.risk_class,needs_confirmation=excluded.needs_confirmation,updated_by=auth.uid()
  RETURNING * INTO result;
  RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.copy_bati_assessment_inputs(_target uuid, _source uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  t public.assessments;
  s public.assessments;
  copied integer := 0;
  linked integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to copy answers'; END IF;
  SELECT * INTO t FROM public.assessments WHERE id = _target FOR UPDATE;
  SELECT * INTO s FROM public.assessments WHERE id = _source;
  IF t.id IS NULL OR s.id IS NULL OR t.id = s.id THEN RAISE EXCEPTION 'Choose a different previous assessment'; END IF;
  IF t.organization_id <> s.organization_id THEN
    RAISE EXCEPTION 'Answers can only be copied between assessments of the same organisation';
  END IF;
  IF NOT (public.is_org_admin(t.organization_id) OR public.can_evaluate_assessment(t.id)) THEN
    RAISE EXCEPTION 'Only administrators or assessors of this assessment can copy answers' USING ERRCODE = '42501';
  END IF;
  IF t.lifecycle_status IN ('Pending Review', 'Completed', 'Closed') THEN
    RAISE EXCEPTION 'Answers can only be copied into an assessment that is not yet in review';
  END IF;
  IF NOT public.has_org_permission(s.organization_id, 'assessment.read') AND NOT public.is_org_admin(s.organization_id) THEN
    RAISE EXCEPTION 'You cannot read the previous assessment' USING ERRCODE = '42501';
  END IF;

  -- Controls are matched by control ID, so a newer methodology version still receives answers.
  INSERT INTO public.control_assessments(assessment_id, control_id, methodology_version_id, applicability, score,
    finding_severity, control_owner, due_date, evidence_id, test_result, assessor_notes, risk_class,
    needs_confirmation, created_by, updated_by)
  SELECT t.id, tc.id, t.methodology_version_id, sa.applicability,
    CASE WHEN sa.applicability = 'Yes' THEN sa.score END,
    sa.finding_severity, sa.control_owner, NULL, NULL, sa.test_result, sa.assessor_notes, sa.risk_class,
    true, auth.uid(), auth.uid()
  FROM public.control_assessments sa
  JOIN public.controls sc ON sc.id = sa.control_id
  JOIN public.controls tc ON tc.methodology_version_id = t.methodology_version_id AND tc.control_id = sc.control_id
  WHERE sa.assessment_id = s.id AND sa.applicability IN ('Yes', 'No')
  ON CONFLICT (assessment_id, control_id) DO NOTHING;
  GET DIAGNOSTICS copied = ROW_COUNT;

  INSERT INTO public.assessment_control_register_links(assessment_id, control_id, entity_type, entity_id, created_by)
  SELECT t.id, tc.id, l.entity_type, l.entity_id, auth.uid()
  FROM public.assessment_control_register_links l
  JOIN public.controls sc ON sc.id = l.control_id
  JOIN public.controls tc ON tc.methodology_version_id = t.methodology_version_id AND tc.control_id = sc.control_id
  WHERE l.assessment_id = s.id AND l.entity_type IN ('ai_system', 'model', 'incident', 'remediation')
  ON CONFLICT (assessment_id, control_id, entity_type, entity_id) DO NOTHING;
  GET DIAGNOSTICS linked = ROW_COUNT;

  INSERT INTO public.assessment_history(assessment_id, action, actor_id)
  VALUES (t.id, format('Copied %s answers and %s register links from %s (to confirm)', copied, linked, s.reference), auth.uid());
  RETURN jsonb_build_object('copied', copied, 'linked', linked);
END $$;
REVOKE EXECUTE ON FUNCTION public.copy_bati_assessment_inputs(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.copy_bati_assessment_inputs(uuid, uuid) TO authenticated, service_role;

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
  IF status_value IN ('Pending Review', 'Completed') AND EXISTS (
       SELECT 1 FROM public.control_assessments WHERE assessment_id = aid AND needs_confirmation) THEN
    RAISE EXCEPTION 'Confirm the answers copied from the previous assessment before review or completion';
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
          OR NOT (jsonb_typeof(e->'included') IN ('boolean', 'null')
                  OR (e->>'included') IN ('Yes', 'No', 'Partial'))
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

-- Board insights use the assessment's risk class where one was chosen.
CREATE OR REPLACE FUNCTION public.bati_board_insights(_assessment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  a public.assessments%ROWTYPE;
  multipliers jsonb := '{"Banking":{"AI-REG":1.25,"AI-GOV":1.15,"AI-MRM":1.35,"RAI":1.25,"AI-CYB":1.25,"GEN":1.1,"AGT":1.2,"VEND":1.2,"INC":1.15,"CMD":1.1},"PSP":{"AI-REG":1.3,"AI-GOV":1.15,"AI-MRM":1.2,"RAI":1.25,"AI-CYB":1.35,"GEN":1.1,"AGT":1.25,"VEND":1.3,"INC":1.2,"CMD":1.15},"DCP / Digital Lending":{"AI-REG":1.3,"AI-GOV":1.15,"AI-MRM":1.4,"RAI":1.4,"AI-CYB":1.25,"GEN":1.1,"AGT":1.15,"VEND":1.2,"INC":1.25,"CMD":1.15},"MFI":{"AI-REG":1.2,"AI-GOV":1.1,"AI-MRM":1.25,"RAI":1.3,"AI-CYB":1.2,"GEN":1.05,"AGT":1.1,"VEND":1.15,"INC":1.15,"CMD":1.1},"InsurTech":{"AI-REG":1.2,"AI-GOV":1.15,"AI-MRM":1.35,"RAI":1.35,"AI-CYB":1.25,"GEN":1.1,"AGT":1.15,"VEND":1.2,"INC":1.2,"CMD":1.1},"FinTech":{"AI-REG":1.15,"AI-GOV":1.1,"AI-MRM":1.2,"RAI":1.2,"AI-CYB":1.25,"GEN":1.1,"AGT":1.15,"VEND":1.2,"INC":1.15,"CMD":1.1},"Enterprise":{"AI-REG":1,"AI-GOV":1,"AI-MRM":1,"RAI":1,"AI-CYB":1,"GEN":1,"AGT":1,"VEND":1,"INC":1,"CMD":1}}'::jsonb;
  as_of date;
  result jsonb;
BEGIN
  SELECT * INTO a FROM public.assessments WHERE id = _assessment_id;
  IF a.id IS NULL THEN RETURN NULL; END IF;
  as_of := COALESCE(a.reference_date, current_date);

  WITH ctl AS (
    SELECT c.id, c.control_id, c.requirement, COALESCE(ca.risk_class, c.risk_class) AS risk_class, c.critical,
           CASE WHEN ca.risk_class IS NOT NULL
             THEN CASE ca.risk_class WHEN 'Critical' THEN 2 WHEN 'High' THEN 1.5 WHEN 'Low' THEN 0.75 ELSE 1 END
             ELSE COALESCE(NULLIF(c.risk_weight, 0),
               CASE c.risk_class WHEN 'Critical' THEN 2 WHEN 'High' THEN 1.5 WHEN 'Low' THEN 0.75 ELSE 1 END)
           END AS risk_weight,
           COALESCE((multipliers -> a.sector ->> s.code)::numeric, 1) AS multiplier,
           ca.score, ca.finding_severity, ca.due_date, ca.evidence_id,
           COALESCE(ca.applicability, c.applicable_status) = 'Yes' AS applicable
    FROM public.controls c
    LEFT JOIN public.assessment_services s ON s.id = c.service_id
    LEFT JOIN public.control_assessments ca ON ca.control_id = c.id AND ca.assessment_id = a.id
    WHERE c.methodology_version_id = a.methodology_version_id
  ),
  links AS (
    SELECT control_id, entity_type, entity_id FROM public.assessment_control_register_links
    WHERE assessment_id = a.id
  ),
  ai AS (   -- AI systems linked directly, or through a linked model or incident
    SELECT DISTINCT l.control_id, x.ai_id
    FROM links l
    CROSS JOIN LATERAL (
      SELECT l.entity_id AS ai_id WHERE l.entity_type = 'ai_system'
      UNION SELECT m.ai_system_id FROM public.model_registry m
        WHERE l.entity_type = 'model' AND m.id = l.entity_id AND m.ai_system_id IS NOT NULL
      UNION SELECT i.ai_system_id FROM public.incidents i
        WHERE l.entity_type = 'incident' AND i.id = l.entity_id AND i.ai_system_id IS NOT NULL) x
    JOIN public.ai_systems s ON s.id = x.ai_id AND s.organization_id = a.organization_id
  ),
  inc AS (
    SELECT DISTINCT l.control_id, l.entity_id AS incident_id FROM links l
      JOIN public.incidents i ON i.id = l.entity_id AND i.organization_id = a.organization_id
      WHERE l.entity_type = 'incident'
    UNION
    SELECT ai.control_id, i.id FROM ai JOIN public.incidents i ON i.ai_system_id = ai.ai_id
  ),
  rem AS (
    SELECT DISTINCT r.id, x.control_id, r.status FROM public.remediation_actions r
    JOIN (SELECT control_id, entity_id FROM links WHERE entity_type = 'remediation'
          UNION SELECT r2.control_id, r2.id FROM public.remediation_actions r2
            WHERE r2.organization_id = a.organization_id AND r2.control_id IS NOT NULL) x ON x.entity_id = r.id
    WHERE r.organization_id = a.organization_id
  ),
  ev AS (
    SELECT x.control_id, max(e.evidence_score) AS evidence_score
    FROM (SELECT control_id, entity_id FROM links WHERE entity_type = 'evidence'
          UNION SELECT id, evidence_id FROM ctl WHERE evidence_id IS NOT NULL
          UNION SELECT control_id, id FROM public.evidence_records WHERE assessment_id = a.id AND control_id IS NOT NULL) x
    JOIN public.evidence_records e ON e.id = x.entity_id AND e.organization_id = a.organization_id
    GROUP BY x.control_id
  ),
  scored AS (
    SELECT c.*, ev.evidence_score,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('reference', s.reference, 'title', s.title, 'risk_level', s.risk_level)
                 ORDER BY s.reference), '[]'::jsonb)
         FROM ai JOIN public.ai_systems s ON s.id = ai.ai_id WHERE ai.control_id = c.id) AS linked_ai,
      (SELECT COALESCE(max(CASE WHEN s.risk_level IN ('Critical','Tier 4 - Critical') THEN 4
                               WHEN s.risk_level IN ('High','Tier 3 - High') THEN 3
                               WHEN s.risk_level IN ('Moderate','Medium','Tier 2 - Moderate') THEN 2
                               WHEN s.risk_level IN ('Low','Tier 1 - Low') THEN 1 ELSE 0 END), 0)
         FROM ai JOIN public.ai_systems s ON s.id = ai.ai_id WHERE ai.control_id = c.id) AS ai_risk,
      (SELECT count(*) FROM inc WHERE inc.control_id = c.id) AS incidents,
      (SELECT count(*) FROM rem WHERE rem.control_id = c.id
         AND lower(COALESCE(rem.status, '')) NOT IN ('closed', 'resolved', 'completed')) AS open_remediation
    FROM ctl c LEFT JOIN ev ON ev.control_id = c.id
  ),
  ranked AS (
    SELECT s.*, round((
      (4 - s.score) * s.risk_weight * s.multiplier
      + CASE s.finding_severity WHEN 'Critical' THEN 4 WHEN 'High' THEN 2 WHEN 'Medium' THEN 1 ELSE 0 END
      + s.ai_risk * 1.5 + s.incidents)::numeric, 2) AS priority_index
    FROM scored s WHERE s.applicable AND s.score IS NOT NULL
  )
  SELECT jsonb_build_object(
    'as_of', as_of,
    'top_priorities', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'rank', rn, 'control_id', control_id, 'control', requirement, 'risk_class', risk_class,
        'score', score, 'evidence_score', evidence_score, 'linked_ai', linked_ai,
        'open_remediation', open_remediation, 'incidents', incidents, 'priority_index', priority_index) ORDER BY rn)
      FROM (SELECT r.*, row_number() OVER (ORDER BY priority_index DESC, control_id) AS rn
            FROM ranked r WHERE priority_index > 0) t WHERE rn <= 10), '[]'::jsonb),
    'indicators', jsonb_build_object(
      'critical_findings', (SELECT count(*) FROM ctl WHERE applicable AND finding_severity = 'Critical'),
      'critical_gate_flags', (SELECT count(*) FROM ctl WHERE applicable AND critical
                                AND (score = 0 OR EXISTS (SELECT 1 FROM public.control_assessments x
                                  WHERE x.assessment_id = a.id AND x.control_id = ctl.id AND x.test_result IN ('Fail','Failed')))),
      'open_remediation', (SELECT count(*) FROM public.remediation_actions r WHERE r.organization_id = a.organization_id
                             AND lower(COALESCE(r.status, '')) NOT IN ('closed', 'resolved', 'completed')),
      'applicable_controls', (SELECT count(*) FROM ctl WHERE applicable),
      'controls_assessed', (SELECT count(*) FROM ctl WHERE applicable AND score IS NOT NULL),
      'evidence_coverage', (SELECT CASE WHEN count(*) FILTER (WHERE c.applicable) = 0 THEN 0 ELSE round(100.0 *
                              count(*) FILTER (WHERE c.applicable AND ev.evidence_score IS NOT NULL)
                              / count(*) FILTER (WHERE c.applicable), 1) END
                            FROM ctl c LEFT JOIN ev ON ev.control_id = c.id),
      'overdue_critical', (SELECT count(*) FROM ctl WHERE applicable AND critical AND due_date < as_of
                             AND COALESCE(score, 0) < 4)))
  INTO result;
  RETURN result;
END $$;
REVOKE EXECUTE ON FUNCTION public.bati_board_insights(uuid) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.import_bati_evaluations(uuid, jsonb, jsonb);
DROP FUNCTION IF EXISTS public.import_bati_evaluations(uuid, jsonb);
