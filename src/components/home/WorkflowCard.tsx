"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  Check,
  ClipboardCopy,
  Copy,
  Download,
  MoreHorizontal,
  Trash2,
  Workflow as WorkflowIcon,
} from "lucide-react";
import {
  deleteWorkflow,
  duplicateWorkflow,
  exportWorkflow,
} from "@/app/actions/workflows";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  name: string;
  updatedAt: string; // ISO from server — formatted client-side to avoid SSR locale drift
};

const CONFIRM_WINDOW_MS = 3000;
const TRANSIENT_FEEDBACK_MS = 1500;

export function WorkflowCard({ id, name, updatedAt }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Two-step delete inside the menu: first click on Delete arms the row,
  // second click within CONFIRM_WINDOW_MS actually deletes. Kept distinct
  // from menuOpen so closing the menu also disarms.
  const [armed, setArmed] = useState(false);
  const armedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Transient "Copied!" affordance on the menu item after a successful copy.
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isBusy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    return () => {
      if (armedTimer.current) clearTimeout(armedTimer.current);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    };
  }, []);

  // Outside-click + Escape to close. We bind on mousedown rather than click so
  // a press that starts outside the menu dismisses it before the click lands
  // on an unrelated control (e.g. the workflow link).
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setMenuOpen(false);
      setArmed(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setArmed(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const closeMenu = () => {
    setMenuOpen(false);
    setArmed(false);
    if (armedTimer.current) {
      clearTimeout(armedTimer.current);
      armedTimer.current = null;
    }
  };

  const onDeleteClick = () => {
    if (!armed) {
      setArmed(true);
      if (armedTimer.current) clearTimeout(armedTimer.current);
      armedTimer.current = setTimeout(() => setArmed(false), CONFIRM_WINDOW_MS);
      return;
    }
    closeMenu();
    startTransition(async () => {
      try {
        await deleteWorkflow(id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Delete failed");
      }
    });
  };

  const onCopy = () => {
    setError(null);
    startTransition(async () => {
      try {
        const json = await exportWorkflow(id);
        await navigator.clipboard.writeText(json);
        setCopied(true);
        if (copiedTimer.current) clearTimeout(copiedTimer.current);
        copiedTimer.current = setTimeout(
          () => setCopied(false),
          TRANSIENT_FEEDBACK_MS
        );
        // Close after a beat so the user sees the "Copied!" flash.
        setTimeout(() => setMenuOpen(false), 400);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Copy failed");
        setMenuOpen(false);
      }
    });
  };

  const onExport = () => {
    setError(null);
    closeMenu();
    startTransition(async () => {
      try {
        const json = await exportWorkflow(id);
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${exportFilename(name)}.covalent.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Export failed");
      }
    });
  };

  const onDuplicate = () => {
    setError(null);
    closeMenu();
    startTransition(async () => {
      try {
        await duplicateWorkflow(id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Duplicate failed");
      }
    });
  };

  return (
    <div className="rounded-xl border border-border bg-background p-4 transition-colors hover:border-foreground/30">
      <div className="flex items-start gap-3">
        <Link href={`/workflows/${id}`} className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <WorkflowIcon size={14} className="text-muted-foreground" />
            <span className="truncate text-sm font-medium">{name}</span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Updated <RelativeTime iso={updatedAt} />
          </p>
        </Link>
        <div className="relative shrink-0">
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            disabled={isBusy}
            aria-label={`Actions for ${name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="Actions"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <MoreHorizontal size={14} />
          </button>
          {menuOpen && (
            <div
              ref={menuRef}
              role="menu"
              aria-label={`Actions for ${name}`}
              className="absolute right-0 top-9 z-30 w-48 overflow-hidden rounded-md border border-border bg-background shadow-md"
            >
              <MenuItem
                icon={copied ? <Check size={14} /> : <ClipboardCopy size={14} />}
                label={copied ? "Copied!" : "Copy as JSON"}
                onClick={onCopy}
                disabled={isBusy}
              />
              <MenuItem
                icon={<Download size={14} />}
                label="Export as JSON"
                onClick={onExport}
                disabled={isBusy}
              />
              <MenuItem
                icon={<Copy size={14} />}
                label="Duplicate"
                onClick={onDuplicate}
                disabled={isBusy}
              />
              <div className="my-1 border-t border-border" />
              <MenuItem
                icon={<Trash2 size={14} />}
                label={armed ? "Click again to confirm" : "Delete"}
                onClick={onDeleteClick}
                disabled={isBusy}
                tone={armed ? "danger-armed" : "danger"}
              />
            </div>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[11px] text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}

type MenuItemTone = "default" | "danger" | "danger-armed";

function MenuItem({
  icon,
  label,
  onClick,
  disabled,
  tone = "default",
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: MenuItemTone;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors disabled:opacity-50",
        tone === "default" && "text-foreground hover:bg-muted",
        tone === "danger" && "text-rose-600 hover:bg-rose-500/10",
        tone === "danger-armed" &&
          "bg-rose-500/10 font-medium text-rose-600 hover:bg-rose-500/15"
      )}
    >
      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
        {icon}
      </span>
      <span className="flex-1 truncate">{label}</span>
    </button>
  );
}

// Slugify the workflow name for the download filename. Lowercases and joins
// with hyphens; falls back to a generic name if the result is empty.
function exportFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "workflow";
}

// Client-side timestamp formatter. Rendering server-locale dates from a
// server component caused hydration mismatches when the user's locale or
// timezone differed from the server's; deferring to a client effect avoids
// that without losing the "Updated …" affordance.
function RelativeTime({ iso }: { iso: string }) {
  const [text, setText] = useState<string>("");
  useEffect(() => {
    setText(new Date(iso).toLocaleString());
  }, [iso]);
  return <span suppressHydrationWarning>{text || "…"}</span>;
}
