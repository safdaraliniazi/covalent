"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, RotateCw } from "lucide-react";

export default function WorkflowError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error("workflow route error", error);
  }, [error]);

  return (
    <main className="flex flex-1 flex-col">
      <header className="flex items-center gap-4 border-b border-border bg-background px-4 py-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft size={14} />
          Back
        </Link>
      </header>
      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="flex max-w-md flex-col items-center text-center">
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-rose-500/15 text-rose-700">
            <AlertTriangle size={20} />
          </div>
          <h2 className="text-base font-semibold">Couldn’t load this workflow</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Something went wrong reaching the database. The workflow itself is
            safe — try again in a moment.
          </p>
          {error.digest && (
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">
              ref: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={() => unstable_retry()}
            className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            <RotateCw size={13} />
            Try again
          </button>
        </div>
      </div>
    </main>
  );
}
