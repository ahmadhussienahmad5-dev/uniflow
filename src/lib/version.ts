export const APP_VERSION = "1.2.0";

function parseVersionParts(raw: string): number[] {
  const cleaned = raw.trim().replace(/^v/i, "").split("-")[0] ?? "";
  return cleaned
    .split(".")
    .map((part) => {
      const n = Number.parseInt(part.replace(/[^\d]/g, ""), 10);
      return Number.isFinite(n) ? n : 0;
    });
}

export function isNewerVersion(latest: string, current: string = APP_VERSION): boolean {
  const a = parseVersionParts(latest);
  const b = parseVersionParts(current);
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i += 1) {
    const partA = a[i] ?? 0;
    const partB = b[i] ?? 0;
    if (partA > partB) return true;
    if (partA < partB) return false;
  }
  return false;
}
