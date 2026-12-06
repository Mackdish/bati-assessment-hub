-- Read-only verification for 0015_operational_inputs_and_linkage.sql.
SELECT
  to_regclass('public.assessment_control_register_links') IS NOT NULL AS control_link_table_exists,
  to_regprocedure('public.link_bati_register_record_to_control(uuid,uuid,text,uuid)') IS NOT NULL AS atomic_link_rpc_exists,
  to_regprocedure('public.save_bati_operational_scoring_inputs(uuid,numeric,jsonb)') IS NOT NULL AS operational_oas_rpc_exists,
  to_regprocedure('public.persist_bati_score_run(uuid,jsonb)') IS NOT NULL AS score_persistence_rpc_exists;

SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema='public'
  AND (
    (table_name='incidents' AND column_name IN ('containment_deadline','closed_at'))
    OR (table_name='remediation_actions' AND column_name IN ('closed_at','closure_evidence','control_id'))
    OR (table_name='model_registry' AND column_name='monitoring_status')
    OR (table_name='assessment_oas_inputs' AND column_name IN ('suggested_score','suggestion_derivation','is_override','override_justification'))
    OR (table_name='assessment_score_runs' AND column_name='critical_incidents')
  )
ORDER BY table_name,column_name;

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
  AND c.relname IN ('assessment_oas_inputs','assessment_control_register_links')
ORDER BY c.relname;

SELECT conname, convalidated
FROM pg_constraint
WHERE conrelid='public.incidents'::regclass
  AND conname='incidents_critical_containment_deadline_check';
