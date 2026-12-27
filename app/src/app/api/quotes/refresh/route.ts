import { NextResponse } from "next/server";
import { loadDashboardData } from "@/lib/loader";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const payload = await loadDashboardData({ forceRefreshQuotes: true });
    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to refresh market quotes";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
