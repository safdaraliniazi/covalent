import { Globe, CheckCircle2, Loader2, CircleDashed } from "lucide-react";
import { MethodBadge } from "@/components/ui/MethodBadge";
import type { HttpNodeData } from "@/components/canvas/types";

// A non-interactive "screenshot" of the product: a miniature Covalent canvas
// with HTTP nodes wired together by covalent bonds, and data pulses animating
// along the edges to show one request's response feeding the next. Built from
// the same node styling as the real editor (HttpNode / MethodBadge) so the
// preview reflects what users actually get. Pure SVG + CSS animation — no JS,
// no client component. Hidden below md because the nodes are fixed-width.
//
// Geometry lives in an 800×360 coordinate space; the wrapping div is locked to
// that aspect ratio so the SVG edges and the percentage-positioned node cards
// stay aligned at any width.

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
  return (
    <div className="relative mx-auto hidden w-full max-w-3xl md:block">
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl shadow-indigo-900/5">
        {/* Window chrome */}
        <div className="flex items-center gap-1.5 border-b border-zinc-100 bg-zinc-50/80 px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
          <span className="ml-3 font-mono text-[11px] text-zinc-400">
            covalent.app/workflows/checkout
          </span>
        </div>

        {/* Canvas */}
        <div className="relative aspect-[800/360] w-full bg-[radial-gradient(circle,#e4e4e7_1px,transparent_1px)] [background-size:18px_18px]">
          <svg
            viewBox="0 0 800 360"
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
              style={{ left: `${(n.cx / 800) * 100}%`, top: `${(n.cy / 360) * 100}%` }}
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
  );
}
