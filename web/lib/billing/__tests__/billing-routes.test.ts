/**
 * Route-level billing tests with mocked auth / Stripe / DB.
 * Run: npm run test:billing
 */
import { afterEach, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

type PortalPost = (req: Request) => Promise<Response>;
type WebhookPost = (req: Request) => Promise<Response>;

const state = {
  user: null as null | { id: string; email: string; name: string; emailVerified: boolean; plan: string; privacyConsented: boolean },
  customerLookup: null as null | { customerId: string; source: "billing_subscription" | "case_manager" },
  portalCreateArgs: null as null | Record<string, unknown>,
  portalUrl: "https://billing.stripe.com/session/test",
  stripe: null as null | {
    webhooks: { constructEvent: (body: string, sig: string, secret: string) => unknown };
    subscriptions: { retrieve: (id: string) => Promise<unknown> };
  },
  claimed: true as boolean,
  released: [] as string[],
  synced: [] as string[],
  caseSynced: [] as string[],
  organicSynced: [] as string[],
  organicInvoicePaid: [] as string[],
  organicInvoiceFailed: [] as string[],
};

let portalPost: PortalPost | null = null;
let webhookPost: WebhookPost | null = null;

before(async () => {
  mock.module("@/lib/auth/get-current-user", {
    namedExports: {
      getCurrentUser: async () => state.user,
    },
  });

  mock.module("@/lib/billing/portal", {
    namedExports: {
      createBillingPortalSession: async (input: { userId: string; origin: string; returnPath?: string }) => {
        if (!state.customerLookup) {
          const err = new Error("no_stripe_customer");
          (err as Error & { code?: string }).code = "no_stripe_customer";
          throw err;
        }
        state.portalCreateArgs = { ...input, customerId: state.customerLookup.customerId };
        return { url: state.portalUrl, source: state.customerLookup.source };
      },
      findStripeCustomerForUser: async () => state.customerLookup,
    },
  });

  mock.module("@/lib/billing/stripe", {
    namedExports: {
      stripeClient: () => state.stripe,
      billingConfigured: () => Boolean(state.stripe),
      isMissingPriceError: () => false,
    },
  });

  mock.module("@/lib/billing/webhook-idempotency", {
    namedExports: {
      claimStripeWebhookEvent: async () => state.claimed,
      releaseStripeWebhookEvent: async (id: string) => {
        state.released.push(id);
      },
      invoiceSubscriptionId: (invoice: { subscription?: string | null }) =>
        typeof invoice.subscription === "string" ? invoice.subscription : null,
    },
  });

  mock.module("@/lib/billing/subscriptions", {
    namedExports: {
      syncStripeSubscription: async (sub: { id: string }) => {
        state.synced.push(sub.id);
        return true;
      },
    },
  });

  mock.module("@/lib/case-manager/billing", {
    namedExports: {
      handleCaseManagerCheckoutCompleted: async () => undefined,
      isCaseManagerSubscription: (sub: { metadata?: { product?: string } }) =>
        sub.metadata?.product === "case_manager_949",
      syncCaseManagerSubscription: async (sub: { id: string }) => {
        state.caseSynced.push(sub.id);
        return true;
      },
    },
  });

  mock.module("@/lib/organic-partners/billing", {
    namedExports: {
      handleOrganicPartnerCheckoutCompleted: async () => undefined,
      handleOrganicPartnerCheckoutExpired: async () => undefined,
      handleOrganicPartnerInvoicePaid: async (invoice: { id: string }) => {
        state.organicInvoicePaid.push(invoice.id);
      },
      handleOrganicPartnerInvoicePaymentIssue: async (invoice: { id: string }) => {
        state.organicInvoiceFailed.push(invoice.id);
      },
      isOrganicPartnerCheckout: () => false,
      isOrganicPartnerInvoice: (invoice: { metadata?: { product?: string } }) =>
        invoice.metadata?.product === "organic_referral_partner_299",
      isOrganicPartnerSubscription: (sub: { metadata?: { product?: string } }) =>
        sub.metadata?.product === "organic_referral_partner_299",
      syncOrganicPartnerSubscription: async (sub: { id: string }) => {
        state.organicSynced.push(sub.id);
        return true;
      },
    },
  });

  portalPost = (await import("@/app/api/billing/portal/route")).POST;
  webhookPost = (await import("@/app/api/billing/stripe-webhook/route")).POST;
});

afterEach(() => {
  state.user = null;
  state.customerLookup = null;
  state.portalCreateArgs = null;
  state.portalUrl = "https://billing.stripe.com/session/test";
  state.stripe = null;
  state.claimed = true;
  state.released = [];
  state.synced = [];
  state.caseSynced = [];
  state.organicSynced = [];
  state.organicInvoicePaid = [];
  state.organicInvoiceFailed = [];
  delete process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID;
});

describe("POST /api/billing/portal", () => {
  it("rejects unauthenticated requests with 401", async () => {
    assert.ok(portalPost);
    state.stripe = { webhooks: { constructEvent: () => ({}) }, subscriptions: { retrieve: async () => ({}) } };
    const res = await portalPost!(new Request("https://www.legalshaman.com/api/billing/portal", { method: "POST" }));
    assert.equal(res.status, 401);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "auth_required");
  });

  it("returns 404 when the user has no Stripe customer", async () => {
    assert.ok(portalPost);
    state.user = {
      id: "user_1",
      email: "a@example.com",
      name: "A",
      emailVerified: true,
      plan: "free",
      privacyConsented: true,
    };
    state.stripe = { webhooks: { constructEvent: () => ({}) }, subscriptions: { retrieve: async () => ({}) } };
    state.customerLookup = null;
    const res = await portalPost!(
      new Request("https://www.legalshaman.com/api/billing/portal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    assert.equal(res.status, 404);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "no_stripe_customer");
  });

  it("creates a portal session and returns the URL", async () => {
    assert.ok(portalPost);
    state.user = {
      id: "user_1",
      email: "a@example.com",
      name: "A",
      emailVerified: true,
      plan: "paid",
      privacyConsented: true,
    };
    state.stripe = { webhooks: { constructEvent: () => ({}) }, subscriptions: { retrieve: async () => ({}) } };
    state.customerLookup = { customerId: "cus_abc", source: "billing_subscription" };
    const res = await portalPost!(
      new Request("https://www.legalshaman.com/api/billing/portal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ returnPath: "/account" }),
      }),
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { url: string; source: string };
    assert.equal(body.url, state.portalUrl);
    assert.equal(body.source, "billing_subscription");
    assert.equal(state.portalCreateArgs?.userId, "user_1");
  });
});

describe("POST /api/billing/stripe-webhook", () => {
  function makeStripe(event: unknown, retrievedSub: unknown) {
    state.stripe = {
      webhooks: {
        constructEvent: () => event,
      },
      subscriptions: {
        retrieve: async (id: string) => {
          assert.ok(retrievedSub && typeof retrievedSub === "object");
          return { ...(retrievedSub as object), id };
        },
      },
    };
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  }

  it("handles invoice.paid by retrieving a fresh subscription", async () => {
    assert.ok(webhookPost);
    makeStripe(
      {
        id: "evt_paid_1",
        type: "invoice.paid",
        data: {
          object: {
            id: "in_1",
            subscription: "sub_fresh",
            metadata: {},
          },
        },
      },
      {
        id: "sub_fresh",
        status: "active",
        metadata: { legalShamanUserId: "user_1" },
        customer: "cus_1",
        items: { data: [] },
      },
    );
    const res = await webhookPost!(
      new Request("https://www.legalshaman.com/api/billing/stripe-webhook", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=x" },
        body: "{}",
      }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(state.synced, ["sub_fresh"]);
  });

  it("handles invoice.payment_failed with fresh subscription retrieve", async () => {
    assert.ok(webhookPost);
    makeStripe(
      {
        id: "evt_fail_1",
        type: "invoice.payment_failed",
        data: {
          object: {
            id: "in_fail",
            subscription: "sub_fail",
            metadata: { product: "organic_referral_partner_299" },
          },
        },
      },
      {
        id: "sub_fail",
        status: "past_due",
        metadata: { product: "organic_referral_partner_299", partnerId: "p1" },
        customer: "cus_1",
        items: { data: [] },
      },
    );
    const res = await webhookPost!(
      new Request("https://www.legalshaman.com/api/billing/stripe-webhook", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=x" },
        body: "{}",
      }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(state.organicInvoiceFailed, ["in_fail"]);
    assert.deepEqual(state.organicSynced, ["sub_fail"]);
  });

  it("is idempotent on duplicate Stripe event deliveries", async () => {
    assert.ok(webhookPost);
    state.claimed = false;
    makeStripe(
      {
        id: "evt_dup",
        type: "invoice.paid",
        data: { object: { id: "in_dup", subscription: "sub_x", metadata: {} } },
      },
      { id: "sub_x", status: "active", metadata: {}, customer: "cus", items: { data: [] } },
    );
    const res = await webhookPost!(
      new Request("https://www.legalshaman.com/api/billing/stripe-webhook", {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=x" },
        body: "{}",
      }),
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { received: boolean; duplicate?: boolean };
    assert.equal(body.duplicate, true);
    assert.deepEqual(state.synced, []);
  });
});
