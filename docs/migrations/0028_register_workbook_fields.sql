-- 0028_register_workbook_fields.sql
--
-- Register field parity with the BATI v1.2 workbook (AI Inventory, Model Register,
-- Vendor Register, Incident Register, Remediation and Evidence Register). Apply after 0027.
-- Every new column is optional and checked for length; enumerated workbook fields are
-- checked against the workbook's lists. Existing row-level security applies unchanged.

ALTER TABLE public.ai_systems
  ADD COLUMN IF NOT EXISTS purpose text CHECK (length(purpose) <= 1000),
  ADD COLUMN IF NOT EXISTS decision_impact text CHECK (length(decision_impact) <= 300),
  ADD COLUMN IF NOT EXISTS data_sensitivity text CHECK (length(data_sensitivity) <= 300),
  ADD COLUMN IF NOT EXISTS autonomy text CHECK (length(autonomy) <= 300),
  ADD COLUMN IF NOT EXISTS regulatory_relevance text CHECK (length(regulatory_relevance) <= 1000),
  ADD COLUMN IF NOT EXISTS customer_impact text CHECK (length(customer_impact) <= 1000),
  ADD COLUMN IF NOT EXISTS vendor_model text CHECK (length(vendor_model) <= 300),
  ADD COLUMN IF NOT EXISTS approval_date date,
  ADD COLUMN IF NOT EXISTS notes text CHECK (length(notes) <= 4000);

ALTER TABLE public.model_registry
  ADD COLUMN IF NOT EXISTS purpose text CHECK (length(purpose) <= 1000),
  ADD COLUMN IF NOT EXISTS developer text CHECK (length(developer) <= 300),
  ADD COLUMN IF NOT EXISTS validation_owner text CHECK (length(validation_owner) <= 300),
  ADD COLUMN IF NOT EXISTS training_data text CHECK (length(training_data) <= 1000),
  ADD COLUMN IF NOT EXISTS performance_metric text CHECK (length(performance_metric) <= 1000),
  ADD COLUMN IF NOT EXISTS fairness_tested text CHECK (fairness_tested IN ('Yes', 'No', 'Partial', 'N/A')),
  ADD COLUMN IF NOT EXISTS explainability text CHECK (explainability IN ('Yes', 'No', 'Partial', 'N/A')),
  ADD COLUMN IF NOT EXISTS last_validation_date date;

ALTER TABLE public.vendors
  ADD COLUMN IF NOT EXISTS ai_service text CHECK (length(ai_service) <= 1000),
  ADD COLUMN IF NOT EXISTS data_type text CHECK (length(data_type) <= 300),
  ADD COLUMN IF NOT EXISTS subprocessors text CHECK (length(subprocessors) <= 1000),
  ADD COLUMN IF NOT EXISTS security_assurance text CHECK (length(security_assurance) <= 1000),
  ADD COLUMN IF NOT EXISTS contract_status text CHECK (length(contract_status) <= 300),
  ADD COLUMN IF NOT EXISTS audit_rights text CHECK (length(audit_rights) <= 300),
  ADD COLUMN IF NOT EXISTS incident_sla text CHECK (length(incident_sla) <= 300),
  ADD COLUMN IF NOT EXISTS exit_plan text CHECK (length(exit_plan) <= 1000),
  ADD COLUMN IF NOT EXISTS concentration_risk text CHECK (length(concentration_risk) <= 300),
  ADD COLUMN IF NOT EXISTS notes text CHECK (length(notes) <= 4000);

ALTER TABLE public.incidents
  ADD COLUMN IF NOT EXISTS category text CHECK (length(category) <= 300),
  ADD COLUMN IF NOT EXISTS customer_impact text CHECK (length(customer_impact) <= 1000),
  ADD COLUMN IF NOT EXISTS financial_impact text CHECK (length(financial_impact) <= 1000),
  ADD COLUMN IF NOT EXISTS regulatory_impact text CHECK (length(regulatory_impact) <= 1000),
  ADD COLUMN IF NOT EXISTS containment text CHECK (length(containment) <= 2000),
  ADD COLUMN IF NOT EXISTS regulatory_assessment text CHECK (length(regulatory_assessment) <= 2000),
  ADD COLUMN IF NOT EXISTS notification text CHECK (length(notification) <= 2000),
  ADD COLUMN IF NOT EXISTS root_cause_analysis text CHECK (length(root_cause_analysis) <= 4000),
  ADD COLUMN IF NOT EXISTS lessons_learned text CHECK (length(lessons_learned) <= 4000);

ALTER TABLE public.remediation_actions
  ADD COLUMN IF NOT EXISTS finding text CHECK (length(finding) <= 2000),
  ADD COLUMN IF NOT EXISTS severity text CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
  ADD COLUMN IF NOT EXISTS root_cause text CHECK (length(root_cause) <= 2000),
  ADD COLUMN IF NOT EXISTS notes text CHECK (length(notes) <= 4000);

ALTER TABLE public.evidence_records
  ADD COLUMN IF NOT EXISTS document_link text CHECK (length(document_link) <= 2000 AND document_link ~* '^https?://'),
  ADD COLUMN IF NOT EXISTS period text CHECK (length(period) <= 120),
  ADD COLUMN IF NOT EXISTS version text CHECK (length(version) <= 80),
  ADD COLUMN IF NOT EXISTS tested_by text CHECK (length(tested_by) <= 300),
  ADD COLUMN IF NOT EXISTS test_date date,
  ADD COLUMN IF NOT EXISTS notes text CHECK (length(notes) <= 4000);
