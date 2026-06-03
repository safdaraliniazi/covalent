import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { db } from "./db";

// Better Auth handles the entire credential surface: password hashing
// (scrypt by default), session creation, the /api/auth/* routes, the OAuth
// dance for Google, and CSRF checks on its own routes. Anything we expose
// (signin/signup actions, /api/runs, server actions) still needs its own
// `verifySession` — auth covers identity, not authorization.
export const auth = betterAuth({
  database: prismaAdapter(db, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
    // Off for now — there's no transactional email provider wired up. Flip
    // to true once we add one, otherwise users get stuck unable to sign in.
    requireEmailVerification: false,
    minPasswordLength: 8,
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    },
  },
  session: {
    // 7-day rolling session. Token is refreshed on use (see updateAge) so an
    // active user isn't logged out mid-task, but an abandoned session expires.
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
});

export type Session = typeof auth.$Infer.Session;
