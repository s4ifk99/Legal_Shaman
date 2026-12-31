import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  adminSecretHeaderMatches,
  computeAdminSessionToken,
  getAdminSecret,
  isAdminDevUnprotected,
  isAdminMisconfiguredProduction,
  timingSafeEqualString,
} from "@/lib/admin/auth";
import { isMaintenanceMode, MAINTENANCE_MESSAGE } from "@/lib/maintenance";
import { resolveWikiSlugRedirect } from "@/lib/wiki/slug-redirects";

function isMaintenanceExempt(pathname: string): boolean {
  return (
    pathname === "/maintenance" ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/api/admin")
  );
}

function maintenanceResponse(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;

  if (pathname === "/robots.txt") {
    return new NextResponse("User-agent: *\nDisallow: /\n", {
      status: 200,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store, must-revalidate",
      },
    });
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "maintenance", message: MAINTENANCE_MESSAGE },
      {
        status: 503,
        headers: {
          "retry-after": "172800",
          "cache-control": "no-store, must-revalidate",
        },
      },
    );
  }

  const url = request.nextUrl.clone();
  url.pathname = "/maintenance";
  url.search = "";
  const res = NextResponse.rewrite(url);
  res.headers.set("Retry-After", "172800");
  res.headers.set("Cache-Control", "no-store, must-revalidate");
  return res;
}

const CANONICAL_ORIGIN = "https://www.legalshaman.com";

/**
 * Public origin for absolute redirects.
 *
 * Behind the Cloudflare tunnel `next start -H 127.0.0.1 -p 3000` sees itself as
 * localhost:3000, so `request.nextUrl.origin` leaks `https://localhost:3000`
 * into Location headers. Use the forwarded Host instead, and pin any
 * legalshaman.com host to the canonical www origin.
 */
function publicOrigin(request: NextRequest): string {
  const rawHost =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim() ||
    "";
  const host = rawHost.toLowerCase();
  const hostname = host.replace(/:\d+$/, "");
  if (hostname === "legalshaman.com" || hostname.endsWith(".legalshaman.com")) {
    return CANONICAL_ORIGIN;
  }
  if (host) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      request.nextUrl.protocol.replace(/:$/, "") ||
      "http";
    return `${proto}://${host}`;
  }
  return request.nextUrl.origin;
}

/**
 * Legacy wiki links used encodeURIComponent(fullId), so slashes became %2F.
 * Also 308 renamed slugs (literal "u2019" in the id) to the clean slug,
 * including when the old form is still %2F encoded, in one hop.
 */
function redirectWikiPath(request: NextRequest): NextResponse | null {
  const marker = "/ask-the-shaman/wiki/";
  const raw = request.url;
  const at = raw.indexOf(marker);
  if (at < 0) return null;

  const rest = raw.slice(at + marker.length).split(/[?#]/)[0] ?? "";
  if (!rest) return null;

  let id = "";
  try {
    id = decodeURIComponent(rest);
  } catch {
    return null;
  }

  const mapped = resolveWikiSlugRedirect(id);
  const hadEncodedSlash = /%2[fF]/.test(rest);
  if (!mapped && !hadEncodedSlash) return null;
  const destId = mapped ?? id;
  if (!mapped && !destId.includes("/")) return null;

  const destPath =
    marker +
    destId
      .split("/")
      .filter(Boolean)
      .map((segment) => encodeURIComponent(segment))
      .join("/");

  if (request.nextUrl.pathname === destPath) return null;

  const dest = new URL(destPath, publicOrigin(request));
  dest.search = request.nextUrl.search;
  // If a "?" in an old slug was treated as the query string (Search Console
  // does this), drop that leftover instead of forwarding it as a query.
  if (request.nextUrl.search) {
    const leftover = request.nextUrl.search.replace(/^\?/, "");
    let leftoverDecoded = leftover;
    try {
      leftoverDecoded = decodeURIComponent(leftover.replace(/\+/g, " "));
    } catch {
      leftoverDecoded = leftover.replace(/\+/g, " ");
    }
    const trimmed = leftoverDecoded.replace(/^\s+/, "").replace(/=$/, "").trim();
    const candidates = [
      `${id}?${leftoverDecoded}`,
      `${id}?${trimmed}`,
      `${id}? ${trimmed}`,
    ];
    if (candidates.some((candidate) => resolveWikiSlugRedirect(candidate))) {
      dest.search = "";
    }
  }
  return NextResponse.redirect(dest, 308);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isMaintenanceMode() && !isMaintenanceExempt(pathname)) {
    return maintenanceResponse(request);
  }

  if (pathname === "/maintenance") {
    return NextResponse.redirect(new URL("/", publicOrigin(request)));
  }

  const wikiSlashRedirect = redirectWikiPath(request);
  if (wikiSlashRedirect) return wikiSlashRedirect;

  if (pathname === "/embed/signpost" || pathname.startsWith("/embed/signpost/")) {
    const res = NextResponse.next();
    res.headers.delete("X-Frame-Options");
    res.headers.set("Content-Security-Policy", "frame-ancestors *");
    return res;
  }

  if (!pathname.startsWith("/admin") && !pathname.startsWith("/api/admin")) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/admin/login") || pathname.startsWith("/api/admin/session")) {
    return NextResponse.next();
  }

  if (isAdminMisconfiguredProduction()) {
    if (pathname.startsWith("/api/admin")) {
      return NextResponse.json(
        { error: "ADMIN_SECRET is not configured; admin APIs are disabled in production." },
        { status: 503 },
      );
    }
    return new NextResponse(
      "Admin area disabled: set ADMIN_SECRET in the server environment before deploying.",
      { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }

  if (isAdminDevUnprotected()) {
    const res = NextResponse.next();
    res.headers.set("x-admin-auth-warning", "development-without-admin-secret");
    return res;
  }

  const secret = getAdminSecret()!;
  const cookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const expected = await computeAdminSessionToken(secret);
  const cookieOk = cookie != null && timingSafeEqualString(cookie, expected);

  if (pathname.startsWith("/api/admin")) {
    if (adminSecretHeaderMatches(request) || cookieOk) {
      return NextResponse.next();
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (cookieOk) {
    return NextResponse.next();
  }

  const url = new URL("/admin/login", publicOrigin(request));
  url.searchParams.set("next", pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
