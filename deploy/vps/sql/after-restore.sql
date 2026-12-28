-- Run on the self-hosted database after the restore (02-restore.sh does this).
-- A database dump leaves out policies and triggers on Supabase's own auth and storage tables,
-- scheduled jobs and Vault secrets. These are BATI's, taken from the live project.
-- Placeholder :'bati_url' is the public address, e.g. https://bati-index.com.

-- Evidence file access, by organisation folder (storage.objects).
DROP POLICY IF EXISTS evidence_files_read ON storage.objects;
CREATE POLICY evidence_files_read ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated
  USING (bucket_id = 'bati-evidence' AND public.can_read_org(((storage.foldername(name))[1])::uuid));
DROP POLICY IF EXISTS evidence_files_insert ON storage.objects;
CREATE POLICY evidence_files_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bati-evidence' AND public.has_org_permission(((storage.foldername(name))[1])::uuid, 'evidence.create'));
DROP POLICY IF EXISTS evidence_files_update ON storage.objects;
CREATE POLICY evidence_files_update ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated
  USING (bucket_id = 'bati-evidence' AND public.has_org_permission(((storage.foldername(name))[1])::uuid, 'evidence.update'))
  WITH CHECK (bucket_id = 'bati-evidence' AND public.has_org_permission(((storage.foldername(name))[1])::uuid, 'evidence.update'));
DROP POLICY IF EXISTS evidence_files_delete ON storage.objects;
CREATE POLICY evidence_files_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated
  USING (bucket_id = 'bati-evidence' AND public.has_org_permission(((storage.foldername(name))[1])::uuid, 'evidence.delete'));

-- Profiles and default roles for new sign-ups.
DROP TRIGGER IF EXISTS bati_auth_user_profile_created ON auth.users;
CREATE TRIGGER bati_auth_user_profile_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.bati_handle_new_auth_user();
DROP TRIGGER IF EXISTS on_auth_user_created_bati ON auth.users;
CREATE TRIGGER on_auth_user_created_bati AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_bati_user();

-- Daily due-date reminders (migration 0034), 04:47 UTC = 07:47 Nairobi.
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'bati-due-reminders';
SELECT cron.schedule('bati-due-reminders', '47 4 * * *', $$SELECT public.bati_send_due_reminders();$$);

-- Links in notification emails point at this server.
UPDATE public.platform_settings SET value = :'bati_url' WHERE key = 'app_base_url';

-- Old sign-in sessions were issued by the cloud project; everyone signs in again here.
DELETE FROM auth.sessions;
DELETE FROM auth.refresh_tokens;
