<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application architecture
- Keep the public landing page separate from the managed authenticated workspace layout so public access never grants live privileges.
- Redirect retired public demo destinations permanently to the landing page; live destinations remain under `_authenticated/$role/$section` with validated role and section so live data stays gated.
- Keep BATI scoring, demonstration fixtures, server operations and dashboard presentation in separate modules so later assessment engines can replace fixtures without restructuring pages.
- Authorise every privileged server action using the caller's protected role table before dynamically importing the administrative client; live reads use the caller's RLS-scoped client.
- Invitation acceptance grants only a matching unexpired invitation's role and organisation to the authenticated verified email; never trust editable user metadata for privileges.
- Keep source workbook definitions in a checksum-attributed immutable methodology fixture and versioned read-only tables; evaluations always reference an assessment and that assessment’s methodology version to prevent cross-period score leakage.
- Save lifecycle/assignments and evaluation revisions through transactional RLS-scoped database functions; completion counts resolved applicability and scored applicable controls, without introducing final BATI calculations.
- Assessment detail pages use role-aware protected routes and a serial revision-aware autosave queue; block navigation with unsaved changes so rapid edits and failed requests cannot silently discard input.

- Self-service onboarding uses a verified-user database transaction with fixed client privileges and caller-only membership; request IDs make retries idempotent without using editable metadata for access.
- Supply browser-public backend settings through the Vite configuration with a checked-in public-only fallback and environment overrides, so missing deployment injection cannot crash authentication; never include private credentials in this fallback.
- AI incident-to-control suggestions run in an assessor/admin-checked server function, and only codes present in the methodology fixture are shown, so model output can never invent controls.
- Keep Nitro's production output root at `dist` so Lovable can deploy the Worker bundle and public assets together.
