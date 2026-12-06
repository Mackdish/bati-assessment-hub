-- Deterministic BATI v1.2 golden regression fixture.
-- Replace the two values below, then run this script in the Supabase SQL Editor.
-- Use a fresh, empty assessment in an organisation where the assessor is an active member.

BEGIN;
DO $$
DECLARE
  v_assessment uuid := 'ASSESSMENT_UUID_HERE';
  v_assessor_email text := 'ASSESSOR_EMAIL_HERE';
  v_assessor uuid;
  v_org uuid;
  v_methodology uuid;
  v_count integer;
BEGIN
  SELECT id INTO v_assessor FROM auth.users WHERE lower(email)=lower(v_assessor_email) LIMIT 1;
  IF v_assessor IS NULL THEN RAISE EXCEPTION 'Assessor email was not found in auth.users'; END IF;

  SELECT organization_id,methodology_version_id
    INTO v_org,v_methodology
  FROM public.assessments WHERE id=v_assessment FOR UPDATE;
  IF v_org IS NULL THEN RAISE EXCEPTION 'Assessment was not found'; END IF;
  IF v_methodology IS DISTINCT FROM 'b46e12b8-fed6-56fd-b19e-95af9fc1428c'::uuid THEN
    RAISE EXCEPTION 'Select an assessment using the BATI v1.2 methodology version';
  END IF;
  IF NOT public.has_org_permission(v_org,'assessment.update',v_assessor) THEN
    RAISE EXCEPTION 'The supplied user must have assessment.update permission in this organisation';
  END IF;
  IF EXISTS (SELECT 1 FROM public.control_assessments WHERE assessment_id=v_assessment)
     OR EXISTS (SELECT 1 FROM public.evidence_records WHERE assessment_id=v_assessment)
     OR EXISTS (SELECT 1 FROM public.assessment_oas_inputs WHERE assessment_id=v_assessment) THEN
    RAISE EXCEPTION 'Use a fresh assessment with no evaluations, evidence or OAS inputs';
  END IF;

  SELECT count(*) INTO v_count FROM public.controls WHERE methodology_version_id=v_methodology;
  IF v_count <> 120 THEN RAISE EXCEPTION 'Expected 120 controls for BATI v1.2; found %',v_count; END IF;

  UPDATE public.assessments
  SET sector='Enterprise',reference_date='2026-11-30',testing_reliability=0.800,
      updated_by=v_assessor
  WHERE id=v_assessment;

  INSERT INTO public.evidence_records(
    organization_id,assessment_id,control_id,reference,title,description,owner,status,
    evidence_score,review_date,created_by,updated_by
  )
  SELECT v_org,v_assessment,c.id,'BATI-GOLDEN-'||c.control_id,
    'Golden evidence — '||c.control_id,
    'Deterministic BATI v1.2 scoring regression fixture.',
    'Golden fixture owner','Accepted',((row_number() OVER (ORDER BY c.position)-1)::integer % 5),
    DATE '2026-11-30',v_assessor,v_assessor
  FROM public.controls c
  WHERE c.methodology_version_id=v_methodology
  ORDER BY c.position;

  INSERT INTO public.control_assessments(
    assessment_id,control_id,methodology_version_id,assessment_version,applicability,
    score,test_result,finding_severity,due_date,evidence_id,control_owner,assessor_notes,
    created_by,updated_by
  )
  SELECT v_assessment,c.id,v_methodology,1,'Yes',
    2+(((row_number() OVER (ORDER BY c.position)-1)::integer) % 3),
    'Pass','None',DATE '2026-12-31',er.id,'Golden fixture owner',
    'Deterministic BATI v1.2 scoring regression fixture.',v_assessor,v_assessor
  FROM public.controls c
  JOIN public.evidence_records er
    ON er.assessment_id=v_assessment
   AND er.organization_id=v_org
   AND er.reference='BATI-GOLDEN-'||c.control_id
  WHERE c.methodology_version_id=v_methodology
  ORDER BY c.position;

  INSERT INTO public.assessment_oas_inputs(assessment_id,component,score,justification,set_by)
  VALUES
    (v_assessment,'monitoring',80,'Monitoring logs and control-room records reviewed.',v_assessor),
    (v_assessment,'incident',70,'Incident response performance reviewed.',v_assessor),
    (v_assessment,'remediation',60,'Open and closed remediation actions reviewed.',v_assessor),
    (v_assessment,'management',90,'Management oversight evidence reviewed.',v_assessor);

  UPDATE public.assessments
  SET lifecycle_status='Completed',updated_by=v_assessor
  WHERE id=v_assessment;

  SELECT count(*) INTO v_count FROM public.control_assessments WHERE assessment_id=v_assessment;
  IF v_count <> 120 THEN RAISE EXCEPTION 'Expected 120 control evaluations; inserted %',v_count; END IF;
  SELECT count(*) INTO v_count FROM public.evidence_records WHERE assessment_id=v_assessment;
  IF v_count <> 120 THEN RAISE EXCEPTION 'Expected 120 evidence records; inserted %',v_count; END IF;
END;
$$;
COMMIT;
