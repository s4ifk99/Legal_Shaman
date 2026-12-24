/**
 * Billing catalogue, tax gating, B2B checkout params, portal helpers, webhook helpers.
 * Pure unit tests (no Stripe network, no DB).
 */
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  buildOrganicPartnerCheckoutSessionParams,
  checkoutSessionReadyToActivate,
} from "@/lib/organic-partners/checkout-session";
import { ORGANIC_PARTNER_PLAN } from "@/lib/organic-partners/config";
import {
  B2C_CASE_MANAGER_LOOKUP_KEY,
  B2C_CASE_MANAGER_META,
  DEFAULT_FIRM_PLAN,
  FIRM_PLAN_IDS,
  FIRM_PLAN_LOOKUP_KEYS,
  billingPortalConfigurationId,
  caseManagerMonthlyPriceId,
  firmPlanPriceId,
  isFirmPlanId,
  missingPriceError,
  paidWeeklyPriceId,
  requireCaseManagerMonthlyPriceId,
  requireFirmPlanPriceId,
  requirePaidWeeklyPriceId,
} from "@/lib/billing/prices";
import {
  checkoutTaxSessionFields,
  stripeAutomaticTaxEnabled,
} from "@/lib/billing/checkout-tax";
import { invoiceSubscriptionId } from "@/lib/billing/webhook-utils";

const PRICE_ENV_KEYS = [
  "STRIPE_PRICE_PAID_WEEKLY",
  "STRIPE_PRICE_PAID_4_WEEK",
  "STRIPE_ORGANIC_PARTNER_PRICE_ID",
  "STRIPE_PRICE_FIRM_STANDARD_ANNUAL",
  "STRIPE_PRICE_FIRM_GROWTH_MONTHLY",
  "STRIPE_PRICE_B2C_CASE_MANAGER_MONTHLY",
  "STRIPE_CASE_MANAGER_PRICE_ID",
  "STRIPE_BILLING_PORTAL_CONFIGURATION_ID",
  "STRIPE_AUTOMATIC_TAX_ENABLED",
  "STRIPE_UK_VAT_TAX_RATE_ID",
] as const;

afterEach(() => {
  for (const key of PRICE_ENV_KEYS) delete process.env[key];
  delete process.env.STRIPE_PRICE_FIRM_FOUNDING_ANNUAL;
});

describe("price env resolution (no £3.49/week hardcoded fallback)", () => {
  it("returns empty for paid weekly when unset", () => {
    assert.equal(paidWeeklyPriceId(), "");
    assert.throws(() => requirePaidWeeklyPriceId(), (err: unknown) => {
      assert.ok(err && typeof err === "object" && "code" in err);
      assert.equal((err as { code: string }).code, "price_not_configured");
      return true;
    });
  });

  it("never invents price_1UD4FA… when env is missing", () => {
    const id = paidWeeklyPriceId();
    assert.equal(id.includes("price_1UD4FA"), false);
    assert.equal(id, "");
  });

  it("resolves Organic Leads and Growth from well-named env vars", () => {
    process.env.STRIPE_PRICE_FIRM_STANDARD_ANNUAL = "price_standard";
    process.env.STRIPE_PRICE_FIRM_GROWTH_MONTHLY = "price_growth";
    assert.equal(firmPlanPriceId("standard"), "price_standard");
    assert.equal(firmPlanPriceId("growth"), "price_growth");
    assert.equal(requireFirmPlanPriceId("standard"), "price_standard");
  });

  it("accepts STRIPE_ORGANIC_PARTNER_PRICE_ID as Organic Leads alias", () => {
    process.env.STRIPE_ORGANIC_PARTNER_PRICE_ID = "price_legacy_organic";
    assert.equal(firmPlanPriceId("standard"), "price_legacy_organic");
  });

  it("does not resolve a founding / £299 plan", () => {
    process.env.STRIPE_PRICE_FIRM_FOUNDING_ANNUAL = "price_founding";
    assert.deepEqual([...FIRM_PLAN_IDS], ["standard", "growth"]);
    assert.equal(isFirmPlanId("founding"), false);
    assert.equal(isFirmPlanId("standard"), true);
  });

  it("fails clearly when a requested firm price is missing", () => {
    process.env.STRIPE_PRICE_FIRM_GROWTH_MONTHLY = "price_growth";
    assert.throws(() => requireFirmPlanPriceId("standard"), (err: unknown) => {
      const e = err as ReturnType<typeof missingPriceError>;
      assert.equal(e.code, "price_not_configured");
      assert.equal(e.plan, "standard");
      assert.equal(e.lookupKey, FIRM_PLAN_LOOKUP_KEYS.standard);
      assert.match(e.message, /STRIPE_PRICE_FIRM_STANDARD_ANNUAL/);
      return true;
    });
  });

  it("resolves case manager monthly with legacy alias and lookup key in errors", () => {
    assert.equal(caseManagerMonthlyPriceId(), "");
    assert.throws(() => requireCaseManagerMonthlyPriceId(), (err: unknown) => {
      const e = err as ReturnType<typeof missingPriceError>;
      assert.equal(e.lookupKey, B2C_CASE_MANAGER_LOOKUP_KEY);
      return true;
    });
    process.env.STRIPE_CASE_MANAGER_PRICE_ID = "price_cm_legacy";
    assert.equal(caseManagerMonthlyPriceId(), "price_cm_legacy");
    process.env.STRIPE_PRICE_B2C_CASE_MANAGER_MONTHLY = "price_cm_new";
    assert.equal(caseManagerMonthlyPriceId(), "price_cm_new");
  });

  it("reads portal configuration id", () => {
    assert.equal(billingPortalConfigurationId(), "");
    process.env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID = "bpc_test";
    assert.equal(billingPortalConfigurationId(), "bpc_test");
  });

  it("defaults firm plan id helpers", () => {
    assert.equal(DEFAULT_FIRM_PLAN, "standard");
    assert.equal(isFirmPlanId("standard"), true);
    assert.equal(isFirmPlanId("nope"), false);
  });

  it("shows Organic Leads £499 and Growth Partner labels only", async () => {
    const { FIRM_PLAN_META } = await import("@/lib/billing/prices");
    assert.equal(FIRM_PLAN_META.standard.label, "Organic Leads (12 Months)");
    assert.equal(FIRM_PLAN_META.standard.priceLabel, "£499 / year ex VAT");
    assert.equal(
      FIRM_PLAN_META.standard.blurb,
      "12 months of purely organic inbound leads from people researching UK legal issues on Legal Shaman, with no bespoke campaign or paid promotion.",
    );
    assert.equal(FIRM_PLAN_META.growth.label, "Growth Partner Retainer");
    assert.equal(FIRM_PLAN_META.growth.priceLabel, "£500 / month ex VAT");
    assert.equal(
      FIRM_PLAN_META.growth.blurb,
      "Bespoke monthly media campaign targeting a single area of law or niche case criteria (such as immigration cases or contested probate) to generate qualified client enquiries for your firm.",
    );
    assert.equal("founding" in FIRM_PLAN_META, false);
    const { FIRM_CHECKOUT_PLANS } = await import("@/lib/organic-partners/config");
    assert.deepEqual(
      FIRM_CHECKOUT_PLANS.map((p) => p.id),
      ["standard", "growth"],
    );
    assert.ok(FIRM_PLAN_META.standard.envVars.includes("STRIPE_PRICE_FIRM_STANDARD_ANNUAL"));
    assert.ok(FIRM_PLAN_META.standard.envVars.includes("STRIPE_ORGANIC_PARTNER_PRICE_ID"));
    assert.ok(FIRM_PLAN_META.growth.envVars.includes("STRIPE_PRICE_FIRM_GROWTH_MONTHLY"));
    assert.equal(
      FIRM_PLAN_META.standard.envVars.includes("STRIPE_PRICE_FIRM_FOUNDING_ANNUAL"),
      false,
    );
  });

  it("shows Case Manager £11.99 catalogue copy verbatim", () => {
    assert.equal(B2C_CASE_MANAGER_META.label, "Case Manager");
    assert.equal(B2C_CASE_MANAGER_META.priceLabel, "£11.99/month inc VAT");
    assert.equal(
      B2C_CASE_MANAGER_META.blurb,
      "For people who don't have the time or patience to find and phone around lawyers: an AI agent that asks lawyers about the merits of your case, gives you clarity on likely costs, and books appointments on your behalf.",
    );
    assert.equal(B2C_CASE_MANAGER_META.lookupKey, B2C_CASE_MANAGER_LOOKUP_KEY);
  });
});

describe("STRIPE_AUTOMATIC_TAX_ENABLED gating", () => {
  it("defaults to false and omits tax fields", () => {
    delete process.env.STRIPE_AUTOMATIC_TAX_ENABLED;
    assert.equal(stripeAutomaticTaxEnabled(), false);
    assert.deepEqual(checkoutTaxSessionFields({ collectTaxId: true, customerId: "cus_1" }), {});
  });

  it("enables automatic_tax and B2B tax_id_collection when true", () => {
    process.env.STRIPE_AUTOMATIC_TAX_ENABLED = "true";
    assert.equal(stripeAutomaticTaxEnabled(), true);
    const b2b = checkoutTaxSessionFields({ collectTaxId: true, customerId: "cus_1" });
    assert.deepEqual(b2b.automatic_tax, { enabled: true });
    assert.deepEqual(b2b.tax_id_collection, { enabled: true });
    assert.deepEqual(b2b.customer_update, { address: "auto", name: "auto" });

    const b2c = checkoutTaxSessionFields({ collectTaxId: false });
    assert.deepEqual(b2c.automatic_tax, { enabled: true });
    assert.equal("tax_id_collection" in b2c, false);
  });
});

describe("B2B Hosted Checkout session (subscription mode)", () => {
  it("builds subscription checkout for Organic Leads with tax gated off", () => {
    delete process.env.STRIPE_AUTOMATIC_TAX_ENABLED;
    const params = buildOrganicPartnerCheckoutSessionParams({
      partnerId: "partner_1",
      firmName: "Acme Solicitors LLP",
      customerId: "cus_test_123",
      priceId: "price_standard",
      plan: "standard",
      taxRateId: "txr_uk_vat_20",
      origin: "https://www.legalshaman.com",
    });

    assert.equal(params.mode, "subscription");
    assert.equal(params.customer, "cus_test_123");
    assert.equal("automatic_tax" in params && params.automatic_tax != null, false);
    assert.equal("tax_id_collection" in params && params.tax_id_collection != null, false);
    assert.equal(params.metadata?.product, ORGANIC_PARTNER_PLAN);
    assert.equal(params.metadata?.firmPlan, "standard");
    assert.equal(params.subscription_data?.metadata?.firmPlan, "standard");
    assert.equal("invoice_creation" in params && params.invoice_creation != null, false);

    const line = params.line_items?.[0];
    assert.ok(line && "price" in line);
    assert.equal(line.price, "price_standard");
    assert.deepEqual(line.tax_rates, ["txr_uk_vat_20"]);
  });

  it("enables automatic tax + tax id collection for B2B when flag is on", () => {
    process.env.STRIPE_AUTOMATIC_TAX_ENABLED = "true";
    const params = buildOrganicPartnerCheckoutSessionParams({
      partnerId: "partner_2",
      firmName: "Tax Firm",
      customerId: "cus_tax",
      priceId: "price_standard",
      plan: "standard",
      taxRateId: "txr_should_be_ignored",
      origin: "https://www.legalshaman.com",
    });
    assert.deepEqual(params.automatic_tax, { enabled: true });
    assert.deepEqual(params.tax_id_collection, { enabled: true });
    assert.deepEqual(params.customer_update, { address: "auto", name: "auto" });
    const line = params.line_items?.[0];
    assert.ok(line && "price" in line);
    assert.equal("tax_rates" in line && line.tax_rates != null, false);
  });

  it("activates subscription checkout when payment_status is paid", () => {
    assert.equal(
      checkoutSessionReadyToActivate({
        mode: "subscription",
        payment_status: "paid",
        status: "complete",
      }),
      true,
    );
  });
});

describe("webhook invoice subscription id + idempotency helpers", () => {
  it("reads subscription id from legacy and parent shapes", () => {
    assert.equal(invoiceSubscriptionId({ subscription: "sub_direct" }), "sub_direct");
    assert.equal(invoiceSubscriptionId({ subscription: { id: "sub_obj" } }), "sub_obj");
    assert.equal(
      invoiceSubscriptionId({
        parent: { subscription_details: { subscription: "sub_parent" } },
      }),
      "sub_parent",
    );
    assert.equal(invoiceSubscriptionId({}), null);
  });
});
