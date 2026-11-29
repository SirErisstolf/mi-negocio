# mi-negocio

Platform where small businesses (pizzerias, clothes shops, handicraft, workshops…) record
what they sell and what they spend, and see a clear monthly balance:
**Ingresos − Egresos = Ganancia del mes**. Many businesses share one installation, each
completely isolated. The UI is in Spanish; code is in English. See `PROMPT.md` for the
full Phase 1 spec.

## Tech
Node.js + Express 5, vanilla JS/HTML/CSS (no build step), CSV files as tables.

## Local setup
```bash
npm install
cp .env.example .env          # then fill it in:
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # SESSION_SECRET
node scripts/hash-password.js                                                     # ADMIN_PASSWORD_HASH (asks, hidden)
npm run dev                   # or: npm start
npm test
```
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
- Routes only get `req.tenantDb`, a repository locked to `data/tenants/<businessId>/` that also
  filters every row by `businessId`.
- `tests/isolation.test.js` proves business A can't read or change business B's data.
- To move to subdomains later, change how the slug is read in `tenant.js`.

### Caja and the owner PIN
- The Caja only uses `/pos/*`, `/me`, `/unlock`, `/lock` and `/pin`; everything else is behind
  `requireUnlocked` (`server/routes/tenant/lock.js`) and answers **423** when locked.
- Unlock is stored in the session; it ends on "Ir a la caja", logout, or 15 min idle.
- 5 wrong PINs → only the account password unlocks (and a password login resets it).
- POS sales take prices from the catalog server-side and can only be dated yesterday..tomorrow.

### Data (`data/`, gitignored, created automatically)
```
data/businesses.csv  users.csv  invites.csv  sessions/
data/tenants/<businessId>/expense_categories.csv expenses.csv product_groups.csv products.csv
                         sales.csv sale_items.csv settings.csv
```
Writes are serialized per file and atomic (temp file + rename). Columns are in `server/db/schema.js`.

### Sales
- `single`: one sale with its items, counted on its date.
- `summary`: totals per product for a day/week (max 31 days), counted in the month of `periodEnd`.
- Items store a snapshot of product name and unit price, so later price changes don't rewrite history.

## Deploy (cPanel)
1. In cPanel → *Setup Node.js App*: create an app for `mi-negocio.optisoft.cl`, startup file
   `server/index.js`, Node 18+.
2. Set environment variables there: `NODE_ENV=production`, `BASE_URL=https://mi-negocio.optisoft.cl`,
   `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`. (Or upload a `.env` next to `package.json`.)
3. `cp .ftpconfig.example .ftpconfig`, fill it in, then `./deploy.sh` (runs tests first).
4. Run *npm install* from the cPanel app page and restart.

`ADMIN_PASSWORD_HASH` is the hex value printed by `scripts/hash-password.js` (LiteSpeed alters the `$` signs
of a raw bcrypt hash; the app decodes hex and also accepts a raw hash locally). On this host the app root is
`~/mi-negocio-app` (outside `public_html`) and `DATA_DIR` is `~/mi-negocio-data`.

`deploy.sh` never touches the server's `data/` folder. Back it up regularly (it's all the businesses' data).

## Future: MySQL migration notes
- Each CSV file maps to a table with the same columns; per-tenant rows already carry `businessId`.
- Ids are numbered **per business** today (each tenant's `products.csv` starts at 1). When merging
  into shared tables, either use auto-increment ids and remap foreign keys (`categoryId`,
  `productId`, `saleId`) during import, or use a composite key `(businessId, id)`.
- Only `server/db/` needs to change; routes use the repository interface (`list/get/insert/update/remove`).

## Phase 2+ ideas
Recipes/product cost and margin, stock, fixed-cost allocation, combos, IVA, password recovery by
email, subdomains per business, MySQL.
