"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSessionOrNull } from "@/lib/dal";
import { encryptSecret } from "@/lib/crypto";

// Secret names referenced inside templates as `{{secrets.NAME}}`. Restricting
// the grammar here keeps the template resolver simple — names that survive
// validation always round-trip through the dot-path lookup.
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

export type SecretSummary = {
  id: string;
  name: string;
  // Length of the original value, exposed so the UI can render a fixed-width
  // mask without ever loading the plaintext into the client bundle.
  valueLength: number;
  updatedAt: Date;
};

async function requireOwnedWorkflow(workflowId: string) {
  const session = await getSessionOrNull();
  if (!session) throw new Error("Unauthorized");
  const workflow = await db.workflow.findFirst({
    where: { id: workflowId, userId: session.user.id },
    select: { id: true },
  });
  if (!workflow) throw new Error("Workflow not found");
  return session.user.id;
}

export async function listSecrets(workflowId: string): Promise<SecretSummary[]> {
  await requireOwnedWorkflow(workflowId);
  const rows = await db.secret.findMany({
    where: { workflowId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, ciphertext: true, updatedAt: true },
  });
  // Derive the displayed length from the ciphertext length rather than
  // decrypting. base64 inflates by ~4/3 so this is an upper bound, but the
  // UI only needs "is it set" / "roughly how long" — and we avoid the cost
  // of decrypting every secret on every list call.
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    valueLength: Math.max(1, Math.floor((r.ciphertext.length * 3) / 4)),
    updatedAt: r.updatedAt,
  }));
}

export async function upsertSecret(
  workflowId: string,
  name: string,
  value: string
) {
  await requireOwnedWorkflow(workflowId);
  const trimmedName = name.trim();
  if (!NAME_RE.test(trimmedName)) {
    throw new Error(
      "Name must start with a letter or _ and contain only letters, numbers, and _ (max 64 chars)"
    );
  }
  if (value.length === 0) {
    throw new Error("Value cannot be empty");
  }
  if (value.length > 16_384) {
    throw new Error("Value is too long (max 16 KB)");
  }

  const blob = encryptSecret(value);

  await db.secret.upsert({
    where: { workflowId_name: { workflowId, name: trimmedName } },
    update: {
      ciphertext: blob.ciphertext,
      iv: blob.iv,
      authTag: blob.authTag,
    },
    create: {
      workflowId,
      name: trimmedName,
      ciphertext: blob.ciphertext,
      iv: blob.iv,
      authTag: blob.authTag,
    },
  });

  revalidatePath(`/workflows/${workflowId}`);
}

export async function deleteSecret(workflowId: string, name: string) {
  await requireOwnedWorkflow(workflowId);
  await db.secret.deleteMany({ where: { workflowId, name } });
  revalidatePath(`/workflows/${workflowId}`);
}
