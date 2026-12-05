# The Auto Surgeon — POS

Point of sale, job cards and invoicing for The Auto Surgeon. Next.js (App Router) + TypeScript, Tailwind + shadcn/ui, Supabase (Postgres, Auth, Storage), Resend email, SumUp Solo card payments, hosted on Cloudflare Workers (via OpenNext) at pos.theautosurgeon.co.uk.

| Sign in | Emailed code | Dashboard | Settings |
|---|---|---|---|
| ![](docs/screenshots/01-login.png) | ![](docs/screenshots/04-verify-error.png) | ![](docs/screenshots/12-dashboard.png) | ![](docs/screenshots/07-settings-invoicing.png) |

## What it does

- **Phase 1 – Foundation**: schema and RLS on every table, two-step sign-in, staff roles, Settings, app shell.
- **Phase 2 – Customers, vehicles, job cards**: reg-first search with DVLA/DVSA lookups, job board, estimates with signatures. Every job for the same reg lands in that vehicle's job history.
- **MOTs**: tick "This is an MOT" on a job card and record the result (pass, pass with advisories, fail), expiry, mileage and certificate number. Each vehicle's MOT section shows our tests ("Our MOT") above the DVSA history.
- **Phase 3 – Invoices**: editor, gap-free numbers, locked once issued, voiding (never deleting), branded PDF with a QR code to download it, print view, email.
- **Phase 4 – Payments**: cash (works out change), bank transfer, SumUp Solo card payments with refunds. A card payment is only marked paid once SumUp confirms it.
- **Phase 5 – Tracking & reports**: dashboard takings, end-of-day Z-report with a cash-drawer count, SumUp check (till against SumUp's own transaction list), unpaid invoices by age, CSV exports for the accountant, audit log viewer (admins).
- **Phase 6 – Polish**: loading and error screens, offline bar, keyboard shortcuts, tablet layout, demo data, animations.
- **Parts stock**: parts on the shelf with cost, price, shelf location and a low-stock level. Add them to invoices with **From stock** (or type the part number); they come off stock when the invoice is issued and go back if it's voided. Goods in, counts and corrections are all kept in each part's history. The dashboard warns when something runs low.
- **Light mode**: account menu → Light mode. Saved on each device.
- **Customer invoices on their own address**: QR codes and links point to `invoice.theautosurgeon.co.uk/<link>`, a phone-friendly page with the totals, how to pay, the terms and a Download PDF button. That address serves invoice pages and nothing else: anything else goes to the main website, and staff sign-in cookies never reach it. Old `pos…/i/…` links forward there.
- **Security headers**: every response carries HSTS, a strict nonce-based Content Security Policy, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy and cross-origin isolation headers (`src/lib/security-headers.ts`, `public/_headers`). The POS is hidden from search engines.
- **Dashboard**: today's takings, the workshop, a live feed of recent activity, and the setup checklist.

## How sign-in security works

1. Email + password (Supabase Auth). Public sign-up is off. Admins create staff accounts.
2. A 6-digit code is emailed through Resend. It expires in 10 minutes, works once and allows 5 tries. You can request at most 5 codes in 15 minutes. Only an HMAC of the code is stored.
3. "Trust this device for 30 days" stores a random token in an httpOnly cookie. The database keeps only its SHA-256. Staff can forget devices under **Account & security**.
4. **The database enforces 2FA, not only the UI.** Every RLS policy calls `is_staff()`. It checks that the JWT's `session_id` has a verified, unexpired row in `staff_sessions` and that the staff member is active. A password-only session reads nothing. Switching someone off or resetting their password cuts them off immediately.
5. Every sign-in, failed attempt, code, payment, refund, export, settings change and staff change is written to `audit_log`, which is append-only.

## Setup

### 1. Supabase
1. Create a project at supabase.com (London region).
2. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Email provider stays on.
3. Link the project and apply the migrations. `--remote` matters: without it the CLI targets a local stack.
   ```bash
   npx supabase link --project-ref <ref>
   ```
   ```bash
   npx supabase db push --remote --dry-run
   ```
   ```bash
   npx supabase db push --remote
   ```
   Run the same two `db push` commands after every `git pull` that adds files to `supabase/migrations`.
4. Optional: run `supabase/seed.sql` in the SQL editor for starter catalogue items.
5. Copy the Project URL, anon key and service role key into `.env.local` (local development only).

### 2. Environment
```bash
cp .env.example .env.local
```
Fill it in. Generate `AUTH_SECRET` with:
```bash
openssl rand -base64 48
```

### 3. Resend
Verify your domain in Resend, create an API key and set `RESEND_API_KEY` and `EMAIL_FROM` (an address on that domain). In development without a key, sign-in codes print in the terminal running `npm run dev`.

### 4. First admin
```bash
npm install
```
```bash
npm run create-admin -- --email you@your-domain.co.uk --name "Your Name"
```
```bash
npm run dev
```
Open http://localhost:3000, sign in, enter the emailed code, then fill in **Settings**. Add your bank details (Bank & terms): they appear in the "How to pay" box on invoices. Suggested terms & conditions are filled in for you (Branding → Footer and terms); change the storage charge to suit.

### 5. SumUp Solo
All SumUp calls run on the server. The keys are never sent to the browser.

1. **API key**: me.sumup.com → Settings → For Developers → Toolkit → API Keys. Create a secret key → `SUMUP_API_KEY`.
2. **Affiliate key**: me.sumup.com/settings/affiliate-keys. Create one; the Application identifier you type there → `SUMUP_AFFILIATE_APP_ID`, the key → `SUMUP_AFFILIATE_KEY`. SumUp requires both for the Solo Cloud API.
3. **Merchant code**: shown in your SumUp dashboard profile menu (e.g. `MH4H92C7`). Enter it in **Settings → Card reader** and save.
4. **Pair the Solo** (Settings → Card reader):
   1. On the Solo, log out of SumUp (menu → Settings → About → Log out).
   2. Connect it to Wi-Fi, then open **Connections → API → Connect**. It shows a pairing code (valid 5 minutes).
   3. Type the code in the app and press **Pair reader**.
5. To test without real money, tick **Sandbox payments** in Settings and use a SumUp sandbox merchant with the Virtual Solo. The till shows a "Sandbox payments" badge while it's on.

SumUp calls the app back at `/api/webhooks/sumup` with a per-payment signed link. The app never trusts the callback body: it asks SumUp for the result before marking anything paid.

### 6. Cloudflare (live site)
The app runs on Cloudflare Workers through the OpenNext adapter (`wrangler.jsonc`, `open-next.config.ts`). Pushes to the production branch deploy automatically through **Workers Builds**.

- **Build command:** `npx opennextjs-cloudflare build`
- **Deploy command:** `npx opennextjs-cloudflare deploy`
- **Build variables** (inlined into the app at build time): `NEXT_PUBLIC_SUPABASE_ANON_KEY`. `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_SUPABASE_URL` come from the committed `.env.production`.
- **Runtime secrets** (Worker → Settings → Variables and Secrets): `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `SUMUP_API_KEY`, `SUMUP_AFFILIATE_KEY`, `SUMUP_AFFILIATE_APP_ID`, and optionally `DVLA_API_KEY`, `MOT_CLIENT_ID`, `MOT_CLIENT_SECRET`, `MOT_API_KEY`, `MOT_TOKEN_URL`.
- **Invoice address**: attach `invoice.theautosurgeon.co.uk` to the same Worker as a second custom domain. `NEXT_PUBLIC_INVOICE_URL` and `NEXT_PUBLIC_MAIN_SITE_URL` are in `.env.production`.
- The custom domain `pos.theautosurgeon.co.uk` is attached in the dashboard (Worker → Settings → Domains & Routes → Add → Custom domain); the `*.workers.dev` address is switched off in `wrangler.jsonc`.

`npm run preview` builds and runs the Worker locally in Cloudflare's runtime (runtime values come from `.dev.vars`).
Don't run `npm run deploy` from a machine with a `.env.local`: OpenNext bakes local `.env` files into the bundle. Let GitHub deploy instead.

Cache Components is off because OpenNext doesn't support it on Workers yet. Every page renders per request for the signed-in user anyway.

## Using it day to day

- **Keyboard shortcuts** (press `?` in the app): `/` search a reg, `N` new job card, `G` then `D` `J` `I` `P` `C` `V` `S` `R` to jump to Dashboard, Jobs, Invoices, Payments, Customers, Vehicles, Stock or Reports.
- **End of day**: Reports → End of day. Count the drawer, enter the float and the cash counted; it tells you if you're over or short and keeps every count. Print the Z-report if you want a paper copy.
- **SumUp check**: Reports → SumUp check lists any card payment that doesn't match SumUp's own record for that day.
- **Accountant**: Reports → Export gives CSVs of payments, invoices and refunds for any date range up to a year.
- **Offline**: an orange bar appears at the top when the connection drops. Nothing saves until it's back.

## Local development with the Supabase CLI (optional, needs Docker)
```bash
npx supabase start
```
It prints local keys for `.env.local`. Migrations and the seed are applied automatically.

### Demo data
For a local or test project only (never the live one), after creating an admin:
```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/demo-data.sql
```
It adds three demo parts, five demo vehicles (regs starting `DM`), seven job cards (including a car with two jobs and an MOT fail then pass), and four invoices: paid, part paid, a draft and an MOT. Running it twice adds nothing.

## Tests
```bash
npm test
```
Unit tests: money, UK reg formats, 2FA crypto.
```bash
npm run test:db
```
pgTAP: RLS and 2FA enforcement, locked invoices, gap-free numbering, the payment state machine, card payments and refunds, MOT records, cash counts and parts stock. It starts a throwaway Postgres in Docker. With the CLI stack running, `npx supabase test db` runs the same tests.

## Conventions
- Money is integer pence everywhere (`src/lib/money.ts`). VAT rates are basis points (20% = 2000).
- Regs are stored as `AB12CDE` and shown as `AB12 CDE` (`src/lib/reg.ts`).
- Invoices are never deleted, only voided. Issued invoices are locked by a database trigger.
- Payments follow a database-enforced state machine. Cash, transfer and manual card payment times always come from the server clock. Card payments are only marked paid after SumUp confirms them.
- Report days are London days (BST handled).
- Secrets stay on the server. Only `NEXT_PUBLIC_*` values reach the browser.
