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

These depend on `0000_bati_operational_access_functions.sql` and the organisation/RBAC foundation. The project also contains `0009_bati_self_service_organisation.sql` and `0010_organisation_scoped_rbac.sql`. Apply the documentation migration `0010_organisation_scoped_rbac.sql` after Drizzle migrations `0000`–`0009` and before `0011`. After applying it, run `verify_0010_organisation_scoped_rbac.sql`; it checks the role backfill, creator administrator membership, required helper functions and RLS enablement, then lists installed policies.

## Reports and Certification

Apply `0011_bati_reports_certification.sql` after the organisation-scoped RBAC migration. It creates the report snapshot and certification register tables with organisation-scoped RLS, audit triggers, revision protection and same-organisation report linking.

The application uses the authenticated Supabase client and existing JWT/RLS policies for reports and certification. (The server-side `SUPABASE_SERVICE_ROLE_KEY` is still required for sending user invitations; see the main README.) Evidence files remain in the private `bati-evidence` bucket and are opened with short-lived signed URLs.

Apply the repository's existing Drizzle migrations using the project's established migration workflow. Apply the documentation migration `0011` through the Supabase SQL migration process used for this project, and record it in the deployment's migration history. Do not re-run migrations already applied to the database.

## Canonical sectors

Apply `0013_canonical_sectors.sql` after `0012_platform_administration.sql`. It constrains organisation and assessment sectors to the approved BATI catalogue. Legacy values that do not exactly match a catalogue value (case-insensitive after trimming) are moved to `Needs review`; their original text is retained in `sector_original_value` for manual classification. `Needs review` is a migration-only state and is not accepted by new organisation or assessment inputs.

## Platform Administration

Apply `0012_platform_administration.sql` after `0011_bati_reports_certification.sql`. It creates the global `platform_settings` store, adds super-administrator read/write policies for platform profiles, role assignments and audit logs, and audits platform-role and settings changes. It also prevents removal of the final platform super-administrator.

The administrator pages are:
- BATI configuration: inspect the version-controlled methodology, service areas and control catalogue.
- User management: invite platform users and manage platform-level roles. Organisation-specific roles remain under each organisation's User Management page.
- Audit logs: search recent platform and organisation audit events.
- Settings: save global BATI platform preferences.

Apply the SQL through the project's established Supabase SQL migration process, after verifying earlier migrations are already applied. The application uses the authenticated Supabase client and RLS for these screens.

## Live scoring

Apply `0014_live_scoring.sql` after `0013_canonical_sectors.sql`. It adds the assessment reference date and testing reliability, evidence scores and review dates, a same-organisation/same-assessment evidence foreign-key guard, justified per-assessment OAS inputs, an immutable score-run ledger, and a debounced recomputation queue. The server scoring function uses the BATI v1.2 rules documented in `docs/phase-1-live-scoring.md`. Assessors with `assessment.update` can read live results; clients can read OAS inputs and the current score only after the assessment is Completed; full score history remains available to assessors and administrators. The `assessments.ces/eas/oas` summary fields are populated on completion, while in-progress results remain in the protected score-run ledger.

After applying the migration, configure the seeded golden-scenario assessment and run the authenticated integration test described in `docs/phase-1-live-scoring.md`. A skipped integration test does not verify database scoring or RLS.

## Operational inputs and control linkage

Apply `0015_operational_inputs_and_linkage.sql` after `0014_live_scoring.sql`. It adds incident containment deadlines and closure dates, remediation closure evidence, model monitoring status, assessment-scoped control links to the operational registers, auditable OAS suggestions/overrides, and persistence of critical incidents in immutable score history.

The migration's OAS save RPC independently recalculates the three live recommendations from the organisation's current registers and rejects stale/forged suggestions. A changed recommendation must be marked as an override and include a separate justification. Run `verify_0015_operational_inputs_and_linkage.sql` after applying the migration to confirm the new columns, RPCs, RLS and restricted direct-write privileges. See `docs/phase-2-operational-linkage.md` for the derivation rules and operational workflow.


## Formal release gate and sign-offs

Apply `0016_release_gate_and_signoffs.sql` after Phase 2. It adds the four ordered sign-off stages, signer permissions, result-snapshot hashes, a seven-condition release gate, invalidation/audit history, and read-only verification at `verify_0016_release_gate_and_signoffs.sql`. See `docs/phase-3-release-gate.md` for the stage permissions, release conditions and test instructions.

## Platform invitation acceptance

Apply `0017_platform_invitation_acceptance.sql` after `0012_platform_administration.sql` (and after `0010`). It adds `accept_platform_invitation`, which lets people invited from the platform administration screen (super administrator, assessor or client) accept their invitation. Before this migration, those invitations had no working acceptance path: `/accept-invitation` only handled organisation invitations, which require an organisation role.

The function applies the same safeguards as `accept_organisation_invitation`: a signed-in caller with a verified email, a matching unaccepted and unexpired invitation that is locked and used once, and privileges taken only from the invitation row. For assessor and client invitations that name an organisation, it adds a membership using that organisation's system role (assessor → Assessor, client → Viewer, the same mapping as the `0010` backfill) and never changes an existing membership. Super-administrator invitations grant the platform role only.

Run `verify_0017_platform_invitation_acceptance.sql` afterwards. It checks the function's security settings and grants, confirms the unique constraints the function relies on, and lists pending platform invitations that can now be accepted. Invitation emails sent before this change link to `/accept-invitation` without an invitation ID, so resend any that are still pending.

## Platform readiness fixes

Apply `0018_platform_readiness_fixes.sql` after `0017`. It fixes five defects found by end-to-end role testing: super administrators could not create assessments (missing history insert policy); every control evaluation failed on save (evidence id type); assigned assessors lacked the organisation permissions needed to store scores, add evidence, enter OAS inputs and sign; operational register edits invalidated completed assessments; and the last organisation administrator could remove or demote themselves. The file header describes each fix. It is safe to re-run.

## Issued reports and public verification

Apply `0019_issued_reports_and_verification.sql` after `0018`. It adds `bati_issued_reports`, a write-protected store of formally issued Board Reports, Assessment Reports and Trust Passports, and three functions:

- `issue_bati_report(assessment, type)` — requires the `assessment.update` permission, a Completed assessment and a READY release gate whose four sign-offs are bound to the current result snapshot. It freezes the organisation, assessment, methodology, result snapshot and sign-off chain into the report, gives it a `BATI-XXXX-XXXX-XXXX-XXXX` verification code, and writes an audit entry. Issuing the same report for the same snapshot again returns the existing code. Trust Passports are valid for 12 months.
- `revoke_bati_report(report, reason)` — organisation administrators only; the reason (10–1000 characters) is kept with the report.
- `verify_bati_report(code)` — callable without signing in. It returns only the public summary (organisation name, score, trust level, dates, sign-off roles and hashes), never the full report.

Organisation members with `assessment.read` can read their reports; nobody can insert, update or delete rows directly. PDFs are generated in the browser from the frozen copy, so a report always renders exactly as issued. The public verification page is `/verify?code=…`.

## Database performance and hardening

Apply `0020_database_performance_and_hardening.sql` after `0019`. It keeps every access rule the same and makes the database cheaper to query under load:

- Row-level security policies now evaluate the caller's identity and super-administrator check once per query instead of once per row, and three redundant read policies were removed.
- Indexes cover all 36 foreign keys that had none, plus the orderings the workspace loader uses; a duplicate remediation index was dropped.
- Anonymous callers can no longer execute internal `SECURITY DEFINER` helpers or trigger functions through the API; only `verify_bati_report` stays public. Signed-in users keep exactly the functions they could call before. Trigger functions are no longer callable directly (triggers still fire).
- `TRUNCATE`, `TRIGGER` and `REFERENCES` on public tables are revoked from `anon` and `authenticated`, including for future tables.

When adding a new `SECURITY DEFINER` function, add `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon;` and grant it only to the roles that need it. Postgres grants new functions to `PUBLIC` by default.

The application side of this change bounds the workspace loaders: score history loads summary columns only (current runs in full), history and release events are capped, queued score recomputations are processed a few at a time per page load, and per-assessment release-gate checks run at most four at a time.

## Deleting assessments

Apply `0021_delete_assessment.sql` after `0020`. It adds `delete_bati_assessment(assessment, confirmation)`, used by the delete button on the Assessments page. Only super administrators can call it, and the confirmation must match the assessment reference. It is refused while the assessment has issued reports that have not been revoked. It removes the assessment with its evaluations, the evidence records attached to it, score runs, sign-offs, release records, operational inputs, register links, assignments and history, and writes an audit entry. Organisations, members, registers and control-only evidence are kept. Score runs remain immutable otherwise: the guard allows a delete only while this function is deleting that run's assessment.

## Notifications

Apply `0022_notifications.sql` after `0021`. It adds `public.notifications`, filled automatically by database triggers when an assessor is assigned, an assessment is completed, a sign-off is recorded (the next stage's signers are told), all four sign-offs are complete, a sign-off is cleared because the result changed, reports are issued and a report is revoked. Users can read and mark as read only their own notifications. The person who caused an event is not notified, and repeats of the same kind for the same person and assessment within an hour are collapsed.

Each notification is also emailed through Resend using `pg_net`, unless the user turned email off under Settings. Emails are skipped (in-app only) until both are set:

1. A Vault secret named `resend_api_key`. Create it in the Supabase SQL editor (do not commit or share the key):
   `select vault.create_secret('re_your_key', 'resend_api_key');`
2. The platform setting **Notification email sender** (`notification_email_from`), e.g. `BATI <notifications@mail.yourdomain.com>`, on a domain verified in Resend.

`notifications.email_status` shows what happened: `queued` (handed to Resend), `disabled` (user opted out), `not_configured` (key or sender missing). Resend's response for a queued email is in `net._http_response` under `email_request_id` for a short time.

## Spreadsheet import of control scores

Apply `0023_import_evaluations.sql` after `0022`. It adds `import_bati_evaluations(assessment, rows)`, used by **Import from spreadsheet** on an assessment's controls page. It saves every row through `save_bati_evaluation` in a single transaction (all rows or none), with the caller's own permissions, and checks each row's revision so an import never overwrites a control someone changed after the file was checked. The browser reads the Excel or CSV file and validates every row before anything is sent.

## Assessment requests

Apply `0024_request_assessment.sql` after `0023`. It adds `request_bati_assessment`, used by **Request an assessment** on the Assessments page. Organisation administrators can create a Draft assessment for their own organisation (one per period), and every super administrator is notified. Only super administrators assign assessors and schedule the work, so scoring stays independent.

## Self-service organisations

Apply `0025_self_service_assessments.sql` after `0024`. Every organisation can now run its own assessments without a platform super administrator. Organisation administrators create, edit, complete, close and delete their organisation's assessments and assign their own members as assessors (anyone whose role allows assessment updates). Assigned members score controls; scoring, sign-off and report issuing already use organisation permissions.

`assessments.assurance_type` is `self` (scored by the organisation's own members) or `independent` (every assessor is a Backspace AI Trust assessor with no other role in the organisation, assigned by a platform super administrator). Organisations can tick "Request an independent assessor", which notifies the super administrators; once a Backspace assessor is assigned, the organisation can no longer change or delete that assessment. The label is stamped into every issued report (`report_data.assurance`, with the report hash recomputed) and returned by `verify_bati_report` as `assurance_type`. Reports issued before this migration are treated as independent, which they were.

`request_bati_assessment` (0024) is no longer used by the app; organisation administrators create assessments directly.

## Client profile and assessment governance

Apply `0026_client_profile_and_assessment_governance.sql` after `0025`. It adds the workbook's "Client Profile & Sign-Off" details:

- Organisation profile: legal name, trading name, regulated entity, regulators / licensing body, head office (and country). Organisation administrators edit it on the Organisations page through `update_organisation_profile`.
- Per assessment: assessment type (Initial, Periodic, Reassessment, Post-Remediation), prior assessment ID and prior BATI score, the eight-role assessment team, and the ten-element scope checklist. They are saved by `manage_bati_assessment`, which validates every value.
- Issued reports freeze the profile and these details (`report_data.client_profile` and `report_data.governance`); the report hash covers them.

The sign-off form is pre-filled with the workbook's standard attestation for each stage (editable).

## Board Report insights

Apply `0027_board_report_insights.sql` after `0026`. `bati_board_insights(assessment)` (not callable by users; used when a report is issued) returns, from the assessment's live records:

- the top 10 board priorities: applicable, scored controls ranked by Priority Index = (4 − control score) × risk weight × sector multiplier + finding severity (Critical 4, High 2, Medium 1) + highest linked AI system risk (Critical 4, High 3, Moderate 2, Low 1) × 1.5 + linked incidents, the same formula as the workbook's Control Engine and the Linkage Monitor, with evidence score, linked AI systems, open remediation and incidents;
- board attention indicators: critical findings, critical gate flags, open remediation, evidence coverage, controls assessed and overdue critical controls (critical controls past their due date at the reference date and not scored 4).

Issued Board Reports freeze it as `report_data.board`. The Board Report PDF adds the executive interpretation (with movement from the prior score), score composition with contributions, the attention indicators, the ten services, the top priorities and the workbook's recommended board decisions.

## Register fields from the workbook

Apply `0028_register_workbook_fields.sql` after `0027`. It adds the remaining BATI workbook register columns as optional, length-checked fields: AI inventory (purpose, decision impact, data sensitivity, autonomy, regulatory relevance, customer impact, vendor/model, approval date, notes), model register (purpose, developer, validation owner, training data, performance metric, fairness tested, explainability, last validation), vendors (AI service, data type, subprocessors, security assurance, contract, audit rights, incident SLA, exit plan, concentration risk, notes), incidents (category, customer/financial/regulatory impact, containment, regulatory assessment, notification, root cause analysis, lessons learned), remediation (finding, severity, root cause, notes) and evidence (document link, period, version, tested by, test date, notes). Enumerated fields use the workbook lists; document links must be http(s) addresses.

## Regulatory mapping fields and library

Apply `0029_regulatory_mapping_fields.sql` after `0028`. It adds the workbook's regulatory mapping columns (regulatory domain, source/instrument, applicability, obligation type, effective/status, evidence required, gap Yes/No/Pending). The Regulatory mapping page's "Load BATI regulatory library" button adds the workbook's eleven mappings (RM-001 to RM-011, `src/features/governance/regulatory-library.ts`) for the selected organisation under its row-level security, linked to their controls; existing references are not changed.

The register forms also no longer send null for required text columns left empty (description, owner and similar), which made such saves fail.

## Spreadsheet import: Primary AI ID and Primary Model ID

Apply `0030_import_primary_ai_and_model.sql` after `0029`. The import template has two more columns, Primary AI ID and Primary Model ID (references from the AI inventory and model register). `import_bati_evaluations(assessment, rows, links)` saves the evaluation rows and adds the control links in one transaction, refusing records from another organisation's registers. Links are only added, never removed.

## Prior results (History)

Apply `0031_prior_results.sql` after `0030`. Table `bati_prior_results` holds BATI results issued before the platform (the workbook's BATI History columns). Members with `assessment.read` can read them; organisation administrators add, edit and delete them. The History page plots them with issued results, marked "entered", and the assessment form suggests the latest one as the prior assessment when no completed platform assessment exists.

## AI governance RACI

Apply `0032_organisation_raci.sql` after `0031`. `organizations.raci` holds the organisation's RACI (empty means the workbook defaults in `src/features/governance/raci.ts`). Administrators save it with `update_organisation_raci`, which accepts only the workbook's 13 activities, 9 roles and the values R, A, C, I or R/A. The Organisations page shows and edits it.

## Copy forward, risk class per assessment, scope "Partial"

Apply `0033_copy_forward_and_risk_class.sql` after `0032`.

- `control_assessments.risk_class` (Critical, High, Standard, Low; NULL = methodology class) is the assessment's risk class for a control, as in the workbook's Control Engine. The scoring engine, Linkage Monitor and Board Report insights weight the control by it (2, 1.5, 1, 0.75). Whether a control is critical for the gate caps is unchanged.
- `copy_bati_assessment_inputs(target, source)` copies a completed assessment's answers (matched by control ID) and its AI system, model, incident and remediation links into an assessment that is not yet in review. Copied rows have `needs_confirmation = true`; saving a row through `save_bati_evaluation` with `needs_confirmation = false` confirms it. `manage_bati_assessment` refuses Pending Review or Completed while any copied answer is unconfirmed. Evidence is not copied because evidence records belong to one assessment.
- The scope check accepts Yes, No or Partial.
- The spreadsheet import functions (`import_bati_evaluations`) are dropped.

## Due-date and expiry reminders

Apply `0034_due_date_reminders.sql` after `0033`. It enables `pg_cron` and schedules `bati-due-reminders` daily at 04:47 UTC (07:47 Nairobi), which runs `bati_send_due_reminders()`.

- Items: open remediation actions by due date (to organisation administrators), requested evidence by due date and evidence by review date, and Scheduled or In Progress assessments by end date (to organisation administrators and the assessment's assigned assessors). Demo organisations are skipped.
- Each person gets at most one digest a day (notification kind `due_reminders`, emailed through `bati_notify` when email is configured), listing everything due within 7 days or overdue. It is sent only when an item is due in 7, 3 or 1 days, due today or became overdue yesterday, and on Mondays when anything is overdue.
- `bati_due_reminder_items(date)` returns the lines without sending, for checking. Neither function can be called by signed-in users.
- Turn reminders off with platform setting `reminders_enabled = 'false'`.

## Score lock and security log

Apply `0035_score_lock_and_security_log.sql` after `0034`, together with the app version that calls the scoring engine with the server key (both must go live at the same time; on the VPS run `deploy.sh` right after applying it).

- `persist_bati_score_run` and `clear_bati_current_score(_assessment_id, _source_revision, _actor)` run only for the service role. The app checks the user's `assessment.update` permission with their own session, then saves the computed result with the server key, naming the user, who is checked again in the function. Signed-in users can no longer save a score they made up. `latest_score_run_id` must point at a run of the same assessment. Table write grants on `assessment_score_runs` and `audit_logs` are revoked from `anon` and `authenticated`.
- `audit_logs` gains `category` (`security` or `activity`), `details`, `ip_address` and `user_agent`. Triggers record sign-ins (`auth.sessions`, with IP and browser), account creation and deletion, password and sign-in email changes (`auth.users`). Existing security-relevant actions are classified automatically. Deleting a user or organisation keeps its entries (references become empty).
- Organisation administrators can read their organisation's entries and their members' security events; super administrators read everything. The page is Audit logs (super administrators) and the bottom of Users (organisation administrators), with a CSV download.
- `bati-audit-retention` (monthly) deletes sign-in entries older than a year.
