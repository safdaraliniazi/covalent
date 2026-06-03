import Link from "next/link";
import { Workflow as WorkflowIcon } from "lucide-react";
import { WaitlistForm } from "@/components/landing/WaitlistForm";
import { LandingBackground } from "@/components/landing/LandingBackground";
import { WorkflowMockup } from "@/components/landing/WorkflowMockup";
import {
  WaitlistAvatars,
  avatarsFromEmails,
} from "@/components/landing/WaitlistAvatars";
import { getSession } from "@/lib/dal";
import { WAITLIST_ONLY } from "@/lib/flags";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// Public pre-launch landing page. Deliberately self-contained and light-themed:
// it uses explicit zinc/indigo utility classes rather than the app's CSS theme
// variables so it always renders as a clean, bright marketing page regardless
// of the visitor's system dark-mode preference. The authenticated app lives at
// /dashboard.
//
// In waitlist-only mode the rest of the app is sealed off, so we drop the auth
// link entirely. Otherwise signed-in visitors are allowed here and the link
// adapts: "Go to dashboard" when authed, "Sign in" when not.
export default async function Landing() {
  const session = WAITLIST_ONLY ? null : await getSession();

  // Social proof for the waitlist. We pull the total count plus the five most
  // recent signups; their emails are turned into gradient avatars server-side
  // (see avatarsFromEmails) so no address is ever sent to the client.
  const [waitlistCount, recentSignups] = await Promise.all([
    db.waitlist.count(),
    db.waitlist.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, email: true },
    }),
  ]);
  const avatars = avatarsFromEmails(recentSignups);
  return (
    <main className="relative isolate flex min-h-full flex-1 flex-col overflow-hidden bg-white text-zinc-900">
      {/* Soft top glow + a drifting molecule of nodes joined by covalent bonds. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px] bg-[radial-gradient(60%_100%_at_50%_0%,rgba(99,102,241,0.10),transparent_70%)]"
      />
      <LandingBackground />

      <header className="px-6 py-6 sm:px-10">
        <nav className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <WorkflowIcon size={17} />
            </div>
            <span className="text-base font-semibold tracking-tight">Covalent</span>
          </div>
          {!WAITLIST_ONLY && (
            <Link
              href={session ? "/dashboard" : "/login"}
              className="text-sm font-medium text-zinc-500 transition-colors hover:text-zinc-900"
            >
              {session ? "Go to dashboard" : "Sign in"}
            </Link>
          )}
        </nav>
      </header>

      <section className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center sm:py-24">
        <div className="mx-auto flex w-full max-w-2xl flex-col items-center">
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-600">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-500 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-indigo-600" />
            </span>
            Open source · launching soon
          </span>

          <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-6xl">
            The open-source way to
            <br />
            test <span className="text-indigo-600">API workflows.</span>
          </h1>

          <p className="mt-6 max-w-xl text-balance text-base leading-relaxed text-zinc-500 sm:text-lg">
            Build, chain, and replay multi-step API calls on a visual canvas.
            Pass data from one response straight into the next request — no glue
            code, no scattered tabs. Free and open source, forever.
          </p>

          <div className="mt-10 w-full">
            <WaitlistForm />
          </div>

          <WaitlistAvatars count={waitlistCount} avatars={avatars} />
        </div>

        {/* A peek at the product — nodes wired by bonds with data flowing through. */}
        <div className="mt-20 w-full px-2">
          <WorkflowMockup />
        </div>
      </section>

      <footer className="px-6 py-8 sm:px-10">
        <div className="mx-auto flex max-w-5xl items-center justify-center text-xs text-zinc-400">
          © {new Date().getFullYear()} Covalent. All rights reserved.
        </div>
      </footer>
    </main>
  );
}
