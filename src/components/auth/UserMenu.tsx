"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, useRef, useEffect } from "react";
import { LogOut, User as UserIcon } from "lucide-react";
import { signOut } from "@/lib/auth-client";

type Props = {
  name: string;
  email: string;
  image?: string | null;
};

export function UserMenu({ name, email, image }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click. Keeps the menu lightweight — no portal, no
  // <dialog> dance. Mounting only the button until clicked also keeps the
  // header SSR-friendly.
  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  function handleSignOut() {
    startTransition(async () => {
      await signOut();
      router.push("/login");
      router.refresh();
    });
  }

  const initial = (name || email).charAt(0).toUpperCase();

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-border bg-muted text-xs font-medium transition-colors hover:border-foreground/30"
        aria-label="Account menu"
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="h-full w-full object-cover" />
        ) : (
          initial
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-50 w-56 overflow-hidden rounded-md border border-border bg-background shadow-lg">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-[11px] font-medium">
              <UserIcon size={13} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium">{name || email}</p>
              {name && (
                <p className="truncate text-[11px] text-muted-foreground">
                  {email}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={pending}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-muted disabled:opacity-50"
          >
            <LogOut size={13} />
            {pending ? "Signing out…" : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}
