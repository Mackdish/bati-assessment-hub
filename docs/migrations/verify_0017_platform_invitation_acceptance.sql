-- Read-only verification for 0017_platform_invitation_acceptance.sql.
-- Every boolean column in the first result should be true.
SELECT
  to_regprocedure('public.accept_platform_invitation(uuid)') IS NOT NULL AS rpc_exists,
  p.prosecdef AS security_definer,
  COALESCE(array_to_string(p.proconfig, ',') LIKE '%search_path=public%', false) AS search_path_pinned,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
  NOT has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_cannot_execute
FROM pg_proc p
WHERE p.oid = to_regprocedure('public.accept_platform_invitation(uuid)');

-- The ON CONFLICT targets used by the function must be backed by unique constraints.
SELECT
  EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class c ON c.oid = i.indrelid
    WHERE c.oid = 'public.user_roles'::regclass AND i.indisunique
      AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
           FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum = ANY(i.indkey))
          = ARRAY['role','user_id']
  ) AS user_roles_unique_user_role,
  EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class c ON c.oid = i.indrelid
    WHERE c.oid = 'public.organization_members'::regclass AND i.indisunique
      AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
           FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum = ANY(i.indkey))
          = ARRAY['organization_id','user_id']
  ) AS organization_members_unique_org_user;

-- Pending platform invitations that can now be accepted (role_id IS NULL).
SELECT id, lower(email) AS email, role, organization_id, expires_at
FROM public.user_invitations
WHERE role_id IS NULL AND accepted_at IS NULL AND expires_at > now()
ORDER BY created_at DESC;
