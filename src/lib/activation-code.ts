import crypto from "node:crypto";
import { normalizeDigits } from "@/lib/attendance-auth";

export function normalizeActivationCode(raw: string): string {
  return normalizeDigits(raw).replace(/[\s-]+/g, "").trim().toUpperCase();
}

/**
 * Produces a salted scrypt hash suitable for storing in students_roster.activation_code_hash.
 * Format: `scrypt$<saltHex>$<derivedHex>`
 */
export function hashActivationCode(rawCode: string): string {
  const normalized = normalizeActivationCode(rawCode);
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(normalized, salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, "hex");
  const bBuf = Buffer.from(bHex, "hex");
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

/**
 * Verifies a 6-character temporary activation code against stored hash in constant time.
 * Supports both salted `scrypt$<salt>$<hash>` and `sha256` hex digests (for SQL-seeded hashes).
 */
export function verifyActivationCodeHash(
  rawCode: string,
  storedHash: string | null | undefined
): boolean {
  if (!storedHash || !rawCode) return false;
  const normalized = normalizeActivationCode(rawCode);
  if (normalized.length !== 6) return false;

  const trimmedHash = storedHash.trim();

  if (trimmedHash.startsWith("scrypt$")) {
    const parts = trimmedHash.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const derivedHex = crypto.scryptSync(normalized, salt, 32).toString("hex");
      return timingSafeHexEqual(derivedHex, expectedHex);
    } catch {
      return false;
    }
  }

  const shaPrefixStripped = trimmedHash.startsWith("sha256:")
    ? trimmedHash.slice(7).trim()
    : trimmedHash;

  if (/^[0-9a-fA-F]{64}$/.test(shaPrefixStripped)) {
    const candidateHex = crypto
      .createHash("sha256")
      .update(normalized)
      .digest("hex");
    return timingSafeHexEqual(candidateHex, shaPrefixStripped.toLowerCase());
  }

  return false;
}
