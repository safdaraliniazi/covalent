"use client";

import { useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { StepDetails } from "@/stores/canvasStore";

type Props = {
  step: StepDetails;
};

type Tab = "response" | "request" | "headers";

export function StepResultView({ step }: Props) {
  const [tab, setTab] = useState<Tab>("response");

  return (
    <section className="rounded-lg border border-border bg-muted/30">
      <header className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <StepStatusPill step={step} />
        {step.durationMs !== null && (
          <span className="ml-auto text-[11px] text-muted-foreground font-mono">
            {formatDuration(step.durationMs)}
          </span>
        )}
      </header>

      {step.error && (
        <div className="flex items-start gap-2 border-b border-border bg-rose-500/5 px-3 py-2 text-xs text-rose-700">
          <AlertCircle size={12} className="mt-0.5 shrink-0" />
          <span className="font-mono">{step.error}</span>
        </div>
      )}

      <nav className="flex gap-0.5 border-b border-border bg-background/40 px-1.5 py-1">
        {(["response", "request", "headers"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "rounded px-2 py-1 text-[11px] font-medium uppercase tracking-wide transition-colors",
              tab === t
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {t}
          </button>
        ))}
      </nav>

      <div className="p-3">
        {tab === "response" && <ResponseView step={step} />}
        {tab === "request" && <RequestView step={step} />}
        {tab === "headers" && <HeadersView step={step} />}
      </div>
    </section>
  );
}

function ResponseView({ step }: { step: StepDetails }) {
  if (!step.response) {
    return (
      <p className="text-xs text-muted-foreground">No response captured.</p>
    );
  }
  const { text, mime } = renderBody(step.response.body);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs">
        <span className={cn("font-mono font-semibold", httpColor(step.response.status))}>
          {step.response.status} {step.response.statusText}
        </span>
        {step.response.contentType && (
          <span className="text-muted-foreground">
            • {step.response.contentType.split(";")[0]}
          </span>
        )}
        <span className="ml-auto text-muted-foreground">
          {formatBytes(step.response.bodyBytes)}
        </span>
        {step.response.truncated && (
          <span
            className="rounded bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-600 dark:text-amber-400"
            title="Response exceeded the 5 MB cap and was cut off"
          >
            truncated
          </span>
        )}
      </div>
      <BodyToolbar text={text} mime={mime} />
      <CodeBlock value={step.response.body} />
    </div>
  );
}

function BodyToolbar({ text, mime }: { text: string; mime: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be unavailable in non-secure contexts (rare for this
      // app, which serves over localhost / HTTPS) — fail silently rather than
      // surfacing a toast we don't have infrastructure for.
    }
  };

  const onOpen = () => {
    // Blob URL keeps the body out of the URL bar (data: URLs have hard length
    // limits and the response can be up to the 5 MB cap). We force a
    // safe-to-render mime — JSON for parsed bodies, plain text for the rest
    // — so an HTML response can't execute scripts in the new tab.
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, "_blank", "noopener,noreferrer");
    // Revoke after a delay so the new tab has time to fetch the URL. If the
    // popup was blocked, win is null — still revoke to avoid leaking.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    if (!win) {
      // Popup blocked — fall back to copy so the user still gets the body out.
      void onCopy();
    }
  };

  const disabled = text.length === 0;
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onCopy}
        disabled={disabled}
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        aria-label="Copy response body"
      >
        {copied ? <Check size={11} /> : <Copy size={11} />}
        {copied ? "Copied" : "Copy"}
      </button>
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        aria-label="Open response in new tab"
      >
        <ExternalLink size={11} />
        Open
      </button>
    </div>
  );
}

// Match the text + mime that the new-tab/copy actions should use. We
// intentionally never use text/html even when the upstream response was HTML
// — opening attacker-controlled HTML in a same-origin blob: tab would let it
// run scripts against this app's origin.
function renderBody(value: unknown): { text: string; mime: string } {
  if (typeof value === "string") return { text: value, mime: "text/plain" };
  return {
    text: JSON.stringify(value, null, 2),
    mime: "application/json",
  };
}

function RequestView({ step }: { step: StepDetails }) {
  if (!step.request) {
    return (
      <p className="text-xs text-muted-foreground">No request captured.</p>
    );
  }
  return (
    <div className="space-y-2">
      <div className="font-mono text-xs">
        <span className="font-semibold">{step.request.method}</span>{" "}
        <span className="text-muted-foreground break-all">
          {step.request.url}
        </span>
      </div>
      {step.request.body ? (
        <CodeBlock value={tryParseJSON(step.request.body)} />
      ) : (
        <p className="text-xs text-muted-foreground">No body.</p>
      )}
    </div>
  );
}

function HeadersView({ step }: { step: StepDetails }) {
  const [section, setSection] = useState<"request" | "response">("response");
  const map =
    section === "response" ? step.response?.headers : step.request?.headers;
  return (
    <div className="space-y-2">
      <div className="flex gap-2 text-[11px]">
        <button
          onClick={() => setSection("response")}
          className={cn(
            section === "response"
              ? "text-foreground font-medium"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Response
        </button>
        <span className="text-muted-foreground">/</span>
        <button
          onClick={() => setSection("request")}
          className={cn(
            section === "request"
              ? "text-foreground font-medium"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          Request
        </button>
      </div>
      {!map || Object.keys(map).length === 0 ? (
        <p className="text-xs text-muted-foreground">No headers.</p>
      ) : (
        <dl className="space-y-1 font-mono text-[11px]">
          {Object.entries(map).map(([k, v]) => (
            <div key={k} className="grid grid-cols-[1fr_2fr] gap-2">
              <dt className="truncate text-muted-foreground">{k}</dt>
              <dd className="truncate" title={v}>
                {v}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function StepStatusPill({ step }: { step: StepDetails }) {
  const cls =
    step.status === "success"
      ? "bg-emerald-500/15 text-emerald-700 ring-emerald-500/30"
      : step.status === "failed"
        ? "bg-rose-500/15 text-rose-700 ring-rose-500/30"
        : step.status === "running"
          ? "bg-amber-500/15 text-amber-700 ring-amber-500/30"
          : "bg-muted text-muted-foreground ring-border";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset",
        cls
      )}
    >
      {step.status}
    </span>
  );
}

function CodeBlock({ value }: { value: unknown }) {
  const text =
    typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return (
    <Collapsible>
      <pre className="overflow-auto rounded-md border border-border bg-background p-2 text-[11px] leading-relaxed font-mono max-h-72">
        {text}
      </pre>
    </Collapsible>
  );
}

function Collapsible({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button
        onClick={() => setOpen((o) => !o)}
        className="mb-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
      >
        {open ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
        {open ? "Hide" : "Show"}
      </button>
      {open && children}
    </div>
  );
}

function tryParseJSON(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function httpColor(status: number) {
  if (status >= 200 && status < 300) return "text-emerald-600";
  if (status >= 300 && status < 400) return "text-sky-600";
  if (status >= 400 && status < 500) return "text-amber-600";
  return "text-rose-600";
}

function formatDuration(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
