"use client";

import { useEffect, useRef } from "react";

// Relative positions [rx, ry] — spread across viewport in a loose
// molecular cluster, not uniformly gridded.
const POSITIONS_REL = [
  [0.18, 0.27], [0.34, 0.14], [0.50, 0.22], [0.66, 0.12], [0.80, 0.28],
  [0.13, 0.52], [0.42, 0.45], [0.60, 0.54], [0.76, 0.59], [0.88, 0.42],
  [0.27, 0.72], [0.54, 0.77],
];

// Nodes within this fraction of the viewport diagonal get a connection line.
const CONNECT_FRAC = 0.22;

interface Node {
  baseX: number; baseY: number;
  x: number;     y: number;
  r: number;
  // oscillation
  ampX: number;   periodX: number; phaseX: number;
  ampY: number;   periodY: number; phaseY: number;
  // breathing scale 1.00 → 1.03 → 1.00
  scalePeriod: number; scalePhase: number;
  // opacity 0.10 → 0.20 → 0.10
  opPeriod: number; opPhase: number;
}

function buildNodes(w: number, h: number): Node[] {
  return POSITIONS_REL.map(([rx, ry]) => ({
    baseX: rx * w, baseY: ry * h,
    x:     rx * w, y:     ry * h,
    r: 3 + Math.random() * 3,
    ampX: 2 + Math.random() * 5,
    ampY: 2 + Math.random() * 5,
    periodX: 6000 + Math.random() * 5000,
    periodY: 6000 + Math.random() * 5000,
    phaseX: Math.random() * Math.PI * 2,
    phaseY: Math.random() * Math.PI * 2,
    scalePeriod: 8000 + Math.random() * 2000,
    scalePhase:  Math.random() * Math.PI * 2,
    opPeriod: 8000 + Math.random() * 4000,
    opPhase:  Math.random() * Math.PI * 2,
  }));
}

export function CovalentBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let nodes: Node[] = [];
    let raf: number;

    function resize() {
      canvas!.width  = window.innerWidth;
      canvas!.height = window.innerHeight;
      nodes = buildNodes(canvas!.width, canvas!.height);
    }

    resize();
    window.addEventListener("resize", resize);

    function draw(t: number) {
      const w = canvas!.width;
      const h = canvas!.height;
      ctx!.clearRect(0, 0, w, h);

      const connDist = Math.hypot(w, h) * CONNECT_FRAC;

      // Drift positions via sinusoidal oscillation (skipped if reduced motion).
      if (!reduced) {
        for (const n of nodes) {
          const tx = (t * Math.PI * 2) / n.periodX + n.phaseX;
          const ty = (t * Math.PI * 2) / n.periodY + n.phaseY;
          n.x = n.baseX + Math.sin(tx) * n.ampX;
          n.y = n.baseY + Math.sin(ty) * n.ampY;
        }
      }

      // Connection lines — opacity fades to 0 at the cutoff distance.
      ctx!.lineWidth = 1;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          if (d >= connDist) continue;
          const alpha = ((1 - d / connDist) * 0.16).toFixed(3);
          ctx!.beginPath();
          ctx!.moveTo(a.x, a.y);
          ctx!.lineTo(b.x, b.y);
          ctx!.strokeStyle = `rgba(79,70,229,${alpha})`;
          ctx!.stroke();
        }
      }

      // Nodes — soft glow + solid core.
      for (const n of nodes) {
        // Scale breathes between 1.00 and 1.03.
        const s = reduced
          ? 1
          : 1 + 0.03 * ((Math.sin((t * Math.PI * 2) / n.scalePeriod + n.scalePhase) + 1) / 2);

        // Opacity breathes between 0.10 and 0.20.
        const op = reduced
          ? 0.15
          : 0.10 + 0.10 * ((Math.sin((t * Math.PI * 2) / n.opPeriod + n.opPhase) + 1) / 2);

        const r = n.r * s;

        // Radial glow (2× bleed radius around core).
        const glowR = r * 5;
        const g = ctx!.createRadialGradient(n.x, n.y, 0, n.x, n.y, glowR);
        g.addColorStop(0,   `rgba(99,102,241,${(op * 0.55).toFixed(3)})`);
        g.addColorStop(0.35, `rgba(124,58,237,${(op * 0.18).toFixed(3)})`);
        g.addColorStop(1,   `rgba(124,58,237,0)`);
        ctx!.beginPath();
        ctx!.arc(n.x, n.y, glowR, 0, Math.PI * 2);
        ctx!.fillStyle = g;
        ctx!.fill();

        // Solid core dot.
        ctx!.beginPath();
        ctx!.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx!.fillStyle = `rgba(79,70,229,${Math.min(op * 1.6, 0.38).toFixed(3)})`;
        ctx!.fill();
      }

      raf = requestAnimationFrame(draw);
    }

    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10"
    />
  );
}
