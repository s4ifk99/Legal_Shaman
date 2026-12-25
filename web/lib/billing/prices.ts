/**
 * Stripe price catalogue resolution (server + unit-test safe).
 * No hardcoded live price IDs: missing env vars fail closed.
 */

export const FIRM_PLAN_IDS = ["standard", "growth"] as const;
export type FirmPlanId = (typeof FIRM_PLAN_IDS)[number];

export const FIRM_PLAN_LOOKUP_KEYS = {
  standard: "ls_firm_standard_annual_gbp",
  growth: "ls_firm_growth_monthly_gbp",
} as const;

export const B2C_CASE_MANAGER_LOOKUP_KEY = "ls_b2c_case_manager_monthly_gbp";

/** Display copy for the B2C Case Manager plan (alongside B2B firm plans). */
export const B2C_CASE_MANAGER_META = {
  label: "Case Manager",
  priceLabel: "£11.99/month inc VAT",
  blurb:
    "For people who don't have the time or patience to find and phone around lawyers: an AI agent that asks lawyers about the merits of your case, gives you clarity on likely costs, and books appointments on your behalf.",
  lookupKey: B2C_CASE_MANAGER_LOOKUP_KEY,
  envVars: [
    "STRIPE_PRICE_B2C_CASE_MANAGER_MONTHLY",
    "STRIPE_CASE_MANAGER_PRICE_ID",
  ] as const,
} as const;

/** Display copy for B2B Hosted Checkout plan picker (env keys stay stable). */
export const FIRM_PLAN_META: Record<
  FirmPlanId,
  {
    label: string;
    priceLabel: string;
    blurb: string;
    lookupKey: string;
    envVars: readonly string[];
  }
> = {
  standard: {
    label: "Organic Leads (12 Months)",
    priceLabel: "£499 / year ex VAT",
    blurb:
      "12 months of purely organic inbound leads from people researching UK legal issues on Legal Shaman, with no bespoke campaign or paid promotion.",
    lookupKey: FIRM_PLAN_LOOKUP_KEYS.standard,
    envVars: [
      "STRIPE_PRICE_FIRM_STANDARD_ANNUAL",
      // Legacy alias: previously used for the organic partner listing price.
      "STRIPE_ORGANIC_PARTNER_PRICE_ID",
    ] as const,
  },
  growth: {
    label: "Growth Partner Retainer",
    priceLabel: "£500 / month ex VAT",
    blurb:
      "Bespoke monthly media campaign targeting a single area of law or niche case criteria (such as immigration cases or contested probate) to generate qualified client enquiries for your firm.",
    lookupKey: FIRM_PLAN_LOOKUP_KEYS.growth,
    envVars: ["STRIPE_PRICE_FIRM_GROWTH_MONTHLY"] as const,
  },
};

export const DEFAULT_FIRM_PLAN: FirmPlanId = "standard";

export function isFirmPlanId(value: unknown): value is FirmPlanId {
  return typeof value === "string" && (FIRM_PLAN_IDS as readonly string[]).includes(value);
}

function firstEnv(...names: readonly string[]): string {
  for (const name of names) {
    const v = process.env[name]?.trim();
    if (v) return v;
  }
  return "";
}

/** Legacy B2C weekly unlimited (paused). Empty when unset: never invent a live price id. */
export function paidWeeklyPriceId(): string {
  return firstEnv("STRIPE_PRICE_PAID_WEEKLY", "STRIPE_PRICE_PAID_4_WEEK");
}

export function privacyUpgradePriceId(): string {
  return firstEnv("STRIPE_PRICE_PRIVACY_99P");
}

/** Case Manager / SIA B2C monthly (£11.99 inc VAT catalogue). */
export function caseManagerMonthlyPriceId(): string {
  return firstEnv("STRIPE_PRICE_B2C_CASE_MANAGER_MONTHLY", "STRIPE_CASE_MANAGER_PRICE_ID");
}

export function firmPlanPriceId(plan: FirmPlanId): string {
  return firstEnv(...FIRM_PLAN_META[plan].envVars);
}

export function billingPortalConfigurationId(): string {
  return firstEnv("STRIPE_BILLING_PORTAL_CONFIGURATION_ID");
}

export type MissingPriceError = {
  code: "price_not_configured";
  plan?: FirmPlanId | "paid_weekly" | "case_manager" | "privacy";
  envVars: string[];
  lookupKey?: string;
  message: string;
};

export function missingPriceError(
  plan: MissingPriceError["plan"],
  envVars: readonly string[],
  lookupKey?: string,
): MissingPriceError {
  const listed = envVars.join(" or ");
  return {
    code: "price_not_configured",
    plan,
    envVars: [...envVars],
    lookupKey,
    message: lookupKey
      ? `Stripe price not configured: set ${listed} (lookup key ${lookupKey}).`
      : `Stripe price not configured: set ${listed}.`,
  };
}

/** Resolve a firm plan price or throw a structured MissingPriceError. */
export function requireFirmPlanPriceId(plan: FirmPlanId): string {
  const id = firmPlanPriceId(plan);
  if (id) return id;
  const meta = FIRM_PLAN_META[plan];
  throw missingPriceError(plan, meta.envVars, meta.lookupKey);
}

export function requirePaidWeeklyPriceId(): string {
  const id = paidWeeklyPriceId();
  if (id) return id;
  throw missingPriceError("paid_weekly", ["STRIPE_PRICE_PAID_WEEKLY", "STRIPE_PRICE_PAID_4_WEEK"]);
}

export function requireCaseManagerMonthlyPriceId(): string {
  const id = caseManagerMonthlyPriceId();
  if (id) return id;
  throw missingPriceError(
    "case_manager",
    B2C_CASE_MANAGER_META.envVars,
    B2C_CASE_MANAGER_META.lookupKey,
  );
}
