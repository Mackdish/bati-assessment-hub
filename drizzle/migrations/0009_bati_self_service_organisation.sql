ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS self_service_creator_id uuid REFERENCES public.profiles(id);
CREATE INDEX IF NOT EXISTS organizations_self_service_creator_idx ON public.organizations(self_service_creator_id);
CREATE OR REPLACE FUNCTION public.create_bati_organisation(_request_id uuid, _name text, _sector text, _country text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller uuid := auth.uid(); existing_owner uuid;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Sign in to create an organisation'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id=caller AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Confirm your email before creating an organisation'; END IF;
  IF _request_id IS NULL OR _name IS NULL OR length(btrim(_name)) NOT BETWEEN 2 AND 150 OR _sector IS NULL OR length(btrim(_sector)) NOT BETWEEN 2 AND 100 OR _country IS NULL OR length(btrim(_country)) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Enter a valid organisation name, sector and country'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_request_id::text,0));
  IF EXISTS(SELECT 1 FROM public.organizations WHERE id=_request_id) THEN
    SELECT self_service_creator_id INTO existing_owner FROM public.organizations WHERE id=_request_id;
    IF existing_owner IS DISTINCT FROM caller THEN RAISE EXCEPTION 'Organisation request is unavailable'; END IF;
    RETURN _request_id;
  END IF;
  INSERT INTO public.organizations(id,name,sector,country,is_demo,self_service_creator_id) VALUES(_request_id,btrim(_name),btrim(_sector),btrim(_country),false,caller);
  INSERT INTO public.organization_members(organization_id,user_id) VALUES(_request_id,caller);
  INSERT INTO public.user_roles(user_id,role) VALUES(caller,'client') ON CONFLICT(user_id,role) DO NOTHING;
  INSERT INTO public.audit_logs(actor_id,organization_id,action) VALUES(caller,_request_id,'Created organisation through self-service');
  RETURN _request_id;
END $$;
REVOKE ALL ON FUNCTION public.create_bati_organisation(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_bati_organisation(uuid,text,text,text) TO authenticated;
COMMENT ON FUNCTION public.create_bati_organisation(uuid,text,text,text) IS 'Verified self-service onboarding: fixed client role, caller-only membership, atomic idempotent organisation creation; never trusts metadata for privileges.';