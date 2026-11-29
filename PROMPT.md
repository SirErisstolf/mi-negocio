# Build "mi-negocio" — Phase 1 MVP

## Goal
A multi-tenant web app where small businesses (pizzerias, fast food, clothes shops,
handicraft, small manufacturing…) record what they spend and what they sell, and get a
clear monthly balance: Ingresos (sales) − Egresos (expenses) = Ganancia del mes.
Each business is a separate, fully isolated tenant. Users are non-technical
("outsiders from technology"), so the app must explain itself.

## Tech stack (follow the existing cad-pelequen project at ~/projects/cad-pelequen)
- Node.js + Express backend, vanilla JS/HTML/CSS frontend (no framework, no build step).
- Data stored as CSV files used as tables (one file per table, `id` column, foreign keys
  like `categoryId`), accessed ONLY through a data-access layer (`server/db/`), so it can
  later be replaced by MySQL without touching routes. Every per-tenant row also has a
  `businessId` column to ease that migration.
- Deploy to cPanel (Node app / Passenger) via FTP using a `deploy.sh` + `.ftpconfig`
  modeled on cad-pelequen's. Target: https://mi-negocio.optisoft.cl
- Config via environment variables: `SESSION_SECRET`, `ADMIN_EMAIL`,
  `ADMIN_PASSWORD_HASH`, `BASE_URL`, `PORT`. Provide `.env.example`; never commit secrets.
- Language: ALL user-visible text in Spanish (Chile). ALL code, identifiers, file names,
  CSV columns, API routes and comments in English.
- Formats: currency CLP with no decimals (`$12.990`), dates dd-mm-yyyy in the UI,
  ISO yyyy-mm-dd in storage. Prices are final prices; no IVA handling.

## CSV data layer requirements
> **Superseded:** the data layer now uses MySQL/MariaDB (see README → Data). The CSV notes below
> are kept as the original Phase 1 spec; `scripts/migrate-csv-to-mysql.js` imports old CSV data.

- Global files in `data/`: `businesses.csv`, `users.csv`, `invites.csv`.
- Per-tenant folder `data/tenants/<businessId>/` containing: `expense_categories.csv`,
  `expenses.csv`, `products.csv`, `sales.csv`, `sale_items.csv`.
- A per-file async write lock (queue) so concurrent writes never interleave.
- Atomic writes: write to a temp file in the same folder, then rename over the original.
- Create missing files with headers automatically.
- The tenant repository is constructed with a businessId and can ONLY resolve paths inside
  that tenant's folder (reject anything else; validate ids, no path traversal).

## Data model
Global:
- businesses: id, name, slug (unique, url-safe, generated from name), createdAt, active
- users: id, businessId, email (unique, lowercase), passwordHash (bcrypt), createdAt, lastLoginAt
  (exactly one user per business in Phase 1)
- invites: id, tokenHash (sha256), businessName (optional prefill), note, createdAt,
  expiresAt (7 days), usedAt, usedByBusinessId, revokedAt
Per tenant:
- expense_categories: id, businessId, name, active — seeded at registration with:
  Insumos / Materias primas, Sueldos, Arriendo, Electricidad, Gas, Agua, Otros
- expenses: id, businessId, date, categoryId, amount, description, createdAt
- products: id, businessId, name, price, active, createdAt
- sales: id, businessId, mode ('single' | 'summary'), date, periodStart, periodEnd,
  total, note, createdAt
  - 'single': one sale with its items; date = sale date; period fields empty.
  - 'summary': totals per product for a day or a week; user picks periodStart/periodEnd;
    date = periodEnd and decides which month it counts toward.
- sale_items: id, businessId, saleId, productId, productName (snapshot), quantity,
  unitPrice (snapshot, editable at entry), subtotal
Soft-delete (active=false) for categories and products in use; hard delete allowed for
expenses and sales (with confirmation).

## Tenancy & security (critical — one business must never access another's data)
- URLs: tenant pages and API live under `/b/:slug/...` (e.g. `/b/pizzeria-roma/ventas`,
  `/b/pizzeria-roma/api/expenses`). Resolve the tenant in ONE middleware so moving to
  subdomains later only changes that middleware.
- Middleware on every tenant route: require a session, load the business by slug, and
  verify session.businessId === business.id. On mismatch or unknown slug return 404
  (don't reveal existence). Routes receive only `req.tenantDb` (the scoped repository);
  they never build file paths themselves.
- Auth: email + password, bcrypt (cost 12), express-session with a file-backed store
  (survives Passenger restarts), cookie httpOnly, sameSite=lax, secure in production.
  Regenerate session id on login. Login rate limiting (e.g. 5 attempts / 15 min per IP+email).
- CSRF protection for state-changing requests (double-submit token or sameSite+origin check).
- Validate and sanitize all input server-side; escape all output in the frontend
  (no innerHTML with user data).
- No password recovery in Phase 1 (admin can reset a password from the admin page).
- Include automated tests proving cross-tenant access fails (user A requesting tenant B's
  pages and API by slug and by record id).

## Invite-only registration
- Platform admin area at `/admin` (separate login using ADMIN_EMAIL/ADMIN_PASSWORD_HASH).
  Admin can: create an invite (optional business name + note) and copy its link;
  list invites with status (pendiente / usada / expirada / revocada); revoke; list
  businesses; activate/deactivate a business; reset a business user's password.
- Invite link: `${BASE_URL}/registro?token=<32 random bytes, base64url>`. Store only the
  sha256 hash. Single use, expires in 7 days.
- `/registro` validates the token, then asks for: business name (prefilled if given),
  email, password + confirmation (min 8 chars). On submit (re-validate token): create
  business + unique slug, tenant folder with seeded categories, user, mark invite used,
  log in, and redirect to `/b/<slug>/inicio`. Show a friendly Spanish message for
  invalid/expired/used tokens.

## Screens (tenant)
Menu wording in plain Spanish:
- Inicio (dashboard): current month Ingresos, Egresos, Ganancia (green/red), quick
  buttons "Registrar venta" / "Registrar gasto", top 5 products of the month, and the
  "Primeros pasos" checklist (see UX).
- Lo que vendo (Ventas): list by month; button "Registrar venta" with two clearly
  explained options:
  - "Venta individual": pick products + quantities (price prefilled, editable), live total.
  - "Resumen del día o semana": pick period, enter quantity sold per active product
    (a grid of all products), live total.
  Edit/delete sales.
- Lo que gasto (Gastos): list by month with category filter; add/edit/delete expense
  (date, category, amount, description). Manage categories (add, rename, deactivate).
- Mis productos: add/edit/deactivate products (name, price).
- Mi balance: month selector (default current). Ingresos total + breakdown by product
  (quantity, amount); Egresos total + breakdown by category; Ganancia del mes.
  Simple bar comparing the last 6 months. Printable view.
- Mi cuenta: change password, log out.

## UX for non-technical users (required)
- Mobile-first responsive design, large touch targets, readable fonts, high contrast.
- Help panel on the right of every screen (collapsible; collapsed state remembered in
  localStorage). Content per screen in plain Spanish: what this screen is for, an example
  for different business types (pizzería, tienda de ropa, artesanía), and common mistakes.
  On mobile it becomes a "¿Cómo funciona?" button that opens the same content.
  Keep help texts in one file (`public/help/es.js`) so they're easy to edit.
- "Primeros pasos" checklist on Inicio, auto-ticked from real data, hidden once complete:
  Revisa tus categorías de gastos → Agrega tus productos → Registra tu primer gasto →
  Registra tu primera venta → Mira tu balance del mes.
- Empty states that teach (one sentence + example + primary action button), never an
  empty table.
- "?" hint icon next to non-obvious fields.
- Friendly Spanish validation and error messages; confirm before deletes; success toasts.
- Amount inputs accept "12990", "12.990" or "$12.990".

## Project structure (suggested)
mi-negocio/
  server/ index.js, config.js, middleware/ (auth, tenant, csrf, rateLimit),
          db/ (csvStore.js with locks + atomic writes, globalRepo.js, tenantRepo.js),
          routes/ (auth, admin, registration, expenses, categories, products, sales, balance),
          services/ (balance.js), views or public pages
  public/ shared CSS/JS, help/es.js, pages per screen
  data/ (gitignored; created at runtime)
  tests/ (node:test or jest + supertest)
  deploy.sh, .ftpconfig.example, .env.example, README.md (setup, env vars, deploy, how to
  create the admin password hash, and notes for the future MySQL migration)

## Caja (point of sale) + Administración (added after first iteration)
The app has two areas:
- **Caja** (`/b/<slug>/caja`): the landing screen after login, for daily selling. Optimized
  for PC, also works on tablet/phone.
  - Big product tiles (name, price, badge with qty in cart), colored automatically by product
    group. Tiles ordered by best sellers (last 30 days), then name.
  - Instant search box (autofocus on PC). Enter adds the first match, Esc clears.
  - Group tabs: "Todos" + one per product group.
  - Cart: right column on PC; bottom bar + sheet on phone. −/+ buttons, typed quantity,
    remove line, empty cart. Cart persisted in localStorage per business.
  - "Cobrar" → confirmation with total → saves a sale with mode 'pos', today's date,
    prices taken from the product on the server (the cashier can't change prices).
  - "Hoy: N ventas · $X" strip with today's caja sales; cancelling one requires the PIN.
- **Administración** (all other screens: Inicio, Lo que vendo, Lo que gasto, Mis productos,
  Mi balance, Mi cuenta) is protected by a 4-digit **owner PIN** so employees can sell
  without seeing numbers or changing prices.
  - PIN is set at registration (accounts without a PIN create one using their password).
  - Unlock lasts until the owner goes back to the Caja, presses "Bloquear", logs out, or
    15 minutes without activity. Enforced server-side (HTTP 423 when locked).
  - 5 wrong PINs → PIN disabled until the owner logs in again with the password;
    "¿Olvidaste tu PIN?" unlocks with the account password. PIN can be changed in Mi cuenta.
  - Without unlock, the API only allows: me, POS catalog, creating POS sales, today's POS
    summary, unlocking.
- Product groups (`product_groups`: id, businessId, name, active; `products.groupId`)
  managed in Mis productos.
- Not in scope now: payment methods, change ("vuelto"), cierre de caja, product photos
  (photos come with Phase 4: a public web page per business built from its products).

## Out of scope for Phase 1 (design so they can be added later)
Recipes / product cost & margin, stock/inventory, fixed-cost allocation, combos, IVA,
password recovery by email, multiple users/roles per business, subdomains per business,
MySQL migration.

## Definition of done
- Fresh install + `npm start` works locally; admin can create an invite, a new owner can
  register through it, set up categories/products, record expenses and both kinds of
  sales, and see a correct monthly balance.
- Tests pass, including the cross-tenant isolation tests and balance calculations
  (including weekly summaries counted in the month of periodEnd).
- README explains local setup and cPanel deploy.
