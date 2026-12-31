import type { NextRequest } from "next/server";

interface BucketEntry {
  timestamps: number[];
}

const buckets = new Map<string, BucketEntry>();

let lastCleanupAt = Date.now();
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

function cleanupExpired(windowMs: number, now: number): void {
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) return;
  lastCleanupAt = now;
  const cutoff = now - windowMs;
  for (const [key, entry] of buckets.entries()) {
    const fresh = entry.timestamps.filter((t) => t > cutoff);
    if (fresh.length === 0) {
      buckets.delete(key);
    } else {
      entry.timestamps = fresh;
    }
  }
}

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window in-memory rate limiter for authentication endpoints.
 * Enforces limits across multiple composite keys (e.g. IP + academic ID).
 */
export function checkRateLimit(
  keys: string[],
  maxAttempts: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  cleanupExpired(windowMs, now);
  const cutoff = now - windowMs;

  let minRemaining = maxAttempts;
  let maxRetryAfterMs = 0;

  for (const key of keys) {
    const entry = buckets.get(key);
    const fresh = entry ? entry.timestamps.filter((t) => t > cutoff) : [];
    if (fresh.length >= maxAttempts) {
      const oldest = fresh[0] ?? now;
      const retryMs = Math.max(1000, oldest + windowMs - now);
      if (retryMs > maxRetryAfterMs) {
        maxRetryAfterMs = retryMs;
      }
      minRemaining = 0;
    } else {
      const rem = maxAttempts - fresh.length - 1;
      if (rem < minRemaining) minRemaining = rem;
    }
  }

  if (maxRetryAfterMs > 0) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(maxRetryAfterMs / 1000),
    };
  }

  for (const key of keys) {
    const entry = buckets.get(key);
    const fresh = entry ? entry.timestamps.filter((t) => t > cutoff) : [];
    fresh.push(now);
    buckets.set(key, { timestamps: fresh });
  }

  return {
    allowed: true,
    remaining: Math.max(0, minRemaining),
    retryAfterSeconds: 0,
  };
}
