"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Globe, CheckCircle2, Loader2, CircleDashed } from "lucide-react";
import { MethodBadge } from "@/components/ui/MethodBadge";
import type { HttpNodeData } from "@/components/canvas/types";

// A non-interactive "screenshot" of the product: a miniature Covalent canvas
// with HTTP nodes wired together by covalent bonds, and data pulses animating
// along the edges to show one request's response feeding the next. Built from
// the same node styling as the real editor (HttpNode / MethodBadge) so the
// preview reflects what users actually get.
//
// Geometry lives in a fixed 800×360 coordinate space. Rather than reflow that
// for small screens (the node cards are fixed-width), we render the whole stage
// at its native size and scale it to fit the container width — so it looks
// identical, just smaller, on mobile. The viewport keeps the 800/360 aspect
// ratio so there's no overflow or empty space.
const STAGE_W = 800;
const STAGE_H = 360;

// useLayoutEffect on the client (measure before paint, no flash), useEffect on
// the server (avoids the SSR warning).
const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

type MockNode = {
  cx: number;
  cy: number;
  label: string;
  method: HttpNodeData["method"];
  path: string;
  status: "success" | "running" | "pending";
};

const NODES: MockNode[] = [
  { cx: 150, cy: 105, label: "Authenticate", method: "POST", path: "/auth/login", status: "success" },
  { cx: 400, cy: 235, label: "Fetch user", method: "GET", path: "/users/{{id}}", status: "running" },
  { cx: 655, cy: 105, label: "Create order", method: "POST", path: "/orders", status: "pending" },
];

// Bonds between node handles, in the same 800×360 space.
const EDGES = [
  "M240,105 C300,105 250,235 310,235",
  "M490,235 C550,235 505,105 565,105",
];

function StatusIcon({ status }: { status: MockNode["status"] }) {
  if (status === "success")
    return <CheckCircle2 size={13} className="ml-auto text-emerald-500" />;
  if (status === "running")
    return <Loader2 size={13} className="ml-auto animate-spin text-amber-500" />;
  return <CircleDashed size={13} className="ml-auto text-zinc-300" strokeWidth={2} />;
}

export function WorkflowMockup() {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useIsoLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / STAGE_W);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="relative mx-auto w-full max-w-3xl">
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl shadow-indigo-900/5">
        {/* Window chrome */}
        <div className="flex items-center gap-1.5 border-b border-zinc-100 bg-zinc-50/80 px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
          <span className="ml-3 truncate font-mono text-[11px] text-zinc-400">
            covalent.app/workflows/checkout
          </span>
        </div>

        {/* Canvas viewport — keeps the 800/360 ratio; the stage inside is scaled
            to fill it exactly, so no overflow at any width. */}
        <div
          ref={viewportRef}
          className="relative w-full overflow-hidden"
          style={{ aspectRatio: `${STAGE_W} / ${STAGE_H}` }}
        >
          <div
            className="absolute left-0 top-0 bg-[radial-gradient(circle,#e4e4e7_1px,transparent_1px)] [background-size:18px_18px]"
            style={{
              width: STAGE_W,
              height: STAGE_H,
              transformOrigin: "top left",
              transform: `scale(${scale})`,
            }}
          >
            <svg
              viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
              className="absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              {EDGES.map((d, i) => (
                <g key={i}>
                  {/* Static bond */}
                  <path d={d} fill="none" stroke="#c7d2fe" strokeWidth={1.5} />
                  {/* Flowing dashes */}
                  <path
                    d={d}
                    fill="none"
                    stroke="#6366f1"
                    strokeWidth={1.5}
                    strokeDasharray="4 10"
                    opacity={0.7}
                  >
                    <animate
                      attributeName="stroke-dashoffset"
                      from="14"
                      to="0"
                      dur="0.7s"
                      repeatCount="indefinite"
                    />
                  </path>
                  {/* Traveling data pulse */}
                  <circle r="6" fill="#6366f1" opacity={0.18}>
                    <animateMotion
                      path={d}
                      dur="2.4s"
                      begin={`${i * 1.2}s`}
                      repeatCount="indefinite"
                    />
                  </circle>
                  <circle r="3" fill="#4f46e5">
                    <animateMotion
                      path={d}
                      dur="2.4s"
                      begin={`${i * 1.2}s`}
                      repeatCount="indefinite"
                    />
                  </circle>
                </g>
              ))}
            </svg>

            {NODES.map((n) => (
              <div
                key={n.label}
                className="absolute w-[180px] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-zinc-200 bg-white shadow-sm"
                style={{ left: `${(n.cx / STAGE_W) * 100}%`, top: `${(n.cy / STAGE_H) * 100}%` }}
              >
                <div className="flex items-center gap-2 border-b border-zinc-100 px-3 py-2">
                  <Globe size={13} className="text-zinc-400" />
                  <span className="truncate text-xs font-medium text-zinc-800">
                    {n.label}
                  </span>
                  <StatusIcon status={n.status} />
                </div>
                <div className="flex items-center gap-2 px-3 py-2">
                  <MethodBadge method={n.method} />
                  <span className="flex-1 truncate font-mono text-[11px] text-zinc-400">
                    {n.path}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
