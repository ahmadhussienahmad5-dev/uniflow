import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();

// لا تغيّر مخرجات Vercel السحابية على الإطلاق
if (process.env.VERCEL === "1" || process.env.SKIP_CAPACITOR_DIST === "1") {
  console.log("[capacitor-dist] Skipping static dist/ export in cloud web build.");
  process.exit(0);
}

const cliArgs = process.argv.slice(2);
const requestedStaff =
  cliArgs.includes("--staff") ||
  (process.env.CAPACITOR_APP_MODE ?? "").trim().toLowerCase() === "staff" ||
  (process.env.NEXT_PUBLIC_APP_MODE ?? "").trim().toLowerCase() === "staff";

const capacitorAppMode = requestedStaff ? "staff" : "student";
const defaultProductionUrl = requestedStaff
  ? "https://uniflow-staff.vercel.app"
  : "https://uniflow-blond.vercel.app";
const effectiveAppUrl = (
  process.env.NEXT_PUBLIC_APP_URL || defaultProductionUrl
).trim();

const apiDir = path.join(rootDir, "src", "app", "api");
const proxyFile = path.join(rootDir, "src", "proxy.ts");
const backupDir = path.join(rootDir, ".cap-backup");
const backupApiDir = path.join(backupDir, "api");
const backupProxyFile = path.join(backupDir, "proxy.ts");
const outDir = path.join(rootDir, "out");
const distDir = path.join(rootDir, "dist");
const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");

let movedApi = false;
let movedProxy = false;

try {
  fs.mkdirSync(backupDir, { recursive: true });
  fs.rmSync(outDir, { recursive: true, force: true });

  if (fs.existsSync(apiDir)) {
    fs.rmSync(backupApiDir, { recursive: true, force: true });
    fs.renameSync(apiDir, backupApiDir);
    movedApi = true;
  }

  if (fs.existsSync(proxyFile)) {
    fs.rmSync(backupProxyFile, { force: true });
    fs.renameSync(proxyFile, backupProxyFile);
    movedProxy = true;
  }

  console.log(
    `[capacitor-dist] Building static export bundle for Capacitor (dist/) with NEXT_PUBLIC_APP_MODE=${capacitorAppMode}...`
  );
  const result = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: rootDir,
    stdio: "inherit",
    env: {
      ...process.env,
      CAPACITOR_BUILD: "1",
      NEXT_PUBLIC_APP_MODE: capacitorAppMode,
      APP_MODE: capacitorAppMode,
      NEXT_PUBLIC_APP_URL: effectiveAppUrl,
    },
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  if (!fs.existsSync(outDir)) {
    console.error("[capacitor-dist] Expected static export directory 'out/' was not produced.");
    process.exit(1);
  }

  fs.rmSync(distDir, { recursive: true, force: true });
  fs.cpSync(outDir, distDir, { recursive: true });
  fs.rmSync(outDir, { recursive: true, force: true });
  console.log(
    `[capacitor-dist] Static web assets ready in dist/ (mode=${capacitorAppMode}).`
  );
} finally {
  if (movedApi && fs.existsSync(backupApiDir)) {
    fs.renameSync(backupApiDir, apiDir);
  }
  if (movedProxy && fs.existsSync(backupProxyFile)) {
    fs.renameSync(backupProxyFile, proxyFile);
  }
  fs.rmSync(backupDir, { recursive: true, force: true });
}
