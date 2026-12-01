import type { Metadata, Viewport } from "next";
import { Cairo } from "next/font/google";
import "./globals.css";
import { UniFlowProvider } from "@/context/UniFlowContext";
import { PwaRegistrar } from "@/components/PwaRegistrar";
import { CapacitorBridge } from "@/components/CapacitorBridge";
import { AppShell } from "@/components/AppShell";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-cairo",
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
    { media: "(prefers-color-scheme: dark)", color: "#09090B" },
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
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
    <html lang="ar" dir="rtl" className={`dark ${cairo.variable}`} suppressHydrationWarning>
      <body className="min-h-screen antialiased bg-[#f8fafc] text-zinc-900 dark:bg-[#09090B] dark:text-zinc-100 selection:bg-indigo-500/30">
        <UniFlowProvider>
          <PwaRegistrar />
          <CapacitorBridge />
          <AppShell>{children}</AppShell>
        </UniFlowProvider>
      </body>
    </html>
  );
}
