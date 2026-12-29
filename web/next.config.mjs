import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Aramb Third Eye uses WebSocket (`ws` + optional native `bufferutil`). Webpack
  // bundling breaks bufferutil.mask → "b.mask is not a function" on Vercel.
  serverExternalPackages: ["@aramb-ai/sdk", "ws", "bufferutil"],
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.0.12"],
  // Keep serverless functions under Vercel's 250mb uncompressed limit.
  // Keys match route paths and (for Turbopack/Webpack NFT) app/ prefixed entry names.
  outputFileTracingExcludes: {
    "/api/admin/**": [
      "./data/wiki-index.json",
      "./data/coherence/**",
      "./data/legal-aid-listings.json",
    ],
    "app/api/admin/**": [
      "./data/wiki-index.json",
      "./data/coherence/**",
      "./data/legal-aid-listings.json",
    ],
  },
  outputFileTracingIncludes: {
    "/ask-the-shaman": ["./data/wiki-index.json"],
    "/ask-the-shaman/wiki/[slug]": ["./data/wiki-index.json"],
    "/ask-the-shaman/wiki/[[...slug]]": ["./data/wiki-index.json"],
    "/api/ask/**": ["./data/wiki-index.json"],
    "/api/coherence/**": ["./data/wiki-index.json", "./data/coherence/**"],
    "app/ask-the-shaman/**": ["./data/wiki-index.json"],
    "app/api/ask/**": ["./data/wiki-index.json"],
    "app/api/coherence/**": ["./data/wiki-index.json", "./data/coherence/**"],
  },
  async redirects() {
    return [
      { source: "/asktheshaman", destination: "/ask-the-shaman", permanent: true },
      { source: "/asktheshaman/:path*", destination: "/ask-the-shaman/:path*", permanent: true },
      { source: "/find-a-lawyer", destination: "/ask-the-shaman", permanent: true },
      { source: "/oslaw", destination: "/ask-the-shaman", permanent: false },
      { source: "/oslr", destination: "/ask-the-shaman", permanent: true },
      { source: "/oslr/:path*", destination: "/oslaw/:path*", permanent: true },
    ];
  },
  // Allow the official Substack newsletter embed on blog surfaces.
  // frame-src only: no default-src, so other resources stay unrestricted.
  async headers() {
    const frameSrc =
      "frame-src 'self' https://legalshaman.substack.com https://*.substack.com https://substack.com";
    return [
      {
        source: "/blog",
        headers: [{ key: "Content-Security-Policy", value: frameSrc }],
      },
      {
        source: "/blog/:path*",
        headers: [{ key: "Content-Security-Policy", value: frameSrc }],
      },
      {
        source: "/ask-the-shaman/wiki/:path*",
        headers: [{ key: "Content-Security-Policy", value: frameSrc }],
      },
    ];
  },
  // When the repo root has another lockfile (e.g. pnpm), Turbopack must treat `web/` as the app root.
  turbopack: {
    root: __dirname,
  },
}

export default nextConfig
