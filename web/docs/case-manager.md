# Case Manager (£11.99/month inc VAT)

For people who don't have the time or patience to find and phone around lawyers: an AI agent that asks lawyers about the merits of your case, gives you clarity on likely costs, and books appointments on your behalf.

Plan: legal-shaman-case-manager-plan.md. Branch feat/case-manager. Not deployed.

## What is built
- Stripe subscription: /case-manager/upgrade (14-day cancellation wording + express immediate-start tick), POST /api/case-manager/checkout, webhook /api/case-manager/webhook (the existing /api/billing/stripe-webhook also routes Case Manager events here-style into the subscriptions table and never changes users.plan), customer portal POST /api/case-manager/portal, gate helpers getCaseManagerAccess / hasCaseManagerAccess.
- Data model (accounts DB): subscriptions, managed_cases (mode default approval, mode_changed_at), authorities, case_services, case_messages (approval_status, approved_at), service_profiles.
- Setup: /case-manager (start from a chat) -> /case-manager/[id]: shortlist (free advice, legal aid, mediators, solicitors), approve/add services, availability, letter of authority + share consent + signature, contact preference, mode (Approval preselected; Self Driving needs the extra tick, recorded on the authority).
- Outbound: template per plan, from case-<shortid>@cases.legalshaman.com via Resend, only through lib/case-manager/mailer.ts. Approval: drafts wait for approve/edit/reject; 48h reminder. Self Driving: 15-minute hold on first contact, copy to client with pause link, pause on flagged replies. Caps: 10 services and 30 emails per case per month, 1 email per service per day, 1 new enquiry per service per day across clients.
- Inbound: POST /api/inbound/email (Resend Inbound Svix signature, or Cloudflare worker with x-inbound-secret), pluggable parser, matches case address, classifies/summarises (rules + existing LLM), relays to client, flags go to admin queue /admin/case-manager. Client replies to a relay are forwarded to the service (drafted in Approval mode).
- Follow-ups: 3 and 7 working days, then unresponsive. Worker: POST /api/case-manager/tick with Authorization: Bearer $CASE_MANAGER_CRON_SECRET.

## Env vars
| Var | Purpose |
|---|---|
| STRIPE_SECRET_KEY | existing Stripe secret (use sk_test_ until launch) |
| STRIPE_WEBHOOK_SECRET | existing webhook secret; used if the dedicated one is unset |
| STRIPE_CASE_MANAGER_WEBHOOK_SECRET | optional, if the Case Manager endpoint has its own secret |
| STRIPE_PRICE_B2C_CASE_MANAGER_MONTHLY | £11.99/month inc VAT (lookup `ls_b2c_case_manager_monthly_gbp`) |
| STRIPE_CASE_MANAGER_PRICE_ID | legacy alias for the same price id |
| STRIPE_BILLING_PORTAL_CONFIGURATION_ID | optional Customer Portal configuration id |
| STRIPE_AUTOMATIC_TAX_ENABLED | `"true"` enables Stripe Tax on Checkout (default off) |
| CASE_MANAGER_SEND_ENABLED | "true" to actually send Case Manager email. Default off (dry run, logged). |
| CASE_MANAGER_ALLOW_REAL_RECIPIENTS | "true" to allow non-test recipients. Default off: only example.com/.org/.net, resend.dev and *.test (plus CASE_MANAGER_TEST_RECIPIENTS). |
| CASE_MANAGER_TEST_RECIPIENTS | comma-separated extra allowed test addresses |
| CASE_MANAGER_EMAIL_DOMAIN | default cases.legalshaman.com |
| RESEND_API_KEY | existing |
| RESEND_INBOUND_WEBHOOK_SECRET | Resend inbound webhook signing secret (whsec_...) |
| CASE_MANAGER_INBOUND_SECRET | alternative shared secret for a Cloudflare Email Worker (header x-inbound-secret) |
| CASE_MANAGER_CRON_SECRET | bearer secret for the tick endpoint |
| CASE_MANAGER_LINK_SECRET | optional; falls back to USER_SESSION_SECRET for signed pause links |

Stripe setup: enable "customer portal" in Stripe, and set the terms URL in Checkout settings (consent_collection requires it). Add webhook endpoint /api/case-manager/webhook for checkout.session.completed, customer.subscription.created/updated/deleted.

## Migrations
- Accounts DB: npm run db:migrate:accounts (migration 20261215120000_case_manager). Never plain prisma migrate deploy.
- Data DB: unchanged (npm run db:migrate:data if ever needed).

## Tests
TEST_ACCOUNTS_DATABASE_URL=<throwaway> npm run test:case-manager

## Worker timer (install only as part of an approved deploy)

Unit files: deploy/systemd/case-manager-tick.service and deploy/systemd/case-manager-tick.timer (every 5 minutes).
The service runs scripts/case-manager-tick.sh, which POSTs to http://127.0.0.1:3000/api/case-manager/tick with Authorization: Bearer $CASE_MANAGER_CRON_SECRET (read from .env.local in the live tree; override the URL with CASE_MANAGER_TICK_URL). Manual run: npm run case-manager:tick.

Install (needs Saif's deploy approval; not installed yet):

    cp web/deploy/systemd/case-manager-tick.service web/deploy/systemd/case-manager-tick.timer ~/.config/systemd/user/
    systemctl --user daemon-reload
    systemctl --user enable --now case-manager-tick.timer
    systemctl --user list-timers case-manager-tick.timer
