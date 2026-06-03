import { createAuthClient } from "better-auth/react";

// In the browser, always resolve against the current origin so auth calls
// work regardless of which port the dev server happens to be running on.
// On the server (SSR / OAuth redirect generation) fall back to the
// configured URL because window is not available.
const baseURL =
  typeof window !== "undefined"
    ? window.location.origin
    : process.env.NEXT_PUBLIC_SITE_URL;

export const authClient = createAuthClient({ baseURL });

export const { signIn, signUp, signOut, useSession } = authClient;
