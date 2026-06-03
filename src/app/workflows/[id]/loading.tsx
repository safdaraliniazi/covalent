import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";

export default function WorkflowLoading() {
  return (
    <div className="flex h-screen flex-1 flex-col">
      <header className="flex items-center gap-4 border-b border-border bg-background px-4 py-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft size={14} />
          Back
        </Link>
        <div className="h-4 w-px bg-border" />
        <div className="h-5 w-40 animate-pulse rounded bg-muted" />
      </header>
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <Loader2 size={18} className="animate-spin" />
      </div>
    </div>
  );
}
