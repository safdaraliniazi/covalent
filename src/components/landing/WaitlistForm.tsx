"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { joinWaitlist } from "@/app/actions/waitlist";

type Status =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "done"; alreadyJoined: boolean };

export function WaitlistForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus({ kind: "idle" });
    startTransition(async () => {
      const result = await joinWaitlist(email);
      if (result.ok) {
        setStatus({ kind: "done", alreadyJoined: result.alreadyJoined });
        // Re-render the server component so the avatar stack + count pick up the
        // new signup. This keeps the form's own "done" state intact (refresh is
        // a soft refresh that preserves client state).
        if (!result.alreadyJoined) router.refresh();
      } else {
        setStatus({ kind: "error", message: result.error });
      }
    });
  }

  if (status.kind === "done") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 px-6 py-7 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-white">
          <Check size={18} strokeWidth={2.5} />
        </div>
        <p className="text-sm font-medium text-zinc-900">
          {status.alreadyJoined
            ? "You're already on the list."
            : "You're on the list!"}
        </p>
        <p className="text-sm text-zinc-500">
          We&apos;ll email <span className="font-medium text-zinc-700">{email}</span>{" "}
          the moment Covalent is ready.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-md">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          disabled={pending}
          placeholder="you@company.com"
          aria-label="Email address"
          autoComplete="email"
          className="h-11 flex-1 rounded-xl border border-zinc-300 bg-white px-4 text-sm text-zinc-900 outline-none transition-colors placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-60"
        >
          {pending ? (
            <>
              <Loader2 size={16} className="animate-spin" /> Joining…
            </>
          ) : (
            <>
              Join the waitlist <ArrowRight size={16} />
            </>
          )}
        </button>
      </div>
      {status.kind === "error" && (
        <p className="mt-2 text-left text-xs text-red-600">{status.message}</p>
      )}
      <p className="mt-3 text-center text-xs text-zinc-400">
        No spam. One email when we launch — that&apos;s it.
      </p>
    </form>
  );
}
