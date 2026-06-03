"use client";

const WORDS = [
  "Connect",
  "Orchestrate",
  "Validate",
  "Automate",
  "Link",
  "Execute",
  "Navigate",
  "Test",
];

const POSITIONS = [
  { top: "11%", left: "5%" },
  { top: "7%",  left: "74%" },
  { top: "38%", left: "2%" },
  { top: "32%", left: "88%" },
  { top: "62%", left: "6%" },
  { top: "58%", left: "83%" },
  { top: "82%", left: "12%" },
  { top: "78%", left: "78%" },
];

const DURATION = 32; // seconds per full cycle
const STAGGER  = 4;  // seconds between each word

export function FloatingWords() {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      {WORDS.map((word, i) => (
        <span
          key={word}
          className="absolute select-none text-[10px] font-medium uppercase tracking-[0.25em] text-foreground"
          style={{
            top: POSITIONS[i].top,
            left: POSITIONS[i].left,
            opacity: 0,
            animation: `covalent-float ${DURATION}s ease-in-out ${i * STAGGER}s infinite`,
          }}
        >
          {word}
        </span>
      ))}
    </div>
  );
}
