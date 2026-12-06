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

## Publishing and configuration

Publish this application using **Lovable → Publish → Publish changes**. Lovable manages its Cloud configuration. Deploying the Lovable app to Cloudflare Workers or Pages is not supported by the Lovable deployment flow.

### Missing browser configuration

The browser reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, which Vite embeds **at build time**. A missing-configuration error in the browser cannot be fixed by adding only the runtime variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`: runtime settings do not modify an already-built browser bundle.

Only a public publishable/anon key may be used in `VITE_*` configuration. Administrative credentials must never be included in browser configuration. Lovable Cloud's managed service credentials are not available for export.

For local builds, ensure the two public `VITE_*` values are configured before building. After changing build-time configuration, a new build is required. For the hosted Lovable app, publish changes to update the live version.

### Local environment

Copy `.env.example` to `.env` for local development and supply your own values. Environment files and `.dev.vars` are ignored by Git and must never be committed.
