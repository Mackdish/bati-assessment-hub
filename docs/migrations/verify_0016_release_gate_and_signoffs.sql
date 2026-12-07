-- Read-only Phase 3 verification. Run after 0016_release_gate_and_signoffs.sql.
SELECT
  to_regclass('public.assessment_release_signoffs') IS NOT NULL AS signoff_table_exists,
  to_regclass('public.assessment_release_states') IS NOT NULL AS release_state_table_exists,
  to_regclass('public.assessment_release_events') IS NOT NULL AS release_event_table_exists,
  to_regprocedure('public.bati_assessment_result_snapshot(uuid)') IS NOT NULL AS snapshot_function_exists,
  to_regprocedure('public.get_bati_assessment_release_gate(uuid)') IS NOT NULL AS release_gate_function_exists,
  to_regprocedure('public.sign_bati_assessment_release(uuid,text,text)') IS NOT NULL AS signoff_function_exists;

SELECT slug,permissions
FROM public.organization_roles
WHERE slug IN ('independent_reviewer','management_attestor','board_committee')
ORDER BY organization_id,slug;

SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  has_table_privilege('authenticated',c.oid,'SELECT') AS authenticated_can_select,
  has_table_privilege('authenticated',c.oid,'INSERT') AS authenticated_can_insert,
  has_table_privilege('authenticated',c.oid,'UPDATE') AS authenticated_can_update,
  has_table_privilege('authenticated',c.oid,'DELETE') AS authenticated_can_delete
FROM pg_class c
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public'
  AND c.relname IN ('assessment_release_signoffs','assessment_release_states','assessment_release_events')
ORDER BY c.relname;

SELECT tgname,pg_get_triggerdef(oid) AS trigger_definition
FROM pg_trigger
WHERE NOT tgisinternal
  AND tgrelid='public.assessments'::regclass
  AND tgname='assessments_release_invalidation';

SELECT conname,pg_get_constraintdef(oid) AS constraint_definition
FROM pg_constraint
WHERE conrelid = to_regclass('public.assessment_release_signoffs')
ORDER BY conname;
