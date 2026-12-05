-- BATI Phase 2: organisation-scoped RBAC and self-service onboarding
-- Review and apply through the project's managed database workflow.
-- This file is intentionally in docs/migrations (AGENTS.md reserves drizzle/ and supabase/migrations/ for Lovable).

CREATE TABLE IF NOT EXISTS public.organization_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  description text NOT NULL DEFAULT '',
  permissions text[] NOT NULL DEFAULT '{}',
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, slug),
  UNIQUE (organization_id, id),
  CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
  CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{1,79}$')
);

ALTER TABLE public.organization_members
  ADD COLUMN IF NOT EXISTS role_id uuid;

ALTER TABLE public.organization_members
  ADD CONSTRAINT organization_members_role_id_fkey
  FOREIGN KEY (organization_id, role_id)
  REFERENCES public.organization_roles(organization_id, id)
  ON DELETE RESTRICT;

ALTER TABLE public.user_invitations
  ADD COLUMN IF NOT EXISTS role_id uuid;

ALTER TABLE public.user_invitations
  ADD CONSTRAINT user_invitations_role_id_fkey
  FOREIGN KEY (organization_id, role_id)
  REFERENCES public.organization_roles(organization_id, id)
  ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS organization_roles_org_idx
  ON public.organization_roles(organization_id, is_active);
CREATE INDEX IF NOT EXISTS organization_members_role_idx
  ON public.organization_members(organization_id, role_id);
CREATE INDEX IF NOT EXISTS user_invitations_org_role_idx
  ON public.user_invitations(organization_id, role_id);

-- Profile rows must exist before any membership or audit foreign keys are written.
CREATE OR REPLACE FUNCTION public.bati_handle_new_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles(id, display_name)
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(BTRIM(NEW.raw_user_meta_data->>'display_name'), ''),
      NULLIF(SPLIT_PART(COALESCE(NEW.email, ''), '@', 1), ''),
      'User'
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

INSERT INTO public.profiles(id, display_name)
SELECT u.id,
       COALESCE(NULLIF(BTRIM(u.raw_user_meta_data->>'display_name'), ''),
                NULLIF(SPLIT_PART(COALESCE(u.email, ''), '@', 1), ''), 'User')
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS bati_auth_user_profile_created ON auth.users;
CREATE TRIGGER bati_auth_user_profile_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.bati_handle_new_auth_user();

-- Organisation-local permission checks. Platform super-admin remains a separate role.
CREATE OR REPLACE FUNCTION public.is_org_admin(_org uuid, _user uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_user, 'super_admin') OR EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.organization_roles r
      ON r.id = m.role_id AND r.organization_id = m.organization_id
    WHERE m.organization_id = _org
      AND m.user_id = _user
      AND r.slug = 'organisation_admin'
      AND r.is_active
  )
$$;

CREATE OR REPLACE FUNCTION public.has_org_permission(_org uuid, _permission text, _user uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_user, 'super_admin') OR EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.organization_roles r
      ON r.id = m.role_id AND r.organization_id = m.organization_id
    WHERE m.organization_id = _org
      AND m.user_id = _user
      AND r.is_active
      AND (_permission = ANY(r.permissions) OR 'manage_all' = ANY(r.permissions))
  )
$$;

-- Seed a private role set for every existing organisation.
INSERT INTO public.organization_roles(organization_id, name, slug, description, permissions, is_system)
SELECT o.id, seed.name, seed.slug, seed.description, seed.permissions, true
FROM public.organizations o
CROSS JOIN (VALUES
  ('Organisation Administrator','organisation_admin','Full administration of this organisation',ARRAY['manage_all']::text[]),
  ('Assessor','assessor','Conduct assigned assessments and manage permitted evidence',ARRAY['assessment.read','assessment.update','evidence.read','evidence.create','evidence.update','governance.read','reports.read']::text[]),
  ('Viewer','viewer','Read-only access to organisation reports and assessment results',ARRAY['assessment.read','evidence.read','governance.read','reports.read']::text[])
) AS seed(name,slug,description,permissions)
ON CONFLICT (organization_id, slug) DO NOTHING;

-- Backfill organisation creators as admins; map existing assessor/client memberships.
UPDATE public.organization_members m
SET role_id = r.id, updated_at = now()
FROM public.organization_roles r
JOIN public.organizations o ON o.id = r.organization_id
WHERE m.organization_id = o.id
  AND r.organization_id = m.organization_id
  AND (
    (o.self_service_creator_id = m.user_id AND r.slug = 'organisation_admin')
    OR (o.self_service_creator_id IS DISTINCT FROM m.user_id AND r.slug = CASE
      WHEN EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = m.user_id AND ur.role = 'assessor') THEN 'assessor'
      ELSE 'viewer' END)
  )
  AND m.role_id IS NULL;

-- Existing self-service creators who have no membership are repaired as administrators.
INSERT INTO public.organization_members(organization_id, user_id, role_id)
SELECT o.id, o.self_service_creator_id, r.id
FROM public.organizations o
JOIN public.organization_roles r
  ON r.organization_id = o.id AND r.slug = 'organisation_admin'
WHERE o.self_service_creator_id IS NOT NULL
ON CONFLICT (organization_id, user_id)
DO UPDATE SET role_id = EXCLUDED.role_id, updated_at = now();

ALTER TABLE public.organization_roles ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.organization_roles TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.organization_roles TO authenticated;
CREATE POLICY organization_roles_read ON public.organization_roles
  FOR SELECT TO authenticated USING (public.can_read_org(organization_id));
CREATE POLICY organization_roles_admin_insert ON public.organization_roles
  FOR INSERT TO authenticated WITH CHECK (public.is_org_admin(organization_id) AND created_by = auth.uid());
CREATE POLICY organization_roles_admin_update ON public.organization_roles
  FOR UPDATE TO authenticated USING (public.is_org_admin(organization_id) AND NOT is_system)
  WITH CHECK (public.is_org_admin(organization_id));
CREATE POLICY organization_roles_admin_delete ON public.organization_roles
  FOR DELETE TO authenticated USING (public.is_org_admin(organization_id) AND NOT is_system);

-- Replace broad member-management access with explicit organisation permission.
CREATE OR REPLACE FUNCTION public.can_manage_org_records(_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'super_admin')
    OR public.has_org_permission(_org, 'governance.update')
$$;

CREATE OR REPLACE FUNCTION public.create_bati_organisation(
  _request_id uuid, _name text, _sector text, _country text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  caller uuid := auth.uid();
  existing_owner uuid;
  admin_role uuid;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Sign in to create an organisation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id=caller AND email_confirmed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Confirm your email before creating an organisation';
  END IF;
  IF _request_id IS NULL OR _name IS NULL OR length(btrim(_name)) NOT BETWEEN 2 AND 150
     OR _sector IS NULL OR length(btrim(_sector)) NOT BETWEEN 2 AND 100
     OR _country IS NULL OR length(btrim(_country)) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Enter a valid organisation name, sector and country';
  END IF;

  INSERT INTO public.profiles(id, display_name)
  SELECT u.id, COALESCE(NULLIF(BTRIM(u.raw_user_meta_data->>'display_name'), ''),
                       NULLIF(SPLIT_PART(COALESCE(u.email, ''), '@', 1), ''), 'User')
  FROM auth.users u WHERE u.id = caller
  ON CONFLICT (id) DO NOTHING;

  PERFORM pg_advisory_xact_lock(hashtextextended(_request_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.organizations WHERE id=_request_id) THEN
    SELECT self_service_creator_id INTO existing_owner FROM public.organizations WHERE id=_request_id;
    IF existing_owner IS DISTINCT FROM caller THEN RAISE EXCEPTION 'Organisation request is unavailable'; END IF;
    RETURN _request_id;
  END IF;

  INSERT INTO public.organizations(id,name,sector,country,is_demo,self_service_creator_id)
  VALUES(_request_id,btrim(_name),btrim(_sector),btrim(_country),false,caller);

  INSERT INTO public.organization_roles(organization_id,name,slug,description,permissions,is_system,created_by)
  VALUES(_request_id,'Organisation Administrator','organisation_admin',
         'Full administration of this organisation',ARRAY['manage_all']::text[],true,caller)
  RETURNING id INTO admin_role;

  INSERT INTO public.organization_roles(organization_id,name,slug,description,permissions,is_system,created_by)
  VALUES
    (_request_id,'Assessor','assessor','Conduct assigned assessments and manage permitted evidence',
     ARRAY['assessment.read','assessment.update','evidence.read','evidence.create','evidence.update','governance.read','reports.read']::text[],true,caller),
    (_request_id,'Viewer','viewer','Read-only access to organisation reports and assessment results',
     ARRAY['assessment.read','evidence.read','governance.read','reports.read']::text[],true,caller);

  INSERT INTO public.organization_members(organization_id,user_id,role_id)
  VALUES(_request_id,caller,admin_role);

  INSERT INTO public.audit_logs(actor_id,organization_id,action)
  VALUES(caller,_request_id,'Created organisation and assigned Organisation Administrator');

  RETURN _request_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_bati_organisation(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_bati_organisation(uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_organisation_role(
  _organization_id uuid, _name text, _slug text, _description text, _permissions text[]
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid;
BEGIN
  IF NOT public.is_org_admin(_organization_id) THEN RAISE EXCEPTION 'Organisation administrator access required'; END IF;
  IF _name IS NULL OR length(btrim(_name)) NOT BETWEEN 2 AND 80
     OR _slug IS NULL OR _slug !~ '^[a-z0-9][a-z0-9_-]{1,79}$' THEN
    RAISE EXCEPTION 'Enter a valid role name and slug';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(_permissions,'{}')) p WHERE p NOT IN
    ('assessment.read','assessment.create','assessment.update','assessment.assign',
     'evidence.read','evidence.create','evidence.update','evidence.delete',
     'governance.read','governance.create','governance.update','governance.delete',
     'reports.read','users.read','users.invite','users.manage','roles.manage','settings.manage','manage_all')) THEN
    RAISE EXCEPTION 'Role contains an unsupported permission';
  END IF;
  INSERT INTO public.organization_roles(organization_id,name,slug,description,permissions,created_by)
  VALUES(_organization_id,btrim(_name),_slug,btrim(COALESCE(_description,'')),COALESCE(_permissions,'{}'),auth.uid())
  RETURNING id INTO new_id;
  INSERT INTO public.audit_logs(actor_id,organization_id,action)
  VALUES(auth.uid(),_organization_id,'Created organisation role: '||btrim(_name));
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_organisation_role(uuid,text,text,text,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organisation_role(uuid,text,text,text,text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_organisation_member_role(_organization_id uuid,_user_id uuid,_role_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE current_role text; target_role text; admins integer;
BEGIN
  IF NOT public.is_org_admin(_organization_id) THEN RAISE EXCEPTION 'Organisation administrator access required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_roles WHERE id=_role_id AND organization_id=_organization_id AND is_active) THEN
    RAISE EXCEPTION 'Choose an active role belonging to this organisation';
  END IF;
  SELECT r.slug INTO current_role FROM public.organization_members m
    JOIN public.organization_roles r ON r.id=m.role_id
    WHERE m.organization_id=_organization_id AND m.user_id=_user_id;
  SELECT slug INTO target_role FROM public.organization_roles WHERE id=_role_id;
  IF current_role='organisation_admin' AND target_role <> 'organisation_admin' THEN
    SELECT count(*) INTO admins FROM public.organization_members m
      JOIN public.organization_roles r ON r.id=m.role_id
      WHERE m.organization_id=_organization_id AND r.slug='organisation_admin' AND r.is_active;
    IF admins <= 1 THEN RAISE EXCEPTION 'An organisation must retain at least one administrator'; END IF;
  END IF;
  UPDATE public.organization_members SET role_id=_role_id,updated_at=now()
    WHERE organization_id=_organization_id AND user_id=_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation member not found'; END IF;
  INSERT INTO public.audit_logs(actor_id,organization_id,action)
  VALUES(auth.uid(),_organization_id,'Changed organisation member role');
END;
$$;
REVOKE ALL ON FUNCTION public.set_organisation_member_role(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_organisation_member_role(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_organisation_member(_organization_id uuid,_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE current_role text; admins integer;
BEGIN
  IF NOT public.is_org_admin(_organization_id) THEN RAISE EXCEPTION 'Organisation administrator access required'; END IF;
  SELECT r.slug INTO current_role FROM public.organization_members m
    JOIN public.organization_roles r ON r.id=m.role_id
    WHERE m.organization_id=_organization_id AND m.user_id=_user_id;
  IF current_role='organisation_admin' THEN
    SELECT count(*) INTO admins FROM public.organization_members m
      JOIN public.organization_roles r ON r.id=m.role_id
      WHERE m.organization_id=_organization_id AND r.slug='organisation_admin' AND r.is_active;
    IF admins <= 1 THEN RAISE EXCEPTION 'Transfer administrator access before removing this member'; END IF;
  END IF;
  DELETE FROM public.organization_members WHERE organization_id=_organization_id AND user_id=_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organisation member not found'; END IF;
  INSERT INTO public.audit_logs(actor_id,organization_id,action)
  VALUES(auth.uid(),_organization_id,'Removed organisation member');
END;
$$;
REVOKE ALL ON FUNCTION public.remove_organisation_member(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_organisation_member(uuid,uuid) TO authenticated;

-- Ensure a creator foreign key cannot fail merely because the profile trigger was absent historically.
ALTER TABLE public.organizations DROP CONSTRAINT IF EXISTS organizations_self_service_creator_id_fkey;
ALTER TABLE public.organizations ADD CONSTRAINT organizations_self_service_creator_id_fkey
  FOREIGN KEY(self_service_creator_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


CREATE OR REPLACE FUNCTION public.get_organisation_admin_data(_organization_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result jsonb;
BEGIN
  IF NOT public.is_org_admin(_organization_id) THEN RAISE EXCEPTION 'Organisation administrator access required'; END IF;
  SELECT jsonb_build_object(
    'roles', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.is_system DESC,r.name)
      FROM public.organization_roles r WHERE r.organization_id=_organization_id), '[]'::jsonb),
    'members', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'user_id',m.user_id,'role_id',m.role_id,'created_at',m.created_at,
      'display_name',p.display_name,'role_name',r.name,'role_slug',r.slug
    ) ORDER BY p.display_name)
      FROM public.organization_members m
      LEFT JOIN public.profiles p ON p.id=m.user_id
      LEFT JOIN public.organization_roles r ON r.id=m.role_id
      WHERE m.organization_id=_organization_id), '[]'::jsonb),
    'invitations', COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.created_at DESC)
      FROM public.user_invitations i WHERE i.organization_id=_organization_id AND i.accepted_at IS NULL), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_organisation_admin_data(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_organisation_admin_data(uuid) TO authenticated;

-- RLS helpers use SECURITY DEFINER to avoid recursive membership-policy evaluation.
DROP POLICY IF EXISTS organization_members_org_admin_read ON public.organization_members;
CREATE POLICY organization_members_org_admin_read ON public.organization_members
  FOR SELECT TO authenticated USING (
    user_id = auth.uid() OR public.is_org_admin(organization_id)
  );

DROP POLICY IF EXISTS user_invitations_org_admin_read ON public.user_invitations;
CREATE POLICY user_invitations_org_admin_read ON public.user_invitations
  FOR SELECT TO authenticated USING (
    invited_by = auth.uid() OR (organization_id IS NOT NULL AND public.is_org_admin(organization_id))
  );


CREATE OR REPLACE FUNCTION public.accept_organisation_invitation(_invitation_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  caller uuid := auth.uid();
  auth_email text;
  invitation public.user_invitations%ROWTYPE;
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
  IF invitation.organization_id IS NULL OR invitation.role_id IS NULL THEN
    RAISE EXCEPTION 'This invitation does not contain an organisation role';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_roles
      WHERE id=invitation.role_id AND organization_id=invitation.organization_id AND is_active) THEN
    RAISE EXCEPTION 'The invited organisation role is no longer available';
  END IF;

  INSERT INTO public.profiles(id,display_name)
  SELECT u.id, COALESCE(NULLIF(BTRIM(u.raw_user_meta_data->>'display_name'), ''),
      NULLIF(SPLIT_PART(COALESCE(u.email,''),'@',1),''),'User')
  FROM auth.users u WHERE u.id=caller
  ON CONFLICT(id) DO NOTHING;

  INSERT INTO public.organization_members(organization_id,user_id,role_id)
  VALUES(invitation.organization_id,caller,invitation.role_id)
  ON CONFLICT(organization_id,user_id)
  DO UPDATE SET role_id=EXCLUDED.role_id,updated_at=now();

  UPDATE public.user_invitations SET accepted_at=now(),updated_at=now()
    WHERE id=invitation.id;
  INSERT INTO public.audit_logs(actor_id,organization_id,action)
    VALUES(caller,invitation.organization_id,'Accepted organisation invitation');
  RETURN invitation.organization_id;
END;
$$;
REVOKE ALL ON FUNCTION public.accept_organisation_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_organisation_invitation(uuid) TO authenticated;


-- Apply resource-specific write permissions instead of treating assessment and
-- governance privileges as interchangeable.
DROP POLICY IF EXISTS ai_systems_insert ON public.ai_systems;
CREATE POLICY ai_systems_insert ON public.ai_systems FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id,'governance.create')
    AND created_by=(select auth.uid()) AND updated_by=(select auth.uid()));
DROP POLICY IF EXISTS ai_systems_update ON public.ai_systems;
CREATE POLICY ai_systems_update ON public.ai_systems FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id,'governance.update'))
  WITH CHECK (public.has_org_permission(organization_id,'governance.update') AND updated_by=(select auth.uid()));

DROP POLICY IF EXISTS models_insert ON public.model_registry;
CREATE POLICY models_insert ON public.model_registry FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id,'governance.create')
    AND created_by=(select auth.uid()) AND updated_by=(select auth.uid()));
DROP POLICY IF EXISTS models_update ON public.model_registry;
CREATE POLICY models_update ON public.model_registry FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id,'governance.update'))
  WITH CHECK (public.has_org_permission(organization_id,'governance.update') AND updated_by=(select auth.uid()));

DROP POLICY IF EXISTS vendors_insert ON public.vendors;
CREATE POLICY vendors_insert ON public.vendors FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id,'governance.create')
    AND created_by=(select auth.uid()) AND updated_by=(select auth.uid()));
DROP POLICY IF EXISTS vendors_update ON public.vendors;
CREATE POLICY vendors_update ON public.vendors FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id,'governance.update'))
  WITH CHECK (public.has_org_permission(organization_id,'governance.update') AND updated_by=(select auth.uid()));

DROP POLICY IF EXISTS incidents_insert ON public.incidents;
CREATE POLICY incidents_insert ON public.incidents FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id,'governance.create')
    AND created_by=(select auth.uid()) AND updated_by=(select auth.uid()));
DROP POLICY IF EXISTS incidents_update ON public.incidents;
CREATE POLICY incidents_update ON public.incidents FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id,'governance.update'))
  WITH CHECK (public.has_org_permission(organization_id,'governance.update') AND updated_by=(select auth.uid()));

DROP POLICY IF EXISTS remediation_insert ON public.remediation_actions;
CREATE POLICY remediation_insert ON public.remediation_actions FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id,'governance.create')
    AND created_by=(select auth.uid()) AND updated_by=(select auth.uid()));
DROP POLICY IF EXISTS remediation_update ON public.remediation_actions;
CREATE POLICY remediation_update ON public.remediation_actions FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id,'governance.update'))
  WITH CHECK (public.has_org_permission(organization_id,'governance.update') AND updated_by=(select auth.uid()));

DROP POLICY IF EXISTS regulations_insert ON public.regulatory_mappings;
CREATE POLICY regulations_insert ON public.regulatory_mappings FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id,'governance.create')
    AND created_by=(select auth.uid()) AND updated_by=(select auth.uid()));
DROP POLICY IF EXISTS regulations_update ON public.regulatory_mappings;
CREATE POLICY regulations_update ON public.regulatory_mappings FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id,'governance.update'))
  WITH CHECK (public.has_org_permission(organization_id,'governance.update') AND updated_by=(select auth.uid()));

DROP POLICY IF EXISTS evidence_insert ON public.evidence_records;
CREATE POLICY evidence_insert ON public.evidence_records FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id,'evidence.create')
    AND created_by=(select auth.uid()) AND updated_by=(select auth.uid()));
DROP POLICY IF EXISTS evidence_update ON public.evidence_records;
CREATE POLICY evidence_update ON public.evidence_records FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id,'evidence.update'))
  WITH CHECK (public.has_org_permission(organization_id,'evidence.update') AND updated_by=(select auth.uid()));

DROP POLICY IF EXISTS evidence_files_insert ON storage.objects;
CREATE POLICY evidence_files_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='bati-evidence'
    AND public.has_org_permission(((storage.foldername(name))[1])::uuid,'evidence.create'));
DROP POLICY IF EXISTS evidence_files_update ON storage.objects;
CREATE POLICY evidence_files_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id='bati-evidence'
    AND public.has_org_permission(((storage.foldername(name))[1])::uuid,'evidence.update'))
  WITH CHECK (bucket_id='bati-evidence'
    AND public.has_org_permission(((storage.foldername(name))[1])::uuid,'evidence.update'));


DROP POLICY IF EXISTS evidence_files_delete ON storage.objects;
CREATE POLICY evidence_files_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id='bati-evidence'
    AND public.has_org_permission(((storage.foldername(name))[1])::uuid,'evidence.delete'));
