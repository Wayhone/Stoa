import React from "react";
import { loadDashboardData } from "@/lib/loader";
import { StoaDashboard } from "@/components/StoaDashboard";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialData = await loadDashboardData({ forceRefreshQuotes: false });
  return <StoaDashboard initialData={initialData} />;
}
