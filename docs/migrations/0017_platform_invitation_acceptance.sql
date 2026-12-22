-- 0017: Accept platform invitations (super_admin / assessor / client).
--
-- Platform invitations are created by the platform administration screen
-- (inviteUser server function). They carry an app_role and an optional
-- organisation, but no organisation role_id, so accept_organisation_invitation
-- (0010) correctly rejects them. Before this migration there was no supported
-- way to accept them.
--
-- Rules (mirror 0010 accept_organisation_invitation):
--   * caller must be signed in with a VERIFIED email (auth.users.email_confirmed_at);
--   * invitation must match that email, be unaccepted, unexpired and a platform
--     invitation (role_id IS NULL); it is locked FOR UPDATE so it is single-use;
--   * privileges come only from the invitation row, never from user metadata.
--
-- Effects:
--   * grants the invited platform role in user_roles (idempotent);
--   * if the invitation names an organisation and the role is assessor or
--     client, adds an organisation membership using that organisation's
--     system role, using the same mapping as the 0010 backfill:
--       assessor -> 'assessor', client -> 'viewer'.
--     An existing membership is left unchanged so an organisation role is
--     never downgraded by a platform invitation;
--   * super_admin invitations grant the platform role only (super administrators
--     already have platform-wide access);
--   * marks the invitation accepted and writes an audit log entry.
--
-- Depends on: 0010_organisation_scoped_rbac.sql, 0012_platform_administration.sql.
-- Apply once, then run verify_0017_platform_invitation_acceptance.sql.

CREATE OR REPLACE FUNCTION public.accept_platform_invitation(_invitation_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  caller uuid := auth.uid();
  auth_email text;
  invitation public.user_invitations%ROWTYPE;
  org_role_slug text;
  org_role uuid;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Sign in to accept this invitation'; END IF;
  SELECT lower(email) INTO auth_email FROM auth.users
    WHERE id=caller AND email_confirmed_at IS NOT NULL;
  IF auth_email IS NULL THEN RAISE EXCEPTION 'A verified email address is required'; END IF;

  SELECT * INTO invitation FROM public.user_invitations
    WHERE id=_invitation_id AND lower(email)=auth_email
      AND accepted_at IS NULL AND expires_at > now()
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation is invalid, expired or already accepted'; END IF;
  IF invitation.role_id IS NOT NULL THEN
    RAISE EXCEPTION 'This is an organisation invitation; open it from your organisation invitation link';
  END IF;

  IF invitation.organization_id IS NOT NULL AND invitation.role <> 'super_admin' THEN
    org_role_slug := CASE invitation.role WHEN 'assessor' THEN 'assessor' ELSE 'viewer' END;
    SELECT id INTO org_role FROM public.organization_roles
      WHERE organization_id=invitation.organization_id AND slug=org_role_slug
        AND is_system AND is_active;
    IF org_role IS NULL THEN
      RAISE EXCEPTION 'The invited organisation role is no longer available';
    END IF;
  END IF;

  INSERT INTO public.profiles(id,display_name)
  SELECT u.id, COALESCE(NULLIF(BTRIM(u.raw_user_meta_data->>'display_name'), ''),
      NULLIF(SPLIT_PART(COALESCE(u.email,''),'@',1),''),'User')
  FROM auth.users u WHERE u.id=caller
  ON CONFLICT(id) DO NOTHING;

  INSERT INTO public.user_roles(user_id,role)
  VALUES(caller,invitation.role)
  ON CONFLICT(user_id,role) DO NOTHING;

  IF org_role IS NOT NULL THEN
    INSERT INTO public.organization_members(organization_id,user_id,role_id)
    VALUES(invitation.organization_id,caller,org_role)
    ON CONFLICT(organization_id,user_id) DO NOTHING;
  END IF;

  UPDATE public.user_invitations SET accepted_at=now(),updated_at=now()
    WHERE id=invitation.id;
  INSERT INTO public.audit_logs(actor_id,organization_id,action)
    VALUES(caller,invitation.organization_id,'Accepted platform invitation ('||invitation.role||')');

  RETURN jsonb_build_object('role',invitation.role,'organization_id',invitation.organization_id);
END;
$$;
REVOKE ALL ON FUNCTION public.accept_platform_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_platform_invitation(uuid) TO authenticated;
