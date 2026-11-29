# mi-negocio

Platform where small businesses (pizzerias, clothes shops, handicraft, workshops…) record
what they sell and what they spend, and see a clear monthly balance:
**Ingresos − Egresos = Ganancia del mes**. Many businesses share one installation, each
completely isolated. The UI is in Spanish; code is in English. See `PROMPT.md` for the
full Phase 1 spec.

## Tech
Node.js + Express 5, vanilla JS/HTML/CSS (no build step), MySQL 5.7+ / MariaDB 10.3+ (`mysql2`).

## Local setup
```bash
npm install
mysql -uroot -e "CREATE DATABASE mi_negocio CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
cp .env.example .env          # then fill it in (DB_* included):
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # SESSION_SECRET
node scripts/hash-password.js                                                     # ADMIN_PASSWORD_HASH (asks, hidden)
npm run dev                   # or: npm start
npm test                      # creates and drops temporary mn_test_* databases
```
Tests need a local MySQL user that can create databases (default `root` with no password on
`127.0.0.1`; override with `TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER`, `TEST_DB_PASSWORD`).
Open `http://localhost:<PORT>/admin`, create an invite, open the link, and register a business.

## How it works
| URL | What |
|---|---|
| `/admin` | Platform admin: create/revoke invites, list businesses, activate/deactivate, reset a password |
| `/registro?token=…` | Invite-only registration (single use, 7 days; only the token's SHA-256 is stored) |
| `/ingresar` | Login for business owners |
| `/b/<slug>/caja` | **Caja** (point of sale): landing page after login, no PIN needed |
| `/b/<slug>/…` | **Administración** (Inicio, Lo que vendo, Lo que gasto, Mis productos, Mi balance, Mi cuenta), locked by the owner's 4-digit PIN |
| `/b/<slug>/api/…` | The business API |

### Tenant isolation
- `server/middleware/tenant.js` is the only place that maps a request to a business. It checks
  the session's business against the `:slug`; any mismatch or unknown slug returns the same 404.
- Routes only get `req.tenantDb`, a repository locked to one business: every query it runs has
  `business_id = ?`, and callers can't set or change `business_id`.
- In the database, a sale's items are tied to a sale of the same business (composite foreign key).
- `tests/isolation.test.js` proves business A can't read or change business B's data.
- To move to subdomains later, change how the slug is read in `tenant.js`.

### Caja and the owner PIN
- The Caja only uses `/pos/*`, `/me`, `/unlock`, `/lock` and `/pin`; everything else is behind
  `requireUnlocked` (`server/routes/tenant/lock.js`) and answers **423** when locked.
- Unlock is stored in the session; it ends on "Ir a la caja", logout, or 15 min idle.
- 5 wrong PINs → only the account password unlocks (and a password login resets it).
- POS sales take prices from the catalog server-side and can only be dated yesterday..tomorrow.

### Data (MySQL)
- Tables: `server/db/migrations/*.sql`, applied in order on startup and recorded in
  `schema_migrations` (a named lock stops two processes migrating at once). To change the schema,
  add a new `NNN_name.sql` file; never edit one that already ran in production.
- `server/db/schema.js` lists each table's columns and types. `server/db/sql.js` converts rows so
  routes keep working with plain strings (`'true'`, `'12990'`, `'2026-11-29'`, ISO timestamps in UTC).
- All SQL uses placeholders; table and column names only come from `schema.js`.
- Login sessions are still files in `DATA_DIR/sessions` (gitignored `data/` locally).
- `scripts/migrate-csv-to-mysql.js [dataDir]` copies an old CSV data folder into an empty database,
  renumbering ids and rewriting references, and checks row counts and totals per business.

### Sales
- `single`: one sale with its items, counted on its date.
- `summary`: totals per product for a day/week (max 31 days), counted in the month of `periodEnd`.
- Items store a snapshot of product name and unit price, so later price changes don't rewrite history.

## Deploy (cPanel)
1. In cPanel → *Setup Node.js App*: create an app for `mi-negocio.optisoft.cl`, startup file
   `server/index.js`, Node 18+.
2. Set environment variables there: `NODE_ENV=production`, `BASE_URL=https://mi-negocio.optisoft.cl`,
   `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `DATA_DIR`, and the database:
   `DB_HOST=localhost`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`. Use a dedicated MySQL user
   (cPanel → MySQL Databases) with privileges on this database only, never the cPanel login.
   Remote MySQL access is not needed: the app connects from the same server.
3. `cp .ftpconfig.example .ftpconfig`, fill it in, then `./deploy.sh` (runs tests first).
4. Run *npm install* from the cPanel app page and restart.

`ADMIN_PASSWORD_HASH` is the hex value printed by `scripts/hash-password.js` (LiteSpeed alters the `$` signs
of a raw bcrypt hash; the app decodes hex and also accepts a raw hash locally). On this host the app root is
`~/mi-negocio-app` (outside `public_html`) and `DATA_DIR` is `~/mi-negocio-data`.

`GET /api/health` answers `{"status":"ok","db":"ok"}` when the app and the database are up.
Back up the database regularly from cPanel (phpMyAdmin → Export, or cPanel Backup): it's all the businesses' data.

## Phase 2+ ideas
Recipes/product cost and margin, stock, fixed-cost allocation, combos, IVA, password recovery by
email, subdomains per business, sessions in MySQL.
