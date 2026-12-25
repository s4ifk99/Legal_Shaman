/**
 * Create the Case Manager product and £11.99/month GBP price in Stripe TEST mode.
 *   STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-create-case-manager-price.ts
 * Refuses live keys. Prints the price id to put in:
 *   STRIPE_PRICE_B2C_CASE_MANAGER_MONTHLY
 *   STRIPE_CASE_MANAGER_PRICE_ID   (legacy alias)
 * Idempotent: reuses an existing product/price tagged metadata.product=case_manager_949.
 */
import Stripe from "stripe";
import { B2C_CASE_MANAGER_META } from "../lib/billing/prices";

const key = process.env.STRIPE_SECRET_KEY?.trim() || "";
if (!key.startsWith("sk_test_") && !key.startsWith("rk_test_")) {
  console.error("Refusing: STRIPE_SECRET_KEY must be a TEST mode key (sk_test_... or rk_test_...).");
  process.exit(1);
}
const stripe = new Stripe(key);

const UNIT_AMOUNT = 1199;
const LOOKUP_KEY = B2C_CASE_MANAGER_META.lookupKey;

async function main() {
  const products = await stripe.products.search({ query: "metadata['product']:'case_manager_949'" }).catch(() => null);
  let product = products?.data[0];
  if (!product) {
    product = await stripe.products.create({
      name: "Legal Shaman Case Manager",
      description: B2C_CASE_MANAGER_META.blurb + " " + B2C_CASE_MANAGER_META.priceLabel + ", cancel anytime.",
      metadata: { product: "case_manager_949" },
    });
  }
  const prices = await stripe.prices.list({ product: product.id, active: true, limit: 20 });
  let price = prices.data.find(
    (p) => p.currency === "gbp" && p.unit_amount === UNIT_AMOUNT && p.recurring?.interval === "month",
  );
  if (!price) {
    price = await stripe.prices.create({
      product: product.id,
      currency: "gbp",
      unit_amount: UNIT_AMOUNT,
      recurring: { interval: "month" },
      lookup_key: LOOKUP_KEY,
      metadata: { product: "case_manager_949" },
    });
  }
  console.log(
    JSON.stringify({
      livemode: price.livemode,
      productId: product.id,
      priceId: price.id,
      env: {
        STRIPE_PRICE_B2C_CASE_MANAGER_MONTHLY: price.id,
        STRIPE_CASE_MANAGER_PRICE_ID: price.id,
      },
    }),
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
