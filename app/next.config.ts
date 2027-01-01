import type { NextConfig } from "next";

const isStaticExport = process.env.STOA_STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  ...(isStaticExport
    ? {
        output: "export",
        images: { unoptimized: true },
        // Skip Node-dependent src/app/api/**/route.ts (.ts) handlers during pure static PWA export,
        // while keeping .tsx/.jsx/.js so App Router pages and Next.js internal fallback components resolve.
        pageExtensions: ["tsx", "jsx", "js"],
      }
    : {}),
  env: {
    NEXT_PUBLIC_STOA_STATIC_EXPORT: isStaticExport ? "1" : "0",
  },
};

export default nextConfig;
