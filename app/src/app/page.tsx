import React from "react";
import { connection } from "next/server";
import { StoaDashboard } from "@/components/StoaDashboard";

export default async function HomePage() {
  const isStaticExport = process.env.STOA_STATIC_EXPORT === "1";

  if (isStaticExport) {
    // Pure zero-data static shell for Cloudflare Pages / Offline PWA:
    // personal financial data is imported locally into browser IndexedDB only.
    return <StoaDashboard mode="static" initialData={null} />;
  }

  await connection();
  const { loadDashboardData } = await import("@/lib/loader");
  const initialData = await loadDashboardData({ forceRefreshQuotes: false });
  return <StoaDashboard mode="local" initialData={initialData} />;
}
