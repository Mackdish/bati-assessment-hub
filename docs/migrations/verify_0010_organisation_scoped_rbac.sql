-- Read-only verification for docs/migrations/0010_organisation_scoped_rbac.sql.
-- Run after applying migration 0010. Raises an exception if a required invariant is missing.
DO $$
DECLARE
  missing text[] := ARRAY[]::text[];
  unassigned_members bigint;
  creators_without_admin bigint;
BEGIN
  IF to_regclass('public.organization_roles') IS NULL THEN
    missing := array_append(missing, 'organization_roles table');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='organization_members' AND column_name='role_id'
  ) THEN
    missing := array_append(missing, 'organization_members.role_id');
  END IF;
  IF to_regprocedure('public.is_org_admin(uuid,uuid)') IS NULL THEN
    missing := array_append(missing, 'is_org_admin(uuid,uuid)');
  END IF;
  IF to_regprocedure('public.has_org_permission(uuid,text,uuid)') IS NULL THEN
    missing := array_append(missing, 'has_org_permission(uuid,text,uuid)');
  END IF;
  IF to_regprocedure('public.set_organisation_member_role(uuid,uuid,uuid)') IS NULL THEN
    missing := array_append(missing, 'set_organisation_member_role');
  END IF;
  IF to_regprocedure('public.remove_organisation_member(uuid,uuid)') IS NULL THEN
    missing := array_append(missing, 'remove_organisation_member');
  END IF;
  IF to_regprocedure('public.create_bati_organisation(uuid,text,text,text)') IS NULL THEN
    missing := array_append(missing, 'create_bati_organisation');
  END IF;

  IF to_regclass('public.organization_members') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='organization_members' AND column_name='role_id') THEN
    SELECT count(*) INTO unassigned_members FROM public.organization_members WHERE role_id IS NULL;
    IF unassigned_members > 0 THEN
      missing := array_append(missing, format('%s organisation memberships without a role', unassigned_members));
    END IF;
  END IF;

  IF to_regclass('public.organizations') IS NOT NULL AND to_regclass('public.organization_roles') IS NOT NULL THEN
    SELECT count(*) INTO creators_without_admin
    FROM public.organizations o
    WHERE o.self_service_creator_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.organization_members m
        JOIN public.organization_roles r
          ON r.organization_id=m.organization_id AND r.id=m.role_id
        WHERE m.organization_id=o.id
          AND m.user_id=o.self_service_creator_id
          AND r.slug='organisation_admin' AND r.is_active
      );
    IF creators_without_admin > 0 THEN
      missing := array_append(missing, format('%s organisation creators without an administrator membership', creators_without_admin));
    END IF;
  END IF;

  IF to_regclass('public.organization_roles') IS NOT NULL
     AND NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.organization_roles'::regclass) THEN
    missing := array_append(missing, 'RLS enabled on organization_roles');
  END IF;

  IF cardinality(missing) > 0 THEN
    RAISE EXCEPTION 'Organisation RBAC verification failed: %', array_to_string(missing, '; ');
  END IF;
  RAISE NOTICE 'Organisation RBAC verification passed';
END;
$$;

-- Inspect installed policy coverage after the invariant check.
SELECT schemaname, tablename, policyname, cmd
FROM pg_policies
WHERE schemaname='public'
  AND tablename IN (
    'organization_roles','organization_members','user_invitations',
    'ai_systems','model_registry','vendors','incidents',
    'remediation_actions','regulatory_mappings','evidence_records'
  )
ORDER BY tablename, policyname;
