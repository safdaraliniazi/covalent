"use server";

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

// Public, unauthenticated mutation — exposed over POST like every server
// action. It writes exactly one column (a validated email) and nothing else,
// so there is no ownership check to perform; the only abuse surface is volume,
// which is rate-limited at the edge, not here.

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Please enter your email.")
  .max(254, "That email is too long.")
  .email("That doesn't look like a valid email.");

export type JoinWaitlistResult =
  | { ok: true; alreadyJoined: boolean }
  | { ok: false; error: string };

export async function joinWaitlist(email: string): Promise<JoinWaitlistResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid email." };
  }

  try {
    await db.waitlist.create({ data: { email: parsed.data } });
    return { ok: true, alreadyJoined: false };
  } catch (err) {
    // Unique-constraint violation on `email` — the address is already on the
    // list. Treat as success so re-submitting feels idempotent to the user.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return { ok: true, alreadyJoined: true };
    }
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
