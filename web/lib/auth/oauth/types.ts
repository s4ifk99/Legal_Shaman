export const OAUTH_PROVIDERS = ["google", "apple"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export type OAuthProfile = {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string;
  emailVerified: boolean;
  name?: string | null;
};

export type OAuthStatePayload = {
  provider: OAuthProvider;
  /** Random CSRF nonce; also used as OIDC nonce when the provider supports it. */
  nonce: string;
  /** PKCE code verifier (Google). */
  codeVerifier: string;
  /** Safe relative path to return to after success. */
  next: string;
  /** Unix ms expiry. */
  exp: number;
};

export function isOAuthProvider(value: string): value is OAuthProvider {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}
