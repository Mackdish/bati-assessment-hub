-- BATI platform administration: global preferences and platform-admin read/write policies.
-- Apply after docs/migrations/0011_bati_reports_certification.sql.

CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (char_length(trim(key)) BETWEEN 1 AND 120)
);
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.platform_settings TO authenticated;
DROP POLICY IF EXISTS platform_settings_admin_read ON public.platform_settings;
CREATE POLICY platform_settings_admin_read ON public.platform_settings
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));
DROP POLICY IF EXISTS platform_settings_admin_insert ON public.platform_settings;
CREATE POLICY platform_settings_admin_insert ON public.platform_settings
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'super_admin') AND updated_by = (select auth.uid()));
DROP POLICY IF EXISTS platform_settings_admin_update ON public.platform_settings;
CREATE POLICY platform_settings_admin_update ON public.platform_settings
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin') AND updated_by = (select auth.uid()));

-- Platform administrators can inspect platform identities and role assignments.
DROP POLICY IF EXISTS profiles_platform_admin_read ON public.profiles;
CREATE POLICY profiles_platform_admin_read ON public.profiles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));
DROP POLICY IF EXISTS user_roles_platform_admin_read ON public.user_roles;
CREATE POLICY user_roles_platform_admin_read ON public.user_roles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));
DROP POLICY IF EXISTS user_roles_platform_admin_insert ON public.user_roles;
CREATE POLICY user_roles_platform_admin_insert ON public.user_roles
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'super_admin'));
DROP POLICY IF EXISTS user_roles_platform_admin_delete ON public.user_roles;
CREATE POLICY user_roles_platform_admin_delete ON public.user_roles
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));
DROP POLICY IF EXISTS audit_logs_platform_admin_read ON public.audit_logs;
CREATE POLICY audit_logs_platform_admin_read ON public.audit_logs
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin'));

CREATE OR REPLACE FUNCTION public.guard_platform_super_admin_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE remaining integer;
BEGIN
  IF TG_OP = 'DELETE' AND OLD.role = 'super_admin' THEN
    SELECT count(*) INTO remaining FROM public.user_roles
      WHERE role = 'super_admin' AND user_id <> OLD.user_id;
    IF remaining = 0 THEN
      RAISE EXCEPTION 'BATI must retain at least one platform super administrator';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS user_roles_super_admin_guard ON public.user_roles;
CREATE TRIGGER user_roles_super_admin_guard
  BEFORE DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.guard_platform_super_admin_role();

CREATE OR REPLACE FUNCTION public.audit_platform_role_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_user uuid; target_role text; verb text;
BEGIN
  target_user := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
  target_role := CASE WHEN TG_OP = 'DELETE' THEN OLD.role::text ELSE NEW.role::text END;
  verb := CASE WHEN TG_OP = 'DELETE' THEN 'Removed platform role ' ELSE 'Granted platform role ' END;
  INSERT INTO public.audit_logs(actor_id, organization_id, action)
  VALUES(auth.uid(), NULL, verb || target_role || ' for user ' || target_user::text);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS user_roles_platform_audit ON public.user_roles;
CREATE TRIGGER user_roles_platform_audit
  AFTER INSERT OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.audit_platform_role_change();

CREATE OR REPLACE FUNCTION public.audit_platform_setting_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.audit_logs(actor_id, organization_id, action)
  VALUES(auth.uid(), NULL, 'Updated platform setting ' || NEW.key);
  RETURN NEW;
END;
  $$;
DROP TRIGGER IF EXISTS platform_settings_audit ON public.platform_settings;
CREATE TRIGGER platform_settings_audit
  AFTER INSERT OR UPDATE ON public.platform_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_platform_setting_change();

INSERT INTO public.platform_settings(key,value,description)
VALUES
 ('platform_name','Backspace AI Trust','Name displayed across BATI.'),
 ('support_email','','Contact address shown to platform users.'),
 ('default_invitation_validity_days','7','Default invitation lifetime in days.'),
 ('maintenance_mode','false','Whether the platform is in maintenance mode.'),
 ('allow_self_service_organisations','true','Whether customers may create organisations.')
ON CONFLICT(key) DO NOTHING;
