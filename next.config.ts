import type { NextConfig } from "next";

const isCapacitorBuild = process.env.CAPACITOR_BUILD === "1";

const nextConfig: NextConfig = {
  ...(isCapacitorBuild
    ? {
        output: "export" as const,
        images: {
          unoptimized: true,
        },
      }
    : {}),
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "react-markdown",
      "rehype-highlight",
      "rehype-katex",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
