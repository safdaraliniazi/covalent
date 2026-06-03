import type { NextConfig } from "next";

// Baseline CSP for the editor. We allow 'unsafe-inline' on style-src because
// React Flow + Tailwind both emit inline styles, and 'unsafe-inline' on
// script-src because Next's runtime injects bootstrap scripts inline. A
// nonce-based CSP would be tighter, but every <script> emitted by the
// framework would need the per-request nonce wired through — out of scope
// for an MVP. 'unsafe-eval' is included only in dev where Turbopack's HMR
// runtime depends on it; production runs without it.
//
// connect-src is restricted to 'self' because all outbound HTTP calls go
// through the server (the /api/runs handler dispatches via undici with the
// SSRF guard); the browser never talks to a third party directly.
function buildCsp(): string {
  const isDev = process.env.NODE_ENV !== "production";
  const scriptSrc = isDev
    ? "'self' 'unsafe-inline' 'unsafe-eval'"
    : "'self' 'unsafe-inline'";
  const directives: Record<string, string> = {
    "default-src": "'self'",
    "script-src": scriptSrc,
    "style-src": "'self' 'unsafe-inline'",
    "img-src": "'self' data: blob:",
    "font-src": "'self' data:",
    // 'self' covers /api/runs SSE/NDJSON; ws: + http: localhost variants are
    // needed in dev for Turbopack HMR.
    "connect-src": isDev ? "'self' ws: wss: http: https:" : "'self'",
    "frame-ancestors": "'none'",
    "object-src": "'none'",
    "base-uri": "'self'",
    "form-action": "'self'",
  };
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v}`)
    .join("; ");
}

const securityHeaders = [
  // Defense-in-depth against clickjacking. frame-ancestors in the CSP above
  // is the modern replacement, but X-Frame-Options is still honored by older
  // user agents that ignore CSP frame-ancestors.
  { key: "X-Frame-Options", value: "DENY" },
  // Prevent MIME-type sniffing on responses; pairs with text/plain in the
  // response viewer's blob: URLs to block script execution.
  { key: "X-Content-Type-Options", value: "nosniff" },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  // The editor has no use for camera/mic/geo/etc — deny by default so a
  // future dependency or copy-pasted snippet can't quietly request them.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  { key: "Content-Security-Policy", value: buildCsp() },
];

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // saveGraph posts the entire serialized canvas on every autosave. A
      // workflow with ~50 nodes and large default request bodies is well
      // under 1 MB, but the default cap is unhelpfully tight if a user
      // pastes a fat JSON template into a node body. 2 MB gives meaningful
      // room without making it trivial to DoS the server action endpoint.
      bodySizeLimit: "2mb",
    },
  },
  async headers() {
    return [
      {
        // Apply to every route. Next.js evaluates this before the filesystem,
        // so /public assets and API routes alike inherit these headers.
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
