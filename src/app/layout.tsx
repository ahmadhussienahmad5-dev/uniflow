import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";
import { UniFlowProvider } from "@/context/UniFlowContext";
import { PwaRegistrar } from "@/components/PwaRegistrar";
import { CapacitorBridge } from "@/components/CapacitorBridge";
import { AppShell } from "@/components/AppShell";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

export const metadata: Metadata = {
  title: "UniFlow | إدارة الحياة الجامعية",
  description:
    "تطبيق ويب متكامل لإدارة المواد الدراسية، التكاليف، المحاضرات، الملاحظات الذكية، والمراجع الجامعية.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "UniFlow",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#08090F" },
    { media: "(prefers-color-scheme: light)", color: "#F4F7FB" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`dark ${ibmPlexArabic.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased bg-[#F4F7FB] text-slate-900 dark:bg-[#08090F] dark:text-slate-100 selection:bg-indigo-500/30">
        <UniFlowProvider>
          <PwaRegistrar />
          <CapacitorBridge />
          <AppShell>{children}</AppShell>
        </UniFlowProvider>
      </body>
    </html>
  );
}
