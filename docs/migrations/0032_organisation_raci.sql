-- 0032_organisation_raci.sql
--
-- The BATI workbook's AI governance RACI (13 activities x 9 roles) per organisation.
-- Apply after 0031. organizations.raci holds the organisation's matrix; empty means the
-- workbook defaults (shown by the app). Administrators save it with update_organisation_raci,
-- which accepts only the workbook's activities, roles and R, A, C, I or R/A.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS raci jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(raci) = 'object');

CREATE OR REPLACE FUNCTION public.update_organisation_raci(_organization_id uuid, _raci jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  activities text[] := ARRAY['Approve AI strategy', 'Approve AI policy', 'Register AI system',
    'AI risk classification', 'Material model validation', 'AI impact assessment',
    'AI security assessment', 'AI vendor due diligence', 'Approve agentic AI',
    'AI incident escalation', 'Regulatory notification assessment', 'Board reporting',
    'Independent assurance'];
  roles text[] := ARRAY['Board', 'Executive AI Committee', 'Business Owner', 'Risk/Compliance',
    'Model Risk', 'CISO/Technology', 'DPO/Privacy', 'Procurement', 'Internal Audit'];
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_org_admin(_organization_id) THEN
    RAISE EXCEPTION 'Only administrators of this organisation can edit its RACI' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(_raci) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid RACI'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(_raci) a
             WHERE NOT (a.key = ANY (activities)) OR jsonb_typeof(a.value) <> 'object'
                OR EXISTS (SELECT 1 FROM jsonb_each(a.value) r
                           WHERE NOT (r.key = ANY (roles)) OR jsonb_typeof(r.value) <> 'string'
                              OR NOT (r.value #>> '{}') = ANY (ARRAY['', 'R', 'A', 'C', 'I', 'R/A']))) THEN
    RAISE EXCEPTION 'The RACI contains an unknown activity, role or value (use R, A, C, I or R/A)';
  END IF;
  UPDATE public.organizations SET raci = _raci, updated_at = now() WHERE id = _organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation not found'; END IF;
  INSERT INTO public.audit_logs(actor_id, organization_id, action)
  VALUES (auth.uid(), _organization_id, 'Updated AI governance RACI');
END $$;
REVOKE EXECUTE ON FUNCTION public.update_organisation_raci(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_organisation_raci(uuid, jsonb) TO authenticated, service_role;
