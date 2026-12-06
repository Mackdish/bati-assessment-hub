DROP POLICY IF EXISTS controls_read ON public.controls;
DROP POLICY IF EXISTS services_read ON public.assessment_services;
DROP POLICY IF EXISTS methodology_read ON public.methodology_versions;

CREATE OR REPLACE FUNCTION public.has_workspace_access()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.organization_members WHERE user_id = auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.has_workspace_access() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_workspace_access() TO authenticated, service_role;

CREATE POLICY controls_read ON public.controls FOR SELECT TO authenticated USING ((select public.has_workspace_access()));
CREATE POLICY services_read ON public.assessment_services FOR SELECT TO authenticated USING ((select public.has_workspace_access()));
CREATE POLICY methodology_read ON public.methodology_versions FOR SELECT TO authenticated USING ((select public.has_workspace_access()));