import { NextRequest, NextResponse } from "next/server";
import { loadDashboardData } from "@/lib/loader";
import { generateAndOptionallySaveExport } from "@/lib/exporter.server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      format?: "md" | "json";
      saveToDisk?: boolean;
    };
    const format = body.format === "json" ? "json" : "md";
    const saveToDisk = Boolean(body.saveToDisk);

    const payload = await loadDashboardData({ forceRefreshQuotes: false });
    const result = generateAndOptionallySaveExport(payload, {
      format,
      saveToDisk,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate export summary";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
