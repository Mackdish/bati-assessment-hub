-- Phase 0: canonical sector values.
-- Preserve unrecognised legacy values for human review; never infer a replacement.
BEGIN;

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS sector_original_value text;
ALTER TABLE public.assessments
  ADD COLUMN IF NOT EXISTS sector_original_value text;

UPDATE public.organizations
SET sector_original_value = sector,
    sector = 'Needs review'
WHERE sector IS NOT NULL
  AND lower(btrim(sector)) NOT IN (
    'banking','psp','dcp / digital lending','mfi','insurtech','fintech','enterprise','needs review'
  );

UPDATE public.organizations
SET sector_original_value = COALESCE(sector_original_value, sector, ''), sector = 'Needs review'
WHERE sector IS NULL;

UPDATE public.organizations
SET sector = CASE lower(btrim(sector))
  WHEN 'banking' THEN 'Banking'
  WHEN 'psp' THEN 'PSP'
  WHEN 'dcp / digital lending' THEN 'DCP / Digital Lending'
  WHEN 'mfi' THEN 'MFI'
  WHEN 'insurtech' THEN 'InsurTech'
  WHEN 'fintech' THEN 'FinTech'
  WHEN 'enterprise' THEN 'Enterprise'
  WHEN 'needs review' THEN 'Needs review'
  ELSE 'Needs review'
END
WHERE sector IS NOT NULL;

UPDATE public.assessments
SET sector_original_value = sector,
    sector = 'Needs review'
WHERE sector IS NOT NULL
  AND lower(btrim(sector)) NOT IN (
    'banking','psp','dcp / digital lending','mfi','insurtech','fintech','enterprise','needs review'
  );

UPDATE public.assessments
SET sector_original_value = COALESCE(sector_original_value, sector, ''), sector = 'Needs review'
WHERE sector IS NULL;

UPDATE public.assessments
SET sector = CASE lower(btrim(sector))
  WHEN 'banking' THEN 'Banking'
  WHEN 'psp' THEN 'PSP'
  WHEN 'dcp / digital lending' THEN 'DCP / Digital Lending'
  WHEN 'mfi' THEN 'MFI'
  WHEN 'insurtech' THEN 'InsurTech'
  WHEN 'fintech' THEN 'FinTech'
  WHEN 'enterprise' THEN 'Enterprise'
  WHEN 'needs review' THEN 'Needs review'
  ELSE 'Needs review'
END
WHERE sector IS NOT NULL;

ALTER TABLE public.organizations ALTER COLUMN sector SET NOT NULL;
ALTER TABLE public.assessments ALTER COLUMN sector SET NOT NULL;

ALTER TABLE public.organizations
  DROP CONSTRAINT IF EXISTS organizations_sector_allowed_check;
ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_sector_allowed_check
  CHECK (sector IN ('Banking','PSP','DCP / Digital Lending','MFI','InsurTech','FinTech','Enterprise','Needs review'));

ALTER TABLE public.assessments
  DROP CONSTRAINT IF EXISTS assessments_sector_allowed_check;
ALTER TABLE public.assessments
  ADD CONSTRAINT assessments_sector_allowed_check
  CHECK (sector IN ('Banking','PSP','DCP / Digital Lending','MFI','InsurTech','FinTech','Enterprise','Needs review'));

-- "Needs review" is a legacy remediation state, never a valid new selection.
CREATE OR REPLACE FUNCTION public.reject_new_needs_review_sector()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.sector = 'Needs review'
     AND (TG_OP = 'INSERT' OR OLD.sector IS DISTINCT FROM NEW.sector) THEN
    RAISE EXCEPTION 'Choose one of the approved BATI sectors; Needs review is reserved for legacy records';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organizations_sector_guard ON public.organizations;
CREATE TRIGGER organizations_sector_guard
BEFORE INSERT OR UPDATE ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.reject_new_needs_review_sector();

DROP TRIGGER IF EXISTS assessments_sector_guard ON public.assessments;
CREATE TRIGGER assessments_sector_guard
BEFORE INSERT OR UPDATE ON public.assessments
FOR EACH ROW EXECUTE FUNCTION public.reject_new_needs_review_sector();

COMMIT;
