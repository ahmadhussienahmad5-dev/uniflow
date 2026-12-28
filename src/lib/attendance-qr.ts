import crypto from "node:crypto";

export const QR_WINDOW_SECONDS = 15;
export const QR_WINDOW_MS = QR_WINDOW_SECONDS * 1000;
export const QR_GRACE_SECONDS = 10;
export const QR_GRACE_MS = QR_GRACE_SECONDS * 1000;

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "SECURITY VIOLATION: lib/attendance-qr.ts cannot run in a browser environment."
    );
  }
}

function getMasterQrSecret(): Buffer {
  assertServerOnly();
  const explicit = process.env.ATTENDANCE_QR_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return crypto.createHash("sha256").update(explicit).digest();
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceKey) {
    throw new Error(
      "Cannot derive attendance QR secret: neither ATTENDANCE_QR_SECRET nor SUPABASE_SERVICE_ROLE_KEY is configured."
    );
  }
  return crypto
    .createHash("sha256")
    .update(`uniflow:attendance-qr:v1:${serviceKey}`)
    .digest();
}

function deriveSessionKey(secretSeed: string): Buffer {
  const master = getMasterQrSecret();
  return crypto.createHmac("sha256", master).update(secretSeed).digest();
}

export function generateSessionSecretSeed(): string {
  assertServerOnly();
  return crypto.randomBytes(32).toString("hex");
}

export function generateReceiptCode(): string {
  assertServerOnly();
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let out = "UF-";
  for (let i = 0; i < 8; i++) {
    if (i === 4) out += "-";
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function computeQrSignature(
  sessionKey: Buffer,
  sessionId: string,
  slot: number
): string {
  return crypto
    .createHmac("sha256", sessionKey)
    .update(`qr:${sessionId}:${slot}`)
    .digest("hex")
    .slice(0, 24);
}

function computeShortCode(
  sessionKey: Buffer,
  sessionId: string,
  slot: number
): string {
  const digest = crypto
    .createHmac("sha256", sessionKey)
    .update(`code:${sessionId}:${slot}`)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface DynamicQrTokenBundle {
  qrPayload: string;
  shortCode: string;
  slot: number;
  windowSeconds: number;
  remainingMs: number;
  serverTimeIso: string;
}

/**
 * Generates the current 15-second HMAC-SHA256 signed QR payload and 6-digit short code.
 */
export function buildCurrentQrBundle(
  sessionId: string,
  secretSeed: string,
  nowMs: number = Date.now()
): DynamicQrTokenBundle {
  assertServerOnly();
  const slot = Math.floor(nowMs / QR_WINDOW_MS);
  const slotEndMs = (slot + 1) * QR_WINDOW_MS;
  const remainingMs = Math.max(0, slotEndMs - nowMs);
  const sessionKey = deriveSessionKey(secretSeed);

  const sig = computeQrSignature(sessionKey, sessionId, slot);
  const shortCode = computeShortCode(sessionKey, sessionId, slot);

  return {
    qrPayload: `UF1.${sessionId}.${slot}.${sig}`,
    shortCode,
    slot,
    windowSeconds: QR_WINDOW_SECONDS,
    remainingMs,
    serverTimeIso: new Date(nowMs).toISOString(),
  };
}

export interface ParsedQrPayload {
  version: "UF1";
  sessionId: string;
  slot: number;
  signature: string;
}

export function parseQrPayload(raw: string): ParsedQrPayload | null {
  const trimmed = raw.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 4 || parts[0] !== "UF1") return null;

  const sessionId = parts[1];
  const slotNum = Number(parts[2]);
  const signature = parts[3];

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      sessionId
    )
  ) {
    return null;
  }
  if (!Number.isInteger(slotNum) || slotNum <= 0) return null;
  if (!/^[0-9a-f]{24}$/i.test(signature)) return null;

  return {
    version: "UF1",
    sessionId,
    slot: slotNum,
    signature: signature.toLowerCase(),
  };
}

export type QrVerifyOutcome =
  | { valid: true; slot: number; usedGraceWindow: boolean }
  | { valid: false; reason: "EXPIRED_WINDOW" | "INVALID_SIGNATURE" };

/**
 * Verifies an HMAC-SHA256 QR payload strictly within the current 15s window
 * plus at most a 10s grace period for the immediately preceding slot.
 */
export function verifyQrPayload(
  parsed: ParsedQrPayload,
  secretSeed: string,
  nowMs: number = Date.now()
): QrVerifyOutcome {
  assertServerOnly();
  const currentSlot = Math.floor(nowMs / QR_WINDOW_MS);
  const sessionKey = deriveSessionKey(secretSeed);

  const expectedSig = computeQrSignature(
    sessionKey,
    parsed.sessionId,
    parsed.slot
  );

  if (!timingSafeStringEqual(parsed.signature, expectedSig)) {
    return { valid: false, reason: "INVALID_SIGNATURE" };
  }

  if (parsed.slot === currentSlot) {
    return { valid: true, slot: parsed.slot, usedGraceWindow: false };
  }

  // Allow strictly up to 10 seconds past the end of the previous 15s slot
  if (parsed.slot === currentSlot - 1) {
    const prevSlotEndMs = (parsed.slot + 1) * QR_WINDOW_MS;
    if (nowMs - prevSlotEndMs <= QR_GRACE_MS) {
      return { valid: true, slot: parsed.slot, usedGraceWindow: true };
    }
  }

  return { valid: false, reason: "EXPIRED_WINDOW" };
}

/**
 * Verifies a 6-digit rotating short code within the current 15s slot
 * or the previous slot within the strict 10s grace window.
 */
export function verifyShortCode(
  code: string,
  sessionId: string,
  secretSeed: string,
  nowMs: number = Date.now()
): { valid: boolean; usedGraceWindow: boolean } {
  assertServerOnly();
  const clean = code.replace(/\D/g, "");
  if (clean.length !== 6) {
    return { valid: false, usedGraceWindow: false };
  }

  const currentSlot = Math.floor(nowMs / QR_WINDOW_MS);
  const sessionKey = deriveSessionKey(secretSeed);

  const currentExpected = computeShortCode(sessionKey, sessionId, currentSlot);
  if (timingSafeStringEqual(clean, currentExpected)) {
    return { valid: true, usedGraceWindow: false };
  }

  const prevSlot = currentSlot - 1;
  const prevSlotEndMs = (prevSlot + 1) * QR_WINDOW_MS;
  if (nowMs - prevSlotEndMs <= QR_GRACE_MS) {
    const prevExpected = computeShortCode(sessionKey, sessionId, prevSlot);
    if (timingSafeStringEqual(clean, prevExpected)) {
      return { valid: true, usedGraceWindow: true };
    }
  }

  return { valid: false, usedGraceWindow: false };
}
