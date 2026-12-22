-- 0020_database_performance_and_hardening.sql
--
-- Performance and resilience fixes from the Supabase performance and security
-- advisors, applied after 0019. Access rules are unchanged: every policy keeps
-- the same meaning, and every role keeps the functions it could already call
-- (except anonymous callers, who keep only verify_bati_report).
--
-- a. RLS policies evaluated auth.uid() and has_role(auth.uid(), 'super_admin')
--    once per row. Wrapping them in (SELECT ...) lets Postgres evaluate them
--    once per query, which is the largest cost on large reads.
-- b. Three SELECT policies duplicated another policy on the same table and only
--    added per-row work: audit_logs_platform_admin_read (identical to
--    audit_admin), profiles_platform_admin_read (covered by profile_read) and
--    user_roles_platform_admin_read (covered by own_roles).
-- c. Indexes for the 36 foreign keys that had none (joins, cascades and user
--    deletion otherwise scan whole tables), two ordering indexes used by the
--    workspace loader, and removal of a duplicate remediation index.
-- d. Anonymous callers could execute every SECURITY DEFINER helper and trigger
--    function through /rest/v1/rpc. EXECUTE is revoked from PUBLIC and anon
--    (verify_bati_report stays public); roles that could call a function before
--    keep an explicit grant. Trigger functions are not callable by API users at
--    all; triggers still fire because Postgres checks EXECUTE only when a
--    trigger is created.
-- e. TRUNCATE, TRIGGER and REFERENCES on public tables are revoked from anon and
--    authenticated (row-level security does not apply to TRUNCATE, and the app
--    never needs these privileges), including for tables created later.
-- f. Planner statistics are refreshed.
--
-- Safe to re-run.

-- a. Per-query evaluation of the caller's identity in RLS policies.
ALTER POLICY assignments_admin ON public.assessment_assignments
  USING ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)))
  WITH CHECK ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)));

ALTER POLICY assignments_read ON public.assessment_assignments
  USING (((assessor_id = (SELECT auth.uid())) OR (SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role))));

ALTER POLICY history_admin_insert ON public.assessment_history
  WITH CHECK (((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)) AND (actor_id = ( SELECT auth.uid() AS uid))));

ALTER POLICY assessments_admin ON public.assessments
  USING ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)))
  WITH CHECK ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)));

ALTER POLICY assessments_read ON public.assessments
  USING (((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)) OR is_member(organization_id) OR is_assigned(id)));

ALTER POLICY audit_admin ON public.audit_logs
  USING ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)));

ALTER POLICY evaluation_insert ON public.control_assessments
  WITH CHECK ((can_evaluate_assessment(assessment_id) AND (created_by = (SELECT auth.uid())) AND (updated_by = (SELECT auth.uid()))));

ALTER POLICY evaluation_update ON public.control_assessments
  USING (can_evaluate_assessment(assessment_id))
  WITH CHECK ((can_evaluate_assessment(assessment_id) AND (updated_by = (SELECT auth.uid()))));

ALTER POLICY members_admin ON public.organization_members
  USING ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)))
  WITH CHECK ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)));

ALTER POLICY members_read ON public.organization_members
  USING (((user_id = (SELECT auth.uid())) OR (SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role))));

ALTER POLICY organization_members_org_admin_read ON public.organization_members
  USING (((user_id = (SELECT auth.uid())) OR is_org_admin(organization_id)));

ALTER POLICY organization_roles_admin_insert ON public.organization_roles
  WITH CHECK ((is_org_admin(organization_id) AND (created_by = (SELECT auth.uid()))));

ALTER POLICY org_admin ON public.organizations
  USING ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)))
  WITH CHECK ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)));

ALTER POLICY platform_settings_admin_insert ON public.platform_settings
  WITH CHECK (((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)) AND (updated_by = ( SELECT auth.uid() AS uid))));

ALTER POLICY platform_settings_admin_read ON public.platform_settings
  USING ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)));

ALTER POLICY platform_settings_admin_update ON public.platform_settings
  USING ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)))
  WITH CHECK (((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)) AND (updated_by = ( SELECT auth.uid() AS uid))));

ALTER POLICY profile_read ON public.profiles
  USING (((id = (SELECT auth.uid())) OR (SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role))));

ALTER POLICY profile_update ON public.profiles
  USING ((id = (SELECT auth.uid())))
  WITH CHECK ((id = (SELECT auth.uid())));

ALTER POLICY invites_admin ON public.user_invitations
  USING ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)));

ALTER POLICY user_invitations_org_admin_read ON public.user_invitations
  USING (((invited_by = (SELECT auth.uid())) OR ((organization_id IS NOT NULL) AND is_org_admin(organization_id))));

ALTER POLICY own_roles ON public.user_roles
  USING (((user_id = (SELECT auth.uid())) OR (SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role))));

ALTER POLICY user_roles_platform_admin_delete ON public.user_roles
  USING ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)));

ALTER POLICY user_roles_platform_admin_insert ON public.user_roles
  WITH CHECK ((SELECT has_role((SELECT auth.uid()), 'super_admin'::app_role)));

-- b. Redundant permissive policies.
DROP POLICY IF EXISTS audit_logs_platform_admin_read ON public.audit_logs;
DROP POLICY IF EXISTS profiles_platform_admin_read ON public.profiles;
DROP POLICY IF EXISTS user_roles_platform_admin_read ON public.user_roles;

-- c. Indexes.
CREATE INDEX IF NOT EXISTS assessment_control_register_links_created_by_fk_idx ON public.assessment_control_register_links (created_by);
CREATE INDEX IF NOT EXISTS assessment_history_actor_id_fk_idx ON public.assessment_history (actor_id);
CREATE INDEX IF NOT EXISTS assessment_oas_inputs_set_by_fk_idx ON public.assessment_oas_inputs (set_by);
CREATE INDEX IF NOT EXISTS assessment_release_events_actor_id_fk_idx ON public.assessment_release_events (actor_id);
CREATE INDEX IF NOT EXISTS assessment_assignments_created_by_fk_idx ON public.assessment_assignments (created_by);
CREATE INDEX IF NOT EXISTS assessment_assignments_updated_by_fk_idx ON public.assessment_assignments (updated_by);
CREATE INDEX IF NOT EXISTS assessment_control_register_links_control_id_fk_idx ON public.assessment_control_register_links (control_id);
CREATE INDEX IF NOT EXISTS assessment_release_signoffs_invalidated_by_fk_idx ON public.assessment_release_signoffs (invalidated_by);
CREATE INDEX IF NOT EXISTS assessment_release_signoffs_score_run_id_fk_idx ON public.assessment_release_signoffs (score_run_id);
CREATE INDEX IF NOT EXISTS assessment_release_signoffs_signer_id_fk_idx ON public.assessment_release_signoffs (signer_id);
CREATE INDEX IF NOT EXISTS assessment_release_states_evaluated_by_fk_idx ON public.assessment_release_states (evaluated_by);
CREATE INDEX IF NOT EXISTS assessment_score_runs_computed_by_fk_idx ON public.assessment_score_runs (computed_by);
CREATE INDEX IF NOT EXISTS assessment_score_runs_methodology_version_id_fk_idx ON public.assessment_score_runs (methodology_version_id);
CREATE INDEX IF NOT EXISTS assessment_services_created_by_fk_idx ON public.assessment_services (created_by);
CREATE INDEX IF NOT EXISTS assessment_services_updated_by_fk_idx ON public.assessment_services (updated_by);
CREATE INDEX IF NOT EXISTS assessments_created_by_fk_idx ON public.assessments (created_by);
CREATE INDEX IF NOT EXISTS assessments_latest_score_run_id_fk_idx ON public.assessments (latest_score_run_id);
CREATE INDEX IF NOT EXISTS assessments_methodology_version_id_fk_idx ON public.assessments (methodology_version_id);
CREATE INDEX IF NOT EXISTS assessments_updated_by_fk_idx ON public.assessments (updated_by);
CREATE INDEX IF NOT EXISTS bati_certifications_created_by_fk_idx ON public.bati_certifications (created_by);
CREATE INDEX IF NOT EXISTS bati_certifications_updated_by_fk_idx ON public.bati_certifications (updated_by);
CREATE INDEX IF NOT EXISTS bati_report_snapshots_created_by_fk_idx ON public.bati_report_snapshots (created_by);
CREATE INDEX IF NOT EXISTS bati_report_snapshots_updated_by_fk_idx ON public.bati_report_snapshots (updated_by);
CREATE INDEX IF NOT EXISTS control_assessments_assessment_id_methodology_version_id_fk_idx ON public.control_assessments (assessment_id,methodology_version_id);
CREATE INDEX IF NOT EXISTS control_assessments_control_id_methodology_version_id_fk_idx ON public.control_assessments (control_id,methodology_version_id);
CREATE INDEX IF NOT EXISTS control_assessments_created_by_fk_idx ON public.control_assessments (created_by);
CREATE INDEX IF NOT EXISTS control_assessments_evidence_id_fk_idx ON public.control_assessments (evidence_id);
CREATE INDEX IF NOT EXISTS control_assessments_updated_by_fk_idx ON public.control_assessments (updated_by);
CREATE INDEX IF NOT EXISTS controls_created_by_fk_idx ON public.controls (created_by);
CREATE INDEX IF NOT EXISTS controls_updated_by_fk_idx ON public.controls (updated_by);
CREATE INDEX IF NOT EXISTS methodology_versions_created_by_fk_idx ON public.methodology_versions (created_by);
CREATE INDEX IF NOT EXISTS methodology_versions_updated_by_fk_idx ON public.methodology_versions (updated_by);
CREATE INDEX IF NOT EXISTS organization_roles_created_by_fk_idx ON public.organization_roles (created_by);
CREATE INDEX IF NOT EXISTS platform_settings_updated_by_fk_idx ON public.platform_settings (updated_by);
CREATE INDEX IF NOT EXISTS bati_issued_reports_issued_by_fk_idx ON public.bati_issued_reports (issued_by);
CREATE INDEX IF NOT EXISTS bati_issued_reports_revoked_by_fk_idx ON public.bati_issued_reports (revoked_by);
CREATE INDEX IF NOT EXISTS assessment_history_created_idx ON public.assessment_history (created_at DESC);
CREATE INDEX IF NOT EXISTS assessment_score_runs_computed_idx ON public.assessment_score_runs (computed_at DESC);
DROP INDEX IF EXISTS public.remediation_control_idx; -- identical to remediation_actions_control_idx

-- d. Function execution rights.
DO $$
DECLARE
  f record;
  authenticated_could boolean;
  service_could boolean;
BEGIN
  FOR f IN
    SELECT p.oid, p.oid::regprocedure AS sig, p.proname,
           p.prorettype IN ('trigger'::regtype, 'event_trigger'::regtype) AS is_trigger
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
  LOOP
    authenticated_could := has_function_privilege('authenticated', f.oid, 'EXECUTE');
    service_could := has_function_privilege('service_role', f.oid, 'EXECUTE');
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    IF f.is_trigger THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', f.sig);
    ELSIF authenticated_could THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig);
    END IF;
    IF service_could THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
    END IF;
  END LOOP;
END $$;
-- The public verification page calls this without signing in.
GRANT EXECUTE ON FUNCTION public.verify_bati_report(text) TO anon;
-- Stop the project's default grant of EXECUTE to anon on functions created later.
-- (Postgres still grants new functions to PUBLIC; new SECURITY DEFINER functions
-- must REVOKE EXECUTE ... FROM PUBLIC, anon explicitly.)
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;

-- e. Table privileges the API never needs.
REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLES FROM anon, authenticated;

-- f. Statistics.
ANALYZE;
