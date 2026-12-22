-- 0018: Platform readiness fixes found by end-to-end role testing (December 2026).
--
-- Each fix was verified on the live project with a labelled TEST organisation and one test
-- user per role, exercising the real functions under row-level security.
--
--   a. assessment_history: super administrators could not create or edit assessments.
--      manage_bati_assessment runs with the caller's rights and writes a history row, but the
--      table only had a SELECT policy. Adds an INSERT policy limited to super admins acting as
--      themselves.
--   b. save_bati_evaluation: every control evaluation failed ("evidence_id is of type uuid but
--      expression is of type text") after evidence_id became a uuid column. Casts the value.
--   c. manage_bati_assessment: assigned platform assessors could score controls but could not
--      store scores, add evidence, enter OAS inputs or record the assessor sign-off, because
--      all of those need organisation-level permissions. Assigning an assessor now adds them to
--      the organisation with its system Assessor role (existing memberships are not changed),
--      with a backfill for existing assignments.
--   d. enqueue_bati_register_recompute: editing operational registers cleared the score and
--      invalidated the sign-offs of completed (formally issued) assessments. Completed and
--      closed assessments are now left untouched.
--   e. remove_organisation_member / set_organisation_member_role: the last-administrator
--      protection never fired because the variable was named current_role, which PostgreSQL
--      reads as the session role. The sole administrator could remove or demote themselves.
--
-- Apply after 0017. Safe to re-run (CREATE OR REPLACE / DROP POLICY IF EXISTS / ON CONFLICT).

-- a.
DROP POLICY IF EXISTS history_admin_insert ON public.assessment_history;
CREATE POLICY history_admin_insert ON public.assessment_history FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::public.app_role) AND actor_id = (SELECT auth.uid()));

-- b. to e. Function definitions exactly as deployed.
CREATE OR REPLACE FUNCTION public.enqueue_bati_register_recompute()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  target_org uuid;
  item record;
BEGIN
  target_org := CASE WHEN TG_OP='DELETE' THEN OLD.organization_id ELSE NEW.organization_id END;
  -- Completed and closed assessments are formally issued records: operational register
  -- changes must not clear their score or invalidate their sign-offs.
  FOR item IN SELECT id FROM public.assessments
      WHERE organization_id=target_org AND lifecycle_status NOT IN ('Completed','Closed') LOOP
    UPDATE public.assessments
      SET ces=NULL,eas=NULL,oas=NULL,latest_score_run_id=NULL,
          score_input_revision=score_input_revision+1
      WHERE id=item.id;
    INSERT INTO public.assessment_score_recompute_queue(assessment_id,requested_at,reason)
      VALUES(item.id,now(),TG_TABLE_NAME||'_changed')
      ON CONFLICT(assessment_id) DO UPDATE
        SET requested_at=excluded.requested_at,reason=excluded.reason;
  END LOOP;
  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.manage_bati_assessment(payload jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ DECLARE aid uuid; vid uuid; assessor uuid; lead uuid; status_value text; existing public.assessments; BEGIN IF NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'Administrator access required'; END IF; aid=COALESCE(NULLIF(payload->>'id','')::uuid,gen_random_uuid()); lead=NULLIF(payload->>'lead_id','')::uuid; status_value=payload->>'lifecycle_status'; IF lead IS NOT NULL AND NOT public.has_role(lead,'assessor') THEN RAISE EXCEPTION 'Lead must be an assessor'; END IF; SELECT * INTO existing FROM public.assessments WHERE id=aid FOR UPDATE; IF existing.id IS NOT NULL AND existing.lifecycle_status='Closed' THEN RAISE EXCEPTION 'Closed assessments are read only'; END IF; IF status_value IN ('Pending Review','Completed') AND (existing.id IS NULL OR existing.progress<100) THEN RAISE EXCEPTION 'Complete all controls before review or completion'; END IF; IF status_value IN ('Scheduled','In Progress') AND lead IS NULL THEN RAISE EXCEPTION 'Assign an assessment lead before activation'; END IF; SELECT id INTO vid FROM public.methodology_versions ORDER BY created_at DESC LIMIT 1; IF vid IS NULL THEN RAISE EXCEPTION 'No methodology has been imported'; END IF; INSERT INTO public.assessments(id,organization_id,reference,period,lifecycle_status,status,start_date,end_date,scope,sector,priority,paused,duplicate_authorized,duplicate_reason,methodology_version_id,created_by,updated_by,is_demo) VALUES(aid,(payload->>'organization_id')::uuid,'BATI-'||extract(year from now())::text||'-'||upper(substr(replace(aid::text,'-',''),1,12)),payload->>'period',status_value,CASE status_value WHEN 'In Progress' THEN 'In progress' WHEN 'Pending Review' THEN 'Awaiting review' WHEN 'Completed' THEN 'Completed' ELSE 'Pending' END,(payload->>'start_date')::date,(payload->>'end_date')::date,payload->>'scope',payload->>'sector',payload->>'priority',COALESCE((payload->>'paused')::boolean,false),COALESCE((payload->>'duplicate_authorized')::boolean,false),COALESCE(payload->>'duplicate_reason',''),vid,auth.uid(),auth.uid(),COALESCE((SELECT is_demo FROM public.organizations WHERE id=(payload->>'organization_id')::uuid),false)) ON CONFLICT(id) DO UPDATE SET organization_id=excluded.organization_id,period=excluded.period,lifecycle_status=excluded.lifecycle_status,status=excluded.status,start_date=excluded.start_date,end_date=excluded.end_date,scope=excluded.scope,sector=excluded.sector,priority=excluded.priority,paused=excluded.paused,duplicate_authorized=excluded.duplicate_authorized,duplicate_reason=excluded.duplicate_reason,updated_by=auth.uid(); DELETE FROM public.assessment_assignments WHERE assessment_id=aid; IF lead IS NOT NULL THEN INSERT INTO public.assessment_assignments(assessment_id,assessor_id,is_lead,created_by,updated_by) VALUES(aid,lead,true,auth.uid(),auth.uid()); END IF; FOR assessor IN SELECT value::uuid FROM jsonb_array_elements_text(COALESCE(payload->'additional_assessors','[]'::jsonb)) LOOP IF NOT public.has_role(assessor,'assessor') THEN RAISE EXCEPTION 'Assigned user must be an assessor'; END IF; IF assessor IS DISTINCT FROM lead THEN INSERT INTO public.assessment_assignments(assessment_id,assessor_id,created_by,updated_by) VALUES(aid,assessor,auth.uid(),auth.uid()) ON CONFLICT(assessment_id,assessor_id) DO NOTHING; END IF; END LOOP;
  -- Assigned assessors need organisation-level assessor permissions (store scores, evidence,
  -- OAS inputs, assessor sign-off). Add them with the organisation's system Assessor role;
  -- an existing membership is never changed.
  INSERT INTO public.organization_members(organization_id,user_id,role_id)
  SELECT a.organization_id, aa.assessor_id, r.id
  FROM public.assessment_assignments aa
  JOIN public.assessments a ON a.id=aa.assessment_id
  JOIN public.organization_roles r ON r.organization_id=a.organization_id AND r.slug='assessor' AND r.is_system AND r.is_active
  WHERE aa.assessment_id=aid
  ON CONFLICT (organization_id,user_id) DO NOTHING;
  INSERT INTO public.assessment_history(assessment_id,action,actor_id) VALUES(aid,'Assessor assignments saved',auth.uid()); RETURN aid; END $function$
;

CREATE OR REPLACE FUNCTION public.remove_organisation_member(_organization_id uuid, _user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE member_role text; admins integer;
BEGIN
  IF NOT public.is_org_admin(_organization_id) THEN RAISE EXCEPTION 'Organisation administrator access required'; END IF;
  SELECT r.slug INTO member_role FROM public.organization_members m
    JOIN public.organization_roles r ON r.id=m.role_id
    WHERE m.organization_id=_organization_id AND m.user_id=_user_id;
  IF member_role='organisation_admin' THEN
    SELECT count(*) INTO admins FROM public.organization_members m
      JOIN public.organization_roles r ON r.id=m.role_id
      WHERE m.organization_id=_organization_id AND r.slug='organisation_admin' AND r.is_active;
    IF admins <= 1 THEN RAISE EXCEPTION 'Transfer administrator access before removing this member'; END IF;
  END IF;
  DELETE FROM public.organization_members WHERE organization_id=_organization_id AND user_id=_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation member not found'; END IF;
  INSERT INTO public.audit_logs(actor_id,organization_id,action)
  VALUES(auth.uid(),_organization_id,'Removed organisation member');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.save_bati_evaluation(payload jsonb)
 RETURNS control_assessments
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ DECLARE result public.control_assessments; aid uuid; cid uuid; vid uuid; expected integer; BEGIN aid=(payload->>'assessment_id')::uuid; cid=(payload->>'control_id')::uuid; expected=(payload->>'expected_revision')::integer; IF NOT public.can_evaluate_assessment(aid) THEN RAISE EXCEPTION 'This assessment is not editable by your account'; END IF; PERFORM pg_advisory_xact_lock(hashtext(aid::text||cid::text)); SELECT methodology_version_id INTO vid FROM public.assessments WHERE id=aid; SELECT * INTO result FROM public.control_assessments WHERE assessment_id=aid AND control_id=cid FOR UPDATE; IF COALESCE(result.revision,0)<>expected THEN RAISE EXCEPTION 'Another assessor updated this control. Reload before saving.'; END IF; INSERT INTO public.control_assessments(assessment_id,control_id,methodology_version_id,applicability,score,finding_severity,control_owner,due_date,evidence_id,test_result,assessor_notes,created_by,updated_by) VALUES(aid,cid,vid,payload->>'applicability',NULLIF(payload->>'score','')::integer,payload->>'finding_severity',payload->>'control_owner',NULLIF(payload->>'due_date','')::date,NULLIF(payload->>'evidence_id','')::uuid,payload->>'test_result',payload->>'assessor_notes',auth.uid(),auth.uid()) ON CONFLICT(assessment_id,control_id) DO UPDATE SET applicability=excluded.applicability,score=excluded.score,finding_severity=excluded.finding_severity,control_owner=excluded.control_owner,due_date=excluded.due_date,evidence_id=excluded.evidence_id,test_result=excluded.test_result,assessor_notes=excluded.assessor_notes,updated_by=auth.uid() RETURNING * INTO result; RETURN result; END $function$
;

CREATE OR REPLACE FUNCTION public.set_organisation_member_role(_organization_id uuid, _user_id uuid, _role_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE member_role text; target_role text; admins integer;
BEGIN
  IF NOT public.is_org_admin(_organization_id) THEN RAISE EXCEPTION 'Organisation administrator access required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_roles WHERE id=_role_id AND organization_id=_organization_id AND is_active) THEN
    RAISE EXCEPTION 'Choose an active role belonging to this organisation';
  END IF;
  SELECT r.slug INTO member_role FROM public.organization_members m
    JOIN public.organization_roles r ON r.id=m.role_id
    WHERE m.organization_id=_organization_id AND m.user_id=_user_id;
  SELECT slug INTO target_role FROM public.organization_roles WHERE id=_role_id;
  IF member_role='organisation_admin' AND target_role <> 'organisation_admin' THEN
    SELECT count(*) INTO admins FROM public.organization_members m
      JOIN public.organization_roles r ON r.id=m.role_id
      WHERE m.organization_id=_organization_id AND r.slug='organisation_admin' AND r.is_active;
    IF admins <= 1 THEN RAISE EXCEPTION 'An organisation must retain at least one administrator'; END IF;
  END IF;
  UPDATE public.organization_members SET role_id=_role_id,updated_at=now()
    WHERE organization_id=_organization_id AND user_id=_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation member not found'; END IF;
  INSERT INTO public.audit_logs(actor_id,organization_id,action)
  VALUES(auth.uid(),_organization_id,'Changed organisation member role');
END;
$function$
;

-- c. Backfill: existing assignments get the same organisation membership.
INSERT INTO public.organization_members(organization_id,user_id,role_id)
SELECT DISTINCT a.organization_id, aa.assessor_id, r.id
FROM public.assessment_assignments aa
JOIN public.assessments a ON a.id=aa.assessment_id
JOIN public.organization_roles r ON r.organization_id=a.organization_id AND r.slug='assessor' AND r.is_system AND r.is_active
ON CONFLICT (organization_id,user_id) DO NOTHING;
