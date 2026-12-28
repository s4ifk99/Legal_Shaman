import "server-only";

import { SignJWT, importPKCS8 } from "jose";
import { appleOAuthEnv } from "@/lib/auth/oauth/config";

const APPLE_AUD = "https://appleid.apple.com";
/** Apple allows client secrets up to 6 months; use 5 months to stay safely under. */
const CLIENT_SECRET_TTL_SEC = 60 * 60 * 24 * 150;

/**
 * Build Apple's client_secret: an ES256 JWT signed with the .p8 private key.
 * Claims: iss=Team ID, sub=Services ID (client id), aud=https://appleid.apple.com.
 */
export async function createAppleClientSecret(nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const { clientId, teamId, keyId, privateKey } = appleOAuthEnv();
  if (!clientId || !teamId || !keyId || !privateKey) {
    throw new Error("Apple OAuth is not configured");
  }
  const key = await importPKCS8(privateKey, "ES256");
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: keyId })
    .setIssuer(teamId)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + CLIENT_SECRET_TTL_SEC)
    .setAudience(APPLE_AUD)
    .setSubject(clientId)
    .sign(key);
}

export { CLIENT_SECRET_TTL_SEC as APPLE_CLIENT_SECRET_TTL_SEC };
