-- 0031_prior_results.sql
--
-- Prior BATI results issued outside the platform (the workbook's "BATI History":
-- one row per completed assessment period). Apply after 0030.
-- Members who can read assessments see them; organisation administrators add, edit and
-- delete them. They are shown as entered results, separate from results the platform issued.

CREATE TABLE IF NOT EXISTS public.bati_prior_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  assessment_reference text NOT NULL CHECK (length(btrim(assessment_reference)) BETWEEN 1 AND 80),
  assessment_date date NOT NULL,
  period text NOT NULL DEFAULT '' CHECK (length(period) <= 120),
  methodology_version text NOT NULL DEFAULT '' CHECK (length(methodology_version) <= 80),
  sector text NOT NULL DEFAULT '' CHECK (length(sector) <= 80),
  bati_score numeric(5,2) NOT NULL CHECK (bati_score BETWEEN 0 AND 100),
  trust_level text NOT NULL DEFAULT '' CHECK (length(trust_level) <= 40),
  confidence text NOT NULL DEFAULT '' CHECK (length(confidence) <= 40),
  trust_gap numeric(5,2) CHECK (trust_gap BETWEEN 0 AND 100),
  release_status text NOT NULL DEFAULT '' CHECK (length(release_status) <= 40),
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 2000),
  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, assessment_reference)
);
CREATE INDEX IF NOT EXISTS bati_prior_results_org_date_idx
  ON public.bati_prior_results (organization_id, assessment_date);

ALTER TABLE public.bati_prior_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bati_prior_results FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bati_prior_results TO authenticated;

CREATE POLICY bati_prior_results_read ON public.bati_prior_results FOR SELECT TO authenticated
  USING ((SELECT public.has_org_permission(organization_id, 'assessment.read'))
         OR (SELECT public.is_org_admin(organization_id)));
CREATE POLICY bati_prior_results_insert ON public.bati_prior_results FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_org_admin(organization_id)));
CREATE POLICY bati_prior_results_update ON public.bati_prior_results FOR UPDATE TO authenticated
  USING ((SELECT public.is_org_admin(organization_id)))
  WITH CHECK ((SELECT public.is_org_admin(organization_id)));
CREATE POLICY bati_prior_results_delete ON public.bati_prior_results FOR DELETE TO authenticated
  USING ((SELECT public.is_org_admin(organization_id)));

CREATE OR REPLACE FUNCTION public.bati_prior_results_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP = 'INSERT' THEN NEW.created_by := auth.uid(); END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.bati_prior_results_touch() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bati_prior_results_touch ON public.bati_prior_results;
CREATE TRIGGER bati_prior_results_touch BEFORE INSERT OR UPDATE ON public.bati_prior_results
  FOR EACH ROW EXECUTE FUNCTION public.bati_prior_results_touch();
