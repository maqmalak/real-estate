# Deploy: Zarmeen Gardens real-estate ERP

Server `169.58.20.21`, user `maqmalak`, bench `/home/maqmalak/frappe-bench` (shared with the sites already there, e.g.
`lyallpurhospital.pk`). Site and domain: **`realestate.micromaxonline.uk`**.

One Frappe site serves everything — same login, same data:

| URL | What |
|---|---|
| `https://realestate.micromaxonline.uk/re` | the real-estate app (React): projects, plots, bookings, collections, land acquisition, society, reports |
| `https://realestate.micromaxonline.uk/apps` | Frappe / ERPNext desk (redirects to `/app`) |
| `https://realestate.micromaxonline.uk/portal` | plot owners' portal |
| `https://realestate.micromaxonline.uk/` | opens `/re` |

The React app is built into the app (`frontend/` → `realestate/public/frontend` + `realestate/www/re_app.html`) and
Frappe serves it: `hooks.py → website_route_rules` sends `/re/*` and the app's other top-level paths (`/accounting/*`,
`/purchase/*`, `/masters/*` …) to that page, so a reload or a shared link works. `/app`, `/api`, `/assets`, `/files`,
`/login` stay Frappe's. In development nothing changes: `npm run dev` on `realestate.localhost:7176` as before.

| File | Where it runs | What it does |
|---|---|---|
| `export-data.sh` | development machine | Backs up the `realestate` site with files into `~/re-data-<date>`, adds `re-media.tgz` (docs videos + help-centre downloads that are not in git) and prints the copy command. |
| `install-production.sh` | production server (Ubuntu 24.04) | Installs / updates Frappe, ERPNext, CRM, WhatsApp, mm_core, realestate; builds the React app; restores the data and unpacks the media; points the site's URLs at the domain; sets up nginx, supervisor, SSL, the firewall and the nightly backup. |
| `set-passwords.sh` | production server | Gives every user one password (asked when run, never stored). |
| `backup.sh` | production server (cron 02:15) | Nightly backup with files, kept 14 days; copies off the server when `REMOTE` is set. |

## Steps

1. **Push the apps** so the server can fetch them (the installer always pulls the latest pushed `main`):
   ```bash
   git -C apps/realestate push origin main    # github.com/maqmalak/real-estate
   git -C apps/mm_core push origin main       # github.com/maqmalak/mm_core (the React app calls it)
   ```
   Private repository: give the server read access (deploy key, or `APP_REPO=https://<token>@github.com/...`).
2. **DNS** (Cloudflare, zone `micromaxonline.uk`): `A` · `realestate` → `169.58.20.21`, **DNS only** (grey cloud) while
   the installer gets the certificate. Today the name answers with a Cloudflare proxy address — switch it to DNS only
   first. Check: `getent ahostsv4 realestate.micromaxonline.uk` → `169.58.20.21`.
   After the install the proxy can be turned on again with SSL/TLS mode **Full (strict)**.
3. **Export the data** (development machine): `bash apps/realestate/deploy/export-data.sh`
4. **Copy to the server** with the `rsync` command it prints.
5. **Install** (on the server, as `maqmalak`, not root). First run — the deploy folder is not on the server yet:
   ```bash
   git clone --depth 1 https://github.com/maqmalak/real-estate.git ~/realestate-deploy
   cd ~/realestate-deploy/deploy
   RESTORE_DIR=~/re-data-<date> SITE=realestate.micromaxonline.uk LETSENCRYPT_EMAIL=you@yourdomain.com bash install-production.sh
   ```
   Defaults suit the shared server: `APT_UPGRADE=0` (no service restarts for the other sites), the bench's default site
   is left alone, apps other sites use (erpnext, crm …) are not moved.
6. **Demo mode** — the data is the Zarmeen Gardens demo, so `DEMO_JOBS=1` (default) keeps RE Settings *mock mode*: a
   daily demo day is generated and WhatsApp is simulated. For a live company use `DEMO_JOBS=0` (mock mode off — then
   configure the WhatsApp / SMS gateway in RE Settings before the scheduler sends anything).
7. **Delete the data folder** from both machines; it holds the site's encryption key and stored secrets.

Options (environment variables): `SITE`, `EXTRA_DOMAINS` (more host names, space separated), `SSL=0`, `APT_UPGRADE=1`,
`ENABLE_UFW=0`, `DEMO_JOBS=0|1`, `MEDIA_TGZ` (refresh only the docs / videos), the pinned versions (`FRAPPE_BRANCH`,
`ERPNEXT_BRANCH`, `CRM_BRANCH`/`CRM_REF`, `WHATSAPP_BRANCH`/`WHATSAPP_REF`), `MM_CORE_REPO`/`MM_CORE_BRANCH`,
`APP_REPO`/`APP_BRANCH`. Passwords (MariaDB root, this site's `RE_ADMIN_PASSWORD`) live in `~/.frappe-install-secrets`.

## Updating later

```bash
cd ~/frappe-bench/apps/realestate/deploy && SITE=realestate.micromaxonline.uk LETSENCRYPT_EMAIL=… bash install-production.sh
```

It pulls realestate and mm_core, rebuilds the React app, runs `migrate` twice and restarts the bench's web and workers.
`RESTORE_DIR=…` **replaces** the live database — back up first (`bash backup.sh`).
New docs / help-centre videos only: run `export-data.sh` (or just `tar -czf re-media.tgz -C apps/realestate realestate/public/downloads docs/fsd/videos`),
copy the tgz and run the installer with `MEDIA_TGZ=~/re-media.tgz`.

By hand: `git -C apps/realestate pull`, `cd apps/realestate/frontend && npm ci && npm run build`,
`bench --site realestate.micromaxonline.uk migrate`, `bench build --app realestate`, `sudo supervisorctl restart all`.
