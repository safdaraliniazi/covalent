import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

// Centralized session lookup. `cache` memoizes within a single React render
// pass so multiple components calling getSession() during one request hit the
// DB once. Outside of render (route handlers, server actions), each call goes
// through Better Auth's own per-request cookie read — also fine.
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

// Use in pages/layouts that should only render for authenticated users.
// Redirects to /login when there is no session; the caller can assume a
// non-null return value.
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

// Use in route handlers and server actions. Returns null on failure so the
// caller can choose the right status code (401 for handlers, throw for
// actions) instead of always redirecting.
export async function getSessionOrNull() {
  return getSession();
}
