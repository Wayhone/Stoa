"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { computeCashflowAnalytics } from "@/lib/analytics";
import { formatPercent } from "@/lib/format";
import {
  BaselineMode,
  CashflowCategory,
  CashflowRow,
  CATEGORY_LABELS,
  formatAccountLabel,
  LedgerTierFilter,
  OffsetMode,
  SPEND_TIER_LABELS,
  TX_TYPE_LABELS,
} from "@/lib/types";
import { useWorkbench } from "./WorkbenchContext";
import {
  CHART_TIME_WINDOW_OPTIONS,
  HelpTip,
  SegmentedTabs,
  sliceByChartTimeWindow,
  SlideOverDrawer,
  useChartTimeWindow,
} from "./ui/WorkbenchPrimitives";

export type CashflowSubTab = "overview" | "transactions";

export interface CashflowExternalIntent {
  nonce: number;
  subTab?: CashflowSubTab;
  category?: CashflowCategory | "all";
  tier?: LedgerTierFilter;
  openNeedsReview?: boolean;
}

interface CashflowSectionProps {
  rows: CashflowRow[];
  externalIntent?: CashflowExternalIntent | null;
}

const PAGE_SIZE = 50;

export function CashflowSection({
  rows,
  externalIntent,
}: CashflowSectionProps) {
  const { privacyHidden, money, chartPalette } = useWorkbench();

  const [subTab, setSubTab] = useState<CashflowSubTab>("overview");
  const [baselineMode, setBaselineMode] = useState<BaselineMode>("all");
  const [offsetMode, setOffsetMode] = useState<OffsetMode>("net");
  const [chartTimeWindow, setChartTimeWindow] = useChartTimeWindow();

  // Popover & Drawers
  const [offsetPopoverOpen, setOffsetPopoverOpen] = useState(false);
  const offsetPopoverRef = useRef<HTMLDivElement | null>(null);
  const [needsReviewDrawerOpen, setNeedsReviewDrawerOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState<CashflowRow | null>(null);

  // Filters for transactions table (single unified spend-tier filter)
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [showMoreFilters, setShowMoreFilters] = useState<boolean>(false);
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [tierFilter, setTierFilter] = useState<LedgerTierFilter>("all");
  const [tripFilter, setTripFilter] = useState<string>("all");
  const [flowScopeFilter, setFlowScopeFilter] = useState<
    "consumption_income" | "spending_only" | "all_confirmed"
  >("consumption_income");
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Respond to drill-down intents from Overview
  useEffect(() => {
    if (!externalIntent) return;
    if (externalIntent.subTab) {
      setSubTab(externalIntent.subTab);
    }
    if (externalIntent.category !== undefined) {
      setCategoryFilter(externalIntent.category);
    }
    if (externalIntent.tier !== undefined) {
      setTierFilter(externalIntent.tier);
    }
    if (externalIntent.openNeedsReview) {
      setNeedsReviewDrawerOpen(true);
    }
  }, [externalIntent]);

  // Close offset popover on outside click
  useEffect(() => {
    if (!offsetPopoverOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        offsetPopoverRef.current &&
        !offsetPopoverRef.current.contains(e.target as Node)
      ) {
        setOffsetPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [offsetPopoverOpen]);

  const analytics = useMemo(
    () =>
      computeCashflowAnalytics(rows, {
        baselineMode,
        offsetMode,
        filterMonth: monthFilter,
      }),
    [rows, baselineMode, offsetMode, monthFilter]
  );

  const fullTrendAnalytics = useMemo(
    () =>
      computeCashflowAnalytics(rows, {
        baselineMode,
        offsetMode,
      }),
    [rows, baselineMode, offsetMode]
  );

  const chartData = useMemo(
    () =>
      sliceByChartTimeWindow(
        fullTrendAnalytics.monthlySeries,
        chartTimeWindow
      ).map((pt) => ({
        ...pt,
        displayMonth: pt.isPartialBoundary
          ? `${pt.month.slice(5)}月*`
          : `${pt.month.slice(5)}月`,
      })),
    [fullTrendAnalytics.monthlySeries, chartTimeWindow]
  );

  const allTripTags = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) {
      if (r.tripOrEvent) s.add(r.tripOrEvent);
    }
    return Array.from(s).sort().reverse();
  }, [rows]);

  const filteredTableRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (r.status === "needs_review") return false;

      if (flowScopeFilter === "consumption_income") {
        if (
          r.txType === "cc_payment" ||
          r.txType === "investment_transfer" ||
          r.txType === "transfer"
        ) {
          return false;
        }
      } else if (flowScopeFilter === "spending_only") {
        if (
          r.txType !== "expense" &&
          r.txType !== "credit" &&
          r.txType !== "refund" &&
          r.txType !== "reimbursement"
        ) {
          return false;
        }
      }

      if (
        offsetMode === "gross" &&
        (r.txType === "credit" ||
          r.txType === "refund" ||
          r.txType === "reimbursement")
      ) {
        return false;
      }

      if (accountFilter !== "all" && r.accountId !== accountFilter) return false;
      if (monthFilter !== "all" && r.txMonth !== monthFilter) return false;
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (tierFilter === "fixed" && r.spendTier !== "fixed") return false;
      if (tierFilter === "variable" && r.spendTier !== "variable") return false;
      if (
        tierFilter === "baseline" &&
        r.spendTier !== "fixed" &&
        r.spendTier !== "variable"
      ) {
        return false;
      }
      if (tierFilter === "outlier" && r.spendTier !== "outlier") return false;
      if (tripFilter !== "all" && r.tripOrEvent !== tripFilter) return false;

      if (q) {
        const catLabel = CATEGORY_LABELS[r.category] ?? "";
        const hay =
          `${r.merchant} ${r.notes} ${r.tripOrEvent} ${catLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    rows,
    flowScopeFilter,
    offsetMode,
    accountFilter,
    monthFilter,
    categoryFilter,
    tierFilter,
    tripFilter,
    searchQuery,
  ]);

  const filteredNetSum = useMemo(
    () =>
      Math.round(
        filteredTableRows.reduce((acc, r) => acc + r.amount * 100, 0)
      ) / 100,
    [filteredTableRows]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [
    rows,
    offsetMode,
    accountFilter,
    monthFilter,
    categoryFilter,
    tierFilter,
    tripFilter,
    flowScopeFilter,
    searchQuery,
  ]);

  const totalFilteredRows = filteredTableRows.length;
  const totalPages = Math.max(1, Math.ceil(totalFilteredRows / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const pageStartIndex = (safePage - 1) * PAGE_SIZE;
  const pageEndIndex = Math.min(pageStartIndex + PAGE_SIZE, totalFilteredRows);
  const paginatedRows = useMemo(
    () => filteredTableRows.slice(pageStartIndex, pageEndIndex),
    [filteredTableRows, pageStartIndex, pageEndIndex]
  );

  const extraFilterCount =
    (accountFilter !== "all" ? 1 : 0) +
    (tripFilter !== "all" ? 1 : 0) +
    (flowScopeFilter !== "consumption_income" ? 1 : 0);

  const hasAnyFilter =
    extraFilterCount > 0 ||
    monthFilter !== "all" ||
    categoryFilter !== "all" ||
    tierFilter !== "all" ||
    searchQuery.trim() !== "";

  const resetAllFilters = () => {
    setSearchQuery("");
    setMonthFilter("all");
    setCategoryFilter("all");
    setAccountFilter("all");
    setTierFilter("all");
    setTripFilter("all");
    setFlowScopeFilter("consumption_income");
  };

  const maxCategorySpend = useMemo(
    () =>
      Math.max(
        1,
        ...analytics.categoryBreakdown.map((c) => Math.max(0, c.spend))
      ),
    [analytics.categoryBreakdown]
  );

  const handleDrillCategoryToTable = (cat: CashflowCategory) => {
    const mappedTier: LedgerTierFilter =
      baselineMode === "exclude_outlier"
        ? "baseline"
        : baselineMode === "only_outlier"
        ? "outlier"
        : "all";
    setCategoryFilter(cat);
    setTierFilter(mappedTier);
    setSubTab("transactions");
  };

  const handleDrillTripToTable = (tripTag: string) => {
    setTripFilter(tripTag);
    setTierFilter("all");
    setShowMoreFilters(true);
    setSubTab("transactions");
  };

  return (
    <div className="space-y-5">
      {/* Page Header & Sub-Tabs + Controls */}
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1
              className="text-xl font-semibold tracking-tight sm:text-2xl"
              style={{ color: "var(--text-primary)" }}
            >
              现金流
            </h1>
            <HelpTip label="现金流防重复统计规则">
              <div className="space-y-1.5">
                <div
                  className="font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  自动去重与隔离机制
                </div>
                <p>
                  已自动排除信用卡还款（{analytics.excludedCcPaymentCount}{" "}
                  笔）与券商投资资金划转（
                  {analytics.excludedInvestmentTransferCount}{" "}
                  笔），避免与刷卡消费重复计算。
                </p>
                <p style={{ color: "var(--text-muted)" }}>
                  用途待确认的大额个人转账单独隔离，不污染日常消费基线。
                </p>
              </div>
            </HelpTip>
          </div>
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
            收支储蓄纪律、消费分类结构与全账户标准化流水明细
          </p>
        </div>

        {/* Sub-tab & Offset Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            value={subTab}
            onChange={setSubTab}
            options={[
              { id: "overview", label: "分析概览" },
              {
                id: "transactions",
                label: "流水明细",
                badge: totalFilteredRows,
              },
            ]}
          />

          {/* Offset Mode Dropdown Popover */}
          <div ref={offsetPopoverRef} className="relative">
            <button
              type="button"
              onClick={() => setOffsetPopoverOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
            >
              <span>
                口径：{offsetMode === "net" ? "净支出" : "原始支出"}
              </span>
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </button>

            {offsetPopoverOpen && (
              <div
                className="stoa-card-elevated absolute right-0 top-full z-30 mt-2 w-72 rounded-xl p-3 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                <div
                  className="mb-2 font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  支出统计口径
                </div>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOffsetMode("net");
                      setOffsetPopoverOpen(false);
                    }}
                    className="block w-full rounded-lg border p-2.5 text-left transition-colors"
                    style={
                      offsetMode === "net"
                        ? {
                            backgroundColor: "var(--bg-subtle)",
                            borderColor: "var(--border-strong)",
                          }
                        : {
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-subtle)",
                          }
                    }
                  >
                    <div
                      className="font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      净支出（推荐）
                    </div>
                    <div
                      className="mt-0.5 text-[11px] leading-relaxed"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      按到账月自动扣减同分类的信用卡福利报销、商户退款与朋友分摊回款。
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOffsetMode("gross");
                      setOffsetPopoverOpen(false);
                    }}
                    className="block w-full rounded-lg border p-2.5 text-left transition-colors"
                    style={
                      offsetMode === "gross"
                        ? {
                            backgroundColor: "var(--bg-subtle)",
                            borderColor: "var(--border-strong)",
                          }
                        : {
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-subtle)",
                          }
                    }
                  >
                    <div
                      className="font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      原始支出
                    </div>
                    <div
                      className="mt-0.5 text-[11px] leading-relaxed"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      仅汇总原始刷卡与账单扣款金额，不扣减报销、退款与分摊回款。
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightweight Needs Review Notice Bar (opens Drawer instead of inline giant table) */}
      {analytics.needsReview.count > 0 && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs"
          style={{
            backgroundColor: "var(--warning-bg)",
            borderColor: "var(--warning-border)",
            color: "var(--warning-text)",
          }}
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: "var(--warning-text)" }}
            />
            <span className="font-medium">
              已隔离{" "}
              <strong className="tabular-nums">
                {analytics.needsReview.count} 笔
              </strong>{" "}
              待确认转账
            </span>
            <span className="opacity-85 tabular-nums">
              （净变动 {money(analytics.needsReview.netTotal)}，不计入上方消费支出）
            </span>
          </div>

          <button
            type="button"
            onClick={() => setNeedsReviewDrawerOpen(true)}
            className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 hover:opacity-80"
          >
            <span>核对明细</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ====================================================================
          SUB-TAB 1: 分析概览 (Overview Analytics)
         ==================================================================== */}
      {subTab === "overview" && (
        <div className="space-y-5">
          {/* Overview-only Baseline Scope Switch */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                分析视角
              </span>
              <SegmentedTabs
                size="sm"
                value={baselineMode}
                onChange={setBaselineMode}
                options={[
                  { id: "all", label: "全部消费" },
                  { id: "exclude_outlier", label: "日常基线" },
                  { id: "only_outlier", label: "仅看偶发" },
                ]}
              />
            </div>
            <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              仅作用于分析概览图表与汇总，点击分类钻取时自动映射到明细表层级筛选
            </span>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                {monthFilter === "all"
                  ? "累计税后收入"
                  : `${monthFilter} 税后收入`}
              </div>
              <div
                className="mt-1.5 tabular-nums text-xl font-semibold tracking-tight sm:text-2xl"
                style={{ color: "var(--text-primary)" }}
              >
                {money(analytics.totalIncome)}
              </div>
              <div
                className="mt-1 text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                已确认工资、奖金与银行利息
              </div>
            </div>

            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                {offsetMode === "net" ? "净支出" : "原始支出"} ·{" "}
                {baselineMode === "exclude_outlier"
                  ? "日常基线"
                  : baselineMode === "only_outlier"
                  ? "偶发大额"
                  : "全部消费"}
              </div>
              <div
                className="mt-1.5 tabular-nums text-xl font-semibold tracking-tight sm:text-2xl"
                style={{ color: "var(--text-primary)" }}
              >
                {money(analytics.totalSpend)}
              </div>
              <div
                className="mt-1 tabular-nums text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                {offsetMode === "net" ? (
                  <>
                    报销/退款/分摊已冲减{" "}
                    <span style={{ color: "var(--positive-text)" }}>
                      -{money(analytics.totalOffsets)}
                    </span>
                  </>
                ) : (
                  <>同期未扣冲减项 {money(analytics.totalOffsets)}</>
                )}
              </div>
            </div>

            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                当前口径储蓄率
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                <span
                  className="tabular-nums text-xl font-semibold tracking-tight sm:text-2xl"
                  style={{ color: "var(--positive-text)" }}
                >
                  {formatPercent(analytics.overallSavingsRate)}
                </span>
              </div>
              <div
                className="mt-1 tabular-nums text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                净结余 {money(analytics.totalSurplus, { showPlus: true })}
              </div>
            </div>

            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                完整月均支出 ({analytics.fullMonthsCount} 月)
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <span
                  className="tabular-nums text-xl font-semibold tracking-tight sm:text-2xl"
                  style={{ color: "var(--text-primary)" }}
                >
                  {money(analytics.avgMonthlySpendFullMonths)}
                </span>
                <span
                  className="text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  / 月
                </span>
              </div>
              <div
                className="mt-1 tabular-nums text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                {baselineMode === "only_outlier" ? (
                  <>共 {analytics.tripEvents.length} 项旅行/事件专项</>
                ) : (
                  <>
                    固定{" "}
                    {analytics.totalSpend > 0
                      ? formatPercent(
                          (analytics.fixedTotal / analytics.totalSpend) * 100,
                          { digits: 0 }
                        )
                      : "0%"}{" "}
                    · 弹性{" "}
                    {analytics.totalSpend > 0
                      ? formatPercent(
                          (analytics.variableTotal / analytics.totalSpend) *
                            100,
                          { digits: 0 }
                        )
                      : "0%"}
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Clean Dual-Bar Monthly Chart + Independent Monthly Savings Rate Row */}
          <div className="stoa-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  className="text-sm font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  月度收入与
                  {offsetMode === "net" ? "净支出" : "原始支出"}对比
                </h2>
                <p
                  className="mt-0.5 text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  点击下方任意月份卡片可切换右侧分类占比的时间切片
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SegmentedTabs
                  size="sm"
                  value={chartTimeWindow}
                  onChange={setChartTimeWindow}
                  options={CHART_TIME_WINDOW_OPTIONS}
                />
                {monthFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setMonthFilter("all")}
                    className="rounded-md border px-2.5 py-1 text-xs font-medium"
                    style={{
                      borderColor: "var(--border-default)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    当前查看：{monthFilter} · 返回全周期
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 h-60 w-full sm:h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{
                    top: 8,
                    right: 8,
                    left: privacyHidden ? 4 : 0,
                    bottom: 0,
                  }}
                  barGap={4}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={chartPalette.grid}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="displayMonth"
                    tick={{ fontSize: 11, fill: chartPalette.axis }}
                    axisLine={{ stroke: chartPalette.grid }}
                    tickLine={false}
                  />
                  <YAxis
                    hide={privacyHidden}
                    width={46}
                    tick={{ fontSize: 11, fill: chartPalette.axis }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--bg-subtle)", opacity: 0.55 }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) {
                        return null;
                      }
                      const pt = payload[0]
                        .payload as (typeof chartData)[number];
                      return (
                        <div
                          className="stoa-card-elevated rounded-lg p-3 text-xs tabular-nums"
                          style={{ color: "var(--text-primary)" }}
                        >
                          <div
                            className="mb-1.5 flex items-center justify-between gap-4 border-b pb-1 font-semibold"
                            style={{ borderColor: "var(--border-subtle)" }}
                          >
                            <span className="font-mono-num">{pt.month}</span>
                            {pt.isPartialBoundary && (
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-normal"
                                style={{
                                  backgroundColor: "var(--bg-subtle)",
                                  color: "var(--text-muted)",
                                }}
                              >
                                跨期部分月
                              </span>
                            )}
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between gap-6">
                              <span style={{ color: "var(--text-secondary)" }}>
                                税后收入
                              </span>
                              <span
                                className="font-mono-num font-medium"
                                style={{ color: "var(--positive-text)" }}
                              >
                                {money(pt.income)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-6">
                              <span style={{ color: "var(--text-secondary)" }}>
                                当前口径支出
                              </span>
                              <span className="font-mono-num font-medium">
                                {money(pt.spend)}
                              </span>
                            </div>
                            {!privacyHidden && (
                              <div className="flex justify-between gap-6">
                                <span
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  当月结余
                                </span>
                                <span
                                  className="font-mono-num font-semibold"
                                  style={{
                                    color:
                                      pt.surplus >= 0
                                        ? "var(--positive-text)"
                                        : "var(--negative-text)",
                                  }}
                                >
                                  {money(pt.surplus, { showPlus: true })}
                                </span>
                              </div>
                            )}
                            <div
                              className="flex justify-between gap-6 border-t pt-1"
                              style={{ borderColor: "var(--border-subtle)" }}
                            >
                              <span style={{ color: "var(--text-secondary)" }}>
                                当月储蓄率
                              </span>
                              <span className="font-mono-num font-semibold">
                                {pt.savingsRate !== null
                                  ? formatPercent(pt.savingsRate)
                                  : "—"}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="income"
                    name="税后收入"
                    fill={chartPalette.income}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="spend"
                    name="支出"
                    fill={chartPalette.spend}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Independent Monthly Savings Rate Interactive Strip */}
            <div
              className="mt-3 border-t pt-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <span style={{ color: "var(--text-muted)" }}>
                  月度储蓄率（点击月份可聚焦当月分类结构）
                </span>
              </div>
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                {chartData.map((pt) => {
                  const selected = monthFilter === pt.month;
                  const rate = pt.savingsRate;
                  return (
                    <button
                      key={pt.month}
                      type="button"
                      onClick={() =>
                        setMonthFilter(selected ? "all" : pt.month)
                      }
                      className="flex min-w-[56px] flex-1 flex-col items-center rounded-md border px-1.5 py-1.5 text-center tabular-nums transition-colors"
                      style={
                        selected
                          ? {
                              borderColor: "var(--border-strong)",
                              backgroundColor: "var(--bg-subtle)",
                            }
                          : {
                              borderColor: "var(--border-subtle)",
                              backgroundColor: "var(--bg-elevated)",
                            }
                      }
                    >
                      <span
                        className="text-[10px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {pt.displayMonth}
                      </span>
                      <span
                        className="mt-0.5 font-mono-num text-[11px] font-semibold"
                        style={{
                          color:
                            rate === null
                              ? "var(--text-muted)"
                              : rate < 0
                              ? "var(--negative-text)"
                              : rate >= 50
                              ? "var(--positive-text)"
                              : "var(--text-primary)",
                        }}
                      >
                        {rate !== null
                          ? formatPercent(rate, { digits: 0 })
                          : "—"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Category Breakdown + Trips & Events Summary */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Category Breakdown */}
            <div
              className={`stoa-card p-4 sm:p-5 ${
                analytics.tripEvents.length > 0 &&
                baselineMode !== "exclude_outlier"
                  ? "lg:col-span-8"
                  : "lg:col-span-12"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3
                    className="text-sm font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    消费分类结构（{monthFilter === "all" ? "全周期" : monthFilter}
                    ）
                  </h3>
                  <p
                    className="mt-0.5 text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    点击任意分类查看对应流水明细
                  </p>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-2 md:grid-cols-2">
                {analytics.categoryBreakdown.map((cat) => {
                  const barWidth =
                    cat.spend > 0
                      ? Math.max(
                          2,
                          Math.min(100, (cat.spend / maxCategorySpend) * 100)
                        )
                      : 0;
                  return (
                    <button
                      key={cat.category}
                      type="button"
                      onClick={() => handleDrillCategoryToTable(cat.category)}
                      className="group rounded-lg border px-3 py-2 text-left transition-colors"
                      style={{
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 truncate">
                          <span
                            className="font-medium group-hover:underline"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {cat.label}
                          </span>
                          <span
                            className="tabular-nums text-[11px]"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {cat.txCount} 笔
                          </span>
                        </div>
                        <div className="shrink-0 tabular-nums">
                          <span
                            className="font-mono-num font-semibold"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {money(cat.spend)}
                          </span>
                          <span
                            className="ml-2 inline-block w-11 text-right font-mono-num text-[11px]"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {formatPercent(cat.sharePct)}
                          </span>
                        </div>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: "var(--bg-subtle)" }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${barWidth}%`,
                            backgroundColor: chartPalette.spend,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {analytics.categoryBreakdown.length === 0 && (
                <div
                  className="py-10 text-center text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  当前切片暂无消费记录
                </div>
              )}
            </div>

            {/* Trips & Special Events Card (shown when viewing all or outliers) */}
            {analytics.tripEvents.length > 0 &&
              baselineMode !== "exclude_outlier" && (
                <div className="stoa-card p-4 sm:p-5 lg:col-span-4">
                  <h3
                    className="text-sm font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    旅行与专项事件
                  </h3>
                  <p
                    className="mt-0.5 text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    独立归集偶发旅行事件，点击可钻取流水
                  </p>

                  <div className="mt-3.5 space-y-2">
                    {analytics.tripEvents.map((t) => (
                      <button
                        key={t.tripOrEvent}
                        type="button"
                        onClick={() => handleDrillTripToTable(t.tripOrEvent)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors hover:opacity-90"
                        style={{
                          borderColor: "var(--border-subtle)",
                          backgroundColor: "var(--bg-elevated)",
                        }}
                      >
                        <div className="min-w-0">
                          <div
                            className="truncate font-mono-num font-medium"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {t.tripOrEvent}
                          </div>
                          <div
                            className="text-[11px] tabular-nums"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {t.txCount} 笔记录
                          </div>
                        </div>
                        <div
                          className="shrink-0 font-mono-num font-semibold"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {money(t.netSpend)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
          </div>
        </div>
      )}

      {/* ====================================================================
          SUB-TAB 2: 流水明细 (Progressive Filter + Paginated Table + Row Drawer)
         ==================================================================== */}
      {subTab === "transactions" && (
        <div className="stoa-card overflow-hidden">
          {/* Primary Filter Bar: Search + Month + Category + More Filters */}
          <div
            className="space-y-3 border-b p-3.5 sm:p-4"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              {/* Search */}
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5"
                  style={{ color: "var(--text-muted)" }}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索商户、事件或备注..."
                  className="w-full rounded-lg border py-2 pl-8 pr-3 text-base lg:py-1.5 lg:text-xs"
                />
              </div>

              {/* Month */}
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="rounded-lg border px-2.5 py-2 text-base lg:py-1.5 lg:text-xs"
              >
                <option value="all">全部月份</option>
                {analytics.availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              {/* Category (clean Chinese labels only) */}
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border px-2.5 py-2 text-base lg:py-1.5 lg:text-xs"
              >
                <option value="all">全部分类</option>
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>

              {/* Single Unified Spend Tier Filter */}
              <select
                value={tierFilter}
                onChange={(e) =>
                  setTierFilter(e.target.value as LedgerTierFilter)
                }
                aria-label="支出层级"
                className="rounded-lg border px-2.5 py-2 text-base lg:py-1.5 lg:text-xs"
              >
                <option value="all">全部层级</option>
                <option value="fixed">固定支出 (fixed)</option>
                <option value="variable">日常弹性 (variable)</option>
                <option value="baseline">日常基线 (fixed + variable)</option>
                <option value="outlier">偶发大额 (outlier)</option>
              </select>

              {/* More Filters Toggle */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowMoreFilters((v) => !v)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors sm:flex-none sm:py-1.5"
                  style={
                    showMoreFilters || extraFilterCount > 0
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
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>更多筛选</span>
                  {extraFilterCount > 0 && (
                    <span
                      className="rounded-full px-1.5 tabular-nums text-[10px] font-semibold"
                      style={{
                        backgroundColor: "var(--accent-primary)",
                        color: "var(--accent-contrast)",
                      }}
                    >
                      {extraFilterCount}
                    </span>
                  )}
                </button>

                {hasAnyFilter && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium sm:py-1.5"
                    style={{
                      borderColor: "var(--border-default)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--text-secondary)",
                    }}
                    title="重置所有筛选条件"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">重置</span>
                  </button>
                )}
              </div>
            </div>

            {/* Progressive Disclosure: Secondary Filters */}
            {showMoreFilters && (
              <div
                className="grid grid-cols-1 gap-2.5 border-t pt-3 sm:grid-cols-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <select
                  value={accountFilter}
                  onChange={(e) => setAccountFilter(e.target.value)}
                  className="rounded-lg border px-2.5 py-2 text-base lg:py-1.5 lg:text-xs"
                >
                  <option value="all">全部账户</option>
                  {analytics.availableAccounts.map((acct) => (
                    <option key={acct} value={acct}>
                      {formatAccountLabel(acct)}
                    </option>
                  ))}
                </select>

                <select
                  value={tripFilter}
                  onChange={(e) => setTripFilter(e.target.value)}
                  className="rounded-lg border px-2.5 py-2 text-base lg:py-1.5 lg:text-xs"
                >
                  <option value="all">全部旅行 / 专项事件</option>
                  {allTripTags.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>

                <select
                  value={flowScopeFilter}
                  onChange={(e) =>
                    setFlowScopeFilter(
                      e.target.value as
                        | "consumption_income"
                        | "spending_only"
                        | "all_confirmed"
                    )
                  }
                  className="rounded-lg border px-2.5 py-2 text-base lg:py-1.5 lg:text-xs"
                >
                  <option value="consumption_income">
                    消费 + 收入（默认排除还款/划转）
                  </option>
                  <option value="spending_only">仅消费与报销冲减项</option>
                  <option value="all_confirmed">
                    全部已确认流水（含还款与划转）
                  </option>
                </select>
              </div>
            )}

            {/* Filter Summary Line */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
              style={{ color: "var(--text-muted)" }}
            >
              <span>
                共匹配{" "}
                <strong
                  className="font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {totalFilteredRows}
                </strong>{" "}
                条记录（点击任意行查看完整凭证信息）
              </span>
              <span>
                筛选净额{" "}
                <strong
                  className="font-mono-num font-semibold"
                  style={{
                    color:
                      filteredNetSum >= 0
                        ? "var(--positive-text)"
                        : "var(--text-primary)",
                  }}
                >
                  {money(filteredNetSum, { showPlus: true })}
                </strong>
              </span>
            </div>
          </div>

          {/* Mobile List */}
          <div className="divide-y stoa-divider md:hidden">
            {paginatedRows.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedTx(r)}
                className="block w-full px-4 py-3 text-left transition-colors active:opacity-80"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div
                      className="truncate text-[13px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {r.merchant}
                    </div>
                    <div
                      className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span className="font-mono-num">{r.date}</span>
                      <span>·</span>
                      <span>{CATEGORY_LABELS[r.category] ?? r.category}</span>
                      <span>·</span>
                      <span>{formatAccountLabel(r.accountId)}</span>
                    </div>
                  </div>
                  <div
                    className="shrink-0 font-mono-num text-sm font-semibold"
                    style={{
                      color:
                        r.amount > 0
                          ? "var(--positive-text)"
                          : "var(--text-primary)",
                    }}
                  >
                    {money(r.amount, { showPlus: true })}
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Desktop Clean 5-Column Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr
                  className="border-b font-medium"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-subtle)",
                    color: "var(--text-muted)",
                  }}
                >
                  <th className="py-2.5 pl-4 pr-3">日期</th>
                  <th className="px-3 py-2.5">商户 / 描述</th>
                  <th className="px-3 py-2.5">分类</th>
                  <th className="px-3 py-2.5">账户</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">金额</th>
                </tr>
              </thead>
              <tbody className="divide-y stoa-divider">
                {paginatedRows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => setSelectedTx(r)}
                    className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <td
                      className="whitespace-nowrap py-2.5 pl-4 pr-3 font-mono-num"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {r.date}
                    </td>
                    <td className="max-w-sm px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="truncate font-medium"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {r.merchant}
                        </span>
                        {r.spendTier === "outlier" && (
                          <span
                            className="shrink-0 rounded px-1.5 py-0.2 text-[10px]"
                            style={{
                              backgroundColor: "var(--bg-subtle)",
                              color: "var(--text-muted)",
                            }}
                          >
                            偶发
                          </span>
                        )}
                      </div>
                      {(r.tripOrEvent || r.notes) && (
                        <div
                          className="mt-0.5 truncate text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {[r.tripOrEvent, r.notes].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className="rounded-md border px-2 py-0.5 text-[11px]"
                        style={{
                          borderColor: "var(--border-default)",
                          backgroundColor: "var(--bg-elevated)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {CATEGORY_LABELS[r.category] ?? r.category}
                      </span>
                    </td>
                    <td
                      className="whitespace-nowrap px-3 py-2.5"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {formatAccountLabel(r.accountId)}
                    </td>
                    <td
                      className="whitespace-nowrap py-2.5 pl-3 pr-4 text-right font-mono-num font-semibold"
                      style={{
                        color:
                          r.amount > 0
                            ? "var(--positive-text)"
                            : "var(--text-primary)",
                      }}
                    >
                      {money(r.amount, { showPlus: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalFilteredRows === 0 && (
            <div
              className="flex items-center justify-center gap-2 py-12 text-xs"
              style={{ color: "var(--text-muted)" }}
            >
              <AlertCircle className="h-4 w-4" />
              <span>无匹配的流水记录</span>
            </div>
          )}

          {/* Pagination (50 rows / page) */}
          {totalFilteredRows > 0 && (
            <div
              className="flex flex-col gap-2 border-t px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              <span className="tabular-nums">
                显示 {pageStartIndex + 1}–{pageEndIndex} / 共 {totalFilteredRows}{" "}
                条 · 第{" "}
                <strong style={{ color: "var(--text-primary)" }}>
                  {safePage}
                </strong>{" "}
                / {totalPages} 页
              </span>

              <div className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center">
                {[
                  {
                    label: "首页",
                    disabled: safePage <= 1,
                    onClick: () => setCurrentPage(1),
                  },
                  {
                    label: "上一页",
                    disabled: safePage <= 1,
                    onClick: () => setCurrentPage((p) => Math.max(1, p - 1)),
                  },
                  {
                    label: "下一页",
                    disabled: safePage >= totalPages,
                    onClick: () =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1)),
                  },
                  {
                    label: "末页",
                    disabled: safePage >= totalPages,
                    onClick: () => setCurrentPage(totalPages),
                  },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    disabled={btn.disabled}
                    onClick={btn.onClick}
                    className="rounded-md border px-2.5 py-1 font-medium transition-opacity disabled:cursor-not-allowed disabled:opacity-35"
                    style={{
                      borderColor: "var(--border-default)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          DRAWER 1: Single Cashflow Transaction Detail Drawer
         ==================================================================== */}
      <SlideOverDrawer
        open={selectedTx !== null}
        onClose={() => setSelectedTx(null)}
        title="流水详情"
        subtitle={
          selectedTx ? `${formatAccountLabel(selectedTx.accountId)}` : undefined
        }
      >
        {selectedTx && (
          <div className="space-y-4 text-xs">
            <div
              className="rounded-xl border p-4"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
              }}
            >
              <div
                className="text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                商户 / 交易描述
              </div>
              <div
                className="mt-1 break-words text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {selectedTx.merchant}
              </div>
              <div
                className="mt-3 font-mono-num text-2xl font-semibold"
                style={{
                  color:
                    selectedTx.amount > 0
                      ? "var(--positive-text)"
                      : "var(--text-primary)",
                }}
              >
                {money(selectedTx.amount, { showPlus: true })}
              </div>
            </div>

            <div
              className="divide-y rounded-xl border px-4"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
              }}
            >
              {[
                { label: "交易日期", value: selectedTx.date, mono: true },
                {
                  label: "账单结账日",
                  value: `${selectedTx.statementDate} (${selectedTx.statementMonth})`,
                  mono: true,
                },
                {
                  label: "所属账户",
                  value: formatAccountLabel(selectedTx.accountId),
                },
                {
                  label: "消费分类",
                  value:
                    CATEGORY_LABELS[selectedTx.category] ?? selectedTx.category,
                },
                {
                  label: "资金流类型",
                  value:
                    TX_TYPE_LABELS[selectedTx.txType] ?? selectedTx.txType,
                },
                {
                  label: "支出层级",
                  value: selectedTx.spendTier
                    ? SPEND_TIER_LABELS[selectedTx.spendTier]
                    : "非消费项",
                },
                {
                  label: "专项旅行 / 事件",
                  value: selectedTx.tripOrEvent || "—",
                  mono: Boolean(selectedTx.tripOrEvent),
                },
                {
                  label: "备注说明",
                  value: selectedTx.notes || "—",
                },
                {
                  label: "来源账单文件",
                  value: selectedTx.sourceFile,
                  mono: true,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-start justify-between gap-4 py-2.5"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span
                    className="shrink-0"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {item.label}
                  </span>
                  <span
                    className={`break-all text-right font-medium ${
                      item.mono ? "font-mono-num" : ""
                    }`}
                    style={{ color: "var(--text-primary)" }}
                  >
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* ====================================================================
          DRAWER 2: Needs Review Isolated Transfers Drawer
         ==================================================================== */}
      <SlideOverDrawer
        open={needsReviewDrawerOpen}
        onClose={() => setNeedsReviewDrawerOpen(false)}
        title={`待确认转账核对（${analytics.needsReview.count} 笔）`}
        subtitle="以下大额个人转账或跨境汇款已从日常消费图表中严格隔离，避免失真"
        widthClass="max-w-xl"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-2.5">
            <div
              className="rounded-xl border p-3"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
              }}
            >
              <div style={{ color: "var(--text-muted)" }}>累计转出</div>
              <div
                className="mt-1 font-mono-num text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {money(analytics.needsReview.outflowTotal)}
              </div>
            </div>
            <div
              className="rounded-xl border p-3"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
              }}
            >
              <div style={{ color: "var(--text-muted)" }}>累计转入</div>
              <div
                className="mt-1 font-mono-num text-sm font-semibold"
                style={{ color: "var(--positive-text)" }}
              >
                {money(analytics.needsReview.inflowTotal, { showPlus: true })}
              </div>
            </div>
            <div
              className="rounded-xl border p-3"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
              }}
            >
              <div style={{ color: "var(--text-muted)" }}>净变动</div>
              <div
                className="mt-1 font-mono-num text-sm font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {money(analytics.needsReview.netTotal, { showPlus: true })}
              </div>
            </div>
          </div>

          <div
            className="divide-y rounded-xl border"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-default)",
            }}
          >
            {analytics.needsReview.rows.map((nr) => (
              <div
                key={nr.id}
                className="px-4 py-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div
                      className="font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {nr.merchant}
                    </div>
                    <div
                      className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span className="font-mono-num">{nr.date}</span>
                      <span>·</span>
                      <span>{formatAccountLabel(nr.accountId)}</span>
                    </div>
                  </div>
                  <div
                    className="shrink-0 font-mono-num text-sm font-semibold"
                    style={{
                      color:
                        nr.amount > 0
                          ? "var(--positive-text)"
                          : "var(--text-primary)",
                    }}
                  >
                    {money(nr.amount, { showPlus: true })}
                  </div>
                </div>
                {nr.notes && (
                  <div
                    className="mt-1 text-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {nr.notes}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </SlideOverDrawer>
    </div>
  );
}
