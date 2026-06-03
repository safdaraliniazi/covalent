import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

// Catch-all route that Better Auth owns: /api/auth/sign-in, /sign-up,
// /sign-out, /callback/google, etc. Don't add custom routes under /api/auth —
// they'll collide with the library's surface.
export const runtime = "nodejs";

export const { GET, POST } = toNextJsHandler(auth);
