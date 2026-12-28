-- 0034: Daily due-date and expiry reminders.
-- One digest notification (in-app + email through bati_notify) per person per day, sent only
-- when an item reaches a milestone (due in 7, 3 or 1 days, due today, or 1 day overdue) or,
-- on Mondays, when anything is overdue. Covers open remediation actions, requested evidence,
-- evidence due for review and assessments nearing or past their end date.
-- Turn off with platform setting reminders_enabled = 'false'.

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.bati_due_reminder_items(_today date DEFAULT current_date)
RETURNS TABLE (user_id uuid, organization_id uuid, item_date date, milestone boolean, line text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH admins AS (
    SELECT m.organization_id, m.user_id
    FROM public.organization_members m
    JOIN public.organization_roles r ON r.id = m.role_id
    WHERE r.is_active AND 'manage_all' = ANY (r.permissions)
  ),
  live_orgs AS (SELECT id FROM public.organizations WHERE NOT coalesce(is_demo, false)),
  items AS (
    -- Open remediation actions (owner is free text, so organisation admins are reminded).
    SELECT ra.organization_id, NULL::uuid AS assessment_id, ra.due_date AS item_date,
           'Remediation ' || coalesce(ra.reference, '') || ' "' || left(coalesce(ra.title, ''), 80) || '"' AS what
    FROM public.remediation_actions ra
    WHERE ra.due_date IS NOT NULL AND ra.status NOT IN ('Closed', 'Completed', 'Cancelled')
    UNION ALL
    -- Evidence requested from the organisation, by its due date.
    SELECT e.organization_id, e.assessment_id, e.due_date,
           'Requested evidence ' || coalesce(e.reference, '') || ' "' || left(coalesce(e.title, ''), 80) || '"'
    FROM public.evidence_records e
    WHERE e.status = 'Requested' AND e.due_date IS NOT NULL
    UNION ALL
    -- Evidence that must be reviewed or renewed.
    SELECT e.organization_id, e.assessment_id, e.review_date,
           'Evidence review for ' || coalesce(e.reference, '') || ' "' || left(coalesce(e.title, ''), 80) || '"'
    FROM public.evidence_records e
    WHERE e.review_date IS NOT NULL AND e.status NOT IN ('Requested', 'Rejected', 'Expired')
    UNION ALL
    -- Assessments still open near or past their end date.
    SELECT a.organization_id, a.id, a.end_date, 'Assessment ' || a.reference || ' end date'
    FROM public.assessments a
    WHERE a.end_date IS NOT NULL AND a.lifecycle_status IN ('Scheduled', 'In Progress')
  ),
  due AS (
    SELECT i.*, (i.item_date - _today) AS days_left
    FROM items i
    WHERE i.organization_id IN (SELECT id FROM live_orgs) AND i.item_date - _today <= 7
  ),
  recipients AS (
    SELECT a.user_id, d.* FROM due d JOIN admins a ON a.organization_id = d.organization_id
    UNION
    -- Assigned assessors hear about their assessment's evidence and end date.
    SELECT x.assessor_id, d.* FROM due d
    JOIN public.assessment_assignments x ON x.assessment_id = d.assessment_id
  )
  SELECT r.user_id, r.organization_id, r.item_date,
         r.days_left IN (7, 3, 1, 0, -1) AS milestone,
         r.what || ': ' || CASE
           WHEN r.days_left < 0 THEN (-r.days_left) || ' day' || CASE WHEN r.days_left = -1 THEN '' ELSE 's' END || ' overdue'
           WHEN r.days_left = 0 THEN 'due today'
           ELSE 'due in ' || r.days_left || ' day' || CASE WHEN r.days_left = 1 THEN '' ELSE 's' END
         END || ' (' || to_char(r.item_date, 'DD Mon YYYY') || ')' AS line
  FROM recipients r;
$$;

CREATE OR REPLACE FUNCTION public.bati_send_due_reminders(_today date DEFAULT current_date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  person record;
  sent integer := 0;
  body text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.platform_settings WHERE key = 'reminders_enabled' AND lower(btrim(value)) = 'false') THEN
    RETURN 0;
  END IF;
  FOR person IN
    SELECT i.user_id,
           (array_agg(i.organization_id ORDER BY i.item_date))[1] AS org,
           count(*) AS total,
           count(*) FILTER (WHERE i.item_date < _today) AS overdue,
           bool_or(i.milestone) AS milestone,
           array_agg(i.line ORDER BY i.item_date, i.line) AS lines
    FROM public.bati_due_reminder_items(_today) i
    GROUP BY i.user_id
  LOOP
    CONTINUE WHEN NOT (person.milestone OR (extract(isodow FROM _today) = 1 AND person.overdue > 0));
    -- At most one reminder a day per person.
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.notifications n
                          WHERE n.user_id = person.user_id AND n.kind = 'due_reminders'
                            AND n.created_at >= _today::timestamptz);
    body := array_to_string(person.lines[1:10], '. ') || '.'
      || CASE WHEN person.total > 10 THEN ' And ' || (person.total - 10) || ' more on your dashboard.' ELSE '' END;
    IF public.bati_notify(person.user_id, person.org, NULL, 'due_reminders',
         CASE WHEN person.overdue > 0
           THEN 'BATI: ' || person.overdue || ' overdue, ' || person.total || CASE WHEN person.total = 1 THEN ' item needs' ELSE ' items need' END || ' attention'
           ELSE 'BATI: ' || person.total || ' item' || CASE WHEN person.total = 1 THEN '' ELSE 's' END || ' due soon' END,
         body, '/dashboard') IS NOT NULL THEN
      sent := sent + 1;
    END IF;
  END LOOP;
  RETURN sent;
END;
$$;

-- Only the scheduler (and database owners) may run these.
REVOKE ALL ON FUNCTION public.bati_due_reminder_items(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bati_send_due_reminders(date) FROM PUBLIC, anon, authenticated;

-- Every day at 04:47 UTC (07:47 in Nairobi).
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'bati-due-reminders';
SELECT cron.schedule('bati-due-reminders', '47 4 * * *', $$SELECT public.bati_send_due_reminders();$$);
