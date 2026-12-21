/**
 * Organic referral partner tests: visibility, term dates, matching, renewal window.
 * Pure tests run anywhere (no DB required).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  ORGANIC_PARTNER_INVOICE_REQUEST_BLURB,
  ORGANIC_PARTNER_PLAN,
  ORGANIC_PARTNER_UNIT_AMOUNT_PENCE,
  isOrganicPartnerInvoiceRequestBlurb,
} from "@/lib/organic-partners/config";
import {
  buildOrganicPartnerCheckoutSessionParams,
  checkoutSessionReadyToActivate,
} from "@/lib/organic-partners/checkout-session";
import {
  addMonths,
  partnerEffectiveStatus,
  partnerIsActive,
  partnerTermDates,
  shouldSendRenewalReminder,
} from "@/lib/organic-partners/rules";
import { matchOrganicPartnersFromRecords } from "@/lib/organic-partners/match";
import {
  organicPartnerPublic,
  organicPartnerVisibleFor,
} from "@/lib/organic-partners/visibility";
import { isOrganicPartnerCheckout } from "@/lib/organic-partners/billing-detect";

describe("product constants", () => {
  it("prices the listing at £299 ex VAT", () => {
    assert.equal(ORGANIC_PARTNER_UNIT_AMOUNT_PENCE, 29900);
    assert.equal(ORGANIC_PARTNER_PLAN, "organic_referral_partner_299");
  });

  it("marks /for-firms invoice request blurbs for admin", () => {
    assert.equal(isOrganicPartnerInvoiceRequestBlurb(ORGANIC_PARTNER_INVOICE_REQUEST_BLURB), true);
    assert.equal(isOrganicPartnerInvoiceRequestBlurb(null), false);
    assert.equal(isOrganicPartnerInvoiceRequestBlurb("ordinary blurb"), false);
  });
});

describe("visibility gate", () => {
  it("is off by default", () => {
    delete process.env.ORGANIC_PARTNER_PUBLIC;
    delete process.env.ORGANIC_PARTNER_PREVIEW_EMAILS;
    assert.equal(organicPartnerPublic(), false);
    assert.equal(organicPartnerVisibleFor(null), false);
    assert.equal(organicPartnerVisibleFor("saif@example.com"), false);
  });
  it("opens for preview emails when not public", () => {
    process.env.ORGANIC_PARTNER_PUBLIC = "false";
    process.env.ORGANIC_PARTNER_PREVIEW_EMAILS = "saif@example.com, other@test.com";
    assert.equal(organicPartnerVisibleFor("saif@example.com"), true);
    assert.equal(organicPartnerVisibleFor("SAIF@example.com"), true);
    assert.equal(organicPartnerVisibleFor("nope@example.com"), false);
    delete process.env.ORGANIC_PARTNER_PUBLIC;
    delete process.env.ORGANIC_PARTNER_PREVIEW_EMAILS;
  });
  it("opens for everyone when public", () => {
    process.env.ORGANIC_PARTNER_PUBLIC = "true";
    assert.equal(organicPartnerPublic(), true);
    assert.equal(organicPartnerVisibleFor(null), true);
    delete process.env.ORGANIC_PARTNER_PUBLIC;
  });
});

describe("preview vs non-preview matching access", () => {
  it("blocks matching for anonymous and non-preview users while hidden", () => {
    process.env.ORGANIC_PARTNER_PUBLIC = "false";
    process.env.ORGANIC_PARTNER_PREVIEW_EMAILS = "preview@legalshaman.com";
    assert.equal(organicPartnerVisibleFor(null), false);
    assert.equal(organicPartnerVisibleFor("user@example.com"), false);
    delete process.env.ORGANIC_PARTNER_PUBLIC;
    delete process.env.ORGANIC_PARTNER_PREVIEW_EMAILS;
  });

  it("allows matching for preview emails while hidden (same gate as for-firms/checkout)", () => {
    process.env.ORGANIC_PARTNER_PUBLIC = "false";
    process.env.ORGANIC_PARTNER_PREVIEW_EMAILS = "preview@legalshaman.com, qa@example.com";
    assert.equal(organicPartnerVisibleFor("preview@legalshaman.com"), true);
    assert.equal(organicPartnerVisibleFor("qa@example.com"), true);
    delete process.env.ORGANIC_PARTNER_PUBLIC;
    delete process.env.ORGANIC_PARTNER_PREVIEW_EMAILS;
  });

  it("allows matching for everyone when public, including unsigned-in", () => {
    process.env.ORGANIC_PARTNER_PUBLIC = "true";
    delete process.env.ORGANIC_PARTNER_PREVIEW_EMAILS;
    assert.equal(organicPartnerVisibleFor(null), true);
    assert.equal(organicPartnerVisibleFor("anyone@example.com"), true);
    delete process.env.ORGANIC_PARTNER_PUBLIC;
  });
});

describe("checkout session parameters", () => {
  it("uses an existing customer with VAT collection, not customer_email alone", () => {
    const params = buildOrganicPartnerCheckoutSessionParams({
      partnerId: "partner_1",
      firmName: "Acme Solicitors LLP",
      customerId: "cus_test_123",
      priceId: "price_test_organic",
      taxRateId: "txr_uk_vat_20",
      origin: "https://www.legalshaman.com",
    });

    assert.equal(params.mode, "payment");
    assert.equal(params.customer, "cus_test_123");
    assert.equal("customer_email" in params && params.customer_email != null, false);
    assert.equal("customer_creation" in params && params.customer_creation != null, false);
    assert.deepEqual(params.customer_update, { name: "auto", address: "auto" });
    assert.deepEqual(params.tax_id_collection, { enabled: true });
    assert.equal(params.invoice_creation?.enabled, true);
    assert.equal(
      params.invoice_creation?.invoice_data?.metadata?.product,
      ORGANIC_PARTNER_PLAN,
    );
    assert.equal(params.invoice_creation?.invoice_data?.metadata?.partnerId, "partner_1");
    assert.equal(params.billing_address_collection, "required");
    assert.equal(params.client_reference_id, "partner_1");
    assert.equal(params.metadata?.product, ORGANIC_PARTNER_PLAN);
    assert.equal(params.metadata?.partnerId, "partner_1");
    assert.match(
      params.success_url || "",
      /\/for-firms\?partner=success&session_id=\{CHECKOUT_SESSION_ID\}$/,
    );
    assert.match(params.cancel_url || "", /\/for-firms\?partner=cancelled$/);

    const line = params.line_items?.[0];
    assert.ok(line && "price" in line);
    assert.equal(line.price, "price_test_organic");
    assert.equal(line.quantity, 1);
    assert.deepEqual(line.tax_rates, ["txr_uk_vat_20"]);
  });

  it("omits tax_rates when no VAT tax rate id is configured", () => {
    const params = buildOrganicPartnerCheckoutSessionParams({
      partnerId: "partner_2",
      firmName: "No VAT Firm",
      customerId: "cus_test_456",
      priceId: "price_test_organic",
      origin: "https://www.legalshaman.com",
    });
    const line = params.line_items?.[0];
    assert.ok(line && "price" in line);
    assert.equal("tax_rates" in line, false);
  });
});

describe("checkout activation gate", () => {
  it("activates only paid or no_payment_required sessions", () => {
    assert.equal(
      checkoutSessionReadyToActivate({ payment_status: "paid", status: "complete" }),
      true,
    );
    assert.equal(
      checkoutSessionReadyToActivate({
        payment_status: "no_payment_required",
        status: "complete",
      }),
      true,
    );
    assert.equal(
      checkoutSessionReadyToActivate({ payment_status: "unpaid", status: "complete" }),
      false,
    );
    assert.equal(
      checkoutSessionReadyToActivate({ payment_status: "paid", status: "expired" }),
      false,
    );
  });

  it("detects organic partner checkout metadata", () => {
    assert.equal(isOrganicPartnerCheckout({ metadata: { product: ORGANIC_PARTNER_PLAN } }), true);
    assert.equal(isOrganicPartnerCheckout({ metadata: { product: "other" } }), false);
    assert.equal(isOrganicPartnerCheckout({ metadata: null }), false);
  });
});

describe("payment failure and expiry status transitions", () => {
  it("cancels pending checkout on expiry", async () => {
    const { partnerStatusAfterCheckoutExpired } = await import(
      "@/lib/organic-partners/billing-detect"
    );
    assert.equal(partnerStatusAfterCheckoutExpired("pending"), "cancelled");
    assert.equal(partnerStatusAfterCheckoutExpired("unpaid"), "cancelled");
    assert.equal(partnerStatusAfterCheckoutExpired("active"), null);
  });

  it("marks failed invoices unpaid and voided invoices cancelled", async () => {
    const { partnerStatusAfterInvoiceIssue } = await import(
      "@/lib/organic-partners/billing-detect"
    );
    assert.equal(partnerStatusAfterInvoiceIssue("pending", "failed"), "unpaid");
    assert.equal(partnerStatusAfterInvoiceIssue("unpaid", "failed"), "unpaid");
    assert.equal(partnerStatusAfterInvoiceIssue("pending", "voided"), "cancelled");
    assert.equal(partnerStatusAfterInvoiceIssue("unpaid", "uncollectible"), "cancelled");
    assert.equal(partnerStatusAfterInvoiceIssue("active", "failed"), null);
  });
});

describe("term dates", () => {
  it("activates for 12 months", () => {
    const start = new Date("2026-01-15T12:00:00Z");
    const { startsAt, endsAt } = partnerTermDates(start);
    assert.equal(startsAt.toISOString(), start.toISOString());
    assert.equal(endsAt.toISOString(), addMonths(start, 12).toISOString());
    assert.equal(endsAt.getUTCFullYear(), 2027);
    assert.equal(endsAt.getUTCMonth(), 0);
    assert.equal(endsAt.getUTCDate(), 15);
  });
  it("treats only active non-expired partners as live", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    assert.equal(partnerIsActive("active", new Date("2026-12-01T00:00:00Z"), now), true);
    assert.equal(partnerIsActive("active", new Date("2026-05-01T00:00:00Z"), now), false);
    assert.equal(partnerIsActive("pending", new Date("2026-12-01T00:00:00Z"), now), false);
    assert.equal(partnerEffectiveStatus("active", new Date("2026-05-01T00:00:00Z"), now), "expired");
  });
});

describe("renewal reminder", () => {
  it("fires about 30 days before expiry once", () => {
    const endsAt = new Date("2026-07-01T00:00:00Z");
    assert.equal(
      shouldSendRenewalReminder({
        status: "active",
        endsAt,
        renewalReminderSentAt: null,
        now: new Date("2026-06-05T00:00:00Z"),
      }),
      true,
    );
    assert.equal(
      shouldSendRenewalReminder({
        status: "active",
        endsAt,
        renewalReminderSentAt: null,
        now: new Date("2026-05-01T00:00:00Z"),
      }),
      false,
    );
    assert.equal(
      shouldSendRenewalReminder({
        status: "active",
        endsAt,
        renewalReminderSentAt: new Date("2026-06-01T00:00:00Z"),
        now: new Date("2026-06-05T00:00:00Z"),
      }),
      false,
    );
  });
});

describe("matching from partner records", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const records = [
    {
      id: "p1",
      firmName: "Leeds Employment Law",
      website: "https://example.com/leeds",
      phone: "0113 000 0000",
      blurb: "Employment solicitors in Leeds",
      practiceAreas: ["employment"],
      locationsCovered: ["Leeds", "West Yorkshire"],
      status: "active",
      endsAt: new Date("2027-01-01T00:00:00Z"),
    },
    {
      id: "p2",
      firmName: "Housing Help London",
      website: "https://example.com/housing",
      phone: null,
      blurb: null,
      practiceAreas: ["housing"],
      locationsCovered: ["london", "england"],
      status: "active",
      endsAt: new Date("2027-01-01T00:00:00Z"),
    },
    {
      id: "p3",
      firmName: "Expired Firm",
      website: "https://example.com/x",
      phone: null,
      blurb: null,
      practiceAreas: ["employment"],
      locationsCovered: ["Leeds"],
      status: "active",
      endsAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      id: "p4",
      firmName: "Pending Firm",
      website: null,
      phone: null,
      blurb: null,
      practiceAreas: ["employment"],
      locationsCovered: ["Leeds"],
      status: "pending",
      endsAt: null,
    },
  ];

  it("matches practice area and location, labels partner, and skips expired/pending", () => {
    const hits = matchOrganicPartnersFromRecords(
      records,
      { matterType: "employment", locationHint: "Leeds", locationNation: "england" },
      5,
      now,
    );
    assert.equal(hits.length, 1);
    assert.equal(hits[0].title, "Leeds Employment Law");
    assert.equal(hits[0].type, "Organic referral partner");
    assert.match(hits[0].referralPath, /\/api\/organic-partners\/r\/p1/);
    assert.match(hits[0].blurb, /organic referral partner/i);
  });

  it("matches nation-level coverage when town is absent", () => {
    const hits = matchOrganicPartnersFromRecords(
      records,
      { matterType: "housing", locationHint: "", locationNation: "england" },
      5,
      now,
    );
    assert.equal(hits.length, 1);
    assert.equal(hits[0].title, "Housing Help London");
  });

  it("does not cross-match wrong practice areas", () => {
    const hits = matchOrganicPartnersFromRecords(
      records,
      { matterType: "crime", locationHint: "Leeds", locationNation: "england" },
      5,
      now,
    );
    assert.equal(hits.length, 0);
  });
});

describe("help door kind order", () => {
  it("ranks partner after specialist and before firm", async () => {
    const { rankPeopleFirst } = await import("@/lib/coherence/peopleFirst");
    const ranked = rankPeopleFirst([
      { id: "f", title: "Firm", kind: "firm", blurb: "", tool: "search_sra" },
      { id: "p", title: "Partner", kind: "partner", blurb: "", tool: "match_organic_partner" },
      { id: "c", title: "CAB", kind: "cab", blurb: "", tool: "match_free_help" },
    ]);
    assert.deepEqual(
      ranked.map((d) => d.id),
      ["c", "p", "f"],
    );
  });
});
