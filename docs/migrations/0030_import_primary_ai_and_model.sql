-- 0030_import_primary_ai_and_model.sql
--
-- Spreadsheet import: the workbook's "Primary AI ID" and "Primary Model ID" columns.
-- Apply after 0029. A three-argument import_bati_evaluations saves the evaluation rows
-- (through the existing two-argument function) and links each control to the named AI
-- system and model in the same transaction, so an import is still all or nothing.
-- Links are only added; existing links are never removed.

CREATE OR REPLACE FUNCTION public.import_bati_evaluations(_assessment_id uuid, _rows jsonb, _links jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  l jsonb;
  org uuid;
  saved integer := 0;
  linked integer := 0;
  kind text;
  entity uuid;
  control uuid;
BEGIN
  IF NOT public.can_evaluate_assessment(_assessment_id) THEN
    RAISE EXCEPTION 'This assessment is not editable by your account';
  END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_typeof(_links) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Import rows and links must be lists';
  END IF;
  IF jsonb_array_length(_rows) = 0 AND jsonb_array_length(_links) = 0 THEN
    RAISE EXCEPTION 'There is nothing to import';
  END IF;
  IF jsonb_array_length(_links) > 1000 THEN
    RAISE EXCEPTION 'An import can contain at most 1000 links';
  END IF;
  SELECT organization_id INTO org FROM public.assessments WHERE id = _assessment_id;

  IF jsonb_array_length(_rows) > 0 THEN
    saved := (public.import_bati_evaluations(_assessment_id, _rows) ->> 'saved')::integer;
  END IF;

  FOR l IN SELECT value FROM jsonb_array_elements(_links) LOOP
    kind := l->>'entity_type';
    entity := NULLIF(l->>'entity_id', '')::uuid;
    control := NULLIF(l->>'control_id', '')::uuid;
    IF kind NOT IN ('ai_system', 'model') OR entity IS NULL OR control IS NULL THEN
      RAISE EXCEPTION 'Control %: invalid AI system or model link', COALESCE(l->>'code', '?');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.controls c JOIN public.assessments a ON a.id = _assessment_id
                   WHERE c.id = control AND c.methodology_version_id = a.methodology_version_id) THEN
      RAISE EXCEPTION 'Control %: not a control of this assessment', COALESCE(l->>'code', '?');
    END IF;
    IF kind = 'ai_system' AND NOT EXISTS (SELECT 1 FROM public.ai_systems WHERE id = entity AND organization_id = org)
       OR kind = 'model' AND NOT EXISTS (SELECT 1 FROM public.model_registry WHERE id = entity AND organization_id = org) THEN
      RAISE EXCEPTION 'Control %: the % is not in this organisation''s register', COALESCE(l->>'code', '?'),
        CASE kind WHEN 'model' THEN 'model' ELSE 'AI system' END;
    END IF;
    PERFORM public.link_bati_register_record_to_control(_assessment_id, control, kind, entity);
    linked := linked + 1;
  END LOOP;

  RETURN jsonb_build_object('saved', saved, 'linked', linked);
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.import_bati_evaluations(uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_bati_evaluations(uuid, jsonb, jsonb) TO authenticated, service_role;
