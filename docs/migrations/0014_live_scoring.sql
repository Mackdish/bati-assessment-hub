-- BATI Phase 1: evidence quality, OAS inputs and immutable scoring history.
-- Apply after docs/migrations/0013_canonical_sectors.sql.

BEGIN;

ALTER TABLE public.assessments
  ADD COLUMN IF NOT EXISTS reference_date date;
UPDATE public.assessments
SET reference_date = COALESCE(reference_date, end_date, start_date, created_at::date, CURRENT_DATE)
WHERE reference_date IS NULL;
ALTER TABLE public.assessments
  ALTER COLUMN reference_date SET DEFAULT CURRENT_DATE,
  ALTER COLUMN reference_date SET NOT NULL,
  ADD COLUMN IF NOT EXISTS testing_reliability numeric(4,3) NOT NULL DEFAULT 0.800
    CHECK (testing_reliability >= 0 AND testing_reliability <= 1),
  ADD COLUMN IF NOT EXISTS score_input_revision bigint NOT NULL DEFAULT 0
    CHECK (score_input_revision >= 0);

ALTER TABLE public.evidence_records
  ADD COLUMN IF NOT EXISTS evidence_score integer
    CHECK (evidence_score BETWEEN 0 AND 4),
  ADD COLUMN IF NOT EXISTS review_date date;

-- Preserve free-text references before converting evidence_id to a real FK.
ALTER TABLE public.control_assessments
  ADD COLUMN IF NOT EXISTS evidence_reference_legacy text;
UPDATE public.control_assessments
SET evidence_reference_legacy = NULLIF(BTRIM(evidence_id::text), '')
WHERE evidence_reference_legacy IS NULL;
ALTER TABLE public.control_assessments
  ALTER COLUMN evidence_id DROP DEFAULT,
  ALTER COLUMN evidence_id DROP NOT NULL;
UPDATE public.control_assessments ca
SET evidence_id = NULL
WHERE ca.evidence_id IS NOT NULL
  AND (
    ca.evidence_id::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
    OR NOT EXISTS (SELECT 1 FROM public.evidence_records er WHERE er.id::text = ca.evidence_id::text)
  );
UPDATE public.control_assessments ca
SET evidence_id = NULL
FROM public.assessments a, public.evidence_records er
WHERE ca.assessment_id=a.id AND er.id::text=ca.evidence_id::text
  AND (er.assessment_id IS DISTINCT FROM ca.assessment_id
       OR er.organization_id IS DISTINCT FROM a.organization_id);
ALTER TABLE public.control_assessments
  ALTER COLUMN evidence_id TYPE uuid USING evidence_id::uuid;
ALTER TABLE public.control_assessments
  ADD CONSTRAINT control_assessments_evidence_id_fkey
  FOREIGN KEY (evidence_id) REFERENCES public.evidence_records(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.validate_control_assessment_evidence_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  assessment_org uuid;
  linked_evidence public.evidence_records%ROWTYPE;
BEGIN
  IF NEW.evidence_id IS NULL THEN RETURN NEW; END IF;
  SELECT a.organization_id INTO assessment_org
  FROM public.assessments a WHERE a.id = NEW.assessment_id;
  IF assessment_org IS NULL THEN
    RAISE EXCEPTION 'Assessment does not exist';
  END IF;
  SELECT * INTO linked_evidence
  FROM public.evidence_records er
  WHERE er.id = NEW.evidence_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Evidence record does not exist'; END IF;
  IF linked_evidence.assessment_id IS DISTINCT FROM NEW.assessment_id
     OR linked_evidence.organization_id IS DISTINCT FROM assessment_org THEN
    RAISE EXCEPTION 'Evidence must belong to the same organisation and assessment';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS control_assessment_evidence_link_guard ON public.control_assessments;
CREATE TRIGGER control_assessment_evidence_link_guard
BEFORE INSERT OR UPDATE OF evidence_id, assessment_id ON public.control_assessments
FOR EACH ROW EXECUTE FUNCTION public.validate_control_assessment_evidence_link();

CREATE OR REPLACE FUNCTION public.prevent_linked_evidence_reassignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (NEW.assessment_id IS DISTINCT FROM OLD.assessment_id
      OR NEW.organization_id IS DISTINCT FROM OLD.organization_id)
     AND EXISTS (
       SELECT 1
       FROM public.control_assessments ca
       JOIN public.assessments a ON a.id=ca.assessment_id
       WHERE ca.evidence_id=OLD.id
         AND (NEW.assessment_id IS DISTINCT FROM ca.assessment_id
              OR NEW.organization_id IS DISTINCT FROM a.organization_id)
     ) THEN
    RAISE EXCEPTION 'A linked evidence record cannot be moved to another organisation or assessment';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS linked_evidence_scope_guard ON public.evidence_records;
CREATE TRIGGER linked_evidence_scope_guard
BEFORE UPDATE OF assessment_id, organization_id ON public.evidence_records
FOR EACH ROW EXECUTE FUNCTION public.prevent_linked_evidence_reassignment();

CREATE OR REPLACE FUNCTION public.prevent_assessment_evidence_scope_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id
     AND EXISTS (
       SELECT 1 FROM public.control_assessments ca
       JOIN public.evidence_records er ON er.id=ca.evidence_id
       WHERE ca.assessment_id=OLD.id AND er.organization_id IS DISTINCT FROM NEW.organization_id
     ) THEN
    RAISE EXCEPTION 'An assessment with linked evidence cannot be moved to another organisation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS assessment_evidence_scope_guard ON public.assessments;
CREATE TRIGGER assessment_evidence_scope_guard
BEFORE UPDATE OF organization_id ON public.assessments
FOR EACH ROW EXECUTE FUNCTION public.prevent_assessment_evidence_scope_change();

CREATE TABLE IF NOT EXISTS public.assessment_oas_inputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  component text NOT NULL CHECK (component IN ('monitoring','incident','remediation','management')),
  score numeric(5,2) NOT NULL CHECK (score BETWEEN 0 AND 100),
  justification text NOT NULL CHECK (length(btrim(justification)) BETWEEN 10 AND 5000),
  set_by uuid NOT NULL REFERENCES public.profiles(id),
  set_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assessment_id, component)
);
CREATE INDEX IF NOT EXISTS assessment_oas_inputs_assessment_idx
  ON public.assessment_oas_inputs(assessment_id, component);
ALTER TABLE public.assessment_oas_inputs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.assessment_oas_inputs TO authenticated;
CREATE POLICY assessment_oas_read ON public.assessment_oas_inputs
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.read')
        AND (a.lifecycle_status='Completed' OR public.has_org_permission(a.organization_id,'assessment.update')))
  );
CREATE POLICY assessment_oas_insert ON public.assessment_oas_inputs
  FOR INSERT TO authenticated WITH CHECK (
    set_by=(select auth.uid()) AND EXISTS (
      SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.update')
    )
  );
CREATE POLICY assessment_oas_update ON public.assessment_oas_inputs
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.update'))
  ) WITH CHECK (
    set_by=(select auth.uid()) AND EXISTS (
      SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.update')
    )
  );

CREATE TABLE IF NOT EXISTS public.assessment_score_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.assessments(id) ON DELETE RESTRICT,
  ces numeric(7,2) NOT NULL CHECK (ces BETWEEN 0 AND 100),
  eas numeric(7,2) NOT NULL CHECK (eas BETWEEN 0 AND 100),
  oas numeric(7,2) NOT NULL CHECK (oas BETWEEN 0 AND 100),
  raw_score numeric(7,2) NOT NULL CHECK (raw_score BETWEEN 0 AND 100),
  final_score numeric(7,2) NOT NULL CHECK (final_score BETWEEN 0 AND 100),
  gate_cap numeric(7,2) NOT NULL CHECK (gate_cap BETWEEN 0 AND 100),
  gate_reason text,
  gate_controls jsonb NOT NULL DEFAULT '[]'::jsonb,
  trust_level text NOT NULL,
  confidence numeric(7,2) NOT NULL CHECK (confidence BETWEEN 0 AND 100),
  confidence_level text NOT NULL,
  trust_gap numeric(7,2) NOT NULL,
  service_scores jsonb NOT NULL,
  dimension_scores jsonb NOT NULL,
  completeness jsonb NOT NULL,
  blockers jsonb NOT NULL DEFAULT '[]'::jsonb,
  methodology_version_id uuid NOT NULL REFERENCES public.methodology_versions(id),
  source_revision bigint NOT NULL CHECK (source_revision >= 0),
  computed_at timestamptz NOT NULL DEFAULT now(),
  computed_by uuid NOT NULL REFERENCES public.profiles(id)
);
CREATE INDEX IF NOT EXISTS assessment_score_runs_latest_idx
  ON public.assessment_score_runs(assessment_id, computed_at DESC);
ALTER TABLE public.assessments
  ADD COLUMN IF NOT EXISTS latest_score_run_id uuid
  REFERENCES public.assessment_score_runs(id) ON DELETE SET NULL;
ALTER TABLE public.assessment_score_runs ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.assessment_score_runs TO authenticated;
CREATE POLICY assessment_score_runs_read ON public.assessment_score_runs
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.read')
        AND (public.has_org_permission(a.organization_id,'assessment.update')
             OR (a.lifecycle_status='Completed' AND a.latest_score_run_id=assessment_score_runs.id)))
  );

CREATE OR REPLACE FUNCTION public.reject_assessment_score_run_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'BATI score history is immutable';
END;
$$;
DROP TRIGGER IF EXISTS assessment_score_runs_immutable ON public.assessment_score_runs;
CREATE TRIGGER assessment_score_runs_immutable
BEFORE UPDATE OR DELETE ON public.assessment_score_runs
FOR EACH ROW EXECUTE FUNCTION public.reject_assessment_score_run_mutation();

CREATE TABLE IF NOT EXISTS public.assessment_score_recompute_queue (
  assessment_id uuid PRIMARY KEY REFERENCES public.assessments(id) ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL DEFAULT 'input_changed'
);

CREATE OR REPLACE FUNCTION public.enqueue_bati_score_recompute()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_assessment uuid;
BEGIN
  IF TG_TABLE_NAME='evidence_records' THEN
    IF TG_OP <> 'DELETE' THEN target_assessment := NEW.assessment_id; END IF;
    IF target_assessment IS NOT NULL AND EXISTS (SELECT 1 FROM public.assessments a WHERE a.id=target_assessment) THEN
      UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,score_input_revision=score_input_revision+1 WHERE id=target_assessment;
      INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
      VALUES(target_assessment,now(),'evidence_changed')
      ON CONFLICT(assessment_id) DO UPDATE SET requested_at=excluded.requested_at,reason=excluded.reason;
    END IF;
    IF TG_OP <> 'INSERT' AND OLD.assessment_id IS NOT NULL AND OLD.assessment_id IS DISTINCT FROM target_assessment
       AND EXISTS (SELECT 1 FROM public.assessments a WHERE a.id=OLD.assessment_id) THEN
      UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,score_input_revision=score_input_revision+1 WHERE id=OLD.assessment_id;
      INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
      VALUES(OLD.assessment_id,now(),'evidence_changed')
      ON CONFLICT(assessment_id) DO UPDATE SET requested_at=excluded.requested_at,reason=excluded.reason;
    END IF;
  ELSE
    target_assessment := CASE WHEN TG_OP='DELETE' THEN OLD.assessment_id ELSE NEW.assessment_id END;
    IF target_assessment IS NOT NULL AND EXISTS (SELECT 1 FROM public.assessments a WHERE a.id=target_assessment) THEN
      UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL WHERE id=target_assessment;
      INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
      VALUES(target_assessment,now(),TG_TABLE_NAME||'_changed')
      ON CONFLICT(assessment_id) DO UPDATE SET requested_at=excluded.requested_at,reason=excluded.reason;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS control_assessments_score_queue ON public.control_assessments;
CREATE TRIGGER control_assessments_score_queue
AFTER INSERT OR UPDATE OR DELETE ON public.control_assessments
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_score_recompute();
DROP TRIGGER IF EXISTS evidence_records_score_queue ON public.evidence_records;
CREATE TRIGGER evidence_records_score_queue
AFTER INSERT OR UPDATE OR DELETE ON public.evidence_records
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_score_recompute();
DROP TRIGGER IF EXISTS assessment_oas_score_queue ON public.assessment_oas_inputs;
CREATE TRIGGER assessment_oas_score_queue
AFTER INSERT OR UPDATE OR DELETE ON public.assessment_oas_inputs
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_score_recompute();

-- The server computes the score from authenticated, RLS-filtered inputs and calls
-- this function to atomically append history and update the assessment summary.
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
    completeness,blockers,methodology_version_id,source_revision,computed_by
  ) VALUES (
    _assessment_id,(_payload->>'ces')::numeric,(_payload->>'eas')::numeric,
    (_payload->>'oas')::numeric,(_payload->>'raw')::numeric,(_payload->>'final')::numeric,
    (_payload->>'gate_cap')::numeric,_payload->>'gate_reason',
    COALESCE(_payload->'gate_controls','[]'::jsonb),_payload->>'trust_level',
    (_payload->>'confidence')::numeric,_payload->>'confidence_level',
    (_payload->>'trust_gap')::numeric,COALESCE(_payload->'service_scores','[]'::jsonb),
    COALESCE(_payload->'dimension_scores','[]'::jsonb),
    COALESCE(_payload->'completeness','{}'::jsonb),COALESCE(_payload->'blockers','[]'::jsonb),
    target_methodology,target_revision,caller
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

CREATE OR REPLACE FUNCTION public.clear_bati_current_score(_assessment_id uuid, _source_revision bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_org uuid; target_revision bigint; caller uuid := auth.uid();
BEGIN
  SELECT organization_id,score_input_revision INTO target_org,target_revision FROM public.assessments WHERE id=_assessment_id FOR UPDATE;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment not found'; END IF;
  IF caller IS NULL OR NOT public.has_org_permission(target_org,'assessment.update') THEN
    RAISE EXCEPTION 'Assessment update permission required';
  END IF;
  IF _source_revision IS DISTINCT FROM target_revision THEN
    RAISE EXCEPTION 'Assessment inputs changed during scoring; retry with the latest inputs';
  END IF;
  UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,
    updated_at=now(),updated_by=caller WHERE id=_assessment_id;
  DELETE FROM public.assessment_score_recompute_queue WHERE assessment_id=_assessment_id;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_bati_current_score(uuid,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_bati_current_score(uuid,bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_bati_scoring_inputs(
  _assessment_id uuid, _testing_reliability numeric, _components jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_org uuid; caller uuid := auth.uid(); item jsonb; component_name text;
BEGIN
  SELECT organization_id INTO target_org FROM public.assessments WHERE id=_assessment_id FOR UPDATE;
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
  IF (SELECT count(DISTINCT value->>'component') FROM jsonb_array_elements(_components)) <> 4
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_components) AS x(value)
       WHERE value->>'component' NOT IN ('monitoring','incident','remediation','management')
         OR COALESCE((value->>'score')::numeric,-1) NOT BETWEEN 0 AND 100
         OR length(btrim(COALESCE(value->>'justification',''))) NOT BETWEEN 10 AND 5000) THEN
    RAISE EXCEPTION 'Each OAS component needs a score from 0 to 100 and a justification';
  END IF;
  UPDATE public.assessments SET testing_reliability=_testing_reliability,
    updated_at=now(),updated_by=caller WHERE id=_assessment_id;
  FOR item IN SELECT value FROM jsonb_array_elements(_components) LOOP
    component_name := item->>'component';
    INSERT INTO public.assessment_oas_inputs(assessment_id,component,score,justification,set_by,set_at,updated_at)
    VALUES(_assessment_id,component_name,(item->>'score')::numeric,btrim(item->>'justification'),caller,now(),now())
    ON CONFLICT(assessment_id,component) DO UPDATE SET
      score=excluded.score,justification=excluded.justification,set_by=caller,set_at=now(),updated_at=now();
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.save_bati_scoring_inputs(uuid,numeric,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_bati_scoring_inputs(uuid,numeric,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.enqueue_bati_assessment_recompute()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.reference_date IS NOT DISTINCT FROM OLD.reference_date
     AND NEW.sector IS NOT DISTINCT FROM OLD.sector
     AND NEW.testing_reliability IS NOT DISTINCT FROM OLD.testing_reliability
     AND NEW.methodology_version_id IS NOT DISTINCT FROM OLD.methodology_version_id
     AND NEW.lifecycle_status IS NOT DISTINCT FROM OLD.lifecycle_status THEN
    RETURN NEW;
  END IF;
  UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,score_input_revision=score_input_revision+1 WHERE id=NEW.id;
  INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
  VALUES(NEW.id,now(),'assessment_scoring_inputs_changed')
  ON CONFLICT(assessment_id) DO UPDATE SET requested_at=excluded.requested_at,reason=excluded.reason;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS assessments_score_queue ON public.assessments;
CREATE TRIGGER assessments_score_queue
AFTER UPDATE OF reference_date,sector,testing_reliability,methodology_version_id,lifecycle_status ON public.assessments
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_assessment_recompute();

CREATE OR REPLACE FUNCTION public.list_due_bati_score_recomputes()
RETURNS TABLE(assessment_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT q.assessment_id
    FROM public.assessment_score_recompute_queue q
    JOIN public.assessments a ON a.id=q.assessment_id
    WHERE q.requested_at <= now() - interval '750 milliseconds'
      AND public.has_org_permission(a.organization_id,'assessment.update')
    ORDER BY q.requested_at
    LIMIT 25
    FOR UPDATE OF q SKIP LOCKED
  ), claimed AS (
    UPDATE public.assessment_score_recompute_queue q
    SET requested_at=now()
    FROM due
    WHERE q.assessment_id=due.assessment_id
    RETURNING q.assessment_id
  )
  SELECT claimed.assessment_id FROM claimed;
END;
$$;
REVOKE ALL ON FUNCTION public.list_due_bati_score_recomputes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_due_bati_score_recomputes() TO authenticated;

COMMIT;

    OR NOT EXISTS (SELECT 1 FROM public.evidence_records er WHERE er.id::text = ca.evidence_id)
  );
UPDATE public.control_assessments ca
SET evidence_id = NULL
FROM public.assessments a, public.evidence_records er
WHERE ca.assessment_id=a.id AND er.id::text=ca.evidence_id
  AND (er.assessment_id IS DISTINCT FROM ca.assessment_id
       OR er.organization_id IS DISTINCT FROM a.organization_id);
ALTER TABLE public.control_assessments
  ALTER COLUMN evidence_id TYPE uuid USING evidence_id::uuid;
ALTER TABLE public.control_assessments
  ADD CONSTRAINT control_assessments_evidence_id_fkey
  FOREIGN KEY (evidence_id) REFERENCES public.evidence_records(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.validate_control_assessment_evidence_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  assessment_org uuid;
  linked_evidence public.evidence_records%ROWTYPE;
BEGIN
  IF NEW.evidence_id IS NULL THEN RETURN NEW; END IF;
  SELECT a.organization_id INTO assessment_org
  FROM public.assessments a WHERE a.id = NEW.assessment_id;
  IF assessment_org IS NULL THEN
    RAISE EXCEPTION 'Assessment does not exist';
  END IF;
  SELECT * INTO linked_evidence
  FROM public.evidence_records er
  WHERE er.id = NEW.evidence_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Evidence record does not exist'; END IF;
  IF linked_evidence.assessment_id IS DISTINCT FROM NEW.assessment_id
     OR linked_evidence.organization_id IS DISTINCT FROM assessment_org THEN
    RAISE EXCEPTION 'Evidence must belong to the same organisation and assessment';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS control_assessment_evidence_link_guard ON public.control_assessments;
CREATE TRIGGER control_assessment_evidence_link_guard
BEFORE INSERT OR UPDATE OF evidence_id, assessment_id ON public.control_assessments
FOR EACH ROW EXECUTE FUNCTION public.validate_control_assessment_evidence_link();

CREATE OR REPLACE FUNCTION public.prevent_linked_evidence_reassignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (NEW.assessment_id IS DISTINCT FROM OLD.assessment_id
      OR NEW.organization_id IS DISTINCT FROM OLD.organization_id)
     AND EXISTS (
       SELECT 1
       FROM public.control_assessments ca
       JOIN public.assessments a ON a.id=ca.assessment_id
       WHERE ca.evidence_id=OLD.id
         AND (NEW.assessment_id IS DISTINCT FROM ca.assessment_id
              OR NEW.organization_id IS DISTINCT FROM a.organization_id)
     ) THEN
    RAISE EXCEPTION 'A linked evidence record cannot be moved to another organisation or assessment';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS linked_evidence_scope_guard ON public.evidence_records;
CREATE TRIGGER linked_evidence_scope_guard
BEFORE UPDATE OF assessment_id, organization_id ON public.evidence_records
FOR EACH ROW EXECUTE FUNCTION public.prevent_linked_evidence_reassignment();

CREATE OR REPLACE FUNCTION public.prevent_assessment_evidence_scope_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id
     AND EXISTS (
       SELECT 1 FROM public.control_assessments ca
       JOIN public.evidence_records er ON er.id=ca.evidence_id
       WHERE ca.assessment_id=OLD.id AND er.organization_id IS DISTINCT FROM NEW.organization_id
     ) THEN
    RAISE EXCEPTION 'An assessment with linked evidence cannot be moved to another organisation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS assessment_evidence_scope_guard ON public.assessments;
CREATE TRIGGER assessment_evidence_scope_guard
BEFORE UPDATE OF organization_id ON public.assessments
FOR EACH ROW EXECUTE FUNCTION public.prevent_assessment_evidence_scope_change();

CREATE TABLE IF NOT EXISTS public.assessment_oas_inputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  component text NOT NULL CHECK (component IN ('monitoring','incident','remediation','management')),
  score numeric(5,2) NOT NULL CHECK (score BETWEEN 0 AND 100),
  justification text NOT NULL CHECK (length(btrim(justification)) BETWEEN 10 AND 5000),
  set_by uuid NOT NULL REFERENCES public.profiles(id),
  set_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assessment_id, component)
);
CREATE INDEX IF NOT EXISTS assessment_oas_inputs_assessment_idx
  ON public.assessment_oas_inputs(assessment_id, component);
ALTER TABLE public.assessment_oas_inputs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.assessment_oas_inputs TO authenticated;
CREATE POLICY assessment_oas_read ON public.assessment_oas_inputs
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.read')
        AND (a.lifecycle_status='Completed' OR public.has_org_permission(a.organization_id,'assessment.update')))
  );
CREATE POLICY assessment_oas_insert ON public.assessment_oas_inputs
  FOR INSERT TO authenticated WITH CHECK (
    set_by=(select auth.uid()) AND EXISTS (
      SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.update')
    )
  );
CREATE POLICY assessment_oas_update ON public.assessment_oas_inputs
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.update'))
  ) WITH CHECK (
    set_by=(select auth.uid()) AND EXISTS (
      SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.update')
    )
  );

CREATE TABLE IF NOT EXISTS public.assessment_score_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.assessments(id) ON DELETE RESTRICT,
  ces numeric(7,2) NOT NULL CHECK (ces BETWEEN 0 AND 100),
  eas numeric(7,2) NOT NULL CHECK (eas BETWEEN 0 AND 100),
  oas numeric(7,2) NOT NULL CHECK (oas BETWEEN 0 AND 100),
  raw_score numeric(7,2) NOT NULL CHECK (raw_score BETWEEN 0 AND 100),
  final_score numeric(7,2) NOT NULL CHECK (final_score BETWEEN 0 AND 100),
  gate_cap numeric(7,2) NOT NULL CHECK (gate_cap BETWEEN 0 AND 100),
  gate_reason text,
  gate_controls jsonb NOT NULL DEFAULT '[]'::jsonb,
  trust_level text NOT NULL,
  confidence numeric(7,2) NOT NULL CHECK (confidence BETWEEN 0 AND 100),
  confidence_level text NOT NULL,
  trust_gap numeric(7,2) NOT NULL,
  service_scores jsonb NOT NULL,
  dimension_scores jsonb NOT NULL,
  completeness jsonb NOT NULL,
  blockers jsonb NOT NULL DEFAULT '[]'::jsonb,
  methodology_version_id uuid NOT NULL REFERENCES public.methodology_versions(id),
  source_revision bigint NOT NULL CHECK (source_revision >= 0),
  computed_at timestamptz NOT NULL DEFAULT now(),
  computed_by uuid NOT NULL REFERENCES public.profiles(id)
);
CREATE INDEX IF NOT EXISTS assessment_score_runs_latest_idx
  ON public.assessment_score_runs(assessment_id, computed_at DESC);
ALTER TABLE public.assessments
  ADD COLUMN IF NOT EXISTS latest_score_run_id uuid
  REFERENCES public.assessment_score_runs(id) ON DELETE SET NULL;
ALTER TABLE public.assessment_score_runs ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.assessment_score_runs TO authenticated;
CREATE POLICY assessment_score_runs_read ON public.assessment_score_runs
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.read')
        AND (public.has_org_permission(a.organization_id,'assessment.update')
             OR (a.lifecycle_status='Completed' AND a.latest_score_run_id=assessment_score_runs.id)))
  );

CREATE OR REPLACE FUNCTION public.reject_assessment_score_run_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'BATI score history is immutable';
END;
$$;
DROP TRIGGER IF EXISTS assessment_score_runs_immutable ON public.assessment_score_runs;
CREATE TRIGGER assessment_score_runs_immutable
BEFORE UPDATE OR DELETE ON public.assessment_score_runs
FOR EACH ROW EXECUTE FUNCTION public.reject_assessment_score_run_mutation();

CREATE TABLE IF NOT EXISTS public.assessment_score_recompute_queue (
  assessment_id uuid PRIMARY KEY REFERENCES public.assessments(id) ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL DEFAULT 'input_changed'
);

CREATE OR REPLACE FUNCTION public.enqueue_bati_score_recompute()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_assessment uuid;
BEGIN
  IF TG_TABLE_NAME='evidence_records' THEN
    IF TG_OP <> 'DELETE' THEN target_assessment := NEW.assessment_id; END IF;
    IF target_assessment IS NOT NULL AND EXISTS (SELECT 1 FROM public.assessments a WHERE a.id=target_assessment) THEN
      UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,score_input_revision=score_input_revision+1 WHERE id=target_assessment;
      INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
      VALUES(target_assessment,now(),'evidence_changed')
      ON CONFLICT(assessment_id) DO UPDATE SET requested_at=excluded.requested_at,reason=excluded.reason;
    END IF;
    IF TG_OP <> 'INSERT' AND OLD.assessment_id IS NOT NULL AND OLD.assessment_id IS DISTINCT FROM target_assessment
       AND EXISTS (SELECT 1 FROM public.assessments a WHERE a.id=OLD.assessment_id) THEN
      UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,score_input_revision=score_input_revision+1 WHERE id=OLD.assessment_id;
      INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
      VALUES(OLD.assessment_id,now(),'evidence_changed')
      ON CONFLICT(assessment_id) DO UPDATE SET requested_at=excluded.requested_at,reason=excluded.reason;
    END IF;
  ELSE
    target_assessment := CASE WHEN TG_OP='DELETE' THEN OLD.assessment_id ELSE NEW.assessment_id END;
    IF target_assessment IS NOT NULL AND EXISTS (SELECT 1 FROM public.assessments a WHERE a.id=target_assessment) THEN
      UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL WHERE id=target_assessment;
      INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
      VALUES(target_assessment,now(),TG_TABLE_NAME||'_changed')
      ON CONFLICT(assessment_id) DO UPDATE SET requested_at=excluded.requested_at,reason=excluded.reason;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS control_assessments_score_queue ON public.control_assessments;
CREATE TRIGGER control_assessments_score_queue
AFTER INSERT OR UPDATE OR DELETE ON public.control_assessments
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_score_recompute();
DROP TRIGGER IF EXISTS evidence_records_score_queue ON public.evidence_records;
CREATE TRIGGER evidence_records_score_queue
AFTER INSERT OR UPDATE OR DELETE ON public.evidence_records
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_score_recompute();
DROP TRIGGER IF EXISTS assessment_oas_score_queue ON public.assessment_oas_inputs;
CREATE TRIGGER assessment_oas_score_queue
AFTER INSERT OR UPDATE OR DELETE ON public.assessment_oas_inputs
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_score_recompute();

-- The server computes the score from authenticated, RLS-filtered inputs and calls
-- this function to atomically append history and update the assessment summary.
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
    completeness,blockers,methodology_version_id,source_revision,computed_by
  ) VALUES (
    _assessment_id,(_payload->>'ces')::numeric,(_payload->>'eas')::numeric,
    (_payload->>'oas')::numeric,(_payload->>'raw')::numeric,(_payload->>'final')::numeric,
    (_payload->>'gate_cap')::numeric,_payload->>'gate_reason',
    COALESCE(_payload->'gate_controls','[]'::jsonb),_payload->>'trust_level',
    (_payload->>'confidence')::numeric,_payload->>'confidence_level',
    (_payload->>'trust_gap')::numeric,COALESCE(_payload->'service_scores','[]'::jsonb),
    COALESCE(_payload->'dimension_scores','[]'::jsonb),
    COALESCE(_payload->'completeness','{}'::jsonb),COALESCE(_payload->'blockers','[]'::jsonb),
    target_methodology,target_revision,caller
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

CREATE OR REPLACE FUNCTION public.clear_bati_current_score(_assessment_id uuid, _source_revision bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_org uuid; target_revision bigint; caller uuid := auth.uid();
BEGIN
  SELECT organization_id,score_input_revision INTO target_org,target_revision FROM public.assessments WHERE id=_assessment_id FOR UPDATE;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment not found'; END IF;
  IF caller IS NULL OR NOT public.has_org_permission(target_org,'assessment.update') THEN
    RAISE EXCEPTION 'Assessment update permission required';
  END IF;
  IF _source_revision IS DISTINCT FROM target_revision THEN
    RAISE EXCEPTION 'Assessment inputs changed during scoring; retry with the latest inputs';
  END IF;
  UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,
    updated_at=now(),updated_by=caller WHERE id=_assessment_id;
  DELETE FROM public.assessment_score_recompute_queue WHERE assessment_id=_assessment_id;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_bati_current_score(uuid,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_bati_current_score(uuid,bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_bati_scoring_inputs(
  _assessment_id uuid, _testing_reliability numeric, _components jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_org uuid; caller uuid := auth.uid(); item jsonb; component_name text;
BEGIN
  SELECT organization_id INTO target_org FROM public.assessments WHERE id=_assessment_id FOR UPDATE;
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
  IF (SELECT count(DISTINCT value->>'component') FROM jsonb_array_elements(_components)) <> 4
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_components) AS x(value)
       WHERE value->>'component' NOT IN ('monitoring','incident','remediation','management')
         OR COALESCE((value->>'score')::numeric,-1) NOT BETWEEN 0 AND 100
         OR length(btrim(COALESCE(value->>'justification',''))) NOT BETWEEN 10 AND 5000) THEN
    RAISE EXCEPTION 'Each OAS component needs a score from 0 to 100 and a justification';
  END IF;
  UPDATE public.assessments SET testing_reliability=_testing_reliability,
    updated_at=now(),updated_by=caller WHERE id=_assessment_id;
  FOR item IN SELECT value FROM jsonb_array_elements(_components) LOOP
    component_name := item->>'component';
    INSERT INTO public.assessment_oas_inputs(assessment_id,component,score,justification,set_by,set_at,updated_at)
    VALUES(_assessment_id,component_name,(item->>'score')::numeric,btrim(item->>'justification'),caller,now(),now())
    ON CONFLICT(assessment_id,component) DO UPDATE SET
      score=excluded.score,justification=excluded.justification,set_by=caller,set_at=now(),updated_at=now();
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.save_bati_scoring_inputs(uuid,numeric,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_bati_scoring_inputs(uuid,numeric,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.enqueue_bati_assessment_recompute()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.reference_date IS NOT DISTINCT FROM OLD.reference_date
     AND NEW.sector IS NOT DISTINCT FROM OLD.sector
     AND NEW.testing_reliability IS NOT DISTINCT FROM OLD.testing_reliability
     AND NEW.methodology_version_id IS NOT DISTINCT FROM OLD.methodology_version_id
     AND NEW.lifecycle_status IS NOT DISTINCT FROM OLD.lifecycle_status THEN
    RETURN NEW;
  END IF;
  UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,score_input_revision=score_input_revision+1 WHERE id=NEW.id;
  INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
  VALUES(NEW.id,now(),'assessment_scoring_inputs_changed')
  ON CONFLICT(assessment_id) DO UPDATE SET requested_at=excluded.requested_at,reason=excluded.reason;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS assessments_score_queue ON public.assessments;
CREATE TRIGGER assessments_score_queue
AFTER UPDATE OF reference_date,sector,testing_reliability,methodology_version_id,lifecycle_status ON public.assessments
FOR EACH ROW EXECUTE FUNCTION public.enqueue_bati_assessment_recompute();

CREATE OR REPLACE FUNCTION public.list_due_bati_score_recomputes()
RETURNS TABLE(assessment_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT q.assessment_id
    FROM public.assessment_score_recompute_queue q
    JOIN public.assessments a ON a.id=q.assessment_id
    WHERE q.requested_at <= now() - interval '750 milliseconds'
      AND public.has_org_permission(a.organization_id,'assessment.update')
    ORDER BY q.requested_at
    LIMIT 25
    FOR UPDATE OF q SKIP LOCKED
  ), claimed AS (
    UPDATE public.assessment_score_recompute_queue q
    SET requested_at=now()
    FROM due
    WHERE q.assessment_id=due.assessment_id
    RETURNING q.assessment_id
  )
  SELECT claimed.assessment_id FROM claimed;
END;
$$;
REVOKE ALL ON FUNCTION public.list_due_bati_score_recomputes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_due_bati_score_recomputes() TO authenticated;

COMMIT;
