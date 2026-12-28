# BATI Assessment Hub

BATI Assessment Hub is an organisation-focused platform for assessing, managing and documenting AI governance. It brings the BATI assessment methodology, evidence, operational registers, scoring, review and formal release into one role-based workspace.

## Product capabilities

- **Organisation workspaces:** organisation-scoped assessments, users, assignments and permissions.
- **Assessment methodology:** versioned services, controls and trust dimensions.
- **Evidence management:** evidence records, review dates, evidence quality scoring and private file access.
- **Operational governance:** AI system and model registers, vendors, incidents, remediation actions and regulatory mappings.
- **Live scoring:** control and evidence inputs, operational assurance inputs, score history and recomputation.
- **Formal release:** assessor, independent reviewer, management and board/committee sign-offs, release checks and immutable result snapshots.
- **History and simulation:** issued-assessment score movement and service/dimension comparisons; an isolated remediation simulator that evaluates projected control and evidence scores without writing to the live assessment.
- **Administration:** organisation roles, platform administration, configuration and audit history.

## Technology

| Area | Technology |
|---|---|
| Application | React 19, TypeScript |
| Full-stack framework | TanStack Start and TanStack Router |
| Build tooling | Vite |
| Styling | Tailwind CSS 4 |
| Data fetching | TanStack Query |
| Database and authentication | Supabase PostgreSQL and Supabase Auth |
| Data access control | PostgreSQL Row Level Security and organisation-scoped permissions |
| Database schema and migrations | Drizzle ORM / Drizzle Kit and versioned SQL migrations |
| Runtime and deployment adapter | Nitro (Cloudflare Workers Module preset) |
| Tests | Vitest and Testing Library |
| Package manager | Bun |

## Requirements

- Bun (use the version available in your deployment environment).
- A Supabase project with the BATI database migrations applied.
- A PostgreSQL connection string if you intend to run Drizzle Kit commands.

## Local development

1. Clone the repository and enter the project directory:

   ```sh
   git clone https://github.com/Mackdish/bati-assessment-hub.git
   cd bati-assessment-hub
   ```

2. Install the locked dependencies:

   ```sh
   bun install --frozen-lockfile
   ```

3. Create your local environment file:

   ```sh
   cp .env.example .env
   ```

4. Set the Supabase values described below, then start the development server:

   ```sh
   bun run dev
   ```

The local application is served by Vite. Keep the development server running while working on the application.

## Environment variables

The repository does not contain a default database endpoint or API key. Supply the values for the Supabase project you intend to use.

| Variable | Used by | Description |
|---|---|---|
| `VITE_SUPABASE_URL` | Browser build | Supabase project URL. Required when building the browser bundle. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser build | Supabase publishable key (or legacy anon key). This value is public by design. |
| `SUPABASE_URL` | Server runtime | Supabase project URL used during server-side rendering and server functions. |
| `SUPABASE_PUBLISHABLE_KEY` | Server runtime | Matching publishable/anon key for server-side Supabase requests. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server runtime only | Required for sending user invitations (platform and organisation). Used only inside server functions after the caller's permissions are checked. Never expose it to the browser. |
| `DATABASE_URL` | Drizzle Kit | PostgreSQL connection string used by schema and migration tooling. |

The two `VITE_*` values are embedded in the browser bundle at build time. Configure them before running a production build. If they change, rebuild the application.

Never put a service-role key, database password or other administrative credential in a `VITE_*` variable. Normal application reads and writes use the signed-in user's session and database policies. The service-role key is needed only on the server, for invitation emails: set it as a Worker secret (for example `wrangler secret put SUPABASE_SERVICE_ROLE_KEY`), not as a plain variable.

Environment files such as `.env` and `.dev.vars` are excluded from version control. Do not commit credentials.

## Database setup and migrations

Database changes are versioned in the repository. Read [the migration guide](docs/migrations/README.md) before applying anything.

The migration guide documents the dependency order for:

1. Organisation access, role-based permissions and operational registers.
2. Assessment reports, certification and platform administration.
3. Canonical sectors and methodology constraints.
4. Live scoring, evidence quality, OAS inputs and score-run history.
5. Operational input linkage and assurance derivation.
6. Formal release gates, sign-offs and immutable result snapshots.

Apply migrations in the documented order and only once per database. Run the corresponding verification SQL after each migration where a verifier is provided. Do not assume that a migration committed to GitHub has already been applied to Supabase.

The SQL files under `docs/migrations/` are the canonical application and verification scripts for the BATI assessment platform. Drizzle migrations under `drizzle/migrations/` are maintained separately for the operational schema.

## Application commands

| Command | Purpose |
|---|---|
| `bun run dev` | Start the local Vite development server. |
| `bun run build` | Build the application for the configured Nitro runtime. |
| `bun run build:dev` | Build using Vite's development mode. |
| `bun run preview` | Preview the Vite build locally. |
| `bun run test` | Run the Vitest test suite once. |
| `bun run test:watch` | Run tests in watch mode. |
| `bun run lint` | Run ESLint. |
| `bun run format` | Format repository files with Prettier. |

## Deployment

The Vite configuration integrates TanStack Start with Nitro's Cloudflare Workers Module preset. Configure the Worker environment with the server-side Supabase variables and provide the public `VITE_*` variables to the build environment.

Build output is generated by Nitro. Deploy the generated Cloudflare Worker with Wrangler, and configure the Worker compatibility date, Node.js compatibility and server-side environment variables for the target account. Do not deploy the Vite development server as a production server.

For another hosting provider, select the appropriate Nitro preset and verify the resulting server entry, runtime bindings and environment-variable handling before deployment.

To run the whole platform on your own server (web app, self-hosted Supabase and HTTPS with Docker), follow [`deploy/vps/README.md`](deploy/vps/README.md). That build sets `NITRO_PRESET=node_server`; without it the build stays a Cloudflare Worker.

## Repository structure

```text
docs/                      Architecture, feature and migration documentation
docs/migrations/           Canonical SQL migrations and verification scripts
drizzle/                   Operational database schema and Drizzle migrations
public/                    Static public assets
src/components/            Shared UI and BATI workspaces
src/features/              Assessment, scoring and governance domain logic
src/integrations/supabase/ Supabase client, authentication and generated types
src/lib/                   Shared application utilities and server error handling
src/routes/                TanStack file-based routes
src/server.ts              Server entry and SSR error handling
vite.config.ts             Vite, TanStack Start and Nitro configuration
```

## Engineering conventions

- Keep domain rules in `src/features/` and keep route components focused on routing and page composition.
- Use authenticated Supabase access and Row Level Security for organisation data.
- Do not bypass organisation permissions in server functions.
- Keep scoring calculations deterministic and separate from persistence.
- Treat formally issued score snapshots as immutable records.
- Keep simulations isolated from live assessment state.
- Add tests for scoring, release eligibility, permissions and data-integrity behaviour when changing those areas.
- Update the migration guide whenever database migration order or prerequisites change.

## Project status

The repository contains the application code, migrations, verification queries and automated tests. Deployment readiness still depends on applying the required database migrations, configuring the target Supabase and hosting environments, and passing the repository's test and build checks.
