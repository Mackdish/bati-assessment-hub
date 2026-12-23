-- 0021_delete_assessment.sql
--
-- Lets a platform super administrator permanently delete an assessment (for
-- example a test or mistaken assessment). Apply after 0020.
--
-- delete_bati_assessment(assessment, confirmation):
--   * super administrators only;
--   * the confirmation must match the assessment reference;
--   * refused while the assessment has issued reports that are not revoked, so
--     reports in circulation never stop verifying without warning (revoke
--     them first; revoked reports are deleted with the assessment);
--   * deletes the assessment with its control evaluations, evidence records
--     attached to it, score runs, sign-offs, release state and events,
--     operational inputs, register links, assignments and history;
--   * keeps organisation memberships and evidence that is only linked to a
--     control;
--   * writes an audit log entry that survives the deletion.
--
-- Score runs stay immutable: the guard now allows a DELETE only while this
-- function is deleting that run's assessment (a transaction-local marker that
-- API callers cannot set), and still rejects every UPDATE.

CREATE OR REPLACE FUNCTION public.reject_assessment_score_run_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('bati.deleting_assessment', true) = OLD.assessment_id::text THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'BATI score history is immutable';
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_bati_assessment(_assessment_id uuid, _confirmation text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  target public.assessments%ROWTYPE;
  n_evaluations integer;
  n_evidence integer;
  n_runs integer;
  n_reports integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Platform administrator access required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO target FROM public.assessments WHERE id = _assessment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assessment not found';
  END IF;

  IF upper(btrim(coalesce(_confirmation, ''))) <> upper(target.reference) THEN
    RAISE EXCEPTION 'Type the assessment reference % to confirm deletion', target.reference;
  END IF;

  IF EXISTS (SELECT 1 FROM public.bati_issued_reports
             WHERE assessment_id = _assessment_id AND status = 'ISSUED') THEN
    RAISE EXCEPTION 'This assessment has issued reports that are still valid. Revoke them under Reports & Certification before deleting the assessment.';
  END IF;

  PERFORM set_config('bati.deleting_assessment', _assessment_id::text, true);

  DELETE FROM public.bati_issued_reports WHERE assessment_id = _assessment_id;
  GET DIAGNOSTICS n_reports = ROW_COUNT;
  DELETE FROM public.assessment_release_signoffs WHERE assessment_id = _assessment_id;
  DELETE FROM public.assessment_release_states WHERE assessment_id = _assessment_id;
  DELETE FROM public.assessment_release_events WHERE assessment_id = _assessment_id;
  DELETE FROM public.control_assessments WHERE assessment_id = _assessment_id;
  GET DIAGNOSTICS n_evaluations = ROW_COUNT;
  DELETE FROM public.evidence_records WHERE assessment_id = _assessment_id;
  GET DIAGNOSTICS n_evidence = ROW_COUNT;
  UPDATE public.assessments SET latest_score_run_id = NULL WHERE id = _assessment_id;
  DELETE FROM public.assessment_score_runs WHERE assessment_id = _assessment_id;
  GET DIAGNOSTICS n_runs = ROW_COUNT;
  -- Remaining child rows (history, operational inputs, register links,
  -- assignments, recompute queue, and events written by the steps above)
  -- are removed by ON DELETE CASCADE.
  DELETE FROM public.assessments WHERE id = _assessment_id;

  PERFORM set_config('bati.deleting_assessment', '', true);

  INSERT INTO public.audit_logs(actor_id, organization_id, action)
  VALUES (auth.uid(), target.organization_id,
    format('Deleted assessment %s (%s): %s evaluations, %s evidence records, %s score runs, %s revoked reports',
      target.reference, target.period, n_evaluations, n_evidence, n_runs, n_reports));

  RETURN jsonb_build_object(
    'reference', target.reference,
    'evaluations', n_evaluations,
    'evidence_records', n_evidence,
    'score_runs', n_runs,
    'reports', n_reports);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.delete_bati_assessment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_bati_assessment(uuid, text) TO authenticated, service_role;
