# Organic referral partners (Organic Leads £499/yr or Growth retainer)

Branch: stacked on `feat/v3-product-route`. Not deployed until Saif turns the flag on.

## What is built

- **Product**: organic referral partner listing for law firms / advice partners. Matching Help may surface active partners for matching practice areas and locations, labelled **Organic referral partner**. Free help and legal aid still come first.
- **Price**: Hosted Checkout subscriptions. Default CTA **Organic Leads (12 Months)** at **£499 / year ex VAT** (`ls_firm_standard_annual_gbp`): 12 months of purely organic inbound leads from people researching UK legal issues on Legal Shaman, with no bespoke campaign or paid promotion. Also **Growth Partner Retainer** (£500 / month): bespoke monthly media campaign targeting a single area of law or niche case criteria.
- **Public CTA**: `/for-firms` (gated by `ORGANIC_PARTNER_PUBLIC`). Free Signpost embed remains. Copy no longer says “not claimed listings”.
- **Stripe Checkout**: `POST /api/organic-partners/checkout` — `mode: "subscription"`, plan selection (`standard` default), billing address. `automatic_tax` / `tax_id_collection` only when `STRIPE_AUTOMATIC_TAX_ENABLED=true`.
- **Admin invoices**: `/admin/organic-partners` + `POST /api/admin/organic-partners` — create partner + Stripe invoice (`send_invoice` or `charge_automatically`), due date, Stripe’s own reminders for send_invoice.
- **Activation**: existing `/api/billing/stripe-webhook` handles `checkout.session.completed` and `invoice.paid` / `invoice.payment_succeeded` for this product without changing Case Manager or B2C `users.plan`.
- **Matching Help API**: `POST /api/organic-partners/match` returns active partners for practice area + location (empty when the public flag is off). Client Matching Help calls this via `client-match` so Prisma/`server-only` stay off the client bundle.
- **Clicks**: `/api/organic-partners/r/[id]` increments `referral_click_count` and redirects to the partner website.
- **Renewals**: `POST /api/organic-partners/tick` with `Authorization: Bearer $ORGANIC_PARTNER_CRON_SECRET` expires past-end partners and emails ~30 days before `endsAt` (same pattern as Case Manager tick).

## Env vars

| Var | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | Existing Stripe secret (**test** `sk_test_…` until launch) |
| `STRIPE_WEBHOOK_SECRET` | Existing webhook secret (extend endpoint events; see below) |
| `STRIPE_PRICE_FIRM_STANDARD_ANNUAL` | Organic Leads (12 Months) £499/yr (alias: `STRIPE_ORGANIC_PARTNER_PRICE_ID`) |
| `STRIPE_PRICE_FIRM_GROWTH_MONTHLY` | Growth Partner Retainer £500/mo |
| `STRIPE_PRICE_B2C_CASE_MANAGER_MONTHLY` | Case Manager £11.99/mo inc VAT (alias: `STRIPE_CASE_MANAGER_PRICE_ID`): for people who don't have the time or patience to find and phone around lawyers |
| `STRIPE_AUTOMATIC_TAX_ENABLED` | `"true"` to enable Stripe Tax + tax ID collection (default off) |
| `STRIPE_BILLING_PORTAL_CONFIGURATION_ID` | Optional Customer Portal configuration id |
| `STRIPE_UK_VAT_TAX_RATE_ID` | Optional exclusive UK VAT rate while automatic tax is off |
| `ORGANIC_PARTNER_PUBLIC` | `"true"` to show the offer on `/for-firms` and serve partners in Matching Help. Default off. |
| `ORGANIC_PARTNER_PREVIEW_EMAILS` | Comma list; signed-in emails that can hit Checkout when public is false |
| `ORGANIC_PARTNER_CRON_SECRET` | Bearer secret for the renewal tick |
| `RESEND_API_KEY` / `EMAIL_FROM` | Existing email (renewal reminders log if unset) |

### Stripe TEST setup

```bash
cd web
STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-create-organic-partner-price.ts
```

Put the printed `priceId` and `taxRateId` into `.env.local` / Vercel preview:

```env
STRIPE_PRICE_FIRM_STANDARD_ANNUAL=price_...
STRIPE_ORGANIC_PARTNER_PRICE_ID=price_...
STRIPE_UK_VAT_TAX_RATE_ID=txr_...
ORGANIC_PARTNER_PUBLIC=false
```

Webhook: ensure `/api/billing/stripe-webhook` listens for:

- `checkout.session.completed` (already)
- `customer.subscription.*` (already; Case Manager / B2C)
- **`invoice.paid`** and/or **`invoice.payment_succeeded`** (new for partner invoices)

Checkout settings: customer emails / invoice receipts on. For `send_invoice`, enable Stripe invoice reminders in the Dashboard. Optional: enable customer bank transfer payment methods if partners should pay invoices by bank.

### Stripe LIVE setup (later)

1. Switch to live keys (`sk_live_…`).
2. Re-run the create script **only after** changing the script’s live-key refusal, or create the product/price/tax rate once in the live Dashboard (£499 GBP annual exclusive, 20% UK VAT exclusive).
3. Set live `STRIPE_PRICE_FIRM_STANDARD_ANNUAL` (or alias `STRIPE_ORGANIC_PARTNER_PRICE_ID`) and `STRIPE_UK_VAT_TAX_RATE_ID`.
4. Point the live webhook at the same path with the live signing secret.
5. Set `ORGANIC_PARTNER_PUBLIC=true` when ready.

## Migrations

Accounts DB only:

```bash
cd web
npm run db:migrate:accounts
```

Migration: `20261216120000_organic_referral_partners`.  
Do **not** run against production from this agent. Do **not** use plain `prisma migrate deploy`.

Data DB: unchanged (`npm run db:migrate:data` not required for this feature).

## Tests

```bash
cd web
npm run test:organic-partners
```

## Worker timer (optional, same pattern as Case Manager)

Not installed by default. When deploying renewals:

1. Copy a systemd unit similar to `deploy/systemd/case-manager-tick.*` that POSTs `http://127.0.0.1:3000/api/organic-partners/tick` with `Authorization: Bearer $ORGANIC_PARTNER_CRON_SECRET`.
2. Or call the tick from an existing daily admin cron once the secret is set.

## Matching note

Partners are loaded from `organic_referral_partners` (accounts DB) and filtered by `practice_areas` + `locations_covered` against the session matter and location. No hand-written firm list. Serving is gated by `ORGANIC_PARTNER_PUBLIC` so a dark deploy does not surface unpaid listings.
