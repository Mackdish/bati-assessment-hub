-- 0035: Score results only from the scoring engine; security and activity log.
--
-- 1. Score lock. persist_bati_score_run and clear_bati_current_score used to accept a score
--    payload from any signed-in user with assessment.update, so a scripted call could save a
--    BATI score the engine never calculated. Now only the server (service role) may call them,
--    after it has checked the user's permission; the user is passed in as the actor and checked
--    again here. Direct table writes to score runs stay closed (no insert/update policy) and the
--    table-level write grants are revoked as well. latest_score_run_id must point at a run of
--    the same assessment.
-- 2. Security log. audit_logs gains category ('security' or 'activity'), details, ip_address and
--    user_agent. New security events: sign-ins (with IP and browser), account created, password
--    changed, sign-in email changed, account deleted. Existing security-relevant entries (roles,
--    members, invitations, deletions, report revocations, platform settings) are classified as
--    security. Organisation administrators can read their organisation's entries and their
--    members' sign-ins; super administrators read everything. Nobody can edit or delete
--    entries through the API. Sign-ins older than a year are purged monthly.

-- 1. Score lock ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.persist_bati_score_run(_assessment_id uuid, _payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  target_org uuid;
  target_methodology uuid;
  target_revision bigint;
  new_run uuid;
  caller uuid;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Scores are saved by the BATI scoring engine only';
  END IF;
  caller := nullif(_payload->>'actor_id', '')::uuid;
  SELECT organization_id, methodology_version_id, score_input_revision
    INTO target_org, target_methodology, target_revision
  FROM public.assessments WHERE id=_assessment_id FOR UPDATE;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment not found'; END IF;
  IF caller IS NULL OR NOT public.has_org_permission(target_org,'assessment.update',caller) THEN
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
$function$;

DROP FUNCTION IF EXISTS public.clear_bati_current_score(uuid, bigint);
CREATE OR REPLACE FUNCTION public.clear_bati_current_score(_assessment_id uuid, _source_revision bigint, _actor uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE target_org uuid; target_revision bigint;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Scores are saved by the BATI scoring engine only';
  END IF;
  SELECT organization_id,score_input_revision INTO target_org,target_revision FROM public.assessments WHERE id=_assessment_id FOR UPDATE;
  IF target_org IS NULL THEN RAISE EXCEPTION 'Assessment not found'; END IF;
  IF _actor IS NULL OR NOT public.has_org_permission(target_org,'assessment.update',_actor) THEN
    RAISE EXCEPTION 'Assessment update permission required';
  END IF;
  IF _source_revision IS DISTINCT FROM target_revision THEN
    RAISE EXCEPTION 'Assessment inputs changed during scoring; retry with the latest inputs';
  END IF;
  UPDATE public.assessments SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,
    updated_at=now(),updated_by=_actor WHERE id=_assessment_id;
  DELETE FROM public.assessment_score_recompute_queue WHERE assessment_id=_assessment_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.persist_bati_score_run(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.clear_bati_current_score(uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.persist_bati_score_run(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.clear_bati_current_score(uuid, bigint, uuid) TO service_role;

REVOKE INSERT, UPDATE, DELETE ON public.assessment_score_runs FROM anon, authenticated;

-- An assessment's current score must be one of its own runs.
CREATE OR REPLACE FUNCTION public.guard_bati_latest_score_run()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.latest_score_run_id IS NOT NULL
     AND NEW.latest_score_run_id IS DISTINCT FROM OLD.latest_score_run_id
     AND NOT EXISTS (SELECT 1 FROM public.assessment_score_runs r
                     WHERE r.id = NEW.latest_score_run_id AND r.assessment_id = NEW.id) THEN
    RAISE EXCEPTION 'The current score must be a score run of this assessment';
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS assessments_latest_score_run_guard ON public.assessments;
CREATE TRIGGER assessments_latest_score_run_guard BEFORE UPDATE OF latest_score_run_id ON public.assessments
  FOR EACH ROW EXECUTE FUNCTION public.guard_bati_latest_score_run();

-- 2. Security and activity log ------------------------------------------------------------

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'activity',
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS ip_address text,
  ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_category_check;
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_category_check CHECK (category IN ('activity', 'security'));
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_org_created_idx ON public.audit_logs (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_actor_created_idx ON public.audit_logs (actor_id, created_at DESC);

-- Deleting a user keeps their entries (the actor becomes empty) instead of failing.
ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_actor_id_fkey;
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_actor_id_fkey
  FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_organization_id_fkey;
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_organization_id_fkey
  FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE SET NULL;

-- Entries are written only by the platform's own functions and triggers, never through the API.
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM anon, authenticated;

-- Which existing actions are security events.
CREATE OR REPLACE FUNCTION public.bati_audit_is_security(_action text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT _action ~* '(platform role|super_admin|member role|removed .*member|invitation|invited|organisation role|deleted|revoked|platform setting|signed in|password|sign-in email|account (created|deleted))';
$$;

CREATE OR REPLACE FUNCTION public.bati_audit_classify()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.category = 'activity' AND public.bati_audit_is_security(NEW.action) THEN
    NEW.category := 'security';
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS audit_logs_classify ON public.audit_logs;
CREATE TRIGGER audit_logs_classify BEFORE INSERT ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.bati_audit_classify();
UPDATE public.audit_logs SET category = 'security' WHERE category = 'activity' AND public.bati_audit_is_security(action);

-- Sign-ins: one row per new session (refreshing a session is not a sign-in).
CREATE OR REPLACE FUNCTION public.bati_audit_sign_in()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.audit_logs(actor_id, action, category, ip_address, user_agent, details)
  VALUES (NEW.user_id, 'Signed in', 'security', host(NEW.ip), left(NEW.user_agent, 300),
          jsonb_build_object('aal', NEW.aal));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'bati_audit_sign_in failed: %', SQLERRM;  -- never block a sign-in
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS bati_audit_sign_in ON auth.sessions;
CREATE TRIGGER bati_audit_sign_in AFTER INSERT ON auth.sessions
  FOR EACH ROW EXECUTE FUNCTION public.bati_audit_sign_in();

-- Account changes.
CREATE OR REPLACE FUNCTION public.bati_audit_account_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs(actor_id, action, category, details)
    VALUES (NEW.id, 'Account created', 'security', jsonb_build_object('email', NEW.email, 'invited', NEW.invited_at IS NOT NULL));
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs(actor_id, action, category, details)
    VALUES (auth.uid(), 'Account deleted', 'security', jsonb_build_object('user_id', OLD.id, 'email', OLD.email));
  ELSE
    IF NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password THEN
      INSERT INTO public.audit_logs(actor_id, action, category, details)
      VALUES (NEW.id, 'Changed password', 'security', '{}'::jsonb);
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      INSERT INTO public.audit_logs(actor_id, action, category, details)
      VALUES (NEW.id, 'Changed sign-in email', 'security', jsonb_build_object('from', OLD.email, 'to', NEW.email));
    END IF;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'bati_audit_account_change failed: %', SQLERRM;  -- never block sign-up or sign-in
  RETURN NULL;
END;
$function$;
-- Named to run after the profile triggers (triggers fire in name order), so the actor exists.
DROP TRIGGER IF EXISTS zz_bati_audit_account_change ON auth.users;
CREATE TRIGGER zz_bati_audit_account_change AFTER INSERT OR DELETE OR UPDATE OF encrypted_password, email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.bati_audit_account_change();

REVOKE ALL ON FUNCTION public.bati_audit_sign_in() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bati_audit_account_change() FROM PUBLIC, anon, authenticated;

-- Organisation administrators: their organisation's entries and their members' own security events.
DROP POLICY IF EXISTS audit_org_admin ON public.audit_logs;
CREATE POLICY audit_org_admin ON public.audit_logs FOR SELECT TO authenticated
USING (
  (organization_id IS NOT NULL AND public.is_org_admin(organization_id, (SELECT auth.uid())))
  OR (organization_id IS NULL AND category = 'security' AND actor_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.organization_members m
        WHERE m.user_id = audit_logs.actor_id
          AND public.is_org_admin(m.organization_id, (SELECT auth.uid()))))
);

-- Keep sign-ins for a year; everything else is kept.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'bati-audit-retention';
SELECT cron.schedule('bati-audit-retention', '23 2 1 * *',
  $$DELETE FROM public.audit_logs WHERE action = 'Signed in' AND created_at < now() - interval '1 year';$$);
