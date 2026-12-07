import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const nextStaticDir = path.join(rootDir, ".next", "static");
const publicDir = path.join(rootDir, "public");
const outputFile = path.join(publicDir, "sw-precache.json");

const ALLOWED_EXTENSIONS = new Set([
  ".js",
  ".css",
  ".woff2",
  ".woff",
  ".ttf",
  ".png",
  ".svg",
  ".ico",
  ".webp",
  ".json",
]);

function walkFiles(dirPath, collected = []) {
  if (!fs.existsSync(dirPath)) return collected;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, collected);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ALLOWED_EXTENSIONS.has(ext)) {
        collected.push(fullPath);
      }
    }
  }
  return collected;
}

const staticUrls = walkFiles(nextStaticDir)
  .map((fullPath) => {
    const rel = path.relative(path.join(rootDir, ".next"), fullPath);
    return "/_next/" + rel.split(path.sep).join("/");
  })
  .filter((url) => !url.endsWith(".map"));

const appShellRoutes = [
  "/",
  "/courses",
  "/assignments",
  "/lectures",
  "/schedule",
  "/resources",
  "/flashcards",
  "/grades",
  "/assistant",
  "/chat",
  "/settings",
  "/admin",
  "/login",
  "/reset-password",
];

const iconUrls = [
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon.svg",
];

const manifestPayload = {
  version: `uniflow-offline-${Date.now()}`,
  generatedAt: new Date().toISOString(),
  navigateFallback: "/",
  routes: appShellRoutes,
  assets: Array.from(new Set([...iconUrls, ...staticUrls])),
};

fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(outputFile, JSON.stringify(manifestPayload, null, 2), "utf8");
console.log(
  `[sw-precache] Generated ${manifestPayload.assets.length} static assets and ${manifestPayload.routes.length} routes -> public/sw-precache.json`
);
