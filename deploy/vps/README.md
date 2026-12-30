# Deploying BATI on a VPS (Contabo)

This runs the whole platform on one server: the BATI web app, self-hosted Supabase (database,
sign-in, file storage, scheduled jobs) and Caddy for HTTPS.

| Address | What |
| --- | --- |
| `https://bati-index.com` | The BATI platform (`www.` redirects here) |
| `https://api.bati-index.com` | Supabase API; Supabase Studio (admin) behind a password |

**The VPS is the main (live) BATI system.** The Cloudflare deployment
(`bati.macknonvulimu.workers.dev`, Supabase cloud project `iiwaccfkzqhajlrdutby`) is the
**test system**: changes are tried there first, then deployed to the VPS. It shows a "Test
system" banner and has daily reminders turned off. Its data stopped being kept in step with the
VPS when the VPS was set up (28 Dec 2026).

Everything in this folder is Supabase's official self-hosting setup (`self-hosted/v0.8.7`) plus
three BATI pieces: the app image (`Dockerfile`), a compose overlay
(`docker-compose.bati.yml`) and a Caddyfile that serves both domains.

## 0. What you need

- A VPS with at least **8 GB RAM, 4 vCPU and 80 GB disk** (Supabase's recommendation; 4 GB is
  its minimum). Ubuntu 22.04 or 24.04.
- Docker Engine with **Docker Compose 2.24 or newer** (`docker compose version`). The overlay
  uses `!override`, which older versions do not understand.
- Nothing else listening on ports 80 and 443 (`sudo ss -ltnp | grep -E ':80 |:443 '`).
- The domain `bati-index.com` with access to its DNS settings.
- For email (sign-up confirmation, password reset, invitations, notifications): a Resend
  account with `bati-index.com` verified as a sending domain.

## 1. DNS

At your domain's DNS provider create these records, all pointing to the VPS's public IPv4
address (and `AAAA` records if the VPS has IPv6):

| Type | Name | Value |
| --- | --- | --- |
| A | `@` (bati-index.com) | VPS IP |
| A | `www` | VPS IP |
| A | `api` | VPS IP |

Wait until `dig +short bati-index.com api.bati-index.com` shows the VPS IP; Caddy needs this to
get certificates.

## 2. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw allow 443/udp
sudo ufw enable
```

Docker publishes ports past `ufw`, so the overlay publishes no database ports at all (the
scripts reach Postgres inside Docker). Only Caddy (80/443) is reachable from the internet.

## 3. Get the code

```bash
sudo mkdir -p /opt/bati && sudo chown "$USER" /opt/bati && cd /opt/bati
git clone https://github.com/Mackdish/bati-assessment-hub.git app
```

The repository is private: sign in with `gh auth login` first, or add a read-only deploy key
to the repository (GitHub → Settings → Deploy keys) and clone over SSH.

## 4. Set up Supabase

```bash
cd /opt/bati
git clone --depth 1 --branch self-hosted/v0.8.7 https://github.com/supabase/supabase supabase-src
mkdir supabase-project
cp -rf supabase-src/docker/. supabase-project
cd supabase-project
cp .env.example .env
printf 'ref=self-hosted/v0.8.7\n' > .supabase-version
sh utils/generate-keys.sh --update-env      # passwords and secrets
sh utils/add-new-auth-keys.sh --update-env  # publishable/secret API keys
chmod 600 .env
```

Edit `.env` (`nano .env`) and set:

```ini
# Studio login (letters and numbers only; make it long)
DASHBOARD_USERNAME=admin
DASHBOARD_PASSWORD=<long password>

# Addresses
SUPABASE_PUBLIC_URL=https://api.bati-index.com
API_EXTERNAL_URL=https://api.bati-index.com/auth/v1
SITE_URL=https://bati-index.com
ADDITIONAL_REDIRECT_URLS=https://bati-index.com/**,https://www.bati-index.com/**
PROXY_DOMAIN=api.bati-index.com

# Email through Resend (the password is a Resend API key with sending access)
SMTP_ADMIN_EMAIL=no-reply@bati-index.com
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_USER=resend
SMTP_PASS=<Resend API key>
SMTP_SENDER_NAME=Backspace AI Trust
```

Add the BATI lines at the end:

```ini
# BATI
BATI_DOMAIN=bati-index.com
BATI_APP_DIR=/opt/bati/app
# Optional: Cloudflare Workers AI for the incident-to-control mapper.
# Token needs the "Workers AI: Read" permission. Leave empty to turn the mapper off.
BATI_CLOUDFLARE_ACCOUNT_ID=
BATI_CLOUDFLARE_AI_API_TOKEN=
```

These values are secrets. Type them on the server only. Don't put them in the repository or
paste them into chat. `sh run.sh secrets` shows the generated keys.

## 5. Start everything

```bash
cp /opt/bati/app/deploy/vps/docker-compose.bati.yml /opt/bati/supabase-project/
cd /opt/bati/supabase-project
docker compose -f docker-compose.yml -f docker-compose.caddy.yml -f docker-compose.bati.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.caddy.yml -f docker-compose.bati.yml ps
```

The first start pulls the images and builds the app (a few minutes). Every service should
show `Up … (healthy)`. Open `https://api.bati-index.com` and sign in with the dashboard
username and password to reach Studio.

If something isn't healthy: `docker compose … logs -f <service>` (for example `caddy`,
`bati-app`, `auth`, `db`).

## 6. Copy the data from Supabase cloud

Do this once, before people start using the VPS site. Users keep their passwords, everyone
signs in again once, and the reminders job is recreated.

1. Install the Supabase CLI (version 3.6 or newer):

   ```bash
   curl -fsSL -o /tmp/supabase.tar.gz https://github.com/supabase/cli/releases/latest/download/supabase_linux_amd64.tar.gz
   sudo tar -xzf /tmp/supabase.tar.gz -C /usr/local/bin supabase && supabase --version
   ```

2. Get the cloud connection string from the Supabase dashboard of project
   `iiwaccfkzqhajlrdutby`: **Connect → Session pooler**. Reset the database password there
   first if it has ever been shared.

3. Dump and restore:

   ```bash
   cd /opt/bati/app/deploy/vps/scripts
   read -rs CLOUD_DB_URL && export CLOUD_DB_URL   # paste the connection string, press Enter
   ./01-dump-cloud.sh
   unset CLOUD_DB_URL
   ./02-restore.sh
   ```

   `02-restore.sh` prints the number of users, organisations, assessments and scheduled jobs
   it restored. It also:
   - applies BATI's evidence-file policies and sign-up triggers (a dump leaves these out)
   - recreates the daily reminders job
   - points email links at `https://bati-index.com`
   - signs out the old cloud sessions

4. Delete the dump, which holds password hashes: `rm -rf /opt/bati/migration`.

The cloud project currently has no uploaded evidence files, so there are no files to copy. If
files are uploaded on the cloud site before you migrate, copy the `bati-evidence` bucket
across too, for example with `rclone` between the two S3-compatible storage endpoints.

## 7. Turn on notification emails

In Studio (`https://api.bati-index.com`) → SQL editor, run, with your own values:

```sql
select vault.create_secret('<Resend API key>', 'resend_api_key');
update public.platform_settings set value = 'Backspace AI Trust <no-reply@bati-index.com>'
  where key = 'notification_email_from';
```

## 8. Check the site

- `https://bati-index.com` loads and you can sign in with an existing account.
- Create a test invitation and check that the email arrives (this tests SMTP).
- On an assessment, upload an evidence file and open it again (this tests storage and its
  policies).
- Notifications appear after an assignment change.

## Updating

When new code is pushed to `main`, run one command on the server:

```bash
/opt/bati/app/deploy/vps/scripts/deploy.sh
```

It backs up, pulls the code, applies new database changes from `docs/migrations/` in number
order (`migrate.sh`), rebuilds the website, reloads Caddy and refreshes the database API. Each
database change runs in one transaction; if one fails, nothing of it is saved and the script
stops before touching the website. Applied changes are recorded in
`public.bati_schema_migrations` (on the first run, everything up to `0034` is recorded as
already applied, because the VPS database was copied after it).

`deploy.sh --check` shows the new commits and pending database changes without changing
anything; `migrate.sh --dry-run` lists pending database changes only.

Updates to Supabase itself are done with its `update.sh`; see Supabase's self-hosting update
guide.

## Rate limits

Caddy limits how many requests one visitor (IP address) can make, using the
[caddy-ratelimit](https://github.com/mholt/caddy-ratelimit) plugin built into the BATI Caddy image
(`caddy/Dockerfile`; the limits are in `caddy/ratelimit/`). Over a limit, the visitor gets HTTP
429 "Too many requests" with a `Retry-After` header. Behind Cloudflare, the limits apply to the
real visitor, not to Cloudflare.

| Zone | Applies to | Default | `.env` setting |
| --- | --- | --- | --- |
| sign_in | Password sign-in (`/auth/v1/token?grant_type=password`) | 20 per 5 minutes | `BATI_RATE_SIGNIN_PER_5MIN` |
| auth_email | Sign-up, password reset, magic link, resend | 10 per 15 minutes | `BATI_RATE_EMAIL_PER_15MIN` |
| studio | Supabase Studio, including its password prompt | 300 per minute | `BATI_RATE_STUDIO_PER_MINUTE` |
| api | All of api.bati-index.com | 1200 per minute | `BATI_RATE_API_PER_MINUTE` |
| bati_website | bati-index.com | 600 per minute | `BATI_RATE_APP_PER_MINUTE` |

The sign-in service also applies its own per-IP limits (password sign-in and token refresh 150
per 5 minutes, verification and one-time codes 30 per 5 minutes) now that the overlay tells it
which header carries the visitor's IP (`GOTRUE_RATE_LIMIT_HEADER`). The overlay also stops
publishing the API gateway on port 8000, so nobody can bypass Caddy.

If the plugin can't be built, plain Caddy still loads the configuration without the limits, and
`deploy.sh` never reloads a configuration that fails Caddy's own check.

## Backups

Every night at 01:17 `scripts/backup.sh` writes the database (`db-*.dump`) and the uploaded
files (`storage-*.tar.gz`) to `/opt/bati/backups`, keeping 14 days:

```bash
sudo crontab -e
# add:
17 1 * * * /opt/bati/app/deploy/vps/scripts/backup.sh >> /var/log/bati-backup.log 2>&1
```

### Off-site copy to Cloudflare R2

When `/opt/bati/backup.env` exists, `backup.sh` then runs `scripts/offsite-backup.sh`, which
copies the new backups and an encrypted copy of `supabase-project/.env` to an R2 bucket and deletes
copies older than `R2_KEEP_DAYS` (default 90). Files are encrypted on the server with rclone crypt
before upload, so R2 only stores unreadable `.bin` files. Keys are passed to rclone through the
environment, never written to an rclone config file.

1. In Cloudflare: **R2 Object Storage → Create bucket** (for example `bati-backups`), then
   **Manage R2 API tokens → Create API token** with **Object Read & Write** on that bucket only.
   Copy the Access Key ID and Secret Access Key, and the Account ID shown on the R2 page.
2. On the server: `apt install -y rclone`, then create the settings file, readable by root only:

   ```bash
   install -m 600 /dev/null /opt/bati/backup.env
   nano /opt/bati/backup.env
   ```

   ```ini
   R2_ACCOUNT_ID=<account id>
   R2_ACCESS_KEY_ID=<access key id>
   R2_SECRET_ACCESS_KEY=<secret access key>
   R2_BUCKET=bati-backups
   # At least 20 characters. Keep a copy in your password manager: without it the backups
   # can't be decrypted, and nobody can recover it.
   BACKUP_ENCRYPTION_PASSWORD=<long random password>
   R2_KEEP_DAYS=90
   # Optional: a URL pinged after each successful upload (e.g. a healthchecks.io check), so
   # you get an email when a night's backup is missing.
   BACKUP_PING_URL=
   ```

3. `scripts/offsite-backup.sh check` uploads a test file, reads it back and confirms R2 holds it
   encrypted. Then run `scripts/backup.sh` once.

`offsite-backup.sh list` shows what's in R2; `offsite-backup.sh fetch backups/<file> <dir>`
downloads and decrypts one file (on this or a new server with the same `backup.env`).

Also enable Contabo's snapshot or backup add-on. Restore a database dump with `pg_restore` into
the `supabase-db` container.

## How the app differs from the Cloudflare build

- `NITRO_PRESET=node_server` builds a Node server. Without the variable the build is the
  Cloudflare Worker, so Lovable and Workers Builds are unchanged.
- The browser talks to `https://api.bati-index.com`. The server talks to the gateway inside
  Docker (`http://api-gw:8000`).
- Workers AI is reached over its REST API (`CLOUDFLARE_ACCOUNT_ID`,
  `CLOUDFLARE_AI_API_TOKEN`) instead of the Worker's `AI` binding.
