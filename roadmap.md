# Phase 1 BATI roadmap
- [x] Verify publishing output: production build emits the Worker and public assets under `dist`; generated asset paths and retained Cloudflare variables checked.
- [x] Shared enterprise layout and three demonstration dashboards
- [ ] Cloud schema, organisation isolation and role-based access
- [ ] Sign-in, password recovery and invitation acceptance
- [ ] Organisation management, user invitations and settings
- [ ] Verify flows and tests
- [ ] Workbook-specific dimensions: workbook supplied; integration remains in the Phase 1 backlog

- [x] Repair missing destination routes and verify dashboard navigation (16 tests; desktop/mobile and temporary signed-in administrator checked)

# Phase 2
- [x] Import exact workbook methodology and 120 controls
- [x] Assessment lifecycle, assignments and history
- [x] Assessor input autosave and completion tracking
- [ ] Complete remaining organisation, assessor and account management screens
- [ ] Add evidence files and governance registers for AI systems, models, vendors, incidents, remediation and regulations
- [ ] Add progress reporting, read-only methodology configuration and audit views
- [ ] Add invitation acceptance and password recovery
- [ ] Verify role-scoped live workflows, demo navigation and regression tests

# Landing page replacement
- [x] Replace the public demo dashboard with a system landing page
- [x] Retire demo URLs and verify landing page and sign-in navigation (31 tests; desktop, mobile and sign-in links verified)

# Self-service accounts and organisations
- [x] Add organisation-scoped administrator, assessor, viewer and custom-role model (migration drafted in docs/migrations/0010_organisation_scoped_rbac.sql)
- [x] Add organisation creator profile repair and automatic profile trigger
- [x] Assign organisation creator the organisation administrator role atomically
- [x] Add role creation, member role assignment, removal and last-administrator protection
- [x] Add organisation-scoped invitations and verified invitation acceptance
- [x] Add organisation member, role and pending invitation management UI
- [ ] Apply and verify migration against the managed Supabase database
- [ ] Run full build, lint, unit and authenticated RLS integration tests
- [ ] Add edit/deactivate/delete workflows for custom roles and invitation revocation

# Reported configuration error
- [x] Add public-only browser connection fallback for missing build injection; configuration and navigation tests pass (20), preview sign-in renders and build is OK. Live verification awaits publishing this change.
- [x] Repair existing preview type errors and verify landing page, sign-in and sign-up rendering (39 tests; build OK; browser pages and image checked)
- [x] Clarify build-time browser configuration versus runtime variables and supported publishing (external Cloudflare deployment not changed or verified)

# Scoring, release and outputs (planned; prompt phases 0–6, separate from the Phase 1–2 numbering above)
Prompts for each phase: bati-build-prompts.md. Scoring engine: docs/bati-scoring-notes.md.
Open decisions before Phase 1: overdue critical cap (59 vs 69); whether a satisfied critical control can count as overdue.

- [x] Scoring engine with workbook parity tests (branch feature/bati-scoring-engine)
- [ ] 0. Foundations: apply RBAC migration, RLS integration tests, constrain sector to the 7 valid values
- [ ] 1. Live scoring: evidence scores, OAS and testing-reliability inputs, stored immutable results, results page
- [ ] 2. Operational inputs: derive OAS from registers, incident containment gate, linkage monitor and priority index
- [ ] 3. Release gate (7 conditions) and four ordered sign-offs with invalidation on change
- [ ] 4. Board Report, Assessment Report and Trust Passport as PDFs from stored snapshots; public verification page
- [ ] 5. Score history and trend; remediation simulator that never writes to live data
- [ ] 6. Hardening: accessibility, evidence file security, data protection, CI, README
