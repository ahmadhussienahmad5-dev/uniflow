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
      backgroundColor: "#0B1120",
      showSpinner: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0B1120",
      overlaysWebView: false,
    },
    LocalNotifications: {
      iconColor: "#1E40AF",
    },
  },
};

export default config;
