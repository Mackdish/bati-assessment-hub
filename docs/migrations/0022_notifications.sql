-- 0022_notifications.sql
--
-- In-app and email notifications. Apply after 0021.
--
-- The database creates notifications itself when something happens, so every
-- path (app, API, scripts) notifies the same people:
--   assessment_assigned   an assessor is assigned to an assessment
--   assessment_completed  an assessment is completed (members: results are
--                         available; assigned assessors: record the first sign-off)
--   signoff_due           a sign-off is recorded and the next stage can sign
--   release_ready         all four sign-offs are recorded
--   signoff_invalidated   a person's sign-off was cleared because the result changed
--   reports_issued        formal reports were issued
--   report_revoked        an issued report was revoked
-- Recipients are organisation members holding the relevant permission (platform
-- super administrators are not notified about organisations they do not belong
-- to). The person who caused an event is not notified about it, and repeated
-- events of the same kind for the same person and assessment within an hour are
-- collapsed into one.
--
-- Email: each notification is also emailed through Resend's API using pg_net,
-- unless the recipient has turned email notifications off. Email is skipped
-- (in-app only) until both of these exist:
--   * a Vault secret named resend_api_key (create it in the SQL editor:
--     select vault.create_secret('re_...', 'resend_api_key');)
--   * the platform setting notification_email_from, e.g.
--     BATI <notifications@mail.example.com> (the domain must be verified in Resend)
-- The platform setting app_base_url is used for links in emails.
--
-- Notification failures never block the action that caused them.

CREATE EXTENSION IF NOT EXISTS pg_net;

-- Preferences --------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_notifications boolean NOT NULL DEFAULT true;

-- Settings -------------------------------------------------------------------
INSERT INTO public.platform_settings(key, value, description)
VALUES
  ('notification_email_from', '', 'Sender for notification emails, e.g. BATI <notifications@mail.example.com>. Leave empty to send in-app notifications only.'),
  ('app_base_url', 'https://bati.macknonvulimu.workers.dev', 'Public address of the platform, used for links in notification emails.')
ON CONFLICT (key) DO NOTHING;

-- Table ----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  assessment_id uuid REFERENCES public.assessments(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
  link text CHECK (link IS NULL OR link ~ '^/'),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  email_status text NOT NULL DEFAULT 'pending'
    CHECK (email_status IN ('pending', 'queued', 'disabled', 'not_configured', 'failed')),
  email_request_id bigint
);
CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_user_unread_idx ON public.notifications (user_id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS notifications_org_idx ON public.notifications (organization_id);
CREATE INDEX IF NOT EXISTS notifications_assessment_idx ON public.notifications (assessment_id);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notifications_own_read ON public.notifications;
CREATE POLICY notifications_own_read ON public.notifications
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS notifications_own_mark_read ON public.notifications;
CREATE POLICY notifications_own_mark_read ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

-- Helpers --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bati_html_escape(_text text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT replace(replace(replace(replace(replace(coalesce(_text, ''),
    '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;');
$$;

-- The workspace a user lands in, matching dashboardForRole in the app.
CREATE OR REPLACE FUNCTION public.bati_dashboard_role(_user uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN public.has_role(_user, 'super_admin') THEN 'admin'
    WHEN public.has_role(_user, 'assessor') THEN 'assessor'
    ELSE 'client' END;
$$;

-- Organisation members who hold a permission.
CREATE OR REPLACE FUNCTION public.bati_org_members_with(_org uuid, _permission text)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT DISTINCT m.user_id FROM public.organization_members m
  WHERE m.organization_id = _org AND public.has_org_permission(_org, _permission, m.user_id);
$$;

-- Creates one notification and queues its email. _path is relative to the
-- recipient's workspace, e.g. '/assessments/<id>/results'.
CREATE OR REPLACE FUNCTION public.bati_notify(
  _user uuid, _org uuid, _assessment uuid, _kind text, _title text, _body text, _path text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  link text;
  new_id uuid;
  wants_email boolean;
  recipient text;
  api_key text;
  sender text;
  base_url text;
  request_id bigint;
  html text;
BEGIN
  IF _user IS NULL OR _user IS NOT DISTINCT FROM auth.uid() THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications n
             WHERE n.user_id = _user AND n.kind = _kind
               AND n.assessment_id IS NOT DISTINCT FROM _assessment
               AND n.created_at > now() - interval '1 hour') THEN
    RETURN NULL;
  END IF;

  link := '/' || public.bati_dashboard_role(_user) || coalesce(_path, '/dashboard');
  INSERT INTO public.notifications(user_id, organization_id, assessment_id, kind, title, body, link)
  VALUES (_user, _org, _assessment, _kind, left(_title, 200), left(coalesce(_body, ''), 2000), link)
  RETURNING id INTO new_id;

  SELECT coalesce(p.email_notifications, true) INTO wants_email FROM public.profiles p WHERE p.id = _user;
  IF wants_email IS FALSE THEN
    UPDATE public.notifications SET email_status = 'disabled' WHERE id = new_id;
    RETURN new_id;
  END IF;

  SELECT u.email INTO recipient FROM auth.users u WHERE u.id = _user;
  SELECT s.decrypted_secret INTO api_key FROM vault.decrypted_secrets s WHERE s.name = 'resend_api_key' LIMIT 1;
  SELECT nullif(btrim(value), '') INTO sender FROM public.platform_settings WHERE key = 'notification_email_from';
  SELECT rtrim(coalesce(nullif(btrim(value), ''), 'https://bati.macknonvulimu.workers.dev'), '/')
    INTO base_url FROM public.platform_settings WHERE key = 'app_base_url';
  base_url := coalesce(base_url, 'https://bati.macknonvulimu.workers.dev');

  IF recipient IS NULL OR api_key IS NULL OR sender IS NULL THEN
    UPDATE public.notifications SET email_status = 'not_configured' WHERE id = new_id;
    RETURN new_id;
  END IF;

  html := format(
    '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f3f5f7;">'
    '<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="background:#f3f5f7;"><tr><td align="center" style="padding:32px 16px;">'
    '<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e1e5ea;border-radius:8px;">'
    '<tr><td style="padding:28px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;"><p style="margin:0;font-size:12px;font-weight:bold;letter-spacing:1px;color:#0D5C6B;">BACKSPACE AI TRUST INDEX (BATI)</p></td></tr>'
    '<tr><td style="padding:16px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;color:#161c26;"><h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.3;">%s</h1>'
    '<p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;">%s</p></td></tr>'
    '<tr><td style="padding:0 32px 8px 32px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:6px;background:#0D5C6B;">'
    '<a href="%s" style="display:inline-block;padding:12px 22px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;">Open in BATI</a></td></tr></table></td></tr>'
    '<tr><td style="padding:20px 32px 28px 32px;font-family:Arial,Helvetica,sans-serif;"><hr style="border:none;border-top:1px solid #e1e5ea;margin:0 0 16px 0;">'
    '<p style="margin:0;font-size:12px;line-height:1.6;color:#6b7480;">You receive these emails because you have a BATI account. Turn them off under Settings in the platform.</p></td></tr>'
    '</table></td></tr></table></body></html>',
    public.bati_html_escape(_title),
    public.bati_html_escape(_body),
    public.bati_html_escape(base_url || link));

  SELECT net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', sender,
      'to', jsonb_build_array(recipient),
      'subject', left(_title, 200),
      'html', html,
      'text', _title || E'\n\n' || coalesce(_body, '') || E'\n\nOpen in BATI: ' || base_url || link
        || E'\n\nTurn these emails off under Settings in the platform.'),
    timeout_milliseconds := 10000
  ) INTO request_id;

  UPDATE public.notifications SET email_status = 'queued', email_request_id = request_id WHERE id = new_id;
  RETURN new_id;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'bati_notify failed for %: %', _kind, SQLERRM;
  RETURN NULL;
END;
$$;

-- Event triggers ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bati_notify_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record;
BEGIN
  BEGIN
    IF TG_OP = 'UPDATE' AND NEW.assessor_id IS NOT DISTINCT FROM OLD.assessor_id THEN RETURN NULL; END IF;
    SELECT x.id, x.reference, x.period, x.organization_id, o.name AS org_name INTO a
      FROM public.assessments x JOIN public.organizations o ON o.id = x.organization_id
      WHERE x.id = NEW.assessment_id;
    PERFORM public.bati_notify(NEW.assessor_id, a.organization_id, a.id, 'assessment_assigned',
      format('You have been assigned to %s', a.reference),
      format('%s · %s. You are %s for this assessment. Open it to start scoring the controls.',
        a.org_name, a.period, CASE WHEN NEW.is_lead THEN 'the lead assessor' ELSE 'an assessor' END),
      format('/assessments/%s/controls', a.id));
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'assignment notification failed: %', SQLERRM;
  END;
  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.bati_notify_assessment_completed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE org_name text; r record;
BEGIN
  BEGIN
    IF NEW.lifecycle_status <> 'Completed' OR OLD.lifecycle_status = 'Completed' THEN RETURN NULL; END IF;
    SELECT name INTO org_name FROM public.organizations WHERE id = NEW.organization_id;
    FOR r IN
      SELECT DISTINCT u.user_id, bool_or(u.assigned) AS assigned FROM (
        SELECT m.user_id, false AS assigned FROM public.organization_members m WHERE m.organization_id = NEW.organization_id
        UNION ALL
        SELECT aa.assessor_id, true FROM public.assessment_assignments aa WHERE aa.assessment_id = NEW.id
      ) u GROUP BY u.user_id
    LOOP
      IF r.assigned THEN
        PERFORM public.bati_notify(r.user_id, NEW.organization_id, NEW.id, 'assessment_completed',
          format('%s is complete: assessor sign-off needed', NEW.reference),
          format('%s · %s has been completed. Open the results page, check the score is current and record the assessor sign-off to start the release.', org_name, NEW.period),
          format('/assessments/%s/results', NEW.id));
      ELSIF public.has_org_permission(NEW.organization_id, 'assessment.read', r.user_id) THEN
        PERFORM public.bati_notify(r.user_id, NEW.organization_id, NEW.id, 'assessment_completed',
          format('Results are available for %s', NEW.reference),
          format('The %s assessment for %s has been completed. You can now view the results.', NEW.period, org_name),
          format('/assessments/%s/results', NEW.id));
      END IF;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'completion notification failed: %', SQLERRM;
  END;
  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.bati_notify_signoff()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  a record; next_permission text; next_label text; who uuid;
BEGIN
  BEGIN
    IF NEW.status <> 'SIGNED' THEN RETURN NULL; END IF;
    SELECT x.id, x.reference, x.organization_id INTO a FROM public.assessments x WHERE x.id = NEW.assessment_id;
    IF NEW.step_order < 4 THEN
      next_permission := CASE NEW.step_order WHEN 1 THEN 'assessment.review' WHEN 2 THEN 'assessment.attest' ELSE 'assessment.board_signoff' END;
      next_label := CASE NEW.step_order WHEN 1 THEN 'Independent Reviewer' WHEN 2 THEN 'Management Attestation' ELSE 'Board/Committee' END;
      FOR who IN SELECT public.bati_org_members_with(a.organization_id, next_permission) LOOP
        IF who IS DISTINCT FROM NEW.signer_id THEN
          PERFORM public.bati_notify(who, a.organization_id, a.id, 'signoff_due',
            format('Your sign-off is needed for %s', a.reference),
            format('The %s sign-off has been recorded. The next stage, %s, is ready for you on the results page.', NEW.signer_role, next_label),
            format('/assessments/%s/results', a.id));
        END IF;
      END LOOP;
    ELSE
      FOR who IN
        SELECT public.bati_org_members_with(a.organization_id, 'assessment.update')
        UNION SELECT aa.assessor_id FROM public.assessment_assignments aa WHERE aa.assessment_id = a.id
      LOOP
        PERFORM public.bati_notify(who, a.organization_id, a.id, 'release_ready',
          format('%s is ready for formal issue', a.reference),
          'All four sign-offs are complete. The Board Report, Assessment Report and Trust Passport can now be issued from the results page.',
          format('/assessments/%s/results', a.id));
      END LOOP;
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'sign-off notification failed: %', SQLERRM;
  END;
  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.bati_notify_signoff_invalidated()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record;
BEGIN
  BEGIN
    IF NOT (OLD.status = 'SIGNED' AND NEW.status = 'INVALIDATED') THEN RETURN NULL; END IF;
    SELECT x.id, x.reference, x.organization_id INTO a FROM public.assessments x WHERE x.id = NEW.assessment_id;
    PERFORM public.bati_notify(NEW.signer_id, a.organization_id, a.id, 'signoff_invalidated',
      format('Your sign-off on %s needs to be given again', a.reference),
      format('Your %s sign-off was cleared because the result changed (%s). Review the current result and sign again when it is your turn.',
        NEW.signer_role, coalesce(NEW.invalidation_reason, 'scoring inputs changed')),
      format('/assessments/%s/results', a.id));
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'invalidation notification failed: %', SQLERRM;
  END;
  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.bati_notify_report()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE a record; who uuid; label text;
BEGIN
  BEGIN
    label := CASE NEW.report_type WHEN 'board_report' THEN 'Board Report'
      WHEN 'assessment_report' THEN 'Assessment Report' ELSE 'Trust Passport' END;
    SELECT x.id, x.reference INTO a FROM public.assessments x WHERE x.id = NEW.assessment_id;
    IF TG_OP = 'INSERT' THEN
      FOR who IN SELECT public.bati_org_members_with(NEW.organization_id, 'assessment.read') LOOP
        PERFORM public.bati_notify(who, NEW.organization_id, a.id, 'reports_issued',
          format('Formal reports issued for %s', a.reference),
          format('The %s (verification code %s) has been issued. Download it, and any other issued reports, from the results page.', label, NEW.verification_code),
          format('/assessments/%s/results', a.id));
      END LOOP;
    ELSIF OLD.status = 'ISSUED' AND NEW.status = 'REVOKED' THEN
      FOR who IN SELECT public.bati_org_members_with(NEW.organization_id, 'assessment.read') LOOP
        PERFORM public.bati_notify(who, NEW.organization_id, a.id, 'report_revoked',
          format('%s for %s was revoked', label, a.reference),
          format('The %s with verification code %s was revoked: %s. Its verification page now shows it as revoked.',
            label, NEW.verification_code, coalesce(NEW.revocation_reason, 'no reason given')),
          '/reports');
      END LOOP;
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'report notification failed: %', SQLERRM;
  END;
  RETURN NULL;
END; $$;

DROP TRIGGER IF EXISTS notify_assignment ON public.assessment_assignments;
CREATE TRIGGER notify_assignment AFTER INSERT OR UPDATE OF assessor_id ON public.assessment_assignments
  FOR EACH ROW EXECUTE FUNCTION public.bati_notify_assignment();
DROP TRIGGER IF EXISTS notify_assessment_completed ON public.assessments;
CREATE TRIGGER notify_assessment_completed AFTER UPDATE OF lifecycle_status ON public.assessments
  FOR EACH ROW EXECUTE FUNCTION public.bati_notify_assessment_completed();
DROP TRIGGER IF EXISTS notify_signoff ON public.assessment_release_signoffs;
CREATE TRIGGER notify_signoff AFTER INSERT ON public.assessment_release_signoffs
  FOR EACH ROW EXECUTE FUNCTION public.bati_notify_signoff();
DROP TRIGGER IF EXISTS notify_signoff_invalidated ON public.assessment_release_signoffs;
CREATE TRIGGER notify_signoff_invalidated AFTER UPDATE OF status ON public.assessment_release_signoffs
  FOR EACH ROW EXECUTE FUNCTION public.bati_notify_signoff_invalidated();
DROP TRIGGER IF EXISTS notify_report ON public.bati_issued_reports;
CREATE TRIGGER notify_report AFTER INSERT OR UPDATE OF status ON public.bati_issued_reports
  FOR EACH ROW EXECUTE FUNCTION public.bati_notify_report();

-- Internal functions: not callable through the API.
REVOKE EXECUTE ON FUNCTION public.bati_notify(uuid, uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.bati_org_members_with(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.bati_dashboard_role(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.bati_html_escape(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.bati_notify_assignment() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.bati_notify_assessment_completed() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.bati_notify_signoff() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.bati_notify_signoff_invalidated() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.bati_notify_report() FROM PUBLIC, anon, authenticated;
