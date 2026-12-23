# BATI email templates

Branded versions of the Supabase Auth emails. Paste each one into
**Supabase → Authentication → Emails → Templates**, replacing the default
body, and set the subject shown below.

| Supabase template | File | Subject |
| --- | --- | --- |
| Invite user | `invite-user.html` | You've been invited to BATI |
| Confirm signup | `confirm-signup.html` | Confirm your email address for BATI |
| Reset password | `reset-password.html` | Reset your BATI password |

The templates use Supabase's `{{ .ConfirmationURL }}` and `{{ .Email }}`
variables. Keep them exactly as written. The links only work when the
project's Site URL and redirect URLs include the platform address
(Authentication → URL Configuration).

The app does not use magic links, email changes or reauthentication, so those
templates can stay as they are.

The emails do not state how long links last, because that is set in the
Supabase dashboard (Authentication → Sign In / Providers → Email). Invitations
are also checked by the platform, which accepts them for 7 days.
