"use client";

import React, { useState } from "react";
import { AlertTriangle, Download } from "lucide-react";
import { DashboardPayload } from "@/lib/types";
import { CoverageSection } from "./CoverageSection";
import { CashflowSection } from "./CashflowSection";
import { InvestmentsSection } from "./InvestmentsSection";
import { ExportSection } from "./ExportSection";

type NavTab = "all" | "coverage" | "cashflow" | "investments" | "export";

interface StoaDashboardProps {
  initialData: DashboardPayload;
}

export function StoaDashboard({ initialData }: StoaDashboardProps) {
  const [data, setData] = useState<DashboardPayload>(initialData);
  const [activeTab, setActiveTab] = useState<NavTab>("all");
  const [isRefreshingQuotes, setIsRefreshingQuotes] = useState<boolean>(false);

  // Export state shared between top quick buttons and Module 4
  const [saveToDisk, setSaveToDisk] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [lastExportInfo, setLastExportInfo] = useState<{
    fileName: string;
    savedRelativePath: string | null;
    format: "md" | "json";
    content: string;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const handleRefreshQuotes = async () => {
    setIsRefreshingQuotes(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/quotes/refresh", { method: "POST" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const nextPayload = (await res.json()) as DashboardPayload;
      setData(nextPayload);
    } catch (err) {
      setErrorBanner(
        `刷新行情失败: ${err instanceof Error ? err.message : "网络或服务异常"}`
      );
    } finally {
      setIsRefreshingQuotes(false);
    }
  };

  const handleExport = async (
    format: "md" | "json",
    options: { downloadInBrowser?: boolean } = { downloadInBrowser: true }
  ) => {
    setIsExporting(true);
    setErrorBanner(null);
    try {
      const shouldSave = options.downloadInBrowser ? saveToDisk : false;
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, saveToDisk: shouldSave }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const result = (await res.json()) as {
        fileName: string;
        mimeType: string;
        content: string;
        savedRelativePath: string | null;
      };

      setLastExportInfo({
        fileName: result.fileName,
        savedRelativePath: result.savedRelativePath,
        format,
        content: result.content,
      });

      if (options.downloadInBrowser) {
        const blob = new Blob([result.content], { type: result.mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = result.fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setErrorBanner(
        `导出失败: ${err instanceof Error ? err.message : "未知错误"}`
      );
    } finally {
      setIsExporting(false);
    }
  };

  const needsReviewCount = data.cashflow.filter(
    (r) => r.status === "needs_review"
  ).length;
  const gapCount =
    data.coverage.totalMissing + data.coverage.totalUnconverted;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-slate-900">
      {/* Top Sticky Stoa Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand & Inventory */}
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-900 text-sm font-bold tracking-wider text-white">
              S
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-slate-900">
                  STOA
                </h1>
                <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.2 text-[10px] font-medium text-slate-500">
                  Phase 1 · Local-First
                </span>
              </div>
              <p className="tabular-nums text-[11px] text-slate-500">
                现金流 {data.coverage.cashflowRowsCount} · 交易{" "}
                {data.coverage.tradesRowsCount} · 持仓{" "}
                {data.coverage.positionsLatestRowsCount}
              </p>
            </div>
          </div>

          {/* Module Tabs */}
          <nav className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/80 p-1 text-xs">
            {(
              [
                { id: "all", label: "全景视图" },
                {
                  id: "coverage",
                  label: "账期覆盖",
                  badge: gapCount > 0 ? `${gapCount}` : null,
                  badgeTone: "rose",
                },
                {
                  id: "cashflow",
                  label: "现金流",
                  badge: needsReviewCount > 0 ? `${needsReviewCount}` : null,
                  badgeTone: "amber",
                },
                { id: "investments", label: "投资全景" },
                { id: "export", label: "复盘导出" },
              ] as Array<{
                id: NavTab;
                label: string;
                badge?: string | null;
                badgeTone?: "rose" | "amber";
              }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
                  activeTab === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`rounded px-1 py-0.1 tabular-nums text-[10px] font-semibold ${
                      tab.badgeTone === "rose"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>

          {/* Quick 1-Click Export Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport("md", { downloadInBrowser: true })}
              className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              title="一键下载脱敏 Markdown 复盘摘要"
            >
              <Download className="h-3.5 w-3.5" />
              <span>导出 MD</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport("json", { downloadInBrowser: true })}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              title="一键下载脱敏 JSON 结构化摘要"
            >
              <Download className="h-3.5 w-3.5" />
              <span>导出 JSON</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl space-y-10 px-4 py-6 sm:px-6">
        {errorBanner && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
        )}

        {(activeTab === "all" || activeTab === "coverage") && (
          <CoverageSection coverage={data.coverage} />
        )}

        {(activeTab === "all" || activeTab === "cashflow") && (
          <CashflowSection rows={data.cashflow} />
        )}

        {(activeTab === "all" || activeTab === "investments") && (
          <InvestmentsSection
            positions={data.positions}
            trades={data.trades}
            quoteStatus={data.quoteStatus}
            insights={data.insights}
            isRefreshingQuotes={isRefreshingQuotes}
            onRefreshQuotes={handleRefreshQuotes}
          />
        )}

        {(activeTab === "all" || activeTab === "export") && (
          <ExportSection
            saveToDisk={saveToDisk}
            onToggleSaveToDisk={setSaveToDisk}
            isExporting={isExporting}
            lastExportInfo={lastExportInfo}
            onTriggerExport={handleExport}
          />
        )}
      </main>

      <footer className="mx-auto max-w-7xl border-t border-slate-200/70 px-4 py-6 text-xs text-slate-400 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            Stoa · 纯本地确定性个人财务与投资复盘系统（无外部数据库 · 不内置 LLM）
          </span>
          <span className="font-mono-num">
            数据目录: data/ · notes/ · raw/ · exports/
          </span>
        </div>
      </footer>
    </div>
  );
}
