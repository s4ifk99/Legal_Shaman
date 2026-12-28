import "server-only";

import { accountsPrisma } from "@/lib/db/accounts";
import type { OAuthProfile } from "@/lib/auth/oauth/types";

export type OAuthLinkResult =
  | {
      ok: true;
      userId: string;
      email: string;
      name: string;
      isNewUser: boolean;
      needsConsent: boolean;
    }
  | { ok: false; error: "unverified_email" | "email_required" | "account_conflict" };

function defaultNameFromEmail(email: string): string {
  const local = email.split("@")[0]?.trim();
  if (!local) return "User";
  return local.replace(/[._-]+/g, " ").slice(0, 255) || "User";
}

/**
 * Resolve an OAuth profile to a Legal Shaman user.
 * 1. Existing (provider, providerAccountId) → sign in.
 * 2. Verified email matching an existing account → link provider and sign in.
 * 3. Unverified email → reject (never link).
 * 4. Otherwise create a new OAuth-only user (no password; consent collected separately).
 */
/** Minimal DB surface so unit tests can inject a fake without Postgres. */
export type OAuthAccountsDb = {
  oAuthAccount: {
    findUnique: (args: unknown) => Promise<{
      userId: string;
      user: {
        id: string;
        email: string;
        name: string;
        privacyConsentAt: Date | null;
      };
    } | null>;
    update: (args: unknown) => Promise<unknown>;
    create: (args: unknown) => Promise<unknown>;
  };
  user: {
    findUnique: (args: unknown) => Promise<{
      id: string;
      email: string;
      name: string;
      emailVerifiedAt: Date | null;
      privacyConsentAt: Date | null;
    } | null>;
    update: (args: unknown) => Promise<unknown>;
    create: (args: unknown) => Promise<{ id: string; email: string; name: string }>;
  };
};

export async function linkOrCreateOAuthUser(
  profile: OAuthProfile,
  db: OAuthAccountsDb = accountsPrisma as unknown as OAuthAccountsDb,
): Promise<OAuthLinkResult> {
  const existingLink = await db.oAuthAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider: profile.provider,
        providerAccountId: profile.providerAccountId,
      },
    },
    select: {
      userId: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          privacyConsentAt: true,
        },
      },
    },
  });

  if (existingLink) {
    // Refresh stored email when Apple/Google sends one on a later login.
    if (profile.email && profile.email !== existingLink.user.email) {
      // Do not rewrite the primary user email automatically; keep oauth row in sync only.
      await db.oAuthAccount.update({
        where: {
          provider_providerAccountId: {
            provider: profile.provider,
            providerAccountId: profile.providerAccountId,
          },
        },
        data: { email: profile.email },
      });
    }
    return {
      ok: true,
      userId: existingLink.user.id,
      email: existingLink.user.email,
      name: existingLink.user.name,
      isNewUser: false,
      needsConsent: !existingLink.user.privacyConsentAt,
    };
  }

  // Returning Apple users may omit email; without a prior link we cannot safely proceed.
  if (!profile.email) {
    return { ok: false, error: "email_required" };
  }

  if (!profile.emailVerified) {
    return { ok: false, error: "unverified_email" };
  }

  const email = profile.email.toLowerCase();
  const existingUser = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      name: true,
      emailVerifiedAt: true,
      privacyConsentAt: true,
    },
  });

  if (existingUser) {
    // Never link on an unverified email claim. Provider must verify the address.
    if (!profile.emailVerified) {
      return { ok: false, error: "unverified_email" };
    }
    // Provider verified the email → safe to link; mark LS email verified if needed.
    if (!existingUser.emailVerifiedAt) {
      await db.user.update({
        where: { id: existingUser.id },
        data: { emailVerifiedAt: new Date() },
      });
    }

    await db.oAuthAccount.create({
      data: {
        userId: existingUser.id,
        provider: profile.provider,
        providerAccountId: profile.providerAccountId,
        email,
      },
    });

    return {
      ok: true,
      userId: existingUser.id,
      email: existingUser.email,
      name: existingUser.name,
      isNewUser: false,
      needsConsent: !existingUser.privacyConsentAt,
    };
  }

  const name = (profile.name?.trim() || defaultNameFromEmail(email)).slice(0, 255);
  const created = await db.user.create({
    data: {
      name,
      email,
      passwordHash: null,
      emailVerifiedAt: new Date(),
      // Consent is collected on /auth/consent before product use.
      privacyConsentAt: null,
      privacyConsentVersion: null,
      autoDeleteWeekly: false,
      oauthAccounts: {
        create: {
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
          email,
        },
      },
    },
    select: { id: true, email: true, name: true },
  });

  return {
    ok: true,
    userId: created.id,
    email: created.email,
    name: created.name,
    isNewUser: true,
    needsConsent: true,
  };
}
