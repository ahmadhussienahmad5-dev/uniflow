import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.uniflow.app",
  appName: "UniFlow",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: false,
      backgroundColor: "#09090B",
      showSpinner: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#09090B",
      overlaysWebView: false,
    },
    LocalNotifications: {
      iconColor: "#6366F1",
    },
  },
};

export default config;
