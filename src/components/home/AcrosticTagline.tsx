// letters stay in place and fade in/out, instead of sliding left with a max-width — this is a bit simpler and more robust to font/size changes, and also looks better IMO since the letters don't jump around as much. The featured letter still uppercases and gets the accent color, to keep some visual emphasis on it.

// "use client";

// import { useState, useEffect, useRef } from "react";

// // "Covalent" split into individual chars — each maps to a tagline word
// const COVALENT = ["C", "o", "v", "a", "l", "e", "n", "t"] as const;

// const ACROSTIC = [
//   { letterIdx: 0, suffix: "onnect" },
//   { letterIdx: 1, suffix: "rchestrate" },
//   { letterIdx: 2, suffix: "alidate" },
//   { letterIdx: 3, suffix: "utomate" },
//   { letterIdx: 4, suffix: "ink" },
//   { letterIdx: 5, suffix: "xecute" },
//   { letterIdx: 6, suffix: "avigate" },
//   { letterIdx: 7, suffix: "est" },
// ] as const;

// type Phase = "covalent" | "highlight" | "typing" | "hold" | "returning";

// interface AnimState {
//   phase: Phase;
//   wordIdx: number;
//   typedCount: number;
// }

// const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// const HOLD_MS = 2000; // how long to show each state
// const FADE_MS = 700;  // fade / morph duration
// const CHAR_MS = 105;  // delay between typed characters

// export function AcrosticTagline({ className }: { className?: string }) {
//   const [anim, setAnim] = useState<AnimState>({
//     phase: "covalent",
//     wordIdx: 0,
//     typedCount: 0,
//   });

//   const alive = useRef(true);

//   useEffect(() => {
//     alive.current = true;

//     const patch = (p: Partial<AnimState>): boolean => {
//       if (!alive.current) return false;
//       setAnim((prev) => ({ ...prev, ...p }));
//       return true;
//     };

//     const run = async () => {
//       while (alive.current) {
//         for (let i = 0; i < ACROSTIC.length; i++) {
//           const { suffix } = ACROSTIC[i];

//           // Step 1 — show "Covalent" fully
//           if (!patch({ phase: "covalent", wordIdx: i, typedCount: 0 })) return;
//           await sleep(HOLD_MS);

//           // Step 2 — highlight the letter, fade the rest
//           if (!patch({ phase: "highlight" })) return;
//           await sleep(FADE_MS);

//           // Step 3 — type the suffix character by character
//           if (!patch({ phase: "typing", typedCount: 0 })) return;
//           for (let j = 1; j <= suffix.length; j++) {
//             if (!alive.current) return;
//             setAnim((prev) => ({ ...prev, typedCount: j }));
//             await sleep(CHAR_MS);
//           }

//           // Step 4 — hold the full word
//           if (!patch({ phase: "hold" })) return;
//           await sleep(HOLD_MS);

//           // Step 5 — morph back to "Covalent"
//           if (!patch({ phase: "returning" })) return;
//           await sleep(FADE_MS);
//         }
//       }
//     };

//     run();
//     return () => {
//       alive.current = false;
//     };
//   }, []);

//   const { letterIdx, suffix } = ACROSTIC[anim.wordIdx];
//   const isCovalent = anim.phase === "covalent" || anim.phase === "returning";

//   return (
//     <span className={className} style={{ display: "inline-flex", alignItems: "baseline" }}>
//       {COVALENT.map((char, idx) => {
//         const isFeatured = idx === letterIdx;
//         // Chars after the featured letter collapse to make room for the suffix
//         const collapse = !isCovalent && idx > letterIdx;
//         // Uppercase the featured letter so "o" → "O" in "Orchestrate", etc.
//         const display = !isCovalent && isFeatured ? char.toUpperCase() : char;

//         return (
//           <span
//             key={idx}
//             style={{
//               display:    "inline-block",
//               overflow:   "hidden",
//               maxWidth:   collapse ? "0ch" : "2ch",
//               opacity:    isCovalent ? 1 : isFeatured ? 1 : 0,
//               color:      !isCovalent && isFeatured ? "var(--color-accent)" : "inherit",
//               transition: [
//                 `opacity    ${FADE_MS}ms ease-in-out`,
//                 `max-width  ${FADE_MS}ms ease-in-out`,
//                 `color      400ms ease-in-out`,
//               ].join(", "),
//             }}
//           >
//             {display}
//           </span>
//         );
//       })}

//       {/* Suffix that types in after the featured letter */}
//       <span
//         style={{
//           opacity:    anim.phase === "typing" || anim.phase === "hold" ? 1 : 0,
//           transition: `opacity ${FADE_MS}ms ease-in-out`,
//         }}
//       >
//         {anim.phase === "hold" || anim.phase === "returning"
//           ? suffix
//           : suffix.slice(0, anim.typedCount)}
//       </span>
//     </span>
//   );
// }
"use client";

import { useEffect, useRef, useState } from "react";

const COVALENT = ["C", "o", "v", "a", "l", "e", "n", "t"] as const;

const ACROSTIC = [
  { letterIdx: 0, suffix: "onnect" },
  { letterIdx: 1, suffix: "rchestrate" },
  { letterIdx: 2, suffix: "alidate" },
  { letterIdx: 3, suffix: "utomate" },
  { letterIdx: 4, suffix: "ink" },
  { letterIdx: 5, suffix: "xecute" },
  { letterIdx: 6, suffix: "avigate" },
  { letterIdx: 7, suffix: "est" },
] as const;

type Phase =
  | "covalent"
  | "highlight"
  | "typing"
  | "hold"
  | "returning";

interface AnimState {
  phase: Phase;
  wordIdx: number;
  typedCount: number;
}

const HOLD_MS = 2000;
const FADE_MS = 700;
const CHAR_MS = 105;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export function AcrosticTagline({
  className,
}: {
  className?: string;
}) {
  const [anim, setAnim] = useState<AnimState>({
    phase: "covalent",
    wordIdx: 0,
    typedCount: 0,
  });

  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;

    const update = (patch: Partial<AnimState>) => {
      if (!alive.current) return false;

      setAnim((prev) => ({
        ...prev,
        ...patch,
      }));

      return true;
    };

    const run = async () => {
      while (alive.current) {
        for (let i = 0; i < ACROSTIC.length; i++) {
          const { suffix } = ACROSTIC[i];

          // Show Covalent
          if (
            !update({
              phase: "covalent",
              wordIdx: i,
              typedCount: 0,
            })
          ) {
            return;
          }

          await sleep(HOLD_MS);

          // Highlight target letter
          if (!update({ phase: "highlight" })) {
            return;
          }

          await sleep(FADE_MS + 50);

          // Type suffix
          if (
            !update({
              phase: "typing",
              typedCount: 0,
            })
          ) {
            return;
          }

          for (let j = 1; j <= suffix.length; j++) {
            if (!alive.current) return;

            setAnim((prev) => ({
              ...prev,
              typedCount: j,
            }));

            await sleep(CHAR_MS);
          }

          // Hold completed word
          if (!update({ phase: "hold" })) {
            return;
          }

          await sleep(HOLD_MS);

          // Return to Covalent
          if (!update({ phase: "returning" })) {
            return;
          }

          await sleep(FADE_MS + 50);
        }
      }
    };

    run();

    return () => {
      alive.current = false;
    };
  }, []);

  const { letterIdx, suffix } = ACROSTIC[anim.wordIdx];

  const isCovalent =
    anim.phase === "covalent" ||
    anim.phase === "returning";

  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        whiteSpace: "nowrap",
      }}
    >
      {COVALENT.map((char, idx) => {
        const isFeatured = idx === letterIdx;

        // Collapse ALL non-featured letters
        const collapse =
          !isCovalent && !isFeatured;

        const displayChar =
          !isCovalent && isFeatured
            ? char.toUpperCase()
            : char;

        return (
          <span
            key={idx}
            style={{
              display: "inline-block",
              overflow: collapse
                ? "hidden"
                : "visible",
              maxWidth: collapse
                ? "0px"
                : "1.5em",
              opacity:
                isCovalent
                  ? 1
                  : isFeatured
                    ? 1
                    : 0,
              color:
                !isCovalent && isFeatured
                  ? "var(--color-accent)"
                  : "inherit",
              transition: [
                `opacity ${FADE_MS}ms ease-in-out`,
                `max-width ${FADE_MS}ms ease-in-out`,
                `color 400ms ease-in-out`,
              ].join(", "),
            }}
          >
            {displayChar}
          </span>
        );
      })}

      <span
        style={{
          opacity:
            anim.phase === "typing" ||
            anim.phase === "hold"
              ? 1
              : 0,
          transition: `opacity ${FADE_MS}ms ease-in-out`,
        }}
      >
        {anim.phase === "hold"
          ? suffix
          : suffix.slice(0, anim.typedCount)}
      </span>
    </span>
  );
}