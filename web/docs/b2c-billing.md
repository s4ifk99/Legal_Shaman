# B2C billing

The B2C plans are:

- `free`: one distinct new case search per account (lifetime). Follow-up
  questions and internal agent calls do not consume additional searches.
- `paid`: £3.49 per week with unlimited product searches, subject to
  abuse and transport rate limits. Entitlement is tied to the signed-in
  account (`users.plan`).

## Provider setup

1. Set price ids via env only (no hardcoded catalogue fallback). Weekly unlimited:
   `STRIPE_PRICE_PAID_WEEKLY` (legacy alias `STRIPE_PRICE_PAID_4_WEEK`). Case Manager:
   `STRIPE_PRICE_B2C_CASE_MANAGER_MONTHLY` (alias `STRIPE_CASE_MANAGER_PRICE_ID`).
2. Set `STRIPE_SECRET_KEY` (Dashboard → Developers → API keys, live secret).
3. Webhook endpoint: `https://www.legalshaman.com/api/billing/stripe-webhook`
   for `checkout.session.completed`, `invoice.paid` / `invoice.payment_failed`, and
   `customer.subscription.*`. Set `STRIPE_WEBHOOK_SECRET` to the endpoint signing secret.
   Customer Portal: authenticated `POST /api/billing/portal` (optional
   `STRIPE_BILLING_PORTAL_CONFIGURATION_ID`).
4. In RevenueCat, connect the Stripe account, configure the web billing
   entitlement for the paid product, and use the same Legal Shaman user ID as
   the RevenueCat app user ID. Configure RevenueCat webhooks to
   `/api/billing/revenuecat-webhook` and set `REVENUECAT_WEBHOOK_SECRET`.
5. Add `NEXT_PUBLIC_POSTHOG_KEY`. Autocapture and session recording are
   disabled because legal-intake text can be sensitive; only explicit product
   funnel events are sent.

## Customer receipts

Stripe sends payment / paid-invoice emails from the Dashboard, not from this
app:

1. Open [Customer emails](https://dashboard.stripe.com/settings/emails) and
   enable **Successful payments** (and **Refunds** if desired).
2. Open [Subscriptions and emails](https://dashboard.stripe.com/settings/billing/automatic)
   and enable finalized invoice / receipt notifications under
   **Email notifications and customer management**.

Checkout already passes `customer_email`, so receipts have a destination once
those toggles are on.

## Password reset

Accounts can request a reset link from the Sign in dialog (`Forgot password?`).
Links are emailed via Resend (`RESEND_API_KEY`) and open `/reset-password?token=…`.
Tokens are hashed at rest (`password_reset_tokens`) and expire after one hour.

Stripe processes payment. RevenueCat provides entitlement synchronisation and
cross-platform subscription visibility. Legal Shaman mirrors the result into
the local `users.plan` field, which is enforced server-side.

Never grant paid access from a browser-only flag. Test Stripe and RevenueCat
webhooks in sandbox mode before switching the price or endpoints to live mode.
