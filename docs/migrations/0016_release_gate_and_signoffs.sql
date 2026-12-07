-- BATI Phase 3: ordered sign-offs, release gate and snapshot invalidation.
-- Apply after docs/migrations/0015_operational_inputs_and_linkage.sql.

BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Add granular organisation permissions for the four sign-off responsibilities.
CREATE OR REPLACE FUNCTION public.create_organisation_role(
  _organization_id uuid, _name text, _slug text, _description text, _permissions text[]
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid;
BEGIN
  IF NOT public.is_org_admin(_organization_id) THEN
    RAISE EXCEPTION 'Organisation administrator access required';
  END IF;
  IF _name IS NULL OR length(btrim(_name)) NOT BETWEEN 2 AND 80
     OR _slug IS NULL OR _slug !~ '^[a-z0-9][a-z0-9_-]{1,79}$' THEN
    RAISE EXCEPTION 'Enter a valid role name and slug';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(_permissions,'{}')) p WHERE p NOT IN
    ('assessment.read','assessment.create','assessment.update','assessment.assign',
     'assessment.review','assessment.attest','assessment.board_signoff',
     'evidence.read','evidence.create','evidence.update','evidence.delete',
     'governance.read','governance.create','governance.update','governance.delete',
     'reports.read','users.read','users.invite','users.manage','roles.manage','settings.manage','manage_all')) THEN
    RAISE EXCEPTION 'Role contains an unsupported permission';
  END IF;
  INSERT INTO public.organization_roles(organization_id,name,slug,description,permissions,created_by)
  VALUES(_organization_id,btrim(_name),_slug,btrim(COALESCE(_description,'')),COALESCE(_permissions,'{}'),auth.uid())
  RETURNING id INTO new_id;
  INSERT INTO public.audit_logs(actor_id,organization_id,action)
  VALUES(auth.uid(),_organization_id,'Created organisation role: '||btrim(_name));
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_organisation_role(uuid,text,text,text,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organisation_role(uuid,text,text,text,text[]) TO authenticated;

INSERT INTO public.organization_roles(organization_id,name,slug,description,permissions,is_system)
SELECT o.id, seed.name, seed.slug, seed.description, seed.permissions, true
FROM public.organizations o
CROSS JOIN (VALUES
  ('Independent Reviewer','independent_reviewer','Independently review BATI assessment results',ARRAY['assessment.read','assessment.review']::text[]),
  ('Management Attestor','management_attestor','Provide formal management attestation',ARRAY['assessment.read','assessment.attest']::text[]),
  ('Board / Committee','board_committee','Approve formal board or committee issue',ARRAY['assessment.read','assessment.board_signoff']::text[])
) AS seed(name,slug,description,permissions)
ON CONFLICT (organization_id,slug) DO NOTHING;


-- Also provision the three release-stage roles for organisations created after
-- this migration. The existing organisation-creation function creates Assessor.
CREATE OR REPLACE FUNCTION public.seed_bati_release_roles_for_organisation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.organization_roles(organization_id,name,slug,description,permissions,is_system)
  VALUES
    (NEW.id,'Independent Reviewer','independent_reviewer','Independently review BATI assessment results',ARRAY['assessment.read','assessment.review']::text[],true),
    (NEW.id,'Management Attestor','management_attestor','Provide formal management attestation',ARRAY['assessment.read','assessment.attest']::text[],true),
    (NEW.id,'Board / Committee','board_committee','Approve formal board or committee issue',ARRAY['assessment.read','assessment.board_signoff']::text[],true)
  ON CONFLICT (organization_id,slug) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS seed_bati_release_roles_after_organisation_insert ON public.organizations;
CREATE TRIGGER seed_bati_release_roles_after_organisation_insert
AFTER INSERT ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.seed_bati_release_roles_for_organisation();
REVOKE ALL ON FUNCTION public.seed_bati_release_roles_for_organisation() FROM PUBLIC,anon,authenticated;

CREATE TABLE IF NOT EXISTS public.assessment_release_signoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  step_order smallint NOT NULL CHECK (step_order BETWEEN 1 AND 4),
  signoff_type text NOT NULL CHECK (signoff_type IN
    ('assessor','independent_reviewer','management_attestation','board_committee')),
  signer_id uuid NOT NULL REFERENCES public.profiles(id),
  signer_role text NOT NULL,
  attestation_text text NOT NULL CHECK (length(btrim(attestation_text)) BETWEEN 20 AND 5000),
  signed_at timestamptz NOT NULL DEFAULT now(),
  snapshot_hash text NOT NULL CHECK (snapshot_hash ~ '^[0-9a-f]{64}$'),
  result_snapshot jsonb NOT NULL,
  score_run_id uuid NOT NULL REFERENCES public.assessment_score_runs(id) ON DELETE RESTRICT,
  source_revision bigint NOT NULL CHECK (source_revision >= 0),
  status text NOT NULL DEFAULT 'SIGNED' CHECK (status IN ('SIGNED','INVALIDATED')),
  invalidated_at timestamptz,
  invalidated_by uuid REFERENCES public.profiles(id),
  invalidation_reason text,
  CONSTRAINT assessment_release_signoff_step_type_check CHECK (
    (step_order=1 AND signoff_type='assessor' AND signer_role='Assessor')
    OR (step_order=2 AND signoff_type='independent_reviewer' AND signer_role='Independent Reviewer')
    OR (step_order=3 AND signoff_type='management_attestation' AND signer_role='Management Attestation')
    OR (step_order=4 AND signoff_type='board_committee' AND signer_role='Board/Committee')
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS assessment_release_one_active_signoff_per_step
  ON public.assessment_release_signoffs(assessment_id,step_order)
  WHERE status='SIGNED';
CREATE INDEX IF NOT EXISTS assessment_release_signoffs_assessment_idx
  ON public.assessment_release_signoffs(assessment_id,step_order,signed_at DESC);

CREATE TABLE IF NOT EXISTS public.assessment_release_states (
  assessment_id uuid PRIMARY KEY REFERENCES public.assessments(id) ON DELETE CASCADE,
  release_status text NOT NULL DEFAULT 'NOT READY FOR FORMAL ISSUE'
    CHECK (release_status IN ('READY','NOT READY FOR FORMAL ISSUE')),
  snapshot_hash text,
  evidence_coverage numeric(7,2) NOT NULL DEFAULT 0 CHECK (evidence_coverage BETWEEN 0 AND 100),
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  evaluated_by uuid REFERENCES public.profiles(id)
);

CREATE TABLE IF NOT EXISTS public.assessment_release_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id),
  event_type text NOT NULL CHECK (event_type IN
    ('SIGNOFF_RECORDED','SIGNOFFS_INVALIDATED','RELEASE_READY','RELEASE_BLOCKED')),
  reason text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assessment_release_events_assessment_idx
  ON public.assessment_release_events(assessment_id,created_at DESC);

ALTER TABLE public.assessment_release_signoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_release_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_release_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.assessment_release_signoffs,public.assessment_release_states,public.assessment_release_events TO authenticated;

CREATE POLICY assessment_release_signoffs_read ON public.assessment_release_signoffs
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.read')
        AND (a.lifecycle_status='Completed'
             OR public.has_org_permission(a.organization_id,'assessment.update')
             OR public.has_org_permission(a.organization_id,'assessment.review')
             OR public.has_org_permission(a.organization_id,'assessment.attest')
             OR public.has_org_permission(a.organization_id,'assessment.board_signoff')))
  );
CREATE POLICY assessment_release_states_read ON public.assessment_release_states
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.read'))
  );
CREATE POLICY assessment_release_events_read ON public.assessment_release_events
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.assessments a
      WHERE a.id=assessment_id AND public.has_org_permission(a.organization_id,'assessment.read')
        AND (a.lifecycle_status='Completed'
             OR public.has_org_permission(a.organization_id,'assessment.update')
             OR public.has_org_permission(a.organization_id,'assessment.review')
             OR public.has_org_permission(a.organization_id,'assessment.attest')
             OR public.has_org_permission(a.organization_id,'assessment.board_signoff')))
  );

REVOKE INSERT,UPDATE,DELETE ON public.assessment_release_signoffs FROM authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.assessment_release_states FROM authenticated;
REVOKE INSERT,UPDATE,DELETE ON public.assessment_release_events FROM authenticated;

-- The snapshot is canonical JSONB. Excluding score-run UUID/timestamp allows a
-- same-input recomputation to retain the same signed result hash.
CREATE OR REPLACE FUNCTION public.bati_assessment_result_snapshot(_assessment_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN a.latest_score_run_id IS NULL OR r.id IS NULL
    OR r.source_revision IS DISTINCT FROM a.score_input_revision THEN NULL
  ELSE jsonb_build_object(
    'assessment_id',a.id,
    'reference_date',a.reference_date,
    'sector',a.sector,
    'methodology_version_id',a.methodology_version_id,
    'source_revision',a.score_input_revision,
    'ces',r.ces,'eas',r.eas,'oas',r.oas,'raw_score',r.raw_score,'final_score',r.final_score,
    'gate_cap',r.gate_cap,'gate_reason',r.gate_reason,'gate_controls',r.gate_controls,
    'trust_level',r.trust_level,'confidence',r.confidence,'confidence_level',r.confidence_level,
    'trust_gap',r.trust_gap,'service_scores',r.service_scores,'dimension_scores',r.dimension_scores,
    'completeness',r.completeness,'blockers',r.blockers,'critical_incidents',r.critical_incidents
  ) END
  FROM public.assessments a
  LEFT JOIN public.assessment_score_runs r ON r.id=a.latest_score_run_id AND r.assessment_id=a.id
  WHERE a.id=_assessment_id
$$;
REVOKE ALL ON FUNCTION public.bati_assessment_result_snapshot(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.invalidate_bati_release_signoffs()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  invalidated_count integer;
  reason_text text;
BEGIN
  IF NEW.score_input_revision IS NOT DISTINCT FROM OLD.score_input_revision
     AND NOT (OLD.latest_score_run_id IS NOT NULL AND NEW.latest_score_run_id IS NULL) THEN
    RETURN NEW;
  END IF;
  reason_text := CASE
    WHEN NEW.score_input_revision IS DISTINCT FROM OLD.score_input_revision
      THEN 'Scoring inputs changed from revision '||OLD.score_input_revision||' to '||NEW.score_input_revision
    ELSE 'The current scoring result was cleared; the signed result snapshot is no longer current'
  END;
  UPDATE public.assessment_release_signoffs
    SET status='INVALIDATED',invalidated_at=now(),invalidated_by=auth.uid(),invalidation_reason=reason_text
    WHERE assessment_id=NEW.id AND status='SIGNED';
  GET DIAGNOSTICS invalidated_count = ROW_COUNT;
  UPDATE public.assessment_release_states
    SET release_status='NOT READY FOR FORMAL ISSUE',snapshot_hash=NULL,evaluated_at=now(),evaluated_by=auth.uid()
    WHERE assessment_id=NEW.id;
  IF invalidated_count>0 THEN
    INSERT INTO public.assessment_release_events(assessment_id,actor_id,event_type,reason,details)
    VALUES(NEW.id,auth.uid(),'SIGNOFFS_INVALIDATED',reason_text,
      jsonb_build_object('invalidated_signoffs',invalidated_count,
        'previous_revision',OLD.score_input_revision,'current_revision',NEW.score_input_revision,
        'previous_score_run_id',OLD.latest_score_run_id,'current_score_run_id',NEW.latest_score_run_id));
    INSERT INTO public.audit_logs(actor_id,organization_id,action)
    VALUES(auth.uid(),NEW.organization_id,'Invalidated BATI release sign-offs: '||reason_text);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS assessments_release_invalidation ON public.assessments;
CREATE TRIGGER assessments_release_invalidation
AFTER UPDATE OF score_input_revision,latest_score_run_id ON public.assessments
FOR EACH ROW EXECUTE FUNCTION public.invalidate_bati_release_signoffs();
REVOKE ALL ON FUNCTION public.invalidate_bati_release_signoffs() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.get_bati_assessment_release_gate(_assessment_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public,extensions AS $$
DECLARE
  target_org uuid;
  target_revision bigint;
  target_lifecycle text;
  current_run_id uuid;
  current_run public.assessment_score_runs%ROWTYPE;
  snapshot jsonb;
  snapshot_digest text;
  applicable_count integer := 0;
  evidence_count integer := 0;
  evidence_coverage numeric(7,2) := 0;
  scored_pass boolean := false;
  evidence_pass boolean := false;
  gate_pass boolean := false;
  assessor_pass boolean := false;
  reviewer_pass boolean := false;
  management_pass boolean := false;
  board_pass boolean := false;
  checks jsonb;
  signoffs jsonb;
  release_value text;
  next_step smallint;
  next_type text;
  next_permission text;
  can_sign boolean := false;
  can_view_signoff_details boolean := false;
  assessor_signer uuid;
  previous_release text;
BEGIN
  SELECT organization_id,score_input_revision,lifecycle_status,latest_score_run_id
    INTO target_org,target_revision,target_lifecycle,current_run_id
  FROM public.assessments WHERE id=_assessment_id;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment not found'; END IF;
  IF NOT public.has_org_permission(target_org,'assessment.read') THEN
    RAISE EXCEPTION 'Assessment read permission required';
  END IF;
  can_view_signoff_details := target_lifecycle='Completed' OR
    public.has_org_permission(target_org,'assessment.update')
    OR public.has_org_permission(target_org,'assessment.review')
    OR public.has_org_permission(target_org,'assessment.attest')
    OR public.has_org_permission(target_org,'assessment.board_signoff');
  IF NOT can_view_signoff_details THEN
    RETURN jsonb_build_object(
      'assessment_id',_assessment_id,'release_status','NOT READY FOR FORMAL ISSUE',
      'snapshot_hash',NULL,'evidence_coverage',0,
      'checks',jsonb_build_array(
        jsonb_build_object('key','assessment_scored','label','Assessment scored','status','BLOCK','detail','Release details become available after assessment completion.','fix_target','results'),
        jsonb_build_object('key','evidence_coverage','label','Evidence coverage ≥ 75%','status','BLOCK','detail','Release details become available after assessment completion.','fix_target','evidence'),
        jsonb_build_object('key','no_critical_gate_cap','label','No critical gate cap','status','BLOCK','detail','Release details become available after assessment completion.','fix_target','results'),
        jsonb_build_object('key','assessor_signoff','label','Assessor sign-off','status','BLOCK','detail','Release details become available after assessment completion.','fix_target','release-signoffs'),
        jsonb_build_object('key','independent_reviewer_signoff','label','Independent reviewer sign-off','status','BLOCK','detail','Release details become available after assessment completion.','fix_target','release-signoffs'),
        jsonb_build_object('key','management_attestation','label','Management attestation','status','BLOCK','detail','Release details become available after assessment completion.','fix_target','release-signoffs'),
        jsonb_build_object('key','board_committee_signoff','label','Board/Committee sign-off','status','BLOCK','detail','Release details become available after assessment completion.','fix_target','release-signoffs')
      ),
      'signoffs','[]'::jsonb,'next_signoff_type',NULL,'can_sign_next',false,'lifecycle_status',target_lifecycle
    );
  END IF;

  snapshot := public.bati_assessment_result_snapshot(_assessment_id);
  IF snapshot IS NOT NULL THEN
    snapshot_digest := encode(digest(convert_to(snapshot::text,'UTF8'),'sha256'),'hex');
  END IF;
  SELECT * INTO current_run FROM public.assessment_score_runs
    WHERE id=current_run_id AND assessment_id=_assessment_id;

  SELECT count(*) FILTER (WHERE COALESCE(ca.applicability,c.applicable_status)='Yes'),
         count(*) FILTER (WHERE COALESCE(ca.applicability,c.applicable_status)='Yes'
           AND ((ca.evidence_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.evidence_records er
             WHERE er.id=ca.evidence_id AND er.assessment_id=_assessment_id))
             OR EXISTS (SELECT 1 FROM public.evidence_records er
               WHERE er.assessment_id=_assessment_id AND er.control_id=c.id)))
    INTO applicable_count,evidence_count
  FROM public.controls c
  LEFT JOIN public.control_assessments ca
    ON ca.control_id=c.id AND ca.assessment_id=_assessment_id
  WHERE c.methodology_version_id=(SELECT methodology_version_id FROM public.assessments WHERE id=_assessment_id);
  evidence_coverage := CASE WHEN applicable_count=0 THEN 0
    ELSE round(evidence_count::numeric/applicable_count::numeric*100,2) END;

  scored_pass := snapshot IS NOT NULL;
  evidence_pass := evidence_coverage>=75;
  gate_pass := scored_pass AND current_run.gate_cap>=100;

  SELECT signer_id INTO assessor_signer FROM public.assessment_release_signoffs
    WHERE assessment_id=_assessment_id AND step_order=1 AND status='SIGNED'
      AND snapshot_hash=snapshot_digest ORDER BY signed_at DESC LIMIT 1;
  SELECT
    COALESCE(bool_or(step_order=1 AND status='SIGNED' AND snapshot_hash=snapshot_digest),false),
    COALESCE(bool_or(step_order=2 AND status='SIGNED' AND snapshot_hash=snapshot_digest AND signer_id IS DISTINCT FROM assessor_signer),false),
    COALESCE(bool_or(step_order=3 AND status='SIGNED' AND snapshot_hash=snapshot_digest),false),
    COALESCE(bool_or(step_order=4 AND status='SIGNED' AND snapshot_hash=snapshot_digest),false)
  INTO assessor_pass,reviewer_pass,management_pass,board_pass
  FROM public.assessment_release_signoffs WHERE assessment_id=_assessment_id;
  reviewer_pass := reviewer_pass AND assessor_pass;
  management_pass := management_pass AND reviewer_pass AND assessor_pass;
  board_pass := board_pass AND management_pass AND reviewer_pass AND assessor_pass;

  IF can_view_signoff_details THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id',s.id,'step_order',s.step_order,'signoff_type',s.signoff_type,'signer_id',s.signer_id,
      'signer_name',p.display_name,'signer_role',s.signer_role,'attestation_text',s.attestation_text,
      'signed_at',s.signed_at,'snapshot_hash',s.snapshot_hash,'status',s.status,
      'invalidation_reason',s.invalidation_reason
    ) ORDER BY s.step_order,s.signed_at), '[]'::jsonb)
    INTO signoffs
    FROM public.assessment_release_signoffs s
    LEFT JOIN public.profiles p ON p.id=s.signer_id
    WHERE s.assessment_id=_assessment_id;
  ELSE
    signoffs := '[]'::jsonb;
  END IF;

  checks := jsonb_build_array(
    jsonb_build_object('key','assessment_scored','label','Assessment scored','status',CASE WHEN scored_pass THEN 'PASS' ELSE 'BLOCK' END,'detail',CASE WHEN scored_pass THEN 'A current score snapshot is available.' ELSE 'Score the assessment and ensure the latest result is persisted.' END,'fix_target','results'),
    jsonb_build_object('key','evidence_coverage','label','Evidence coverage ≥ 75%','status',CASE WHEN evidence_pass THEN 'PASS' ELSE 'BLOCK' END,'detail',evidence_coverage::text||'% of applicable controls have linked evidence.','fix_target','evidence'),
    jsonb_build_object('key','no_critical_gate_cap','label','No critical gate cap','status',CASE WHEN gate_pass THEN 'PASS' ELSE 'BLOCK' END,'detail',CASE WHEN gate_pass THEN 'No scoring gate cap is active.' ELSE COALESCE(current_run.gate_reason,'A current score is required before the gate can pass.') END,'fix_target','results'),
    jsonb_build_object('key','assessor_signoff','label','Assessor sign-off','status',CASE WHEN assessor_pass THEN 'PASS' ELSE 'BLOCK' END,'detail','The assessor must sign the current result snapshot.','fix_target','release-signoffs'),
    jsonb_build_object('key','independent_reviewer_signoff','label','Independent reviewer sign-off','status',CASE WHEN reviewer_pass THEN 'PASS' ELSE 'BLOCK' END,'detail','A different person from the assessor must independently review and sign.','fix_target','release-signoffs'),
    jsonb_build_object('key','management_attestation','label','Management attestation','status',CASE WHEN management_pass THEN 'PASS' ELSE 'BLOCK' END,'detail','Management must attest to the current result snapshot.','fix_target','release-signoffs'),
    jsonb_build_object('key','board_committee_signoff','label','Board/Committee sign-off','status',CASE WHEN board_pass THEN 'PASS' ELSE 'BLOCK' END,'detail','The board or committee must approve the current result snapshot.','fix_target','release-signoffs')
  );
  release_value := CASE WHEN scored_pass AND evidence_pass AND gate_pass AND assessor_pass AND reviewer_pass AND management_pass AND board_pass
    THEN 'READY' ELSE 'NOT READY FOR FORMAL ISSUE' END;

  IF release_value='READY' THEN
    INSERT INTO public.assessment_release_events(assessment_id,actor_id,event_type,reason,details)
    SELECT _assessment_id,auth.uid(),'RELEASE_READY','All seven release conditions passed.',
      jsonb_build_object('snapshot_hash',snapshot_digest,'evidence_coverage',evidence_coverage)
    WHERE NOT EXISTS (SELECT 1 FROM public.assessment_release_states s
      WHERE s.assessment_id=_assessment_id AND s.release_status='READY' AND s.snapshot_hash=snapshot_digest);
  ELSE
    INSERT INTO public.assessment_release_events(assessment_id,actor_id,event_type,reason,details)
    SELECT _assessment_id,auth.uid(),'RELEASE_BLOCKED','One or more of the seven release conditions are blocked.',
      jsonb_build_object('snapshot_hash',snapshot_digest,'evidence_coverage',evidence_coverage,
        'blocked_conditions',(SELECT jsonb_agg(x.item->>'key') FROM jsonb_array_elements(checks) AS x(item) WHERE x.item->>'status'='BLOCK'))
    WHERE NOT EXISTS (SELECT 1 FROM public.assessment_release_states s
      WHERE s.assessment_id=_assessment_id AND s.release_status='NOT READY FOR FORMAL ISSUE'
        AND s.snapshot_hash IS NOT DISTINCT FROM snapshot_digest);
  END IF;
  INSERT INTO public.assessment_release_states(assessment_id,release_status,snapshot_hash,evidence_coverage,evaluated_at,evaluated_by)
  VALUES(_assessment_id,release_value,snapshot_digest,evidence_coverage,now(),auth.uid())
  ON CONFLICT(assessment_id) DO UPDATE SET release_status=excluded.release_status,
    snapshot_hash=excluded.snapshot_hash,evidence_coverage=excluded.evidence_coverage,
    evaluated_at=now(),evaluated_by=auth.uid();

  next_step := CASE WHEN NOT assessor_pass THEN 1 WHEN NOT reviewer_pass THEN 2
    WHEN NOT management_pass THEN 3 WHEN NOT board_pass THEN 4 ELSE NULL END;
  next_type := CASE next_step WHEN 1 THEN 'assessor' WHEN 2 THEN 'independent_reviewer'
    WHEN 3 THEN 'management_attestation' WHEN 4 THEN 'board_committee' ELSE NULL END;
  next_permission := CASE next_step WHEN 1 THEN 'assessment.update' WHEN 2 THEN 'assessment.review'
    WHEN 3 THEN 'assessment.attest' WHEN 4 THEN 'assessment.board_signoff' ELSE NULL END;
  IF can_view_signoff_details AND next_permission IS NOT NULL AND snapshot IS NOT NULL
     AND public.has_org_permission(target_org,next_permission) THEN
    can_sign := NOT (next_step=2 AND assessor_signer=auth.uid());
  END IF;

  RETURN jsonb_build_object(
    'assessment_id',_assessment_id,'release_status',release_value,'snapshot_hash',snapshot_digest,
    'evidence_coverage',evidence_coverage,'checks',checks,'signoffs',signoffs,
    'next_signoff_type',next_type,'can_sign_next',can_sign,'lifecycle_status',target_lifecycle
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_bati_assessment_release_gate(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_bati_assessment_release_gate(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.sign_bati_assessment_release(
  _assessment_id uuid,_signoff_type text,_attestation_text text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public,extensions AS $$
DECLARE
  target_org uuid;
  target_revision bigint;
  current_run_id uuid;
  snapshot jsonb;
  snapshot_digest text;
  target_step smallint;
  required_permission text;
  previous_signer uuid;
  new_signoff uuid;
  role_label text;
BEGIN
  SELECT organization_id,score_input_revision,latest_score_run_id
    INTO target_org,target_revision,current_run_id
  FROM public.assessments WHERE id=_assessment_id FOR UPDATE;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment not found'; END IF;
  target_step := CASE _signoff_type WHEN 'assessor' THEN 1 WHEN 'independent_reviewer' THEN 2
    WHEN 'management_attestation' THEN 3 WHEN 'board_committee' THEN 4 ELSE NULL END;
  required_permission := CASE target_step WHEN 1 THEN 'assessment.update' WHEN 2 THEN 'assessment.review'
    WHEN 3 THEN 'assessment.attest' WHEN 4 THEN 'assessment.board_signoff' ELSE NULL END;
  IF target_step IS NULL THEN RAISE EXCEPTION 'Unknown sign-off stage'; END IF;
  IF NOT public.has_org_permission(target_org,'assessment.read')
     OR NOT public.has_org_permission(target_org,required_permission) THEN
    RAISE EXCEPTION 'You do not have the organisation permissions required for this sign-off';
  END IF;
  IF _attestation_text IS NULL OR length(btrim(_attestation_text)) NOT BETWEEN 20 AND 5000 THEN
    RAISE EXCEPTION 'Attestation text must contain at least 20 characters';
  END IF;
  snapshot := public.bati_assessment_result_snapshot(_assessment_id);
  IF snapshot IS NULL THEN RAISE EXCEPTION 'A current scored result is required before sign-off'; END IF;
  snapshot_digest := encode(digest(convert_to(snapshot::text,'UTF8'),'sha256'),'hex');

  IF target_step>1 AND NOT EXISTS (
    SELECT 1 FROM public.assessment_release_signoffs s
    WHERE s.assessment_id=_assessment_id AND s.step_order=target_step-1
      AND s.status='SIGNED' AND s.snapshot_hash=snapshot_digest
  ) THEN
    RAISE EXCEPTION 'Sign-offs must be completed in order; complete the preceding stage first';
  END IF;
  IF target_step=2 THEN
    SELECT signer_id INTO previous_signer FROM public.assessment_release_signoffs
      WHERE assessment_id=_assessment_id AND step_order=1 AND status='SIGNED'
        AND snapshot_hash=snapshot_digest ORDER BY signed_at DESC LIMIT 1;
    IF previous_signer IS NULL OR previous_signer=auth.uid() THEN
      RAISE EXCEPTION 'The independent reviewer must be a different person from the assessor';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.assessment_release_signoffs
      WHERE assessment_id=_assessment_id AND step_order=target_step AND status='SIGNED') THEN
    RAISE EXCEPTION 'This sign-off stage has already been completed for the current result';
  END IF;

  role_label := CASE target_step WHEN 1 THEN 'Assessor' WHEN 2 THEN 'Independent Reviewer'
    WHEN 3 THEN 'Management Attestation' WHEN 4 THEN 'Board/Committee' END;
  INSERT INTO public.assessment_release_signoffs(
    assessment_id,step_order,signoff_type,signer_id,signer_role,attestation_text,
    snapshot_hash,result_snapshot,score_run_id,source_revision
  ) VALUES (
    _assessment_id,target_step,_signoff_type,auth.uid(),role_label,btrim(_attestation_text),
    snapshot_digest,snapshot,current_run_id,target_revision
  ) RETURNING id INTO new_signoff;

  INSERT INTO public.assessment_release_events(assessment_id,actor_id,event_type,reason,details)
  VALUES(_assessment_id,auth.uid(),'SIGNOFF_RECORDED','Recorded '||replace(_signoff_type,'_',' ')||' sign-off.',
    jsonb_build_object('signoff_id',new_signoff,'signoff_type',_signoff_type,
      'snapshot_hash',snapshot_digest,'source_revision',target_revision));
  PERFORM public.get_bati_assessment_release_gate(_assessment_id);
  RETURN new_signoff;
END;
$$;
REVOKE ALL ON FUNCTION public.sign_bati_assessment_release(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sign_bati_assessment_release(uuid,text,text) TO authenticated;

COMMIT;
