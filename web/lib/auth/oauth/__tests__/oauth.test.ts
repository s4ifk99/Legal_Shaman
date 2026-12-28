/**
 * OAuth Google / Apple: state CSRF, linking rules, Apple client secret, env gating.
 * Run: npm run test:oauth
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportPKCS8, decodeJwt } from "jose";

process.env.USER_SESSION_SECRET = process.env.USER_SESSION_SECRET || "test-oauth-session-secret";
process.env.OAUTH_STATE_SECRET = process.env.OAUTH_STATE_SECRET || "test-oauth-state-secret";
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";

describe("oauth state CSRF", () => {
  it("rejects missing and mismatched state", async () => {
    const { createOAuthState, parseAndVerifyOAuthState } = await import("@/lib/auth/oauth/state");
    const { state } = createOAuthState({ provider: "google", next: "/my-case" });

    assert.equal(parseAndVerifyOAuthState(null, "google").ok, false);
    assert.equal(parseAndVerifyOAuthState("", "google").ok, false);
    assert.equal(parseAndVerifyOAuthState("not-a-state", "google").ok, false);
    assert.equal(parseAndVerifyOAuthState(state.slice(0, -4) + "xxxx", "google").ok, false);

    const badProvider = parseAndVerifyOAuthState(state, "apple");
    assert.equal(badProvider.ok, false);
    if (!badProvider.ok) assert.equal(badProvider.error, "provider_mismatch");
  });

  it("accepts a fresh signed state and sanitises next", async () => {
    const { createOAuthState, parseAndVerifyOAuthState, sanitizeOAuthNext } = await import(
      "@/lib/auth/oauth/state"
    );
    assert.equal(sanitizeOAuthNext("https://evil.example/"), "/");
    assert.equal(sanitizeOAuthNext("//evil.example"), "/");
    assert.equal(sanitizeOAuthNext("/my-case?x=1"), "/my-case?x=1");

    const { state, payload } = createOAuthState({
      provider: "apple",
      next: "//evil",
    });
    const verified = parseAndVerifyOAuthState(state, "apple");
    assert.equal(verified.ok, true);
    if (verified.ok) {
      assert.equal(verified.payload.provider, "apple");
      assert.equal(verified.payload.nonce, payload.nonce);
      assert.equal(verified.payload.next, "/");
    }
  });
});

describe("oauth env-var gating", () => {
  const keys = [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "APPLE_CLIENT_ID",
    "APPLE_TEAM_ID",
    "APPLE_KEY_ID",
    "APPLE_PRIVATE_KEY",
    "NEXT_PUBLIC_OAUTH_PREVIEW",
    "OAUTH_PREVIEW_BUTTONS",
  ] as const;
  const saved: Record<string, string | undefined> = {};

  before(() => {
    for (const k of keys) saved[k] = process.env[k];
  });
  after(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("disables providers when secrets are missing", async () => {
    for (const k of keys) delete process.env[k];
    const { isGoogleOAuthConfigured, isAppleOAuthConfigured, oauthProviderStatus } = await import(
      "@/lib/auth/oauth/config"
    );
    assert.equal(isGoogleOAuthConfigured(), false);
    assert.equal(isAppleOAuthConfigured(), false);
    assert.deepEqual(oauthProviderStatus(), { google: false, apple: false });
  });

  it("enables Google independently of Apple", async () => {
    for (const k of keys) delete process.env[k];
    process.env.GOOGLE_CLIENT_ID = "google-client";
    process.env.GOOGLE_CLIENT_SECRET = "google-secret";
    const { isGoogleOAuthConfigured, isAppleOAuthConfigured, oauthProviderStatus } = await import(
      "@/lib/auth/oauth/config"
    );
    assert.equal(isGoogleOAuthConfigured(), true);
    assert.equal(isAppleOAuthConfigured(), false);
    assert.deepEqual(oauthProviderStatus(), { google: true, apple: false });
  });

  it("preview flag shows both buttons without live credentials", async () => {
    for (const k of keys) delete process.env[k];
    process.env.NEXT_PUBLIC_OAUTH_PREVIEW = "1";
    const { isGoogleOAuthConfigured, oauthProviderStatus } = await import("@/lib/auth/oauth/config");
    assert.equal(isGoogleOAuthConfigured(), false);
    assert.deepEqual(oauthProviderStatus(), { google: true, apple: true });
  });
});

describe("oauth start fails closed when unconfigured", () => {
  it("returns 503 for Google start without env", async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.NEXT_PUBLIC_OAUTH_PREVIEW;
    delete process.env.OAUTH_PREVIEW_BUTTONS;
    const { GET } = await import("@/app/api/auth/oauth/[provider]/start/route");
    const res = await GET(new Request("http://localhost/api/auth/oauth/google/start"), {
      params: Promise.resolve({ provider: "google" }),
    });
    assert.equal(res.status, 503);
  });

  it("returns 503 for Apple start without env", async () => {
    delete process.env.APPLE_CLIENT_ID;
    delete process.env.APPLE_TEAM_ID;
    delete process.env.APPLE_KEY_ID;
    delete process.env.APPLE_PRIVATE_KEY;
    const { GET } = await import("@/app/api/auth/oauth/[provider]/start/route");
    const res = await GET(new Request("http://localhost/api/auth/oauth/apple/start"), {
      params: Promise.resolve({ provider: "apple" }),
    });
    assert.equal(res.status, 503);
  });
});

describe("oauth callback state validation", () => {
  it("rejects callback with missing state", async () => {
    process.env.GOOGLE_CLIENT_ID = "gid";
    process.env.GOOGLE_CLIENT_SECRET = "gsecret";
    const { GET } = await import("@/app/api/auth/oauth/[provider]/callback/route");
    const res = await GET(
      new Request("http://localhost/api/auth/oauth/google/callback?code=abc"),
      { params: Promise.resolve({ provider: "google" }) },
    );
    assert.equal(res.status, 302);
    const loc = res.headers.get("location") || "";
    assert.match(loc, /oauth_error=missing_state/);
  });

  it("rejects callback with mismatched state", async () => {
    process.env.GOOGLE_CLIENT_ID = "gid";
    process.env.GOOGLE_CLIENT_SECRET = "gsecret";
    const { createOAuthState } = await import("@/lib/auth/oauth/state");
    const { state } = createOAuthState({ provider: "google" });
    const tampered = state.slice(0, -6) + "tamper";
    const { GET } = await import("@/app/api/auth/oauth/[provider]/callback/route");
    const res = await GET(
      new Request(
        `http://localhost/api/auth/oauth/google/callback?code=abc&state=${encodeURIComponent(tampered)}`,
      ),
      { params: Promise.resolve({ provider: "google" }) },
    );
    assert.equal(res.status, 302);
    const loc = res.headers.get("location") || "";
    assert.match(loc, /oauth_error=state_mismatch/);
  });

  it("fails closed when provider not configured", async () => {
    delete process.env.APPLE_CLIENT_ID;
    delete process.env.APPLE_TEAM_ID;
    delete process.env.APPLE_KEY_ID;
    delete process.env.APPLE_PRIVATE_KEY;
    const { POST } = await import("@/app/api/auth/oauth/[provider]/callback/route");
    const res = await POST(
      new Request("http://localhost/api/auth/oauth/apple/callback", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "code=x&state=y",
      }),
      { params: Promise.resolve({ provider: "apple" }) },
    );
    assert.equal(res.status, 302);
    assert.match(res.headers.get("location") || "", /oauth_error=not_configured/);
  });
});

describe("Apple ES256 client secret", () => {
  it("signs a JWT with Team ID, Key ID, and Services ID claims", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const pem = await exportPKCS8(privateKey);
    process.env.APPLE_CLIENT_ID = "com.legalshaman.web";
    process.env.APPLE_TEAM_ID = "TEAMID1234";
    process.env.APPLE_KEY_ID = "KEYID12345";
    process.env.APPLE_PRIVATE_KEY = pem;

    const { createAppleClientSecret, APPLE_CLIENT_SECRET_TTL_SEC } = await import(
      "@/lib/auth/oauth/apple-client-secret"
    );
    const now = 1_700_000_000;
    const jwt = await createAppleClientSecret(now);
    const claims = decodeJwt(jwt);
    assert.equal(claims.iss, "TEAMID1234");
    assert.equal(claims.sub, "com.legalshaman.web");
    assert.equal(claims.aud, "https://appleid.apple.com");
    assert.equal(claims.iat, now);
    assert.equal(claims.exp, now + APPLE_CLIENT_SECRET_TTL_SEC);

    const header = JSON.parse(Buffer.from(jwt.split(".")[0]!, "base64url").toString("utf8")) as {
      alg: string;
      kid: string;
    };
    assert.equal(header.alg, "ES256");
    assert.equal(header.kid, "KEYID12345");
  });

  it("parses Apple first-login user JSON for the display name", async () => {
    const { parseAppleUserName } = await import("@/lib/auth/oauth/apple");
    assert.equal(
      parseAppleUserName(JSON.stringify({ name: { firstName: "Alex", lastName: "Smith" } })),
      "Alex Smith",
    );
    assert.equal(parseAppleUserName(null), null);
    assert.equal(parseAppleUserName("not-json"), null);
  });
});

describe("oauth link-or-create rules", () => {
  type Row = {
    id: string;
    email: string;
    name: string;
    emailVerifiedAt: Date | null;
    privacyConsentAt: Date | null;
    passwordHash: string | null;
  };

  function makeFakeDb(seed: {
    users?: Row[];
    links?: { provider: string; providerAccountId: string; userId: string; email?: string }[];
  }) {
    const users = [...(seed.users ?? [])];
    const links = [...(seed.links ?? [])];
    return {
      oAuthAccount: {
        async findUnique(args: any) {
          const key = args.where.provider_providerAccountId;
          const link = links.find(
            (l) => l.provider === key.provider && l.providerAccountId === key.providerAccountId,
          );
          if (!link) return null;
          const user = users.find((u) => u.id === link.userId);
          if (!user) return null;
          return { userId: user.id, user };
        },
        async update(args: any) {
          const key = args.where.provider_providerAccountId;
          const link = links.find(
            (l) => l.provider === key.provider && l.providerAccountId === key.providerAccountId,
          );
          if (link && args.data?.email) link.email = args.data.email;
          return link;
        },
        async create(args: any) {
          const row = {
            provider: args.data.provider,
            providerAccountId: args.data.providerAccountId,
            userId: args.data.userId,
            email: args.data.email,
          };
          links.push(row);
          return row;
        },
      },
      user: {
        async findUnique(args: any) {
          return users.find((u) => u.email === args.where.email) ?? null;
        },
        async update(args: any) {
          const u = users.find((x) => x.id === args.where.id);
          if (u && args.data?.emailVerifiedAt) u.emailVerifiedAt = args.data.emailVerifiedAt;
          return u;
        },
        async create(args: any) {
          const row: Row = {
            id: `u_${users.length + 1}`,
            email: args.data.email,
            name: args.data.name,
            emailVerifiedAt: args.data.emailVerifiedAt ?? null,
            privacyConsentAt: args.data.privacyConsentAt ?? null,
            passwordHash: args.data.passwordHash ?? null,
          };
          users.push(row);
          if (args.data.oauthAccounts?.create) {
            links.push({
              provider: args.data.oauthAccounts.create.provider,
              providerAccountId: args.data.oauthAccounts.create.providerAccountId,
              userId: row.id,
              email: args.data.oauthAccounts.create.email,
            });
          }
          return { id: row.id, email: row.email, name: row.name };
        },
      },
      _users: users,
      _links: links,
    };
  }

  it("signs into an existing provider link", async () => {
    const { linkOrCreateOAuthUser } = await import("@/lib/auth/oauth/link-or-create");
    const db = makeFakeDb({
      users: [
        {
          id: "u1",
          email: "a@example.com",
          name: "A",
          emailVerifiedAt: new Date(),
          privacyConsentAt: new Date(),
          passwordHash: null,
        },
      ],
      links: [{ provider: "google", providerAccountId: "g-1", userId: "u1", email: "a@example.com" }],
    });
    const result = await linkOrCreateOAuthUser(
      {
        provider: "google",
        providerAccountId: "g-1",
        email: "a@example.com",
        emailVerified: true,
      },
      db as any,
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.userId, "u1");
      assert.equal(result.isNewUser, false);
      assert.equal(result.needsConsent, false);
    }
  });

  it("links a verified email to an existing account", async () => {
    const { linkOrCreateOAuthUser } = await import("@/lib/auth/oauth/link-or-create");
    const db = makeFakeDb({
      users: [
        {
          id: "u2",
          email: "join@example.com",
          name: "Join",
          emailVerifiedAt: new Date(),
          privacyConsentAt: new Date(),
          passwordHash: "hash",
        },
      ],
    });
    const result = await linkOrCreateOAuthUser(
      {
        provider: "google",
        providerAccountId: "g-new",
        email: "join@example.com",
        emailVerified: true,
        name: "Join Google",
      },
      db as any,
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.userId, "u2");
      assert.equal(result.isNewUser, false);
    }
    assert.equal(db._links.length, 1);
    assert.equal(db._links[0]?.providerAccountId, "g-new");
  });

  it("rejects unverified emails (never links)", async () => {
    const { linkOrCreateOAuthUser } = await import("@/lib/auth/oauth/link-or-create");
    const db = makeFakeDb({
      users: [
        {
          id: "u3",
          email: "raw@example.com",
          name: "Raw",
          emailVerifiedAt: null,
          privacyConsentAt: null,
          passwordHash: "hash",
        },
      ],
    });
    const result = await linkOrCreateOAuthUser(
      {
        provider: "google",
        providerAccountId: "g-unverified",
        email: "raw@example.com",
        emailVerified: false,
      },
      db as any,
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error, "unverified_email");
    assert.equal(db._links.length, 0);
  });

  it("creates a new OAuth-only user needing consent, auto-delete off", async () => {
    const { linkOrCreateOAuthUser } = await import("@/lib/auth/oauth/link-or-create");
    const db = makeFakeDb({});
    const result = await linkOrCreateOAuthUser(
      {
        provider: "apple",
        providerAccountId: "apple-1",
        email: "relay@privaterelay.appleid.com",
        emailVerified: true,
        name: "Pat",
      },
      db as any,
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.isNewUser, true);
      assert.equal(result.needsConsent, true);
    }
    assert.equal(db._users[0]?.passwordHash, null);
    assert.equal(db._users[0]?.privacyConsentAt, null);
    assert.equal(db._links.length, 1);
  });
});

describe("oauth-only self-delete without password", () => {
  it("account DELETE route only requires confirm DELETE, not a password", async () => {
    const src = await import("node:fs").then((fs) =>
      fs.readFileSync(new URL("../../../../app/api/account/route.ts", import.meta.url), "utf8"),
    );
    assert.match(src, /confirm !== "DELETE"/);
    assert.doesNotMatch(src, /password/i);
  });

  it("deleteAccount helper deletes by user id with no password check", async () => {
    const src = await import("node:fs").then((fs) =>
      fs.readFileSync(new URL("../../../../lib/chats/store.ts", import.meta.url), "utf8"),
    );
    assert.match(src, /export async function deleteAccount/);
    assert.match(src, /db\.user\.delete\(\{ where: \{ id: userId \} \}\)/);
  });
});
