import { NextResponse } from "next/server";
import { oauthProviderStatus } from "@/lib/auth/oauth/config";

/** Public: which Continue with … buttons to show. */
export async function GET() {
  return NextResponse.json(oauthProviderStatus(), {
    headers: { "cache-control": "no-store" },
  });
}
