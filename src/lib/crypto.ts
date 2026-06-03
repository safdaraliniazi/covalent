import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";

// AES-256-GCM is the pick: authenticated encryption (we get tamper detection
// for free via the auth tag), wide platform support, and a fixed 12-byte IV
// recommendation. Don't downgrade to CBC or CTR — neither catches a flipped
// ciphertext bit.
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const KEY_LENGTH = 32;

// Domain separator stops the same passphrase from yielding identical keys for
// unrelated purposes (sessions, secrets, etc.). Bump the suffix if you ever
// need to rotate the derivation for a key-rolling migration.
const KDF_SALT = "covalent-secrets-v1";

let cachedKey: Buffer | null = null;

function getKey(): Buffer {
  if (cachedKey) return cachedKey;
  const passphrase = process.env.BETTER_AUTH_SECRET;
  if (!passphrase) {
    // Refuse to operate on a default-zero key — a misconfigured deploy that
    // silently encrypted everything with an empty passphrase would be worse
    // than a hard failure at startup.
    throw new Error(
      "BETTER_AUTH_SECRET is required for secret encryption. Set it in .env."
    );
  }
  cachedKey = scryptSync(passphrase, KDF_SALT, KEY_LENGTH);
  return cachedKey;
}

export type EncryptedBlob = {
  ciphertext: string; // base64
  iv: string; // base64
  authTag: string; // base64
};

export function encryptSecret(plaintext: string): EncryptedBlob {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

export function decryptSecret(blob: EncryptedBlob): string {
  const decipher = createDecipheriv(
    ALGORITHM,
    getKey(),
    Buffer.from(blob.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(blob.authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(blob.ciphertext, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
