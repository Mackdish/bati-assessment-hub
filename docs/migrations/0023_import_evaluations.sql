-- 0023_import_evaluations.sql
--
-- Bulk import of control evaluations from a spreadsheet. Apply after 0022.
--
-- import_bati_evaluations(assessment, rows) saves every row through the same
-- save_bati_evaluation function the controls page uses, in one transaction:
-- either every row is saved or none is. It runs with the caller's rights
-- (SECURITY INVOKER), so only someone who can edit the assessment can import,
-- and each row's expected_revision is checked so an import never silently
-- overwrites a control another assessor changed after the file was checked.
-- The score recalculates through the existing recompute queue.

CREATE OR REPLACE FUNCTION public.import_bati_evaluations(_assessment_id uuid, _rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  r jsonb;
  saved integer := 0;
  label text;
BEGIN
  IF NOT public.can_evaluate_assessment(_assessment_id) THEN
    RAISE EXCEPTION 'This assessment is not editable by your account';
  END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Import rows must be a list';
  END IF;
  IF jsonb_array_length(_rows) = 0 THEN
    RAISE EXCEPTION 'There is nothing to import';
  END IF;
  IF jsonb_array_length(_rows) > 500 THEN
    RAISE EXCEPTION 'An import can contain at most 500 controls';
  END IF;

  FOR r IN SELECT value FROM jsonb_array_elements(_rows) LOOP
    label := coalesce(nullif(r->>'code', ''), 'row ' || (saved + 1));
    BEGIN
      PERFORM public.save_bati_evaluation(
        (r - 'code') || jsonb_build_object('assessment_id', _assessment_id));
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Control %: %', label, SQLERRM;
    END;
    saved := saved + 1;
  END LOOP;

  RETURN jsonb_build_object('saved', saved);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.import_bati_evaluations(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_bati_evaluations(uuid, jsonb) TO authenticated, service_role;
