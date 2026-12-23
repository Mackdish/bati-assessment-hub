-- 0029_regulatory_mapping_fields.sql
--
-- Regulatory mapping columns from the BATI v1.2 workbook ("Regulatory Mapping"). Apply after 0028.
-- The workbook's eleven pre-loaded Kenyan and ISO mappings are added from the app
-- ("Load BATI regulatory library") under the caller's row-level security.

ALTER TABLE public.regulatory_mappings
  ADD COLUMN IF NOT EXISTS regulatory_domain text CHECK (length(regulatory_domain) <= 200),
  ADD COLUMN IF NOT EXISTS source_instrument text CHECK (length(source_instrument) <= 500),
  ADD COLUMN IF NOT EXISTS applicability text CHECK (length(applicability) <= 300),
  ADD COLUMN IF NOT EXISTS obligation_type text CHECK (length(obligation_type) <= 200),
  ADD COLUMN IF NOT EXISTS effective_status text CHECK (length(effective_status) <= 200),
  ADD COLUMN IF NOT EXISTS evidence_required text CHECK (length(evidence_required) <= 1000),
  ADD COLUMN IF NOT EXISTS gap text CHECK (gap IN ('Yes', 'No', 'Pending'));
