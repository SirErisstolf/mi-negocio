# Build "Mi Negocio" (mi-negocio) — full spec to rebuild from scratch

Mi Negocio is the product of Optisoft (see `SirErisstolf/optisoft.cl` → `PROMPT.md` for the
business, services and website). This file is the complete spec of the app as it runs today.

## Goal
A multi-tenant web app where small businesses (pizzerias, fast food, cafés, clothes shops,
handicraft, workshops, small manufacturing…) sell from a simple point of sale, record what they
spend, and get a clear monthly balance: **Ingresos (lo que vendí) − Egresos (lo que gasté) =
Ganancia del mes**. "Ordenarse es saber cuánto ganas." Each business is a separate, fully isolated
tenant. Users are non-technical, so the app must explain itself. Production:
https://mi-negocio.optisoft.cl

## Tech stack
- Node.js 20 + Express 5 (wildcard syntax `{*rest}`; async errors reach the error handler).
- Vanilla JS (ES modules) / HTML / CSS, no framework, no build step, no inline scripts.
- MySQL 5.7+ / MariaDB 10.3+ via `mysql2` (local: Homebrew MySQL 5.7; prod: MariaDB 10.11).
- express-session with a file store (`session-file-store`) in `DATA_DIR/sessions`; bcryptjs;
  dotenv; tests with `node:test` + supertest.
- Deploy to cPanel (CloudLinux Node.js app / Passenger, LiteSpeed) by FTPS with `deploy.sh`.
- Language: ALL user-visible text in Spanish (Chile). ALL code, identifiers, files, DB columns,
  API routes and comments in English.
- Formats: CLP with no decimals (`$12.990`), dates dd-mm-yyyy in the UI, ISO in storage, timestamps
  in UTC. Final prices, no IVA handling.

## Configuration (env vars; `.env` locally, cPanel app env vars in production)
`NODE_ENV, PORT, BASE_URL, SESSION_SECRET (required in production), ADMIN_EMAIL,
ADMIN_PASSWORD_HASH, DATA_DIR (sessions folder), DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD,
DB_SOCKET (optional)`. Provide `.env.example`; never commit secrets.
- `ADMIN_PASSWORD_HASH` is printed **hex-encoded** by `scripts/hash-password.js` (hidden prompt,
  handles pasted input) because LiteSpeed `SetEnv` mangles `$` in raw bcrypt hashes. Config accepts
  a 120-char hex value (decoded and shape-checked) or a raw bcrypt hash; on a bad shape it logs only
  the length, never the value.
- DB_* values are trimmed (a stray space pasted into cPanel broke the login once).
- DB password: letters and digits only (LiteSpeed). Use a dedicated MySQL user with privileges on
  this database only — never the cPanel login. Remote MySQL stays closed.

## Data layer (`server/db/`)
- `migrations/NNN_name.sql`: applied in order on startup by `migrate.js`, recorded in
  `schema_migrations`, guarded by a MySQL named lock (`GET_LOCK`) so two processes never migrate at
  once. Never edit a migration that already ran; add a new one.
- `schema.js`: each table's columns and types (`id, ref, int, decimal, bool, date, datetime, text`).
- `sql.js`: pool (`utf8mb4`, `dateStrings: true`) and `SqlTable` (`select, findOne, insert,
  insertMany (transaction), update, delete`). Converts rows so routes work with plain strings:
  ids `'12'`, booleans `'true'/'false'`, money `'12990'`, dates `'2026-11-29'`, timestamps ISO UTC,
  NULL ↔ `''`. All SQL uses placeholders; table/column names only come from `schema.js`.
- `globalRepo.js`: businesses, users, invites. `createBusiness` picks a unique slug (retry on
  duplicate key; reserved: admin, api, assets, b, ingresar, registro, salir). `withLock(key, fn)` is a
  MySQL named lock (works across processes) used by registration.
- `tenantRepo.js`: `createTenantRepo(db, businessId)` validates the id and exposes `list, get,
  insert, insertMany, update, remove, removeWhere, initialize`. Every query includes
  `business_id = ?`; callers can never set or change `business_id`. `initialize` seeds categories.
- `scripts/migrate-csv-to-mysql.js` imports an old CSV data folder (from the first version) into an
  empty database, renumbering ids and remapping references, and verifies counts and totals.

### Tables (InnoDB, utf8mb4_unicode_ci)
Global:
- businesses: id, name, slug (unique), created_at, active
- users: id, business_id, email (unique, lowercase), password_hash, pin_hash, created_at,
  last_login_at — exactly one user per business for now
- invites: id, token_hash (sha256, unique), business_name, note, created_at, expires_at (7 days),
  used_at, used_by_business_id, revoked_at
Per tenant (all with business_id + FK to businesses):
- expense_categories: id, name, active — seeded: Insumos / Materias primas, Sueldos, Arriendo,
  Electricidad, Gas, Agua, Otros
- expenses: id, date, category_id, amount, description, created_at
- product_groups: id, name, active, sort_order
- products: id, group_id, name, description, price, active, show_in_catalog, created_at
- sales: id, mode ('single' | 'summary' | 'pos'), date, period_start, period_end, total, note,
  created_at; UNIQUE (business_id, id)
- sale_items: id, sale_id, product_id, product_name (snapshot), quantity DECIMAL(9,2), unit_price
  (snapshot), subtotal; FK (business_id, sale_id) → sales (business_id, id) ON DELETE CASCADE, so an
  item can never belong to another business's sale. product_id may point to a deleted product.
- settings: id, key, value; UNIQUE (business_id, key). Keys: onboarding.*, catalog.enabled,
  catalog.title, business.description/address/whatsapp/hours/instagram (legacy catalog.* profile
  keys are read as fallback).
Money as BIGINT CLP. Soft-delete (active=false) for categories/products in use; hard delete for
expenses and sales (with confirmation).

### Sale modes
- `single`: one sale with items, counted on its date.
- `summary`: totals per product for a day/week (max 31 days), counted in the month of period_end.
- `pos`: created by the Caja; prices always from the catalog on the server; date limited to
  yesterday..tomorrow (UTC) so the Caja can't back-date.

## Tenancy & security (critical — one business must never access another's data)
- Tenant pages and API under `/b/:slug/...`. ONE middleware (`server/middleware/tenant.js`) resolves
  the tenant: requires a session, loads the business by slug, checks session.businessId ===
  business.id, loads the user. Unknown slug or mismatch → the same 404. Deactivated business → the
  session is destroyed (API 403, pages redirect to `/ingresar?desactivado=1`). Routes only get
  `req.tenantDb`. Moving to subdomains later only changes this middleware.
- Auth: email + password (bcrypt 12), session cookie `mn.sid` httpOnly, sameSite=lax, secure in
  production, regenerate on login, rolling 14 days. Login rate limit 5 attempts / 15 min per IP+email.
- **Save the session before replying**: a middleware wraps `res.json` and awaits
  `req.session.save()` when the session holds data (anonymous visitors still get no session).
  Without it express-session sends the body before the store finishes writing, and a fast next
  request (unlock → open Administración, csrf → login) reads the old session.
- CSRF: token in the session, sent in `X-CSRF-Token` (`GET /api/csrf`).
- Security headers incl. CSP `default-src 'self'`; no inline scripts; frontend never uses innerHTML
  with user data (a `h()`/`mount()` helper builds DOM nodes).
- Validate everything server-side (amounts accept "12990", "12.990", "$12.990"; quantities up to 2
  decimals with comma or dot).
- Tests prove cross-tenant access fails (pages and API, by slug and by record id), and repository
  level isolation in MySQL.

## Platform admin (`/admin`)
Separate login (ADMIN_EMAIL / ADMIN_PASSWORD_HASH). Create invites (optional business name + note)
and copy the link; list invites with status (pendiente / usada / expirada / revocada); revoke; list
businesses (name, slug, email, last login, status); **activate/deactivate** a business (deactivating
asks for confirmation and explains: can't log in, logged out on every device incl. the Caja, public
catalog hidden, data kept); reset a business user's password. The admin never sees sales or expenses.

## Invite-only registration
Invite link `${BASE_URL}/registro?token=<32 random bytes base64url>`, only sha256 stored, single
use, 7 days. `/registro` asks: business name (prefilled), email, password + confirmation (min 8),
**4-digit PIN + confirmation**. Under the registration lock: re-validate the token, check email,
create business + slug, seed categories, create user, mark invite used. Log in, unlock
Administración, redirect to `/b/<slug>/inicio`. Friendly Spanish messages for bad tokens.

## The two areas of a business

### Caja (`/b/<slug>/caja`) — landing after login, no PIN needed
- PC layout: search box + group pills ("Todos" + one per group) in a row above compact product tiles;
  ticket on the right (≥768px). Phone: bottom cart bar + sheet. Breakpoints 768 / 1280 / 1600.
- Tiles: name, price, qty badge; colored by group; ordered by units sold in the last 30 days, then
  name. Search filters instantly.
- Keyboard works silently (no visible key labels): F2 focus search, arrows move, Enter adds,
  +/− change qty, F9 charge, Esc clears. One module-level key handler (no duplicates when coming
  back from Administración). Selection highlight only while searching or using arrows.
- Cart in localStorage per business; −/+, typed qty, remove, empty. "Cobrar" → confirm total →
  `POST /pos/sales` (server takes prices from the catalog).
- "Hoy: $X" with today's Caja sales; cancelling one asks for the PIN and locks again afterwards.
- Header: "¿Cómo funciona?" help and "Administración" (opens the PIN screen).

### Administración — everything else, locked by the owner PIN
- `requireUnlocked` returns 423 `{code:'locked'}`. Without unlock the API only allows `/me`,
  `/unlock`, `/lock`, `/pin` and `/pos/*` (catalog, create sale, today).
- Unlock (in the session) ends on "Ir a la caja", logout, or 15 minutes idle. 5 wrong PINs → only the
  account password unlocks ("¿Olvidaste tu PIN?"); a password login resets the counter.
- Screens (side nav on PC, bottom nav on phone; Configuración only in the side nav / gear):
  - **Inicio**: month Ingresos / Egresos / Ganancia, quick actions, top products, "Primeros pasos".
  - **Lo que vendo**: sales by month; "Venta individual" and "Resumen del día o semana"; edit/delete.
  - **Lo que gasto**: expenses by month with category filter; manage categories.
  - **Mis productos**: groups card (add, rename, deactivate, reorder ↑↓) and products (name, price,
    group, description, "mostrar en el catálogo", active).
  - **Mi balance**: month selector, income by product, expenses by category, profit, last 6 months
    bar, printable.
  - **Mi catálogo**: publish switch; share box (link, QR code, download QR PNG, print); preview of
    the header data; "Qué se muestra" list by group.
  - **Configuración**: "Datos del negocio" (business name — renaming keeps the slug so links/QRs keep
    working; "Nombre del catálogo" with chips Catálogo · Carta · Menú · Listado · Lista de precios ·
    Productos or free text; address; WhatsApp normalized to 569…; description; hours; Instagram),
    "Tu cuenta", change PIN, change password, log out.

## Public catálogo
- `GET /c/:slug` (page) and `GET /c/:slug/data` (JSON, cache 60s). 404 when the business is inactive
  or the catalog is disabled.
- Shows the catalog title (e.g. "Lista de precios"), business name, description, address, hours,
  Instagram, a WhatsApp button, group pills, and sections in the owner's group order with only
  active, visible products (name, description, price). Ungrouped products go under "Otros"
  ("Productos" if there are no groups). Mobile-first; print styles.
- QR generated client-side with qrcode-generator (MIT) vendored at
  `public/assets/vendor/qrcode.js`.

## UX for non-technical users (required)
- Mobile-first, large touch targets, readable fonts, light/dark via tokens.
- Help panel on every screen (collapsible, remembered in localStorage; "¿Cómo funciona?" on phone),
  texts in `public/help/es.js` (what the screen is for, examples for different business types,
  common mistakes).
- "Primeros pasos" checklist auto-ticked from real data: categories → products → first expense →
  first sale → balance.
- Empty states that teach; "?" hints; friendly Spanish errors; confirm before deletes; toasts.

## Project structure
```
server/ index.js (startup; writes failures to startup-error.log, no config values), config.js,
        app.js (createApp(config, {sessionStore, pool})), middleware/ (security, tenant, rateLimit),
        db/ (schema, sql, migrate, migrations/, globalRepo, tenantRepo),
        routes/ (auth, registration, admin, public, tenant/{account,lock,pos,catalog,money,storefront}),
        services/storefront.js, utils/validate.js
public/ pages/ (login, register, admin, app, catalog, 404), assets/ (ui.js, app.js, pos.js,
        lock-ui.js, catalog.js, login.js, register.js, admin.js, style.css, favicon.svg, vendor/),
        help/es.js
scripts/ hash-password.js, migrate-csv-to-mysql.js
tests/  helpers (each file gets its own temporary mn_test_* database), isolation, flows, pos,
        storefront, db
app.js (root shim for Passenger: require('./server/index')), deploy.sh, .ftpconfig.example,
.env.example, README.md
```

## Deploy (cPanel) — lessons learned
- App root `~/mi-negocio-app` (outside public_html); subdomain document root
  `public_html/mi-negocio.optisoft.cl` holds only `.htaccess`; `DATA_DIR=~/mi-negocio-data`.
  Startup file `server/index.js` (plus root `app.js` shim). Node 20.
- `deploy.sh`: runs `npm test`, then lftp over FTPS mirrors `server/`, `public/`, `scripts/`, puts
  `app.js`, `package.json`, `package-lock.json`, and restarts Passenger by uploading a FRESH temp file
  to `tmp/restart.txt` (an old timestamp doesn't restart). Never touches data. After dependency
  changes: cPanel → Run NPM Install → Restart (its "check availability failed" message can be
  ignored if `/api/health` is OK).
- `GET /api/health` → `{"status":"ok","db":"ok"}`. If startup fails, read `startup-error.log` in the
  app root over FTP.
- cPanel prefixes MySQL names with the account (`cop118751_`); typing the prefix yourself doubles it
  (`cop118751_cop118751_mnapp` is a real user name). Copy names from cPanel's lists.
- Changing to a new database: rotate SESSION_SECRET so old sessions can't point at a business id
  that now belongs to someone else.
- Never print secrets: filter FTP_PASS out of lftp output, never cat `.htaccess`/`.env`.
- Don't scan the server for sensitive paths (`/.env`, `/server/config.js`…): Imunify360 blocks the
  IP.
- Production data changes go through SQL files imported in phpMyAdmin (guarded so a second run fails
  without saving), since Remote MySQL is closed.
- Local dev: port 3001; `npm run dev` (nodemon watches `server/` and `.env`).

## Future phases
- Phase 2+: recipes / product cost & margin, stock, fixed-cost allocation, combos, IVA, password
  recovery by email, multiple users/roles, subdomains, sessions in MySQL.
- Phase 4: public web page per business built from its catalog (photos, own domain), WhatsApp
  orders from the catalog, Google-review QR, monthly report PDF, and an opt-in consultant view for
  Optisoft (only when the owner asks for help — data stays confidential by default).

## Definition of done
- Fresh install: create the MySQL database, `.env`, `npm run dev`; admin creates an invite; an owner
  registers (with PIN), sets up groups/products/categories, sells in the Caja, records expenses and
  both kinds of manual sales, publishes the catalog, and sees a correct monthly balance.
- `npm test` passes (needs a local MySQL user that can create databases).
- README explains local setup, MySQL, and cPanel deploy.
