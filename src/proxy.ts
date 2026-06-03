import { NextResponse, type NextRequest } from "next/server";
import { WAITLIST_ONLY } from "@/lib/flags";

// Optimistic check only — Proxy can't safely read the DB on every request, so
// it just looks for the presence of the Better Auth session cookie. The real
// session verification happens in the DAL (server components, actions, and
// route handlers all call `requireSession`/`getSession`). A stale or forged
// cookie gets past the proxy and is rejected at the data layer.
const AUTH_COOKIE_PREFIX = "better-auth.session_token";

// Public routes that should be reachable without a session. Everything else
// requires auth — keep this list short. `/` is the pre-launch landing page;
// the authenticated app lives under /dashboard and /workflows.
const PUBLIC_PATHS = new Set(["/", "/login", "/signup"]);

// Public pages a signed-in user has no reason to see — bounce them to the app.
// The landing page (`/`) is intentionally NOT here: logged-in visitors are
// allowed to view it (the page itself swaps in a "Go to dashboard" link).
const AUTH_PAGES = new Set(["/login", "/signup"]);

function hasSessionCookie(req: NextRequest) {
  // Better Auth prefixes the cookie name with the project (and may append
  // `.0`, `.1` for chunked cookies). Match by prefix rather than exact name.
  for (const c of req.cookies.getAll()) {
    if (c.name.startsWith(AUTH_COOKIE_PREFIX) && c.value) return true;
  }
  return false;
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Pre-launch lockdown: only the waitlist landing page is reachable. Every
  // other route (login, signup, dashboard, workflows, API handlers) is
  // redirected to `/`. Static assets and the auth API are already excluded by
  // the matcher below, and the waitlist server action POSTs to `/`, so it still
  // works. Flip WAITLIST_ONLY=off to open the full app at launch.
  if (WAITLIST_ONLY && pathname !== "/") {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const isPublic = PUBLIC_PATHS.has(pathname);
  const isAuthed = hasSessionCookie(req);

  if (!isAuthed && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    // Preserve the original destination so we can bounce the user back after
    // sign-in. Skip when the destination is itself /login to avoid loops.
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Signed-in users hitting login/signup get sent straight into the app. The
  // landing page is deliberately excluded so they can still view it.
  if (isAuthed && AUTH_PAGES.has(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

// Exclude Next internals, static assets, the auth API, and the metadata image
// routes. The auth routes have to be reachable while signed out so users can
// sign in; the metadata routes (opengraph-image, twitter-image, icons) must be
// publicly fetchable by social/scraper bots — otherwise link previews break,
// especially under WAITLIST_ONLY where everything else redirects to "/".
export const config = {
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|opengraph-image|twitter-image|apple-icon|sitemap.xml|robots.txt|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
