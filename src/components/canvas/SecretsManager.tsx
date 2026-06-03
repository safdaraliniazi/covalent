"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { KeyRound, Plus, Trash2, X, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  deleteSecret,
  listSecrets,
  upsertSecret,
  type SecretSummary,
} from "@/app/actions/secrets";
import { useCanvasStore } from "@/stores/canvasStore";

type Props = {
  workflowId: string;
};

// Per-workflow secrets vault. The "value" textarea is the only place
// plaintext secret material exists in the client; it's never persisted to
// state that outlives the dialog, never echoed back from the server, and is
// cleared on close. Existing secret values are intentionally not fetched to
// the client — once saved, they're write-only from the UI's perspective.
export function SecretsManager({ workflowId }: Props) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SecretSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setSecretNames = useCanvasStore((s) => s.setSecretNames);

  const refresh = async () => {
    setLoading(true);
    try {
      const rows = await listSecrets(workflowId);
      setItems(rows);
      setSecretNames(rows.map((r) => r.name));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load secrets");
    } finally {
      setLoading(false);
    }
  };

  // Initial load on mount so the variable picker has secret names available
  // even before the dialog is opened.
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflowId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setError(null);
          void refresh();
        }}
        className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        title="Manage workflow secrets"
      >
        <KeyRound size={13} />
        Secrets
        {items.length > 0 && (
          <span className="rounded bg-muted px-1 text-[10px] font-semibold text-muted-foreground">
            {items.length}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-border bg-background shadow-2xl">
            <header className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <KeyRound size={14} />
                <h2 className="text-sm font-semibold">Secrets</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close"
              >
                <X size={14} />
              </button>
            </header>

            <div className="px-4 py-3">
              <p className="text-[11px] text-muted-foreground">
                Reference in any header, URL, or body as{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono">
                  {"{{secrets.NAME}}"}
                </code>
                . Values are encrypted at rest and redacted from saved run
                results.
              </p>
            </div>

            {error && (
              <div className="mx-4 mb-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="max-h-64 overflow-y-auto border-y border-border">
              {loading && items.length === 0 ? (
                <div className="flex items-center justify-center px-4 py-6 text-xs text-muted-foreground">
                  <Loader2 size={12} className="mr-2 animate-spin" /> Loading…
                </div>
              ) : items.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-muted-foreground">
                  No secrets yet. Add one below.
                </div>
              ) : (
                <ul>
                  {items.map((s) => (
                    <SecretRow
                      key={s.id}
                      workflowId={workflowId}
                      summary={s}
                      onChange={refresh}
                      onError={setError}
                    />
                  ))}
                </ul>
              )}
            </div>

            <AddSecretForm
              workflowId={workflowId}
              existingNames={items.map((i) => i.name)}
              onAdded={refresh}
              onError={setError}
            />
          </div>
        </div>
      )}
    </>
  );
}

function SecretRow({
  workflowId,
  summary,
  onChange,
  onError,
}: {
  workflowId: string;
  summary: SecretSummary;
  onChange: () => void;
  onError: (msg: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [pending, startTransition] = useTransition();

  const submitEdit = () => {
    if (!value) {
      onError("Value cannot be empty");
      return;
    }
    startTransition(async () => {
      try {
        await upsertSecret(workflowId, summary.name, value);
        setValue("");
        setEditing(false);
        onChange();
      } catch (e) {
        onError(e instanceof Error ? e.message : "Failed to update secret");
      }
    });
  };

  const submitDelete = () => {
    if (!confirm(`Delete secret "${summary.name}"?`)) return;
    startTransition(async () => {
      try {
        await deleteSecret(workflowId, summary.name);
        onChange();
      } catch (e) {
        onError(e instanceof Error ? e.message : "Failed to delete secret");
      }
    });
  };

  return (
    <li className="flex flex-col gap-2 border-b border-border px-4 py-2.5 last:border-b-0">
      <div className="flex items-center gap-2">
        <code className="truncate font-mono text-xs font-medium">
          {summary.name}
        </code>
        <span
          className="ml-auto truncate font-mono text-[10px] text-muted-foreground"
          title="Secret value is hidden — re-enter to rotate"
        >
          {mask(summary.valueLength)}
        </span>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          disabled={pending}
          className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          {editing ? "Cancel" : "Rotate"}
        </button>
        <button
          type="button"
          onClick={submitDelete}
          disabled={pending}
          className="rounded p-1 text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:hover:bg-red-950 dark:hover:text-red-300"
          aria-label={`Delete ${summary.name}`}
        >
          <Trash2 size={12} />
        </button>
      </div>
      {editing && (
        <div className="flex gap-2">
          <input
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="New value"
            autoFocus
            className="h-7 flex-1 rounded-md border border-border bg-background px-2 text-xs outline-none focus:border-accent"
          />
          <button
            type="button"
            onClick={submitEdit}
            disabled={pending}
            className="inline-flex h-7 items-center rounded-md bg-foreground px-3 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
          >
            Save
          </button>
        </div>
      )}
    </li>
  );
}

function AddSecretForm({
  workflowId,
  existingNames,
  onAdded,
  onError,
}: {
  workflowId: string;
  existingNames: string[];
  onAdded: () => void;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [pending, startTransition] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (existingNames.includes(name.trim())) {
      onError(`A secret named "${name.trim()}" already exists`);
      return;
    }
    startTransition(async () => {
      try {
        await upsertSecret(workflowId, name, value);
        setName("");
        setValue("");
        nameRef.current?.focus();
        onAdded();
      } catch (e) {
        onError(e instanceof Error ? e.message : "Failed to save secret");
      }
    });
  };

  return (
    <form onSubmit={submit} className="flex items-center gap-2 px-4 py-3">
      <input
        ref={nameRef}
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="NAME"
        required
        className="h-7 w-28 rounded-md border border-border bg-background px-2 font-mono text-xs uppercase outline-none focus:border-accent"
      />
      <input
        type="password"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Value"
        required
        className="h-7 flex-1 rounded-md border border-border bg-background px-2 text-xs outline-none focus:border-accent"
      />
      <button
        type="submit"
        disabled={pending || !name || !value}
        className={cn(
          "inline-flex h-7 items-center gap-1 rounded-md bg-foreground px-2.5 text-xs font-medium text-background hover:opacity-90",
          "disabled:opacity-50"
        )}
      >
        <Plus size={11} />
        Add
      </button>
    </form>
  );
}

function mask(approxLength: number) {
  // Cap the rendered length so a long secret doesn't blow out the row width.
  const len = Math.max(4, Math.min(approxLength, 14));
  return "•".repeat(len);
}
