"use client";

import { useEffect, useRef } from "react";

// Light-themed cousin of the dashboard's CovalentBackground. It renders a
// drifting "molecule" of nodes joined by faint covalent bonds, sized to its
// parent (the landing hero) rather than the whole viewport, and tuned so the
// indigo reads as a soft constellation on a white page instead of glowing on
// black. Honors prefers-reduced-motion by freezing the layout.

// Relative positions [rx, ry] — a loose cluster, weighted toward the top half
// so the motion sits behind the headline and thins out near the waitlist form.
const POSITIONS_REL = [
  [0.12, 0.18], [0.28, 0.10], [0.44, 0.20], [0.62, 0.12], [0.80, 0.22],
  [0.90, 0.40], [0.16, 0.42], [0.36, 0.36], [0.55, 0.44], [0.72, 0.38],
  [0.24, 0.64], [0.50, 0.70], [0.78, 0.62], [0.08, 0.30],
] as const;

// Nodes within this fraction of the canvas diagonal get a connection line.
const CONNECT_FRAC = 0.24;

// The COVALENT acrostic — each verb labels one atom in the molecule. The first
// eight nodes carry a word; the rest stay unlabeled so the cluster doesn't read
// as a wall of text.
const WORDS = [
  "Connect", "Orchestrate", "Validate", "Automate",
  "Link", "Execute", "Navigate", "Test",
] as const;

interface Node {
  baseX: number; baseY: number;
  x: number; y: number;
  r: number;
  label: string | null;
  ampX: number; periodX: number; phaseX: number;
  ampY: number; periodY: number; phaseY: number;
  opPeriod: number; opPhase: number;
}

function buildNodes(w: number, h: number): Node[] {
  return POSITIONS_REL.map(([rx, ry], i) => ({
    baseX: rx * w, baseY: ry * h,
    x: rx * w, y: ry * h,
    label: WORDS[i] ?? null,
    r: (WORDS[i] ? 3 : 2.5) + Math.random() * 2.5,
    ampX: 3 + Math.random() * 7,
    ampY: 3 + Math.random() * 7,
    periodX: 7000 + Math.random() * 6000,
    periodY: 7000 + Math.random() * 6000,
    phaseX: Math.random() * Math.PI * 2,
    phaseY: Math.random() * Math.PI * 2,
    opPeriod: 9000 + Math.random() * 4000,
    opPhase: Math.random() * Math.PI * 2,
  }));
}

export function LandingBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let nodes: Node[] = [];
    let raf = 0;

    function resize() {
      const { width, height } = parent!.getBoundingClientRect();
      canvas!.width = Math.max(1, Math.floor(width * dpr));
      canvas!.height = Math.max(1, Math.floor(height * dpr));
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      nodes = buildNodes(width, height);
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(parent);

    function draw(t: number) {
      const w = canvas!.width / dpr;
      const h = canvas!.height / dpr;
      ctx!.clearRect(0, 0, w, h);

      const connDist = Math.hypot(w, h) * CONNECT_FRAC;

      if (!reduced) {
        for (const n of nodes) {
          const tx = (t * Math.PI * 2) / n.periodX + n.phaseX;
          const ty = (t * Math.PI * 2) / n.periodY + n.phaseY;
          n.x = n.baseX + Math.sin(tx) * n.ampX;
          n.y = n.baseY + Math.sin(ty) * n.ampY;
        }
      }

      // Covalent bonds — faint indigo lines that fade out with distance.
      ctx!.lineWidth = 1;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          if (d >= connDist) continue;
          const alpha = ((1 - d / connDist) * 0.18).toFixed(3);
          ctx!.beginPath();
          ctx!.moveTo(a.x, a.y);
          ctx!.lineTo(b.x, b.y);
          ctx!.strokeStyle = `rgba(99,102,241,${alpha})`;
          ctx!.stroke();
        }
      }

      // Nodes — soft glow + a more saturated core dot.
      for (const n of nodes) {
        const op = reduced
          ? 0.5
          : 0.35 + 0.3 * ((Math.sin((t * Math.PI * 2) / n.opPeriod + n.opPhase) + 1) / 2);

        const glowR = n.r * 6;
        const g = ctx!.createRadialGradient(n.x, n.y, 0, n.x, n.y, glowR);
        g.addColorStop(0, `rgba(99,102,241,${(op * 0.35).toFixed(3)})`);
        g.addColorStop(0.4, `rgba(124,58,237,${(op * 0.12).toFixed(3)})`);
        g.addColorStop(1, "rgba(124,58,237,0)");
        ctx!.beginPath();
        ctx!.arc(n.x, n.y, glowR, 0, Math.PI * 2);
        ctx!.fillStyle = g;
        ctx!.fill();

        ctx!.beginPath();
        ctx!.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx!.fillStyle = `rgba(79,70,229,${Math.min(op, 0.55).toFixed(3)})`;
        ctx!.fill();

        // Acrostic label — a faint uppercase tag floating above the atom,
        // echoing the dashboard's FloatingWords styling.
        if (n.label) {
          const la = Math.min(op * 0.85, 0.5);
          // letterSpacing is widely supported but missing from older TS DOM libs.
          const tctx = ctx! as CanvasRenderingContext2D & { letterSpacing?: string };
          tctx.letterSpacing = "2px";
          tctx.font =
            "600 9px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
          tctx.textAlign = "center";
          tctx.textBaseline = "middle";
          tctx.fillStyle = `rgba(67,56,202,${la.toFixed(3)})`;
          tctx.fillText(n.label.toUpperCase(), n.x, n.y - n.r - 12);
        }
      }

      raf = requestAnimationFrame(draw);
    }

    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10"
    />
  );
}
