import { NextResponse } from "next/server";

const ALLOWED_ORIGINS = new Set([
  "https://localhost",
  "capacitor://localhost",
  "http://localhost",
  "http://localhost:3000",
  "https://uniflow-blond.vercel.app",
  "https://uniflow-staff.vercel.app",
]);

function resolveAllowedOrigin(origin: string | null): string {
  if (!origin) return "https://uniflow-blond.vercel.app";
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  if (
    origin.startsWith("http://localhost:") ||
    origin.startsWith("https://localhost:") ||
    (origin.startsWith("https://uniflow") && origin.endsWith(".vercel.app"))
  ) {
    return origin;
  }
  return "https://uniflow-blond.vercel.app";
}

export function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  const allowOrigin = resolveAllowedOrigin(origin);

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, x-gemini-api-key",
    Vary: "Origin",
  };
}

export function corsOptionsResponse(request: Request): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

export function jsonWithCors(
  request: Request,
  body: unknown,
  init?: ResponseInit
): NextResponse {
  const corsHeaders = getCorsHeaders(request);
  const existingHeaders =
    init?.headers instanceof Headers
      ? Object.fromEntries(init.headers.entries())
      : (init?.headers as Record<string, string> | undefined) ?? {};

  return NextResponse.json(body, {
    ...init,
    headers: {
      ...corsHeaders,
      ...existingHeaders,
    },
  });
}
