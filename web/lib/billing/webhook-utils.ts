/** Pure Stripe webhook helpers (safe for unit tests; no server-only). */

/** Read subscription id from a Stripe Invoice across API shapes. */
export function invoiceSubscriptionId(invoice: {
  subscription?: string | { id?: string } | null;
  parent?: {
    subscription_details?: { subscription?: string | { id?: string } | null } | null;
  } | null;
}): string | null {
  const direct = invoice.subscription;
  if (typeof direct === "string" && direct) return direct;
  if (direct && typeof direct === "object" && typeof direct.id === "string" && direct.id) {
    return direct.id;
  }
  const nested = invoice.parent?.subscription_details?.subscription;
  if (typeof nested === "string" && nested) return nested;
  if (nested && typeof nested === "object" && typeof nested.id === "string" && nested.id) {
    return nested.id;
  }
  return null;
}
