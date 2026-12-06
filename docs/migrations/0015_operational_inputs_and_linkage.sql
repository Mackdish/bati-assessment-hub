-- BATI Phase 2: operational OAS derivation, incident gate and control-register linkage.
-- Apply after 0014_live_scoring.sql.

BEGIN;

-- Workbook operational fields absent from the initial register forms.
ALTER TABLE public.incidents
  ADD COLUMN IF NOT EXISTS containment_deadline date,
  ADD COLUMN IF NOT EXISTS closed_at date;
ALTER TABLE public.incidents
  ADD CONSTRAINT incidents_critical_containment_deadline_check
  CHECK (risk_level <> 'Critical' OR lower(COALESCE(status,'')) IN ('resolved','closed') OR containment_deadline IS NOT NULL) NOT VALID;

ALTER TABLE public.remediation_actions
  ADD COLUMN IF NOT EXISTS closed_at date,
  ADD COLUMN IF NOT EXISTS closure_evidence text;

ALTER TABLE public.model_registry
  ADD COLUMN IF NOT EXISTS monitoring_status text
    CHECK (monitoring_status IS NULL OR monitoring_status IN
      ('Effective','Partial','Not Monitored','Overdue','Not Applicable'));

-- Explicit per-assessment, per-control links to the five operational registers.
-- entity_type is constrained and the trigger validates organisation ownership.
CREATE TABLE IF NOT EXISTS public.assessment_control_register_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  control_id uuid NOT NULL REFERENCES public.controls(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN
    ('evidence','remediation','ai_system','model','incident')),
  entity_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assessment_id, control_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS assessment_control_links_assessment_idx
  ON public.assessment_control_register_links(assessment_id, control_id, entity_type);
ALTER TABLE public.assessment_control_register_links ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.assessment_control_register_links TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_assessment_control_register_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_org uuid;
  target_methodology uuid;
  entity_table text;
  entity_org uuid;
  entity_assessment uuid;
BEGIN
  SELECT organization_id, methodology_version_id
    INTO target_org, target_methodology
  FROM public.assessments WHERE id=NEW.assessment_id;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment does not exist'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.controls c
    WHERE c.id=NEW.control_id AND c.methodology_version_id=target_methodology
  ) THEN RAISE EXCEPTION 'Control does not belong to the assessment methodology'; END IF;

  entity_table := CASE NEW.entity_type
    WHEN 'evidence' THEN 'evidence_records'
    WHEN 'remediation' THEN 'remediation_actions'
    WHEN 'ai_system' THEN 'ai_systems'
    WHEN 'model' THEN 'model_registry'
    WHEN 'incident' THEN 'incidents'
  END;

  IF NEW.entity_type='evidence' THEN
    SELECT organization_id, assessment_id INTO entity_org, entity_assessment
    FROM public.evidence_records WHERE id=NEW.entity_id;
    IF NOT FOUND OR entity_org IS DISTINCT FROM target_org
       OR entity_assessment IS DISTINCT FROM NEW.assessment_id THEN
      RAISE EXCEPTION 'Evidence must belong to the same organisation and assessment';
    END IF;
  ELSE
    EXECUTE format('SELECT organization_id FROM public.%I WHERE id=$1', entity_table)
      INTO entity_org USING NEW.entity_id;
    IF entity_org IS DISTINCT FROM target_org THEN
      RAISE EXCEPTION 'Linked register record must belong to the same organisation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS assessment_control_register_link_guard ON public.assessment_control_register_links;
CREATE TRIGGER assessment_control_register_link_guard
BEFORE INSERT OR UPDATE ON public.assessment_control_register_links
FOR EACH ROW EXECUTE FUNCTION public.validate_assessment_control_register_link();

CREATE POLICY assessment_control_links_read ON public.assessment_control_register_links
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.read')
        AND (a.lifecycle_status='Completed'
             OR public.has_org_permission(a.organization_id,'assessment.update')))
  );
CREATE POLICY assessment_control_links_insert ON public.assessment_control_register_links
  FOR INSERT TO authenticated WITH CHECK (
    created_by=(select auth.uid()) AND EXISTS (
      SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.update')
    )
  );
CREATE POLICY assessment_control_links_delete ON public.assessment_control_register_links
  FOR DELETE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.update'))
  );

-- Direct remediation-to-control field for the register, in addition to the
-- assessment-scoped link monitor relationship.
ALTER TABLE public.remediation_actions
  ADD COLUMN IF NOT EXISTS control_id uuid REFERENCES public.controls(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS remediation_actions_control_idx
  ON public.remediation_actions(control_id);

-- Preserve both the computed recommendation and the assessor's explicit override.
ALTER TABLE public.assessment_score_runs
  ADD COLUMN IF NOT EXISTS critical_incidents jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.persist_bati_score_run(_assessment_id uuid, _payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_org uuid;
  target_methodology uuid;
  target_revision bigint;
  new_run uuid;
  caller uuid := auth.uid();
BEGIN
  SELECT organization_id, methodology_version_id, score_input_revision
    INTO target_org, target_methodology, target_revision
  FROM public.assessments WHERE id=_assessment_id FOR UPDATE;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment not found'; END IF;
  IF caller IS NULL OR NOT public.has_org_permission(target_org,'assessment.update') THEN
    RAISE EXCEPTION 'Assessment update permission required';
  END IF;
  IF (_payload->>'methodology_version_id')::uuid IS DISTINCT FROM target_methodology THEN
    RAISE EXCEPTION 'Scoring methodology version does not match the assessment';
  END IF;
  IF (_payload->>'source_revision')::bigint IS DISTINCT FROM target_revision THEN
    RAISE EXCEPTION 'Assessment inputs changed during scoring; recompute using the latest inputs';
  END IF;
  INSERT INTO public.assessment_score_runs(
    assessment_id,ces,eas,oas,raw_score,final_score,gate_cap,gate_reason,gate_controls,
    trust_level,confidence,confidence_level,trust_gap,service_scores,dimension_scores,
    completeness,blockers,methodology_version_id,source_revision,computed_by,critical_incidents
  ) VALUES (
    _assessment_id,(_payload->>'ces')::numeric,(_payload->>'eas')::numeric,
    (_payload->>'oas')::numeric,(_payload->>'raw')::numeric,(_payload->>'final')::numeric,
    (_payload->>'gate_cap')::numeric,_payload->>'gate_reason',
    COALESCE(_payload->'gate_controls','[]'::jsonb),_payload->>'trust_level',
    (_payload->>'confidence')::numeric,_payload->>'confidence_level',
    (_payload->>'trust_gap')::numeric,COALESCE(_payload->'service_scores','[]'::jsonb),
    COALESCE(_payload->'dimension_scores','[]'::jsonb),
    COALESCE(_payload->'completeness','{}'::jsonb),COALESCE(_payload->'blockers','[]'::jsonb),
    target_methodology,target_revision,caller,COALESCE(_payload->'critical_incidents','[]'::jsonb)
  ) RETURNING id INTO new_run;
  UPDATE public.assessments SET
    ces=CASE WHEN lifecycle_status='Completed' THEN (_payload->>'ces')::numeric ELSE NULL END,
    eas=CASE WHEN lifecycle_status='Completed' THEN (_payload->>'eas')::numeric ELSE NULL END,
    oas=CASE WHEN lifecycle_status='Completed' THEN (_payload->>'oas')::numeric ELSE NULL END,
    latest_score_run_id=new_run,updated_at=now(),updated_by=caller
  WHERE id=_assessment_id;
  DELETE FROM public.assessment_score_recompute_queue WHERE assessment_id=_assessment_id;
  RETURN new_run;
END;
$$;
REVOKE ALL ON FUNCTION public.persist_bati_score_run(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.persist_bati_score_run(uuid,jsonb) TO authenticated;

ALTER TABLE public.assessment_oas_inputs
  ADD COLUMN IF NOT EXISTS suggested_score numeric(5,2)
    CHECK (suggested_score IS NULL OR suggested_score BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS suggestion_derivation jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_override boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS override_justification text;
ALTER TABLE public.assessment_oas_inputs
  ADD CONSTRAINT assessment_oas_override_justification_check
  CHECK (NOT is_override OR length(btrim(COALESCE(override_justification,''))) BETWEEN 10 AND 5000);

ALTER TABLE public.assessment_oas_inputs
  ADD CONSTRAINT assessment_oas_suggestion_match_check
  CHECK (is_override OR suggested_score IS NULL OR score=suggested_score);
-- All OAS writes must pass through the database RPC, which verifies suggestions
-- against the current operational registers and validates override reasons.
REVOKE INSERT, UPDATE ON public.assessment_oas_inputs FROM authenticated;
REVOKE ALL ON FUNCTION public.save_bati_scoring_inputs(uuid,numeric,jsonb) FROM PUBLIC, anon, authenticated;
-- Register links are created atomically through link_bati_register_record_to_control.
REVOKE INSERT, UPDATE, DELETE ON public.assessment_control_register_links FROM authenticated;

-- Register changes invalidate current score summaries and enqueue a debounced run.
CREATE OR REPLACE FUNCTION public.enqueue_bati_register_recompute()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_org uuid;
  item record;
BEGIN
  target_org := CASE WHEN TG_OP='DELETE' THEN OLD.organization_id ELSE NEW.organization_id END;
  FOR item IN SELECT id FROM public.assessments WHERE organization_id=target_org LOOP
    UPDATE public.assessments
      SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,
          score_input_revision=score_input_revision+1
      WHERE id=item.id;
    INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
      VALUES(item.id,now(),TG_TABLE_NAME||'_changed')
      ON CONFLICT(assessment_id) DO UPDATE
        SET requested_at=excluded.requested_at,reason=excluded.reason;
  END LOOP;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS incidents_bati_recompute ON public.incidents;
CREATE TRIGGER incidents_bati_recompute
AFTER INSERT OR UPDATE OR DELETE ON public.incidents
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_register_recompute();
DROP TRIGGER IF EXISTS remediation_bati_recompute ON public.remediation_actions;
CREATE TRIGGER remediation_bati_recompute
AFTER INSERT OR UPDATE OR DELETE ON public.remediation_actions
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_register_recompute();
DROP TRIGGER IF EXISTS models_bati_recompute ON public.model_registry;
CREATE TRIGGER models_bati_recompute
AFTER INSERT OR UPDATE OR DELETE ON public.model_registry
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_register_recompute();
CREATE OR REPLACE FUNCTION public.enqueue_bati_link_recompute()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_assessment uuid;
BEGIN
  target_assessment := CASE WHEN TG_OP='DELETE' THEN OLD.assessment_id ELSE NEW.assessment_id END;
  UPDATE public.assessments
    SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,
        score_input_revision=score_input_revision+1
    WHERE id=target_assessment;
  INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
    VALUES(target_assessment,now(),'control_register_link_changed')
    ON CONFLICT(assessment_id) DO UPDATE
      SET requested_at=excluded.requested_at,reason=excluded.reason;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS control_register_links_bati_recompute ON public.assessment_control_register_links;
CREATE TRIGGER control_register_links_bati_recompute
AFTER INSERT OR UPDATE OR DELETE ON public.assessment_control_register_links
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_link_recompute();

CREATE OR REPLACE FUNCTION public.link_bati_register_record_to_control(
  _assessment_id uuid, _control_id uuid, _entity_type text, _entity_id uuid
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_org uuid;
  caller uuid := auth.uid();
BEGIN
  SELECT organization_id INTO target_org FROM public.assessments WHERE id=_assessment_id;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment not found'; END IF;
  IF caller IS NULL OR NOT public.has_org_permission(target_org,'assessment.update') THEN
    RAISE EXCEPTION 'Assessment update permission required';
  END IF;
  IF _entity_type='evidence' THEN
    UPDATE public.evidence_records SET control_id=_control_id
      WHERE id=_entity_id AND organization_id=target_org
        AND assessment_id=_assessment_id AND (control_id IS NULL OR control_id=_control_id);
  ELSIF _entity_type='remediation' THEN
    UPDATE public.remediation_actions SET control_id=_control_id
      WHERE id=_entity_id AND organization_id=target_org
        AND (control_id IS NULL OR control_id=_control_id);
  ELSIF _entity_type NOT IN ('ai_system','model','incident') THEN
    RAISE EXCEPTION 'Unsupported register link type';
  END IF;
  INSERT INTO public.assessment_control_register_links(
    assessment_id,control_id,entity_type,entity_id,created_by
  ) VALUES (_assessment_id,_control_id,_entity_type,_entity_id,caller)
  ON CONFLICT (assessment_id,control_id,entity_type,entity_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.link_bati_register_record_to_control(uuid,uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_bati_register_record_to_control(uuid,uuid,text,uuid) TO authenticated;

-- A separate RPC enforces override justification inside the database transaction.
CREATE OR REPLACE FUNCTION public.save_bati_operational_scoring_inputs(
  _assessment_id uuid, _testing_reliability numeric, _components jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_org uuid;
  caller uuid := auth.uid();
  item jsonb;
  component_name text;
  is_override_value boolean;
  entered_score numeric;
  suggested numeric;
  override_reason text;
  general_reason text;
  expected_suggestion numeric;
  eligible_count integer;
  suggestion_points numeric;
BEGIN
  SELECT organization_id INTO target_org
    FROM public.assessments WHERE id=_assessment_id FOR UPDATE;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment not found'; END IF;
  IF caller IS NULL OR NOT public.has_org_permission(target_org,'assessment.update') THEN
    RAISE EXCEPTION 'Assessment update permission required';
  END IF;
  IF _testing_reliability IS NULL OR _testing_reliability < 0 OR _testing_reliability > 1 THEN
    RAISE EXCEPTION 'Testing reliability must be between 0 and 1';
  END IF;
  IF jsonb_typeof(_components) <> 'array' OR jsonb_array_length(_components) <> 4 THEN
    RAISE EXCEPTION 'Provide all four OAS components';
  END IF;
  IF (SELECT count(DISTINCT value->>'component') FROM jsonb_array_elements(_components)) <> 4 THEN
    RAISE EXCEPTION 'Provide each OAS component exactly once';
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(_components) LOOP
    component_name := item->>'component';
    entered_score := NULLIF(item->>'score','')::numeric;
    suggested := NULLIF(item->>'suggested_score','')::numeric;
    is_override_value := COALESCE((item->>'is_override')::boolean,false);
    override_reason := btrim(COALESCE(item->>'override_justification',''));
    general_reason := btrim(COALESCE(item->>'justification',''));
    expected_suggestion := NULL;
    IF component_name='monitoring' THEN
      SELECT count(*), COALESCE(sum(CASE lower(monitoring_status)
        WHEN 'effective' THEN 100 WHEN 'partial' THEN 50 ELSE 0 END),0)
      INTO eligible_count,suggestion_points
      FROM public.model_registry
      WHERE organization_id=target_org AND lower(COALESCE(monitoring_status,''))<>'not applicable';
      IF eligible_count>0 THEN expected_suggestion := round(suggestion_points/eligible_count,2); END IF;
    ELSIF component_name='incident' THEN
      SELECT count(*), COALESCE(sum(CASE
        WHEN lower(COALESCE(status,'')) IN ('closed','resolved')
          AND closed_at IS NOT NULL AND due_date IS NOT NULL AND closed_at<=due_date
        THEN 100 ELSE 0 END),0)
      INTO eligible_count,suggestion_points
      FROM public.incidents WHERE organization_id=target_org;
      IF eligible_count>0 THEN expected_suggestion := round(suggestion_points/eligible_count,2); END IF;
    ELSIF component_name='remediation' THEN
      SELECT count(*), COALESCE(sum(CASE
        WHEN lower(COALESCE(status,''))='completed'
          AND closed_at IS NOT NULL AND due_date IS NOT NULL AND closed_at<=due_date
          AND length(btrim(COALESCE(closure_evidence,'')))>0
        THEN 100 ELSE 0 END),0)
      INTO eligible_count,suggestion_points
      FROM public.remediation_actions WHERE organization_id=target_org;
      IF eligible_count>0 THEN expected_suggestion := round(suggestion_points/eligible_count,2); END IF;
    END IF;
    IF suggested IS DISTINCT FROM expected_suggestion THEN
      RAISE EXCEPTION 'The OAS recommendation is stale or does not match the live registers; refresh and try again';
    END IF;
    IF expected_suggestion IS NULL AND is_override_value THEN
      RAISE EXCEPTION 'There is no live recommendation to override for this component';
    END IF;
    IF expected_suggestion IS NOT NULL
       AND (entered_score <> expected_suggestion) IS DISTINCT FROM is_override_value THEN
      RAISE EXCEPTION 'A changed OAS recommendation must be marked as an override with a justification';
    END IF;
    IF component_name NOT IN ('monitoring','incident','remediation','management')
       OR entered_score IS NULL OR entered_score NOT BETWEEN 0 AND 100
       OR length(general_reason) NOT BETWEEN 10 AND 5000 THEN
      RAISE EXCEPTION 'Each OAS component needs a score from 0 to 100 and a justification';
    END IF;
    IF is_override_value AND length(override_reason) NOT BETWEEN 10 AND 5000 THEN
      RAISE EXCEPTION 'An OAS override requires a justification of at least 10 characters';
    END IF;
    IF NOT is_override_value AND suggested IS NOT NULL AND entered_score <> suggested THEN
      RAISE EXCEPTION 'A changed OAS suggestion must be marked as an override with a justification';
    END IF;
    IF component_name='management' AND suggested IS NOT NULL THEN
      RAISE EXCEPTION 'Management assurance is manually assessed and cannot have a register-derived suggestion';
    END IF;
  END LOOP;

  UPDATE public.assessments SET testing_reliability=_testing_reliability,
    updated_at=now(),updated_by=caller WHERE id=_assessment_id;

  FOR item IN SELECT value FROM jsonb_array_elements(_components) LOOP
    component_name := item->>'component';
    INSERT INTO public.assessment_oas_inputs(
      assessment_id,component,score,justification,set_by,set_at,updated_at,
      suggested_score,suggestion_derivation,is_override,override_justification
    ) VALUES (
      _assessment_id,component_name,(item->>'score')::numeric,
      btrim(item->>'justification'),caller,now(),now(),
      NULLIF(item->>'suggested_score','')::numeric,
      COALESCE(item->'suggestion_derivation','{}'::jsonb),
      COALESCE((item->>'is_override')::boolean,false),
      NULLIF(btrim(COALESCE(item->>'override_justification','')),'')
    )
    ON CONFLICT(assessment_id,component) DO UPDATE SET
      score=excluded.score,justification=excluded.justification,set_by=caller,
      set_at=now(),updated_at=now(),suggested_score=excluded.suggested_score,
      suggestion_derivation=excluded.suggestion_derivation,is_override=excluded.is_override,
      override_justification=excluded.override_justification;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.save_bati_operational_scoring_inputs(uuid,numeric,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_bati_operational_scoring_inputs(uuid,numeric,jsonb) TO authenticated;

COMMIT;
