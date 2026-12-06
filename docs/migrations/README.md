# BATI governance module migrations

The seven operational modules reuse their existing organisation-scoped SQL migrations; do not create duplicate tables.

| Module | Existing migration | Table |
|---|---|---|
| AI Inventory | `drizzle/migrations/0001_bati_ai_inventory.sql` | `ai_systems` |
| Model Register | `drizzle/migrations/0002_bati_model_register.sql` | `model_registry` |
| Vendor Management | `drizzle/migrations/0003_bati_vendor_management.sql` | `vendors` |
| Incident Management | `drizzle/migrations/0004_bati_incident_management.sql` | `incidents` |
| Remediation | `drizzle/migrations/0005_bati_remediation_actions.sql` | `remediation_actions` |
| Regulatory Mapping | `drizzle/migrations/0006_bati_regulatory_mapping.sql` | `regulatory_mappings` |
| Evidence Management | `drizzle/migrations/0007_bati_evidence_records.sql` and `0008_bati_evidence_file_access.sql` | `evidence_records`, private `bati-evidence` storage policies |

These depend on `0000_bati_operational_access_functions.sql` and the organisation/RBAC foundation. The project also contains `0009_bati_self_service_organisation.sql` and `0010_organisation_scoped_rbac.sql`.

## Reports and Certification

Apply `0011_bati_reports_certification.sql` after the organisation-scoped RBAC migration. It creates the report snapshot and certification register tables with organisation-scoped RLS, audit triggers, revision protection and same-organisation report linking.

The application uses the authenticated Supabase client and existing JWT/RLS policies. No service-role key is required. Evidence files remain in the private `bati-evidence` bucket and are opened with short-lived signed URLs.

Apply the repository's existing Drizzle migrations using the project's established migration workflow. Apply the documentation migration `0011` through the Supabase SQL migration process used for this project, and record it in the deployment's migration history. Do not re-run migrations already applied to the database.
