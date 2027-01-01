"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileOutput,
  HardDrive,
  LayoutDashboard,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  TrendingUp,
  Upload,
  Wallet,
  WifiOff,
} from "lucide-react";
import {
  generateExportArtifact,
  triggerBrowserDownload,
} from "@/lib/exporter";
import {
  applyStatelessQuotesToPayload,
  clearSnapshotFromIndexedDb,
  loadSnapshotFromIndexedDb,
  parseAndValidateSnapshotJson,
  saveSnapshotToIndexedDb,
  SnapshotMetadata,
} from "@/lib/snapshotStore";
import {
  CashflowCategory,
  DashboardPayload,
  LedgerTierFilter,
  QuoteRecord,
} from "@/lib/types";
import {
  ThemePreference,
  useWorkbench,
  WorkbenchProvider,
} from "./WorkbenchContext";
import { OverviewSection } from "./OverviewSection";
import {
  CashflowExternalIntent,
  CashflowSection,
  CashflowSubTab,
} from "./CashflowSection";
import {
  InvestmentsExternalIntent,
  InvestmentsSection,
  InvestmentsSubTab,
} from "./InvestmentsSection";
import { CoverageSection } from "./CoverageSection";
import { ExportSection } from "./ExportSection";
import { SlideOverDrawer } from "./ui/WorkbenchPrimitives";

type PrimaryView = "overview" | "cashflow" | "investments";
export type RuntimeMode = "local" | "static";

interface StoaDashboardProps {
  mode?: RuntimeMode;
  initialData: DashboardPayload | null;
}

/** Architectural Greek Stoa Colonnade geometric mark */
function StoaPillarMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="3" width="15" height="2" rx="0.6" fill="currentColor" />
      <rect x="4" y="6.2" width="2.4" height="8.6" rx="0.5" fill="currentColor" />
      <rect x="8.8" y="6.2" width="2.4" height="8.6" rx="0.5" fill="currentColor" />
      <rect x="13.6" y="6.2" width="2.4" height="8.6" rx="0.5" fill="currentColor" />
      <rect x="2.5" y="16" width="15" height="1.8" rx="0.6" fill="currentColor" />
    </svg>
  );
}

export function StoaDashboard({ mode, initialData }: StoaDashboardProps) {
  const resolvedMode: RuntimeMode =
    mode ??
    (process.env.NEXT_PUBLIC_STOA_STATIC_EXPORT === "1" ? "static" : "local");

  return (
    <WorkbenchProvider>
      <WorkbenchShell mode={resolvedMode} initialData={initialData} />
    </WorkbenchProvider>
  );
}

function WorkbenchShell({
  mode,
  initialData,
}: {
  mode: RuntimeMode;
  initialData: DashboardPayload | null;
}) {
  const {
    themePref,
    resolvedTheme,
    setThemePref,
    cycleTheme,
    privacyHidden,
    togglePrivacy,
    alwaysHideOnOpen,
    setAlwaysHideOnOpen,
  } = useWorkbench();

  const isStaticMode = mode === "static";
  const snapshotInputRef = useRef<HTMLInputElement | null>(null);

  const [data, setData] = useState<DashboardPayload | null>(initialData);
  const [snapshotMeta, setSnapshotMeta] = useState<SnapshotMetadata | null>(
    null
  );
  const [snapshotBooting, setSnapshotBooting] = useState<boolean>(
    isStaticMode && initialData === null
  );
  const [isSnapshotBusy, setIsSnapshotBusy] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const [activeView, setActiveView] = useState<PrimaryView>("overview");
  const [isRefreshingQuotes, setIsRefreshingQuotes] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Secondary Operational Drawers
  const [dataHealthOpen, setDataHealthOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);

  // Cross-view drill-down intents
  const [cashflowIntent, setCashflowIntent] =
    useState<CashflowExternalIntent | null>(null);
  const [investmentsIntent, setInvestmentsIntent] =
    useState<InvestmentsExternalIntent | null>(null);

  // Export state inside Export Drawer
  const [saveToDisk, setSaveToDisk] = useState<boolean>(!isStaticMode);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [lastExportInfo, setLastExportInfo] = useState<{
    fileName: string;
    savedRelativePath: string | null;
    format: "md" | "json";
    content: string;
  } | null>(null);

  // Static Mode: load previously imported snapshot from local IndexedDB on mount
  useEffect(() => {
    if (!isStaticMode) return;
    let cancelled = false;

    loadSnapshotFromIndexedDb()
      .then((stored) => {
        if (cancelled) return;
        if (stored) {
          setData(stored.payload);
          setSnapshotMeta({
            snapshotSchemaVersion: stored.snapshotSchemaVersion,
            generatedAt: stored.generatedAt,
            importedAt: stored.importedAt,
            sourceFileName: stored.sourceFileName,
            byteSize: stored.byteSize,
          });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setImportError(
          err instanceof Error
            ? err.message
            : "读取本机 IndexedDB 快照失败，请重新导入快照文件。"
        );
      })
      .finally(() => {
        if (!cancelled) {
          setSnapshotBooting(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isStaticMode]);

  const triggerSnapshotFilePicker = () => {
    setImportError(null);
    if (snapshotInputRef.current) {
      snapshotInputRef.current.value = "";
      snapshotInputRef.current.click();
    }
  };

  const importSnapshotFileObject = async (file: File) => {
    setIsSnapshotBusy(true);
    setImportError(null);
    setErrorBanner(null);
    setInfoBanner(null);

    try {
      const rawText = await file.text();
      const record = parseAndValidateSnapshotJson(rawText, file.name);
      await saveSnapshotToIndexedDb(record);

      setData(record.payload);
      setSnapshotMeta({
        snapshotSchemaVersion: record.snapshotSchemaVersion,
        generatedAt: record.generatedAt,
        importedAt: record.importedAt,
        sourceFileName: record.sourceFileName,
        byteSize: record.byteSize,
      });
      setLastExportInfo(null);
      setInfoBanner(
        `快照已导入并保存在本机 IndexedDB（现金流 ${record.payload.cashflow.length} 条 · 持仓 ${record.payload.positions.length} 行），后续断网/飞行模式亦可直接秒开。`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "导入快照失败，请检查文件格式。";
      setImportError(msg);
      if (data) {
        setErrorBanner(`更新快照失败：${msg}`);
      }
    } finally {
      setIsSnapshotBusy(false);
    }
  };

  const handleSnapshotInputChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await importSnapshotFileObject(file);
  };

  const handleClearLocalSnapshot = async () => {
    setIsSnapshotBusy(true);
    setErrorBanner(null);
    setInfoBanner(null);
    try {
      await clearSnapshotFromIndexedDb();
      setData(null);
      setSnapshotMeta(null);
      setLastExportInfo(null);
      setDataHealthOpen(false);
      setExportOpen(false);
      setActiveView("overview");
    } catch (err) {
      setErrorBanner(
        `清除本机数据失败：${
          err instanceof Error ? err.message : "IndexedDB 访问异常"
        }`
      );
    } finally {
      setIsSnapshotBusy(false);
    }
  };

  const selectView = (view: PrimaryView) => {
    setActiveView(view);
    setDataHealthOpen(false);
    setExportOpen(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const toggleDataHealth = () => {
    setExportOpen(false);
    setDataHealthOpen((v) => !v);
  };

  const toggleExport = () => {
    setDataHealthOpen(false);
    setExportOpen((v) => !v);
  };

  const handleDrillToCashflowCategory = (
    category: CashflowCategory,
    tier: LedgerTierFilter = "all"
  ) => {
    setCashflowIntent({
      nonce: Date.now(),
      subTab: "transactions",
      category,
      tier,
    });
    selectView("cashflow");
  };

  const handleNavigateCashflow = (
    subTab: CashflowSubTab = "overview",
    openNeedsReview = false
  ) => {
    setCashflowIntent({
      nonce: Date.now(),
      subTab,
      openNeedsReview,
    });
    selectView("cashflow");
  };

  const handleNavigateInvestments = (
    subTab: InvestmentsSubTab = "holdings"
  ) => {
    setInvestmentsIntent({
      nonce: Date.now(),
      subTab,
    });
    selectView("investments");
  };

  const handleRefreshQuotes = async () => {
    if (!data) return;
    setIsRefreshingQuotes(true);
    setErrorBanner(null);
    setInfoBanner(null);

    try {
      if (!isStaticMode) {
        const res = await fetch("/api/quotes/refresh", { method: "POST" });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const nextPayload = (await res.json()) as DashboardPayload;
        setData(nextPayload);
        return;
      }

      // Static Snapshot Mode: call optional stateless Cloudflare Pages Function (/api/quotes?tickers=...)
      // sending ONLY deduplicated public tickers, and fall back gracefully to snapshot cache when offline.
      const publicTickers = Array.from(
        new Set(
          data.positions
            .filter((p) => p.assetClass !== "cash" && p.ticker.length > 0)
            .map((p) => p.ticker.toUpperCase())
        )
      ).sort();

      if (publicTickers.length === 0) {
        return;
      }

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const fallbackWarning =
          "当前处于离线模式，已继续使用快照内置的缓存收盘价。";
        setData({
          ...data,
          quoteStatus: {
            ...data.quoteStatus,
            warning: fallbackWarning,
          },
        });
        setInfoBanner(fallbackWarning);
        return;
      }

      const res = await fetch(
        `/api/quotes?tickers=${encodeURIComponent(publicTickers.join(","))}`,
        {
          method: "GET",
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }
      );

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const body = (await res.json()) as {
        updatedAt?: string;
        quotes?: Record<string, QuoteRecord>;
      };

      const quotesMap = body?.quotes ?? {};
      const liveCount = Object.keys(quotesMap).length;
      if (liveCount === 0) {
        throw new Error("未获取到公开行情数据");
      }

      const updatedAt = body.updatedAt ?? new Date().toISOString();
      const nextPayload = applyStatelessQuotesToPayload(
        data,
        quotesMap,
        updatedAt
      );
      setData(nextPayload);

      if (snapshotMeta) {
        await saveSnapshotToIndexedDb({
          ...snapshotMeta,
          payload: nextPayload,
        }).catch(() => undefined);
      }

      setInfoBanner(`已通过无状态公开接口刷新 ${liveCount} 个标的最新收盘价。`);
    } catch {
      if (isStaticMode) {
        const fallbackMsg =
          "公开行情接口暂不可用或处于离线环境，已自动回退至快照内置缓存收盘价。";
        setData((prev) =>
          prev
            ? {
                ...prev,
                quoteStatus: {
                  ...prev.quoteStatus,
                  warning: fallbackMsg,
                },
              }
            : prev
        );
        setInfoBanner(fallbackMsg);
      } else {
        setErrorBanner("刷新行情失败：网络或本地服务异常");
      }
    } finally {
      setIsRefreshingQuotes(false);
    }
  };

  const handleExport = async (
    format: "md" | "json",
    options: { downloadInBrowser?: boolean } = { downloadInBrowser: true }
  ): Promise<string | null> => {
    if (!data) return null;
    setIsExporting(true);
    setErrorBanner(null);

    try {
      if (isStaticMode) {
        // 100% browser-local deterministic export (works completely offline in Airplane Mode)
        const artifact = generateExportArtifact(data, { format });
        setLastExportInfo({
          fileName: artifact.fileName,
          savedRelativePath: null,
          format,
          content: artifact.content,
        });

        if (options.downloadInBrowser) {
          triggerBrowserDownload(artifact);
        }
        return artifact.content;
      }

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
        triggerBrowserDownload(result);
      }

      return result.content;
    } catch (err) {
      setErrorBanner(
        `导出失败：${err instanceof Error ? err.message : "未知错误"}`
      );
      return null;
    } finally {
      setIsExporting(false);
    }
  };

  const themeIcon =
    themePref === "system" ? (
      <Monitor className="h-4 w-4" />
    ) : resolvedTheme === "dark" ? (
      <Moon className="h-4 w-4" />
    ) : (
      <Sun className="h-4 w-4" />
    );

  const themeLabel =
    themePref === "system"
      ? "自动外观"
      : themePref === "dark"
      ? "深色模式"
      : "暖石浅色";

  // Hidden file input shared between Empty State onboarding and Data Health "更新快照" button
  const hiddenFileInput = isStaticMode ? (
    <input
      ref={snapshotInputRef}
      type="file"
      accept=".json,application/json"
      onChange={handleSnapshotInputChange}
      className="sr-only"
      aria-label="导入 stoa_snapshot.json"
    />
  ) : null;

  // =========================================================================
  // STATIC MODE BOOTING & ZERO-DATA EMPTY STATE ONBOARDING
  // =========================================================================
  if (snapshotBooting) {
    return (
      <div
        className="flex min-h-[100dvh] w-full items-center justify-center px-6"
        style={{
          backgroundColor: "var(--bg-canvas)",
          color: "var(--text-secondary)",
        }}
      >
        {hiddenFileInput}
        <div className="flex flex-col items-center gap-3 text-xs">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "var(--accent-contrast)",
            }}
          >
            <StoaPillarMark className="h-5 w-5" />
          </div>
          <span>正在读取本机离线快照...</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div
        className="flex min-h-[100dvh] w-full flex-col justify-between px-4 pt-[calc(env(safe-area-inset-top,0px)+1.25rem)] pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] sm:px-6 sm:pt-[calc(env(safe-area-inset-top,0px)+2rem)] sm:pb-[calc(env(safe-area-inset-bottom,0px)+2rem)]"
        style={{
          backgroundColor: "var(--bg-canvas)",
          color: "var(--text-primary)",
        }}
      >
        {hiddenFileInput}

        {/* Minimal Top Header */}
        <div className="mx-auto flex w-full max-w-lg items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg"
              style={{
                backgroundColor: "var(--accent-primary)",
                color: "var(--accent-contrast)",
              }}
            >
              <StoaPillarMark className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-wider">STOA</span>
          </div>

          <button
            type="button"
            onClick={cycleTheme}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
              color: "var(--text-secondary)",
            }}
            aria-label={`切换主题 (${themeLabel})`}
            title={`外观：${themeLabel}`}
          >
            {themeIcon}
            <span>{themeLabel}</span>
          </button>
        </div>

        {/* Center Onboarding Card */}
        <div className="mx-auto my-8 w-full max-w-lg">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) {
                void importSnapshotFileObject(dropped);
              }
            }}
            className="rounded-2xl border p-6 transition-colors sm:p-8"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: isDragOver
                ? "var(--border-strong)"
                : "var(--border-default)",
              boxShadow: "var(--shadow-card)",
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--positive-bg)",
                  borderColor: "var(--positive-border)",
                  color: "var(--positive-text)",
                }}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>零财务数据上云</span>
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-default)",
                  color: "var(--text-secondary)",
                }}
              >
                <WifiOff className="h-3 w-3 shrink-0" />
                <span>导入后全月离线秒开</span>
              </span>
            </div>

            <h1 className="mt-4 text-lg font-semibold tracking-tight sm:text-xl">
              导入本机账本快照以启用工作台
            </h1>
            <p
              className="mt-2 text-xs leading-relaxed sm:text-[13px]"
              style={{ color: "var(--text-secondary)" }}
            >
              当前网页仅为空壳静态应用，服务器不存储任何个人账单与持仓。导入的{" "}
              <code
                className="rounded px-1.5 py-0.5 font-mono-num text-[12px]"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  color: "var(--text-primary)",
                }}
              >
                stoa_snapshot.json
              </code>{" "}
              仅写入当前设备浏览器的 IndexedDB，随时可一键彻底抹除。
            </p>

            {importError && (
              <div
                className="mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed"
                style={{
                  backgroundColor: "var(--negative-bg)",
                  borderColor: "var(--negative-border)",
                  color: "var(--negative-text)",
                }}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            <div className="mt-6">
              <button
                type="button"
                disabled={isSnapshotBusy}
                onClick={triggerSnapshotFilePicker}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-50"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  color: "var(--accent-contrast)",
                }}
              >
                <Upload className="h-4 w-4 shrink-0" />
                <span>
                  {isSnapshotBusy
                    ? "正在校验并写入本机 IndexedDB..."
                    : "从 iCloud / 文件导入 stoa_snapshot.json"}
                </span>
              </button>
            </div>

            {/* Concise 3-step guide */}
            <div
              className="mt-6 space-y-2.5 border-t pt-5 text-xs leading-relaxed"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              <div className="flex items-start gap-2.5">
                <span
                  className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    color: "var(--text-primary)",
                  }}
                >
                  1
                </span>
                <span>
                  在 Mac 运行{" "}
                  <code
                    className="rounded px-1.5 py-0.5 font-mono-num text-[11px]"
                    style={{ backgroundColor: "var(--bg-subtle)" }}
                  >
                    cd app && npm run snapshot
                  </code>{" "}
                  生成快照（配置 <code className="font-mono-num text-[11px]">STOA_ICLOUD_DIR</code> 可自动同步至 iCloud 云盘）。
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <span
                  className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    color: "var(--text-primary)",
                  }}
                >
                  2
                </span>
                <span>
                  点击上方按钮，在 iPhone「文件 → iCloud 云盘」中选择{" "}
                  <code className="font-mono-num text-[11px]">
                    stoa_snapshot.json
                  </code>
                  （桌面端亦支持直接拖入此卡片）。
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <span
                  className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    color: "var(--text-primary)",
                  }}
                >
                  3
                </span>
                <span>
                  需要更新或清理时，随时打开工作台内的「数据健康」抽屉即可替换快照或一键清除本机缓存。
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Subtle Footer */}
        <div
          className="mx-auto flex items-center gap-1.5 text-[11px]"
          style={{ color: "var(--text-muted)" }}
        >
          <HardDrive className="h-3.5 w-3.5 shrink-0" />
          <span>Local-first Deterministic Finance Workbench</span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // FULL WORKBENCH (LOCAL MODE OR IMPORTED SNAPSHOT IN STATIC MODE)
  // =========================================================================
  const needsReviewCount = data.cashflow.filter(
    (r) => r.status === "needs_review"
  ).length;
  const gapCount =
    data.coverage.totalMissing + data.coverage.totalUnconverted;

  const healthDotColor =
    data.coverage.totalMissing > 0
      ? "var(--negative-text)"
      : data.coverage.totalUnconverted > 0
      ? "var(--warning-text)"
      : "var(--positive-text)";

  const primaryNav: Array<{
    id: PrimaryView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    hasAttentionDot?: boolean;
    countBadge?: number | null;
  }> = [
    { id: "overview", label: "概览", icon: LayoutDashboard },
    {
      id: "cashflow",
      label: "现金流",
      icon: Wallet,
      hasAttentionDot: needsReviewCount > 0,
      countBadge: needsReviewCount > 0 ? needsReviewCount : null,
    },
    { id: "investments", label: "投资组合", icon: TrendingUp },
  ];

  return (
    <div
      className="flex min-h-[100dvh] w-full flex-col sm:flex-row"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--text-primary)",
      }}
    >
      {hiddenFileInput}

      {/* ====================================================================
          TIER 1 (< 640px): Sticky Mobile Top Banner
         ==================================================================== */}
      <header
        className="safe-top sticky top-0 z-30 border-b sm:hidden"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-default)",
        }}
      >
        <div className="flex items-center justify-between px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => selectView("overview")}
            className="flex items-center gap-2 text-left"
          >
            <div
              className="flex h-7 w-7 items-center justify-center rounded-md"
              style={{
                backgroundColor: "var(--accent-primary)",
                color: "var(--accent-contrast)",
              }}
            >
              <StoaPillarMark className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-wider">STOA</span>
          </button>

          <div className="flex items-center gap-1.5">
            {/* Privacy Toggle */}
            <button
              type="button"
              onClick={togglePrivacy}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border"
              style={{
                backgroundColor: privacyHidden
                  ? "var(--bg-subtle)"
                  : "var(--bg-elevated)",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
              aria-label={privacyHidden ? "显示金额" : "隐藏金额"}
              title={privacyHidden ? "显示金额 (H)" : "隐藏金额 (H)"}
            >
              {privacyHidden ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>

            {/* Theme Cycle */}
            <button
              type="button"
              onClick={cycleTheme}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
                color: "var(--text-secondary)",
              }}
              aria-label={`切换主题 (${themeLabel})`}
              title={`外观：${themeLabel}`}
            >
              {themeIcon}
            </button>

            {/* Data Health Drawer Toggle */}
            <button
              type="button"
              onClick={toggleDataHealth}
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border"
              style={
                dataHealthOpen
                  ? {
                      backgroundColor: "var(--bg-subtle)",
                      borderColor: "var(--border-strong)",
                      color: "var(--text-primary)",
                    }
                  : {
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-secondary)",
                    }
              }
              aria-label="数据健康"
              aria-expanded={dataHealthOpen}
              title="数据健康与账期覆盖"
            >
              <Database className="h-4 w-4" />
              <span
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full"
                style={{ backgroundColor: healthDotColor }}
              />
            </button>

            {/* Export Drawer Toggle */}
            <button
              type="button"
              onClick={toggleExport}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border"
              style={
                exportOpen
                  ? {
                      backgroundColor: "var(--bg-subtle)",
                      borderColor: "var(--border-strong)",
                      color: "var(--text-primary)",
                    }
                  : {
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-secondary)",
                    }
              }
              aria-label="复盘导出"
              aria-expanded={exportOpen}
              title="导出脱敏复盘摘要"
            >
              <FileOutput className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ====================================================================
          DESKTOP & TABLET/FOLDABLE SIDEBAR (≥ 640px): Sticky Left Sidebar
          - 640px–1023px (sm..lg): 64px Icon Rail
          - ≥ 1024px (lg+): 240px Full Workbench Sidebar
         ==================================================================== */}
      <aside
        className="sticky top-0 z-30 hidden h-[100dvh] shrink-0 flex-col justify-between overflow-y-auto border-r sm:flex sm:w-16 lg:w-60"
        style={{
          backgroundColor: "var(--bg-sidebar)",
          borderColor: "var(--border-default)",
        }}
      >
        {/* Top Brand + Primary Views */}
        <div className="p-2.5 lg:p-4">
          {/* Brand Header */}
          <button
            type="button"
            onClick={() => selectView("overview")}
            className="flex w-full items-center justify-center gap-2.5 rounded-lg py-1.5 text-left lg:justify-start lg:px-1.5"
            title="STOA · 个人财务与投资工作台"
          >
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
              style={{
                backgroundColor: "var(--accent-primary)",
                color: "var(--accent-contrast)",
              }}
            >
              <StoaPillarMark className="h-4 w-4" />
            </div>
            <div className="hidden min-w-0 lg:block">
              <div className="text-sm font-semibold tracking-wider">STOA</div>
              <div
                className="truncate text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                {isStaticMode ? "离线快照工作台" : "财务与投资工作台"}
              </div>
            </div>
          </button>

          {/* 3 Primary Navigation Views */}
          <nav aria-label="主视图导航" className="mt-5 space-y-1 lg:mt-6">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectView(item.id)}
                  title={item.label}
                  className="relative flex w-full items-center justify-center gap-2.5 rounded-lg px-2.5 py-2.5 text-xs font-medium transition-colors lg:justify-between lg:px-3 lg:py-2"
                  style={
                    active
                      ? {
                          backgroundColor: "var(--bg-elevated)",
                          color: "var(--text-primary)",
                          boxShadow: "0 1px 2px rgba(0, 0, 0, 0.06)",
                        }
                      : {
                          color: "var(--text-secondary)",
                        }
                  }
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="hidden lg:inline">{item.label}</span>
                  </span>

                  {/* Desktop count pill / Icon-rail attention dot */}
                  {item.countBadge && (
                    <>
                      <span
                        className="hidden rounded-full px-1.5 py-0.2 tabular-nums text-[10px] font-semibold lg:inline-block"
                        style={{
                          backgroundColor: "var(--warning-bg)",
                          color: "var(--warning-text)",
                        }}
                      >
                        {item.countBadge}
                      </span>
                      <span
                        className="absolute right-2.5 top-2 h-2 w-2 rounded-full lg:hidden"
                        style={{ backgroundColor: "var(--warning-text)" }}
                      />
                    </>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Secondary Ops & Preferences */}
        <div
          className="space-y-1.5 border-t p-2.5 lg:p-3.5"
          style={{ borderColor: "var(--border-default)" }}
        >
          {/* Data Health Drawer Button */}
          <button
            type="button"
            onClick={toggleDataHealth}
            title="数据健康与账期覆盖"
            className="relative flex w-full items-center justify-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] lg:justify-between lg:px-3"
            style={
              dataHealthOpen
                ? {
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-primary)",
                  }
                : { color: "var(--text-secondary)" }
            }
          >
            <span className="flex items-center gap-2.5">
              <Database className="h-4 w-4 shrink-0" />
              <span className="hidden lg:inline">数据健康</span>
            </span>
            <span className="hidden items-center gap-1.5 lg:inline-flex">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: healthDotColor }}
              />
              <span
                className="text-[11px] tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                {gapCount > 0 ? `待核对 ${gapCount}` : "完整"}
              </span>
            </span>
            <span
              className="absolute right-2.5 top-2 h-2 w-2 rounded-full lg:hidden"
              style={{ backgroundColor: healthDotColor }}
            />
          </button>

          {/* Export Drawer Button */}
          <button
            type="button"
            onClick={toggleExport}
            title="导出脱敏复盘摘要"
            className="flex w-full items-center justify-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] lg:justify-start lg:px-3"
            style={
              exportOpen
                ? {
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-primary)",
                  }
                : { color: "var(--text-secondary)" }
            }
          >
            <FileOutput className="h-4 w-4 shrink-0" />
            <span className="hidden lg:inline">复盘导出</span>
          </button>

          {/* Privacy Mode Control */}
          <div
            className="rounded-lg border p-1 lg:p-2"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
            }}
          >
            <button
              type="button"
              onClick={togglePrivacy}
              title={
                privacyHidden
                  ? "隐私模式已开启：点击或按 H 显示金额"
                  : "隐私模式已关闭：点击或按 H 隐藏金额"
              }
              className="flex w-full items-center justify-center gap-2 rounded-md py-1.5 text-xs font-medium lg:justify-between lg:px-1"
              style={{ color: "var(--text-primary)" }}
            >
              <span className="flex items-center gap-2">
                {privacyHidden ? (
                  <EyeOff className="h-4 w-4 shrink-0" />
                ) : (
                  <Eye className="h-4 w-4 shrink-0" />
                )}
                <span className="hidden lg:inline">
                  {privacyHidden ? "金额已隐藏" : "金额已显示"}
                </span>
              </span>
              <kbd
                className="hidden rounded border px-1.5 py-0.2 font-mono-num text-[10px] lg:inline-block"
                style={{
                  borderColor: "var(--border-default)",
                  backgroundColor: "var(--bg-subtle)",
                  color: "var(--text-muted)",
                }}
              >
                H
              </kbd>
            </button>

            <label
              className="mt-1.5 hidden cursor-pointer items-center justify-between border-t pt-1.5 px-1 text-[11px] select-none lg:flex"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-muted)",
              }}
            >
              <span>每次打开默认隐藏</span>
              <input
                type="checkbox"
                checked={alwaysHideOnOpen}
                onChange={(e) => setAlwaysHideOnOpen(e.target.checked)}
                className="h-3.5 w-3.5 rounded"
              />
            </label>
          </div>

          {/* Theme Control: Cycle on Icon Rail, 3-Way Segmented on Full Sidebar */}
          <button
            type="button"
            onClick={cycleTheme}
            title={`切换外观（当前：${themeLabel}）`}
            className="flex w-full items-center justify-center rounded-lg border py-2 lg:hidden"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
              color: "var(--text-secondary)",
            }}
          >
            {themeIcon}
          </button>

          <div
            className="hidden grid-cols-3 gap-0.5 rounded-lg border p-0.5 text-[11px] lg:grid"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border-default)",
            }}
            role="group"
            aria-label="外观主题"
          >
            {(
              [
                { id: "system", label: "自动", icon: Monitor },
                { id: "light", label: "暖石", icon: Sun },
                { id: "dark", label: "深色", icon: Moon },
              ] as Array<{
                id: ThemePreference;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
              }>
            ).map((opt) => {
              const Icon = opt.icon;
              const active = themePref === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThemePref(opt.id)}
                  className="inline-flex items-center justify-center gap-1 rounded-md py-1 font-medium transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: "var(--bg-elevated)",
                          color: "var(--text-primary)",
                        }
                      : {
                          color: "var(--text-muted)",
                        }
                  }
                >
                  <Icon className="h-3 w-3" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main Native-Scroll Content Frame */}
      <main className="min-w-0 flex-1 px-3.5 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:px-6 sm:py-6 sm:pb-8 lg:px-8">
        <div className="mx-auto max-w-6xl space-y-5">
          {errorBanner && (
            <div
              className="flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs"
              style={{
                backgroundColor: "var(--negative-bg)",
                borderColor: "var(--negative-border)",
                color: "var(--negative-text)",
              }}
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
          )}

          {infoBanner && (
            <div
              className="flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
                color: "var(--text-secondary)",
              }}
            >
              <span className="flex items-center gap-2">
                <CheckCircle2
                  className="h-4 w-4 shrink-0"
                  style={{ color: "var(--positive-text)" }}
                />
                <span>{infoBanner}</span>
              </span>
              <button
                type="button"
                onClick={() => setInfoBanner(null)}
                className="shrink-0 text-[11px] underline opacity-75 hover:opacity-100"
              >
                关闭
              </button>
            </div>
          )}

          {activeView === "overview" && (
            <OverviewSection
              data={data}
              isRefreshingQuotes={isRefreshingQuotes}
              onRefreshQuotes={handleRefreshQuotes}
              onDrillToCashflowCategory={handleDrillToCashflowCategory}
              onNavigateCashflow={handleNavigateCashflow}
              onNavigateInvestments={handleNavigateInvestments}
              onOpenDataHealth={toggleDataHealth}
            />
          )}

          {activeView === "cashflow" && (
            <CashflowSection
              rows={data.cashflow}
              externalIntent={cashflowIntent}
            />
          )}

          {activeView === "investments" && (
            <InvestmentsSection
              positions={data.positions}
              trades={data.trades}
              quoteStatus={data.quoteStatus}
              insights={data.insights}
              isRefreshingQuotes={isRefreshingQuotes}
              onRefreshQuotes={handleRefreshQuotes}
              externalIntent={investmentsIntent}
            />
          )}
        </div>
      </main>

      {/* ====================================================================
          TIER 1 (< 640px): Fixed Bottom 3-Tab Switcher
         ==================================================================== */}
      <nav
        aria-label="主导航"
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t sm:hidden"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-default)",
        }}
      >
        <div className="mx-auto grid max-w-md grid-cols-3 px-2 pb-1.5 pt-1">
          {primaryNav.map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => selectView(tab.id)}
                className="relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 transition-colors"
                style={{
                  color: active ? "var(--text-primary)" : "var(--text-muted)",
                }}
              >
                {active && (
                  <span
                    className="absolute top-0 h-0.5 w-7 rounded-full"
                    style={{ backgroundColor: "var(--text-primary)" }}
                  />
                )}
                <div className="relative">
                  <Icon className="h-[19px] w-[19px]" />
                  {tab.hasAttentionDot && (
                    <span
                      className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full"
                      style={{ backgroundColor: "var(--warning-text)" }}
                    />
                  )}
                </div>
                <span
                  className={`text-[11px] leading-tight ${
                    active ? "font-semibold" : "font-medium"
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ====================================================================
          SECONDARY OPERATIONAL DRAWER 1: Data Health & Statement Coverage
         ==================================================================== */}
      <SlideOverDrawer
        open={dataHealthOpen}
        onClose={() => setDataHealthOpen(false)}
        title="数据健康与账期覆盖"
        subtitle={
          isStaticMode
            ? "管理本机 IndexedDB 离线快照，并核对账期连续性、安全垫与券商快照状态"
            : "自动核对各账户月度账单连续性、安全垫余额快照与券商持仓生效日"
        }
        widthClass="max-w-4xl"
      >
        <CoverageSection
          coverage={data.coverage}
          snapshotMeta={isStaticMode ? snapshotMeta : null}
          onUpdateSnapshotClick={
            isStaticMode ? triggerSnapshotFilePicker : undefined
          }
          onClearSnapshot={isStaticMode ? handleClearLocalSnapshot : undefined}
          isSnapshotBusy={isSnapshotBusy}
        />
      </SlideOverDrawer>

      {/* ====================================================================
          SECONDARY OPERATIONAL DRAWER 2: Structured Redacted Review Export
         ==================================================================== */}
      <SlideOverDrawer
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="导出结构化复盘摘要"
        subtitle="一键打包客观财务汇总与策略笔记，用于投喂外部 AI 进行深度资产配置诊断"
        widthClass="max-w-2xl"
      >
        <ExportSection
          allowSaveToDisk={!isStaticMode}
          saveToDisk={saveToDisk}
          onToggleSaveToDisk={setSaveToDisk}
          isExporting={isExporting}
          lastExportInfo={lastExportInfo}
          onTriggerExport={handleExport}
        />
      </SlideOverDrawer>
    </div>
  );
}
