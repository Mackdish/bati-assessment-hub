# Organisation-scoped access control

BATI keeps platform administration separate from organisation administration.

## Roles
- `super_admin` is a platform role held only in `public.user_roles`.
- Every organisation receives its own `organisation_admin`, `assessor`, and `viewer` role records.
- Organisation administrators can create custom roles with explicit permission keys and assign them to members.
- A member's organisation role is stored on `public.organization_members.role_id`; a role in one organisation cannot be assigned in another.

## Permission keys
`assessment.read`, `assessment.create`, `assessment.update`, `assessment.assign`,
`evidence.read`, `evidence.create`, `evidence.update`, `evidence.delete`,
`governance.read`, `governance.create`, `governance.update`, `governance.delete`,
`reports.read`, `users.read`, `users.invite`, `users.manage`, `roles.manage`,
`settings.manage`, and `manage_all`.

## Included application workflows
- Organisation creation provisions a missing profile, creates the organisation and default roles, and assigns the creator as its first organisation administrator in one database transaction.
- Organisation administrators can inspect members and roles, create custom roles, invite members with a selected organisation role, change member roles, and remove members.
- The database prevents removing or demoting the last active organisation administrator.
- Invitation acceptance verifies the signed-in user's confirmed email against the pending invitation and assigns only that invitation's organisation and role.
- The invitation route is `/accept-invitation?invitation=<invitation-id>`.

## Migration
Review `docs/migrations/0010_organisation_scoped_rbac.sql` against the target Supabase schema, then apply it through the Lovable-managed database workflow. The repository's `AGENTS.md` reserves `drizzle/migrations` and `supabase/migrations` for Lovable-managed schema changes, so this SQL is supplied as a reviewable migration artifact and is not automatically applied by this branch.

Apply only after confirming migrations 0000–0009 are already present. The migration depends on the existing BATI tables and helper functions, including `organizations`, `organization_members`, `user_invitations`, `profiles`, `user_roles`, `audit_logs`, `ai_systems`, `model_registry`, `vendors`, `incidents`, `remediation_actions`, `regulatory_mappings`, `evidence_records`, `can_read_org`, `has_role`, and the storage bucket `bati-evidence`.

## Verification checklist
1. Apply the migration in a non-production environment.
2. Register and verify a new user; confirm a profile row is created.
3. Create an organisation; confirm the creator is assigned `organisation_admin` and receives no platform `super_admin` role.
4. Invite another email with the assessor role; accept using that verified email.
5. Confirm the member appears with the selected role.
6. Confirm role changes and removal are audited and that the last administrator cannot be demoted or removed.
7. Attempt cross-organisation role reads, assignments, and invitations; each must be denied.
8. Run the app build, lint, unit tests, and authenticated Supabase RLS integration tests.
