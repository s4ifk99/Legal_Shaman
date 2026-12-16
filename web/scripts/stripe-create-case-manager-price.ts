/**
 * Create the Case Manager product and £9.49/month GBP price in Stripe TEST mode.
 *   STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-create-case-manager-price.ts
 * Refuses live keys. Prints the price id to put in STRIPE_CASE_MANAGER_PRICE_ID.
 * Idempotent: reuses an existing product/price tagged metadata.product=case_manager_949.
 */
import Stripe from "stripe";

const key = process.env.STRIPE_SECRET_KEY?.trim() || "";
if (!key.startsWith("sk_test_") && !key.startsWith("rk_test_")) {
  console.error("Refusing: STRIPE_SECRET_KEY must be a TEST mode key (sk_test_... or rk_test_...).");
  process.exit(1);
}
const stripe = new Stripe(key);

async function main() {
  const products = await stripe.products.search({ query: "metadata['product']:'case_manager_949'" }).catch(() => null);
  let product = products?.data[0];
  if (!product) {
    product = await stripe.products.create({
      name: "Legal Shaman SIA",
      description: "Shaman Interactive Agent: we enquire with the services you approve on your behalf to help find out whether you have a case, and pass their replies back to you. £9.49/month, cancel anytime.",
      metadata: { product: "case_manager_949" },
    });
  }
  const prices = await stripe.prices.list({ product: product.id, active: true, limit: 20 });
  let price = prices.data.find((p) => p.currency === "gbp" && p.unit_amount === 949 && p.recurring?.interval === "month");
  if (!price) {
    price = await stripe.prices.create({
      product: product.id,
      currency: "gbp",
      unit_amount: 949,
      recurring: { interval: "month" },
      metadata: { product: "case_manager_949" },
    });
  }
  console.log(JSON.stringify({ livemode: price.livemode, productId: product.id, priceId: price.id }));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
