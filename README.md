# BATI Assessment Hub

This project was built with [Lovable](https://lovable.dev).

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone https://github.com/Mackdish/bati-assessment-hub.git
cd bati-assessment-hub
npm i
npm run dev
```

## Cloudflare Workers deployment

The application is built with TanStack Start and Nitro's Cloudflare Workers preset. The root `nitro.config.ts` sets Wrangler's `keep_vars` option so dashboard-managed plaintext Worker variables are retained when a new Worker version is deployed.

Configure values in the correct Cloudflare scope:

### Workers Builds → Build variables and secrets

These values are read by Vite during the build and are embedded in the browser bundle. They must be available to the build:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Only use a Supabase publishable/anon key here. Never put a service-role key in a `VITE_*` variable.

### Worker → Settings → Variables and Secrets

These values are read by server-side code at request time:

- `SUPABASE_URL` — plaintext variable
- `SUPABASE_PUBLISHABLE_KEY` — plaintext variable
- `SUPABASE_SERVICE_ROLE_KEY` — Secret

Use the same Supabase project URL and publishable key as the build variables. The service-role key must remain a Cloudflare Secret and must only be used by server-only modules.

For production and Preview deployments, configure the build-time and runtime values separately in their respective environments. Build variables do not automatically become Worker runtime bindings, and runtime bindings are not automatically available during the Vite build.

### Local environment

Copy `.env.example` to `.env` for local development and supply your own values. Environment files and `.dev.vars` are ignored by Git and must never be committed.
