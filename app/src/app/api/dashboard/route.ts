import { NextResponse } from "next/server";
import { loadDashboardData } from "@/lib/loader";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await loadDashboardData({ forceRefreshQuotes: false });
    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load local Stoa data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
