import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import "./globals.css";
import { UniFlowProvider } from "@/context/UniFlowContext";
import { PwaRegistrar } from "@/components/PwaRegistrar";
import { CapacitorBridge } from "@/components/CapacitorBridge";
import { AppShell } from "@/components/AppShell";
import { isStaffMode } from "@/lib/app-mode";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const staffOnlyDeployment = isStaffMode();

export const metadata: Metadata = {
  title: staffOnlyDeployment
    ? "UniFlow Staff | بوابة الكادر الأكاديمي"
    : "UniFlow | إدارة الحياة الجامعية",
  description: staffOnlyDeployment
    ? "البوابة المستقلة لأعضاء هيئة التدريس ومنسقي التخصصات وإدارة نظام الحضور والغياب الجامعي."
    : "تطبيق ويب متكامل لإدارة المواد الدراسية، التكاليف، المحاضرات، الملاحظات الذكية، والمراجع الجامعية.",
  manifest: staffOnlyDeployment ? "/manifest-staff.json" : "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: staffOnlyDeployment ? "UniFlow Staff" : "UniFlow",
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
    { media: "(prefers-color-scheme: dark)", color: "#0B1120" },
    { media: "(prefers-color-scheme: light)", color: "#F5F7FA" },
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
      <body className="min-h-screen antialiased bg-[#F5F7FA] text-[#0F172A] dark:bg-[#0B1120] dark:text-[#F8FAFC] selection:bg-[#1E40AF]/20 dark:selection:bg-[#3B82F6]/25">
        <UniFlowProvider>
          <PwaRegistrar />
          <CapacitorBridge />
          <AppShell>{children}</AppShell>
        </UniFlowProvider>
      </body>
    </html>
  );
}
