# The Auto Surgeon — POS

Point of sale, job cards and invoicing for The Auto Surgeon. Next.js (App Router) + TypeScript, Tailwind + shadcn/ui, Supabase (Postgres, Auth, Storage), Resend email, SumUp Solo (from phase 4), hosted on Cloudflare Workers (via OpenNext) at pos.theautosurgeon.co.uk.

| Sign in | Emailed code | Dashboard | Settings |
|---|---|---|---|
| ![](docs/screenshots/01-login.png) | ![](docs/screenshots/04-verify-error.png) | ![](docs/screenshots/12-dashboard.png) | ![](docs/screenshots/07-settings-invoicing.png) |

## Build status

- [x] **Phase 1 – Foundation**: schema + RLS for every table, two-step sign-in, staff roles, Settings, app shell
- [ ] Phase 2 – Customers, vehicles, job cards
- [ ] Phase 3 – Invoices (builder, PDF, email)
- [ ] Phase 4 – Payments (cash, transfer, SumUp Solo)
- [ ] Phase 5 – Tracking & reports
- [ ] Phase 6 – Polish

## How sign-in security works

1. Email + password (Supabase Auth). Public sign-up is off. Admins create staff accounts.
2. A 6-digit code is emailed through Resend. It expires in 10 minutes, works once and allows 5 tries. You can request at most 5 codes in 15 minutes. Only an HMAC of the code is stored.
3. "Trust this device for 30 days" stores a random token in an httpOnly cookie. The database keeps only its SHA-256. Staff can forget devices under **Account & security**.
4. **The database enforces 2FA, not only the UI.** Every RLS policy calls `is_staff()`. It checks that the JWT's `session_id` has a verified, unexpired row in `staff_sessions` and that the staff member is active. A password-only session reads nothing. Switching someone off or resetting their password cuts them off immediately.
5. Every sign-in, failed attempt, code, settings change and staff change is written to `audit_log`, which is append-only.

## Setup

### 1. Supabase
1. Create a project at supabase.com (London region).
2. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Email provider stays on.
3. Apply the migrations: `npx supabase link --project-ref <ref>` then `npx supabase db push`. Optionally run `supabase/seed.sql` in the SQL editor to add starter catalogue items.
4. Copy the Project URL, anon key and service role key into `.env.local`.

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
Open http://localhost:3000, sign in, enter the emailed code, then fill in **Settings**.

### 5. Cloudflare (live site)
The app runs on Cloudflare Workers through the OpenNext adapter (`wrangler.jsonc`, `open-next.config.ts`).
Pushes to the production branch deploy automatically through **Workers Builds**.

- **Build command:** `npx opennextjs-cloudflare build`
- **Deploy command:** `npx opennextjs-cloudflare deploy`
- **Build variables** (inlined into the app at build time): `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
  `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_SUPABASE_URL` come from the committed `.env.production`.
- **Runtime secrets** (Worker → Settings → Variables and Secrets): `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM` (and the SumUp/cron keys in later phases).
- The custom domain `pos.theautosurgeon.co.uk` is attached in the dashboard (Worker → Settings → Domains & Routes → Add → Custom domain); the `*.workers.dev` address is switched off in `wrangler.jsonc`.

`npm run preview` builds and runs the Worker locally in Cloudflare's runtime (runtime values come from `.dev.vars`).
Don't run `npm run deploy` from a machine with a `.env.local`: OpenNext bakes local `.env` files into the bundle. Let GitHub deploy instead.

Cache Components is off because OpenNext doesn't support it on Workers yet. Every page renders per request for the signed-in user anyway.

## Local development with the Supabase CLI (optional, needs Docker)
```bash
npx supabase start
```
It prints local keys for `.env.local`. Migrations and the seed are applied automatically.

## Tests
```bash
npm test          # unit: money, UK reg formats, 2FA crypto
```
```bash
npm run test:db   # pgTAP: RLS + 2FA enforcement, locked invoices, gap-free numbering, payment state machine
```
`test:db` starts a throwaway Postgres in Docker. With the CLI stack running, `npx supabase test db` runs the same tests.

## Conventions
- Money is integer pence everywhere (`src/lib/money.ts`). VAT rates are basis points (20% = 2000).
- Regs are stored as `AB12CDE` and shown as `AB12 CDE` (`src/lib/reg.ts`).
- Invoices are never deleted. Issued invoices are locked by a database trigger.
- Payments follow a database-enforced state machine. Cash, transfer and manual card payment times always come from the server clock.
- Secrets stay on the server. Only `NEXT_PUBLIC_*` values reach the browser.
