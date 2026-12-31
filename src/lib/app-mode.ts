export type AppMode = "student" | "staff" | "both";

function normalizeMode(raw: string | undefined | null): AppMode {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "student") return "student";
  if (val === "staff") return "staff";
  return "both";
}

/**
 * Resolves the active UniFlow deployment mode:
 * - "student": Isolated Student app (blocks /staff/* & /api/staff/* with 404, hides all admin UI).
 * - "staff":   Isolated Staff PWA portal (redirects / -> /staff/login, blocks student pages, uses Staff manifest).
 * - "both":    Default preview/dev mode allowing both portals side by side.
 */
export function getAppMode(): AppMode {
  if (typeof window === "undefined") {
    return normalizeMode(
      process.env.APP_MODE ?? process.env.NEXT_PUBLIC_APP_MODE
    );
  }
  return normalizeMode(process.env.NEXT_PUBLIC_APP_MODE);
}

export function isStudentMode(): boolean {
  return getAppMode() === "student";
}

export function isStaffMode(): boolean {
  return getAppMode() === "staff";
}

export function isStaffPortalEnabled(): boolean {
  return getAppMode() !== "student";
}

export function isStudentPortalEnabled(): boolean {
  return getAppMode() !== "staff";
}
