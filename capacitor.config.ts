import type { CapacitorConfig } from "@capacitor/cli";

const appMode = (
  process.env.NEXT_PUBLIC_APP_MODE ||
  process.env.CAPACITOR_APP_MODE ||
  "student"
)
  .trim()
  .toLowerCase();

const isStaffMode = appMode === "staff";

const productionHost = isStaffMode
  ? "uniflow-staff.vercel.app"
  : "uniflow-blond.vercel.app";

const config: CapacitorConfig = {
  appId: isStaffMode ? "com.uniflow.staff" : "com.uniflow.app",
  appName: isStaffMode ? "UniFlow Staff" : "UniFlow",
  webDir: "dist",
  server: {
    androidScheme: "https",
    cleartext: false,
    allowNavigation: [
      productionHost,
      "modenltwxxrwpowitusz.supabase.co",
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: false,
      backgroundColor: "#0B1120",
      showSpinner: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0B1120",
      overlaysWebView: false,
    },
    LocalNotifications: {
      smallIcon: "ic_stat_uniflow",
      iconColor: "#1E40AF",
    },
  },
};

export default config;
