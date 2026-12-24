/**
 * Create the Organic Referral Partner product, £499 GBP annual subscription price, and 20% UK VAT tax rate
 * in Stripe TEST mode.
 *
 *   STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-create-organic-partner-price.ts
 *
 * Refuses live keys. Prints ids to put in:
 *   STRIPE_PRICE_FIRM_STANDARD_ANNUAL
 *   STRIPE_ORGANIC_PARTNER_PRICE_ID   (legacy alias for the same £499 annual price)
 *   STRIPE_UK_VAT_TAX_RATE_ID
 *
 * Idempotent: reuses existing product/price/tax rate tagged metadata.product=organic_referral_partner_299.
 */
import Stripe from "stripe";

const key = process.env.STRIPE_SECRET_KEY?.trim() || "";
if (!key.startsWith("sk_test_") && !key.startsWith("rk_test_")) {
  console.error(
    "Refusing: STRIPE_SECRET_KEY must be a TEST mode key (sk_test_... or rk_test_...).",
  );
  process.exit(1);
}
const stripe = new Stripe(key);

const PRODUCT_META = "organic_referral_partner_299";
const UNIT_AMOUNT = 49900;
const LOOKUP_KEY = "ls_firm_standard_annual_gbp";

async function main() {
  const products = await stripe.products
    .search({ query: `metadata['product']:'${PRODUCT_META}'` })
    .catch(() => null);
  let product = products?.data[0];
  if (!product) {
    product = await stripe.products.create({
      name: "Legal Shaman Organic Leads",
      description:
        "12-month Organic Leads listing. Legal Shaman may send matching traffic for your practice areas and locations. £499 + VAT per year.",
      metadata: { product: PRODUCT_META },
    });
  }

  const prices = await stripe.prices.list({ product: product.id, active: true, limit: 20 });
  let price = prices.data.find(
    (p) =>
      p.currency === "gbp" &&
      p.unit_amount === UNIT_AMOUNT &&
      p.recurring?.interval === "year",
  );
  if (!price) {
    price = await stripe.prices.create({
      product: product.id,
      currency: "gbp",
      unit_amount: UNIT_AMOUNT,
      tax_behavior: "exclusive",
      recurring: { interval: "year" },
      lookup_key: LOOKUP_KEY,
      metadata: { product: PRODUCT_META },
    });
  }

  // Prefer an existing 20% exclusive VAT rate; otherwise create one.
  const taxRates = await stripe.taxRates.list({ active: true, limit: 100 });
  let taxRate =
    taxRates.data.find(
      (t) =>
        t.metadata?.product === PRODUCT_META ||
        (t.percentage === 20 &&
          t.inclusive === false &&
          /vat/i.test(t.display_name || "") &&
          (t.country === "GB" || !t.country)),
    ) || null;
  if (!taxRate) {
    taxRate = await stripe.taxRates.create({
      display_name: "VAT",
      description: "UK VAT 20%",
      percentage: 20,
      inclusive: false,
      country: "GB",
      metadata: { product: PRODUCT_META },
    });
  }

  console.log(
    JSON.stringify({
      livemode: price.livemode,
      productId: product.id,
      priceId: price.id,
      taxRateId: taxRate.id,
      env: {
        STRIPE_PRICE_FIRM_STANDARD_ANNUAL: price.id,
        STRIPE_ORGANIC_PARTNER_PRICE_ID: price.id,
        STRIPE_UK_VAT_TAX_RATE_ID: taxRate.id,
      },
    }),
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
