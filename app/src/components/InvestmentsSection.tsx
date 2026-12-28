"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AggregatedHolding,
  computePortfolioAnalytics,
} from "@/lib/analytics";
import {
  formatCurrency,
  formatPercent,
  formatTimestampShort,
  priceSourceLabel,
} from "@/lib/format";
import {
  ASSET_CLASS_LABELS,
  formatAccountLabel,
  InsightNote,
  PortfolioScope,
  PositionRow,
  QuoteServiceStatus,
  TRADE_ACTION_LABELS,
  TradeRow,
  VESTING_STATUS_LABELS,
} from "@/lib/types";
import { useWorkbench } from "./WorkbenchContext";
import {
  HelpTip,
  SegmentedTabs,
  SlideOverDrawer,
} from "./ui/WorkbenchPrimitives";

export type InvestmentsSubTab = "holdings" | "trades" | "notes";

export interface InvestmentsExternalIntent {
  nonce: number;
  subTab?: InvestmentsSubTab;
}

interface InvestmentsSectionProps {
  positions: PositionRow[];
  trades: TradeRow[];
  quoteStatus: QuoteServiceStatus;
  insights: InsightNote[];
  isRefreshingQuotes: boolean;
  onRefreshQuotes: () => void;
  externalIntent?: InvestmentsExternalIntent | null;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong
          key={idx}
          className="font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded px-1.5 py-0.5 font-mono-num text-[12px]"
          style={{
            backgroundColor: "var(--bg-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function StrategyMarkdownReader({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div
      className="space-y-2.5 text-[13px] leading-relaxed"
      style={{ color: "var(--text-secondary)" }}
    >
      {lines.map((rawLine, idx) => {
        const trimmedEnd = rawLine.trimEnd();
        if (!trimmedEnd.trim()) {
          return <div key={idx} className="h-1.5" />;
        }
        if (trimmedEnd.startsWith("# ")) {
          return null;
        }
        if (trimmedEnd.startsWith("## ")) {
          return (
            <h3
              key={idx}
              className="border-b pb-1.5 pt-3 text-sm font-semibold tracking-tight first:pt-0"
              style={{
                color: "var(--text-primary)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {renderInlineMarkdown(trimmedEnd.slice(3))}
            </h3>
          );
        }
        if (trimmedEnd.startsWith("### ")) {
          return (
            <h4
              key={idx}
              className="pt-2 text-[13px] font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              {renderInlineMarkdown(trimmedEnd.slice(4))}
            </h4>
          );
        }
        if (/^\s{2,}[-*]\s+/.test(trimmedEnd)) {
          const body = trimmedEnd.replace(/^\s{2,}[-*]\s+/, "");
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-5">
              <span
                className="mt-2 h-1 w-1 shrink-0 rounded-full"
                style={{ backgroundColor: "var(--text-muted)" }}
              />
              <div>{renderInlineMarkdown(body)}</div>
            </div>
          );
        }
        if (/^[-*]\s+/.test(trimmedEnd)) {
          const body = trimmedEnd.replace(/^[-*]\s+/, "");
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: "var(--text-secondary)" }}
              />
              <div>{renderInlineMarkdown(body)}</div>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdown(trimmedEnd)}</p>;
      })}
    </div>
  );
}

export function InvestmentsSection({
  positions,
  trades,
  quoteStatus,
  insights,
  isRefreshingQuotes,
  onRefreshQuotes,
  externalIntent,
}: InvestmentsSectionProps) {
  const { privacyHidden, money, shares, chartPalette } = useWorkbench();

  const [subTab, setSubTab] = useState<InvestmentsSubTab>("holdings");
  const [scope, setScope] = useState<PortfolioScope>("vested");
  const [selectedHolding, setSelectedHolding] =
    useState<AggregatedHolding | null>(null);
  const [selectedNoteIdx, setSelectedNoteIdx] = useState<number>(0);

  // Trades filters
  const [tradeActionFilter, setTradeActionFilter] = useState<string>("all");
  const [tradeTickerFilter, setTradeTickerFilter] = useState<string>("all");
  const [tradeRowLimit, setTradeRowLimit] = useState<number>(40);

  useEffect(() => {
    if (!externalIntent) return;
    if (externalIntent.subTab) {
      setSubTab(externalIntent.subTab);
    }
  }, [externalIntent]);

  const portfolio = useMemo(
    () => computePortfolioAnalytics(positions, trades, scope),
    [positions, trades, scope]
  );

  const topChartHoldings = useMemo(
    () =>
      portfolio.holdings.slice(0, 8).map((h) => ({
        symbol:
          h.vestingStatus === "unvested"
            ? `${h.displaySymbol} (未归属)`
            : h.isCash
            ? `${h.accountIds[0] === "robinhood" ? "Robinhood" : "Schwab"} 现金`
            : h.displaySymbol,
        marketValue: h.marketValue,
        weightPct: h.weightPct,
        isCash: h.isCash,
        vestingStatus: h.vestingStatus,
        assetClass: h.assetClass,
      })),
    [portfolio.holdings]
  );

  const scopedTrades = useMemo(
    () =>
      scope === "robinhood"
        ? trades.filter((t) => t.accountId === "robinhood")
        : trades,
    [trades, scope]
  );

  const tradeTickers = useMemo(
    () =>
      Array.from(
        new Set(scopedTrades.map((t) => t.ticker).filter(Boolean))
      ).sort(),
    [scopedTrades]
  );

  const filteredTrades = useMemo(() => {
    return scopedTrades.filter((t) => {
      if (tradeActionFilter === "recurring_buy") {
        if (!t.isRecurringBuy) return false;
      } else if (
        tradeActionFilter !== "all" &&
        t.action !== tradeActionFilter
      ) {
        return false;
      }
      if (tradeTickerFilter !== "all" && t.ticker !== tradeTickerFilter) {
        return false;
      }
      return true;
    });
  }, [scopedTrades, tradeActionFilter, tradeTickerFilter]);

  const relatedTradesForSelectedHolding = useMemo(() => {
    if (!selectedHolding || selectedHolding.isCash || !selectedHolding.ticker) {
      return [];
    }
    return trades
      .filter((t) => t.ticker === selectedHolding.ticker)
      .slice(0, 12);
  }, [selectedHolding, trades]);

  const activeNote = insights[selectedNoteIdx] ?? insights[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Header: Title, Boundary Notice, Sub-tabs & Scope Switcher */}
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1
              className="text-xl font-semibold tracking-tight sm:text-2xl"
              style={{ color: "var(--text-primary)" }}
            >
              投资组合
            </h1>
            <HelpTip label="投资组合口径与行情说明">
              <div className="space-y-1.5">
                <div
                  className="font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  组合边界与行情隐私
                </div>
                <p>
                  仅包含券商与公司股权账户（不含银行活期安全垫余额，避免与日常资金混算）。
                </p>
                <p style={{ color: "var(--text-muted)" }}>
                  行情更新仅请求 {quoteStatus.requestedTickers.length}{" "}
                  个去重公开股票代码，不上传任何持仓股数与账户信息。
                </p>
              </div>
            </HelpTip>
          </div>
          <p
            className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums"
            style={{ color: "var(--text-muted)" }}
          >
            <span>不含银行活期安全垫余额</span>
            <span>·</span>
            <span>
              行情同步于 {formatTimestampShort(quoteStatus.cacheUpdatedAt)}
            </span>
          </p>
          {quoteStatus.warning && (
            <p
              className="mt-1 text-xs"
              style={{ color: "var(--warning-text)" }}
            >
              {quoteStatus.warning}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            value={subTab}
            onChange={setSubTab}
            options={[
              {
                id: "holdings",
                label: "持仓配置",
                badge: portfolio.holdings.length,
              },
              {
                id: "trades",
                label: "交易与分红",
                badge: portfolio.tradesSummary.totalRows,
              },
              {
                id: "notes",
                label: "策略笔记",
                badge: insights.length > 0 ? insights.length : null,
              },
            ]}
          />

          {subTab !== "notes" && (
            <SegmentedTabs
              value={scope}
              onChange={setScope}
              options={[
                { id: "vested", label: "落袋已归属", shortLabel: "已归属" },
                { id: "all", label: "全口径", shortLabel: "全口径" },
                {
                  id: "robinhood",
                  label: "主动账户",
                  shortLabel: "主动账户",
                },
              ]}
            />
          )}

          <button
            type="button"
            onClick={onRefreshQuotes}
            disabled={isRefreshingQuotes}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-default)",
              color: "var(--text-secondary)",
            }}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                isRefreshingQuotes ? "animate-spin" : ""
              }`}
            />
            <span className="hidden sm:inline">
              {isRefreshingQuotes ? "刷新中..." : "刷新行情"}
            </span>
          </button>
        </div>
      </div>

      {/* ====================================================================
          SUB-TAB 1: 持仓配置 (KPIs + Weight Chart + Slim 5-Col Table + Drawer)
         ==================================================================== */}
      {subTab === "holdings" && (
        <div className="space-y-5">
          {/* 4 Portfolio KPI Cards */}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                {scope === "vested"
                  ? "已归属组合市值"
                  : scope === "all"
                  ? "全口径组合市值"
                  : "主动账户市值"}
              </div>
              <div
                className="mt-1.5 tabular-nums text-xl font-semibold tracking-tight sm:text-2xl"
                style={{ color: "var(--text-primary)" }}
              >
                {money(portfolio.totalMarketValue)}
              </div>
              <div
                className="mt-1 tabular-nums text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                权益持仓 {money(portfolio.equityMarketValue)}
              </div>
            </div>

            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                资产类别配置
              </div>
              <div
                className="mt-1.5 tabular-nums text-xl font-semibold tracking-tight sm:text-2xl"
                style={{ color: "var(--text-primary)" }}
              >
                {formatPercent(
                  portfolio.stockWeightPct + portfolio.etfWeightPct
                )}{" "}
                <span
                  className="text-xs font-normal"
                  style={{ color: "var(--text-muted)" }}
                >
                  权益
                </span>
              </div>
              <div
                className="mt-1 tabular-nums text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                指数 {formatPercent(portfolio.etfWeightPct)} · 个股{" "}
                {formatPercent(portfolio.stockWeightPct)} · 券商现金{" "}
                {formatPercent(portfolio.cashWeightPct)}
              </div>
            </div>

            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                含成本持仓浮盈亏
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                {portfolio.totalUnrealizedPnlPct !== null ? (
                  <span
                    className="tabular-nums text-xl font-semibold tracking-tight sm:text-2xl"
                    style={{
                      color:
                        portfolio.totalUnrealizedPnlPct >= 0
                          ? "var(--positive-text)"
                          : "var(--negative-text)",
                    }}
                  >
                    {formatPercent(portfolio.totalUnrealizedPnlPct, {
                      showPlus: true,
                    })}
                  </span>
                ) : (
                  <span
                    className="text-xl font-semibold"
                    style={{ color: "var(--text-muted)" }}
                  >
                    —
                  </span>
                )}
              </div>
              <div
                className="mt-1 tabular-nums text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                浮盈额{" "}
                {money(portfolio.totalUnrealizedPnl, { showPlus: true })} · 成本{" "}
                {money(portfolio.totalCostBasis)}
              </div>
            </div>

            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                账户分布比例
              </div>
              <div className="mt-2 space-y-1.5">
                {portfolio.accountAllocations.map((acct) => (
                  <div key={acct.accountId} className="text-xs">
                    <div className="flex justify-between gap-2 tabular-nums">
                      <span
                        className="truncate"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {acct.accountLabel}
                      </span>
                      <span
                        className="shrink-0 font-mono-num font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {formatPercent(acct.weightPct)}
                      </span>
                    </div>
                    <div
                      className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: "var(--bg-subtle)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, acct.weightPct)}%`,
                          backgroundColor: chartPalette.etf,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Top Holdings Weight Chart */}
          <div className="stoa-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  className="text-sm font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  主要仓位权重分布
                </h2>
                <p
                  className="mt-0.5 text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  前 {topChartHoldings.length} 大仓位占当前口径组合总市值比例
                </p>
              </div>
            </div>

            <div className="mt-3 h-52 w-full sm:h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topChartHoldings}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={chartPalette.grid}
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    unit="%"
                    tick={{ fontSize: 11, fill: chartPalette.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="symbol"
                    width={98}
                    tick={{
                      fontSize: 11,
                      fill: chartPalette.axis,
                      fontWeight: 500,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--bg-subtle)", opacity: 0.55 }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) {
                        return null;
                      }
                      const item = payload[0]
                        .payload as (typeof topChartHoldings)[number];
                      return (
                        <div
                          className="stoa-card-elevated rounded-lg px-3 py-2 text-xs tabular-nums"
                          style={{ color: "var(--text-primary)" }}
                        >
                          <div className="font-semibold">{item.symbol}</div>
                          <div className="mt-1 flex justify-between gap-5">
                            <span style={{ color: "var(--text-secondary)" }}>
                              组合占比
                            </span>
                            <strong className="font-mono-num">
                              {formatPercent(item.weightPct)}
                            </strong>
                          </div>
                          {!privacyHidden && (
                            <div className="flex justify-between gap-5">
                              <span style={{ color: "var(--text-secondary)" }}>
                                当前市值
                              </span>
                              <span className="font-mono-num">
                                {money(item.marketValue)}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="weightPct" radius={[0, 3, 3, 0]} maxBarSize={18}>
                    {topChartHoldings.map((entry, idx) => (
                      <Cell
                        key={idx}
                        fill={
                          entry.isCash
                            ? chartPalette.cash
                            : entry.vestingStatus === "unvested"
                            ? chartPalette.unvested
                            : entry.assetClass === "etf"
                            ? chartPalette.etf
                            : chartPalette.stock
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Slimmed 5-Column Holdings Table (Click Row -> Slide-over Detail Drawer) */}
          <div className="stoa-card overflow-hidden">
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-xs"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-subtle)",
              }}
            >
              <span
                className="font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                持仓列表
              </span>
              <span style={{ color: "var(--text-muted)" }}>
                点击任意持仓行查看账户归属、股数成本与历史关联交易
              </span>
            </div>

            {/* Mobile Holdings List */}
            <div className="divide-y stoa-divider md:hidden">
              {portfolio.holdings.map((h) => (
                <button
                  key={h.key}
                  type="button"
                  onClick={() => setSelectedHolding(h)}
                  className="block w-full px-4 py-3 text-left transition-colors active:opacity-80"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="font-mono-num text-sm font-semibold"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {h.displaySymbol}
                        </span>
                        <span
                          className="text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {ASSET_CLASS_LABELS[h.assetClass]}
                        </span>
                        {h.vestingStatus === "unvested" && (
                          <span
                            className="rounded px-1.5 py-0.2 text-[10px]"
                            style={{
                              backgroundColor: "var(--bg-subtle)",
                              color: "var(--text-secondary)",
                            }}
                          >
                            未归属
                          </span>
                        )}
                      </div>
                      <div
                        className="mt-0.5 flex items-center gap-2 text-[11px] font-mono-num"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span>
                          现价{" "}
                          {h.isCash ? "$1.00" : formatCurrency(h.unitPrice)}
                        </span>
                        {h.dayChangePct !== null && (
                          <span
                            style={{
                              color:
                                h.dayChangePct >= 0
                                  ? "var(--positive-text)"
                                  : "var(--negative-text)",
                            }}
                          >
                            {formatPercent(h.dayChangePct, { showPlus: true })}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono-num">
                      <div
                        className="text-sm font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {money(h.marketValue)}
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        占比 {formatPercent(h.weightPct)}
                        {h.unrealizedPnlPct !== null && (
                          <span
                            className="ml-1.5"
                            style={{
                              color:
                                h.unrealizedPnlPct >= 0
                                  ? "var(--positive-text)"
                                  : "var(--negative-text)",
                            }}
                          >
                            {formatPercent(h.unrealizedPnlPct, {
                              showPlus: true,
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Strict 5-Column Table: 标的 / 市值 / 占比 / 浮盈亏 / 现价与今日涨跌 */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr
                    className="border-b font-medium"
                    style={{
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-muted)",
                    }}
                  >
                    <th className="py-2.5 pl-4 pr-3">标的</th>
                    <th className="px-3 py-2.5 text-right">市值</th>
                    <th className="px-3 py-2.5 text-right">占比</th>
                    <th className="px-3 py-2.5 text-right">浮盈亏</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">
                      现价与今日涨跌
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y stoa-divider">
                  {portfolio.holdings.map((h) => (
                    <tr
                      key={h.key}
                      onClick={() => setSelectedHolding(h)}
                      className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      {/* Col 1: Symbol */}
                      <td className="py-3 pl-4 pr-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="font-mono-num text-sm font-semibold"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {h.displaySymbol}
                          </span>
                          <span
                            className="text-[11px]"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {ASSET_CLASS_LABELS[h.assetClass]}
                          </span>
                          {h.vestingStatus === "unvested" && (
                            <span
                              className="rounded border px-1.5 py-0.2 text-[10px]"
                              style={{
                                borderColor: "var(--border-default)",
                                backgroundColor: "var(--bg-subtle)",
                                color: "var(--text-secondary)",
                              }}
                            >
                              未归属
                            </span>
                          )}
                        </div>
                        <div
                          className="mt-0.5 text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {h.accountLabels.join(" / ")}
                        </div>
                      </td>

                      {/* Col 2: Market Value */}
                      <td
                        className="whitespace-nowrap px-3 py-3 text-right font-mono-num text-sm font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {money(h.marketValue)}
                      </td>

                      {/* Col 3: Weight % */}
                      <td className="whitespace-nowrap px-3 py-3 text-right">
                        <div
                          className="font-mono-num font-semibold"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {formatPercent(h.weightPct)}
                        </div>
                        <div
                          className="ml-auto mt-1 h-1.5 w-20 overflow-hidden rounded-full"
                          style={{ backgroundColor: "var(--bg-subtle)" }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, h.weightPct)}%`,
                              backgroundColor: h.isCash
                                ? chartPalette.cash
                                : h.assetClass === "etf"
                                ? chartPalette.etf
                                : chartPalette.stock,
                            }}
                          />
                        </div>
                      </td>

                      {/* Col 4: Unrealized PnL (Mask $, Keep %) */}
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono-num">
                        {h.unrealizedPnl !== null ? (
                          <div>
                            <div
                              className="font-semibold"
                              style={{
                                color:
                                  (h.unrealizedPnlPct ?? 0) >= 0
                                    ? "var(--positive-text)"
                                    : "var(--negative-text)",
                              }}
                            >
                              {formatPercent(h.unrealizedPnlPct, {
                                showPlus: true,
                              })}
                            </div>
                            <div
                              className="text-[11px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {money(h.unrealizedPnl, { showPlus: true })}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>—</span>
                        )}
                      </td>

                      {/* Col 5: Public Unit Price & Today's Change % (Both Public -> Visible in Privacy Mode) */}
                      <td className="whitespace-nowrap py-3 pl-3 pr-4 text-right font-mono-num">
                        <div
                          className="font-medium"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {h.isCash ? "$1.00" : formatCurrency(h.unitPrice)}
                        </div>
                        <div className="mt-0.5 text-[11px]">
                          {h.dayChangePct !== null ? (
                            <span
                              style={{
                                color:
                                  h.dayChangePct >= 0
                                    ? "var(--positive-text)"
                                    : "var(--negative-text)",
                              }}
                            >
                              {formatPercent(h.dayChangePct, {
                                showPlus: true,
                              })}
                            </span>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>
                              {priceSourceLabel(h.priceSource)}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          SUB-TAB 2: 交易与分红 (Trades & Dividends)
         ==================================================================== */}
      {subTab === "trades" && (
        <div className="space-y-4">
          {/* 4 Summary Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                累计买入 ({portfolio.tradesSummary.buyCount} 笔)
              </div>
              <div
                className="mt-1.5 font-mono-num text-xl font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {money(portfolio.tradesSummary.buyTotalOutflow)}
              </div>
              <div
                className="mt-1 text-[11px] tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                统计区间 {portfolio.tradesSummary.minDate ?? "—"} 至{" "}
                {portfolio.tradesSummary.maxDate ?? "—"}
              </div>
            </div>

            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                其中自动定投 ({portfolio.tradesSummary.recurringBuyCount} 笔)
              </div>
              <div
                className="mt-1.5 font-mono-num text-xl font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {money(portfolio.tradesSummary.recurringBuyOutflow)}
              </div>
              <div
                className="mt-1 text-[11px] tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                占买入总笔数{" "}
                {portfolio.tradesSummary.buyCount > 0
                  ? formatPercent(
                      (portfolio.tradesSummary.recurringBuyCount /
                        portfolio.tradesSummary.buyCount) *
                        100,
                      { digits: 0 }
                    )
                  : "0%"}
              </div>
            </div>

            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                卖出回笼 ({portfolio.tradesSummary.sellCount} 笔)
              </div>
              <div
                className="mt-1.5 font-mono-num text-xl font-semibold"
                style={{ color: "var(--positive-text)" }}
              >
                {money(portfolio.tradesSummary.sellTotalProceeds)}
              </div>
              <div
                className="mt-1 text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                股份接收 {portfolio.tradesSummary.shareReceiveCount} 笔
              </div>
            </div>

            <div className="stoa-card p-4">
              <div
                className="text-xs font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                税后净分红 ({portfolio.tradesSummary.dividendCount} 笔)
              </div>
              <div
                className="mt-1.5 font-mono-num text-xl font-semibold"
                style={{ color: "var(--positive-text)" }}
              >
                {money(portfolio.tradesSummary.netDividends, {
                  showPlus: true,
                })}
              </div>
              <div
                className="mt-1 text-[11px] tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                税前 {money(portfolio.tradesSummary.grossDividends)} · 预扣税{" "}
                {money(portfolio.tradesSummary.foreignTaxTotal)}
              </div>
            </div>
          </div>

          {/* Filter & Trades List */}
          <div className="stoa-card overflow-hidden">
            <div
              className="flex flex-wrap items-center justify-between gap-2.5 border-b px-4 py-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span
                className="text-xs font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                交易与分红记录（{filteredTrades.length} 条）
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={tradeActionFilter}
                  onChange={(e) => setTradeActionFilter(e.target.value)}
                  className="rounded-lg border px-2.5 py-2 text-base lg:py-1.5 lg:text-xs"
                >
                  <option value="all">全部操作类型</option>
                  <option value="buy">买入（含定投）</option>
                  <option value="recurring_buy">仅自动定投</option>
                  <option value="sell">卖出</option>
                  <option value="dividend">现金分红</option>
                  <option value="foreign_tax">股息预扣税</option>
                  <option value="share_receive">股份接收</option>
                </select>

                <select
                  value={tradeTickerFilter}
                  onChange={(e) => setTradeTickerFilter(e.target.value)}
                  className="rounded-lg border px-2.5 py-2 text-base lg:py-1.5 lg:text-xs"
                >
                  <option value="all">全部标的 ({tradeTickers.length})</option>
                  {tradeTickers.map((tk) => (
                    <option key={tk} value={tk}>
                      {tk}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Mobile Cards */}
            <div className="divide-y stoa-divider md:hidden">
              {filteredTrades.slice(0, tradeRowLimit).map((t) => (
                <div key={t.id} className="px-4 py-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-mono-num text-sm font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t.ticker || "现金"}
                      </span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px]"
                        style={{
                          backgroundColor: "var(--bg-subtle)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {t.isRecurringBuy
                          ? "自动定投"
                          : TRADE_ACTION_LABELS[t.action] ?? t.action}
                      </span>
                    </div>
                    <span
                      className="font-mono-num text-sm font-semibold"
                      style={{
                        color:
                          t.totalAmount !== null && t.totalAmount > 0
                            ? "var(--positive-text)"
                            : "var(--text-primary)",
                      }}
                    >
                      {money(t.totalAmount, { showPlus: true })}
                    </span>
                  </div>
                  <div
                    className="mt-1 flex items-center justify-between text-[11px] font-mono-num"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <span>
                      {t.date} · {formatAccountLabel(t.accountId)}
                    </span>
                    {t.quantity !== null && (
                      <span>
                        {shares(t.quantity)} 股
                        {t.price !== null ? ` @ ${formatCurrency(t.price)}` : ""}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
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
                    <th className="px-3 py-2.5">标的</th>
                    <th className="px-3 py-2.5">类型</th>
                    <th className="px-3 py-2.5">账户</th>
                    <th className="px-3 py-2.5 text-right">股数</th>
                    <th className="px-3 py-2.5 text-right">成交单价</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">净现金变动</th>
                  </tr>
                </thead>
                <tbody className="divide-y stoa-divider">
                  {filteredTrades.slice(0, tradeRowLimit).map((t) => (
                    <tr
                      key={t.id}
                      className="transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      <td
                        className="whitespace-nowrap py-2.5 pl-4 pr-3 font-mono-num"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {t.date}
                      </td>
                      <td
                        className="whitespace-nowrap px-3 py-2.5 font-mono-num font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t.ticker || "—"}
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
                          {t.isRecurringBuy
                            ? "自动定投"
                            : TRADE_ACTION_LABELS[t.action] ?? t.action}
                        </span>
                      </td>
                      <td
                        className="whitespace-nowrap px-3 py-2.5"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {formatAccountLabel(t.accountId)}
                      </td>
                      <td
                        className="whitespace-nowrap px-3 py-2.5 text-right font-mono-num"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {shares(t.quantity)}
                      </td>
                      <td
                        className="whitespace-nowrap px-3 py-2.5 text-right font-mono-num"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {formatCurrency(t.price)}
                      </td>
                      <td
                        className="whitespace-nowrap py-2.5 pl-3 pr-4 text-right font-mono-num font-semibold"
                        style={{
                          color:
                            t.totalAmount !== null && t.totalAmount > 0
                              ? "var(--positive-text)"
                              : "var(--text-primary)",
                        }}
                      >
                        {money(t.totalAmount, { showPlus: true })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filteredTrades.length > 40 && (
              <div
                className="flex items-center justify-between border-t px-4 py-2.5 text-xs"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                <span className="tabular-nums">
                  当前显示前 {Math.min(tradeRowLimit, filteredTrades.length)} /{" "}
                  {filteredTrades.length} 条
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setTradeRowLimit(
                      tradeRowLimit < filteredTrades.length
                        ? filteredTrades.length
                        : 40
                    )
                  }
                  className="rounded-md border px-2.5 py-1 font-medium"
                  style={{
                    borderColor: "var(--border-default)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-primary)",
                  }}
                >
                  {tradeRowLimit < filteredTrades.length
                    ? `展开全部 (${filteredTrades.length} 条)`
                    : "收起至前 40 条"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          SUB-TAB 3: 策略笔记 (Dedicated Two-Column Strategy Reader)
         ==================================================================== */}
      {subTab === "notes" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Column: Notes Index */}
          <div className="stoa-card p-3 lg:col-span-4">
            <div
              className="mb-2 flex items-center gap-1.5 px-1.5 text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>策略与阶段复盘归档</span>
            </div>

            {insights.length === 0 ? (
              <div
                className="py-10 text-center text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                暂无策略复盘笔记
              </div>
            ) : (
              <div className="space-y-1.5">
                {insights.map((note, idx) => {
                  const active = idx === selectedNoteIdx;
                  return (
                    <button
                      key={note.fileName}
                      type="button"
                      onClick={() => setSelectedNoteIdx(idx)}
                      className="block w-full rounded-lg border px-3 py-2.5 text-left transition-colors"
                      style={
                        active
                          ? {
                              backgroundColor: "var(--bg-elevated)",
                              borderColor: "var(--border-strong)",
                            }
                          : {
                              backgroundColor: "transparent",
                              borderColor: "transparent",
                            }
                      }
                    >
                      <div
                        className="font-mono-num text-[11px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {note.date || "未标日期"}
                      </div>
                      <div
                        className="mt-0.5 text-xs font-semibold leading-snug"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {note.title}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Main Markdown Reading Surface */}
          <div className="stoa-card p-5 sm:p-7 lg:col-span-8">
            {activeNote ? (
              <div>
                <div
                  className="mb-4 border-b pb-3.5"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {activeNote.date && (
                    <div
                      className="font-mono-num text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      记录日期 · {activeNote.date}
                    </div>
                  )}
                  <h2
                    className="mt-1 text-lg font-semibold tracking-tight sm:text-xl"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {activeNote.title}
                  </h2>
                </div>
                <StrategyMarkdownReader content={activeNote.content} />
              </div>
            ) : (
              <div
                className="py-16 text-center text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                选择左侧笔记以阅读投资纪律与资产配置复盘
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          DRAWER: Holding Detail Drawer (Account, Vesting, Shares, Cost, Source, Trades)
         ==================================================================== */}
      <SlideOverDrawer
        open={selectedHolding !== null}
        onClose={() => setSelectedHolding(null)}
        title={
          selectedHolding
            ? `${selectedHolding.displaySymbol} · ${
                ASSET_CLASS_LABELS[selectedHolding.assetClass]
              }`
            : "持仓详情"
        }
        subtitle={
          selectedHolding
            ? `${selectedHolding.accountLabels.join(" / ")} · ${
                VESTING_STATUS_LABELS[selectedHolding.vestingStatus]
              }`
            : undefined
        }
        widthClass="max-w-lg"
      >
        {selectedHolding && (
          <div className="space-y-5 text-xs">
            {/* Top Valuation Summary */}
            <div
              className="rounded-xl border p-4"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
              }}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span style={{ color: "var(--text-muted)" }}>当前市值</span>
                <span
                  className="font-mono-num font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  组合权重 {formatPercent(selectedHolding.weightPct)}
                </span>
              </div>
              <div
                className="mt-1 font-mono-num text-2xl font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {money(selectedHolding.marketValue)}
              </div>

              {selectedHolding.unrealizedPnl !== null && (
                <div className="mt-2 flex items-center gap-2 font-mono-num">
                  <span style={{ color: "var(--text-secondary)" }}>
                    浮动盈亏
                  </span>
                  <span
                    className="font-semibold"
                    style={{
                      color:
                        (selectedHolding.unrealizedPnlPct ?? 0) >= 0
                          ? "var(--positive-text)"
                          : "var(--negative-text)",
                    }}
                  >
                    {money(selectedHolding.unrealizedPnl, { showPlus: true })} (
                    {formatPercent(selectedHolding.unrealizedPnlPct, {
                      showPlus: true,
                    })}
                    )
                  </span>
                </div>
              )}
            </div>

            {/* Key Attributes */}
            <div
              className="divide-y rounded-xl border px-4"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
              }}
            >
              {[
                {
                  label: "所属账户",
                  value: selectedHolding.accountLabels.join(" / "),
                },
                {
                  label: "归属状态",
                  value: VESTING_STATUS_LABELS[selectedHolding.vestingStatus],
                },
                {
                  label: "持有数量",
                  value: selectedHolding.isCash
                    ? "—"
                    : `${shares(selectedHolding.quantity)} 股`,
                  mono: true,
                },
                {
                  label: "持仓均价 / 总成本",
                  value:
                    selectedHolding.avgCost !== null
                      ? `${money(selectedHolding.avgCost)} / ${money(
                          selectedHolding.costBasisTotal
                        )}`
                      : "无成本列（股权激励快照）",
                  mono: true,
                },
                {
                  label: "公开现价 / 今日涨跌",
                  value: selectedHolding.isCash
                    ? "$1.00"
                    : `${formatCurrency(selectedHolding.unitPrice)}${
                        selectedHolding.dayChangePct !== null
                          ? ` (${formatPercent(selectedHolding.dayChangePct, {
                              showPlus: true,
                            })})`
                          : ""
                      }`,
                  mono: true,
                },
                {
                  label: "行情估值来源",
                  value: `${priceSourceLabel(
                    selectedHolding.priceSource
                  )} · ${formatTimestampShort(selectedHolding.quoteUpdatedAt)}`,
                },
                {
                  label: "持仓快照日期",
                  value: selectedHolding.asOfDate,
                  mono: true,
                },
                {
                  label: "备注说明",
                  value: selectedHolding.notesSummary || "—",
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-start justify-between gap-4 py-2.5"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span
                    className="shrink-0"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {row.label}
                  </span>
                  <span
                    className={`text-right font-medium ${
                      row.mono ? "font-mono-num" : ""
                    }`}
                    style={{ color: "var(--text-primary)" }}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            {/* Sub-lots breakdown if merged from multiple snapshot rows */}
            {selectedHolding.lots.length > 1 && (
              <div>
                <div
                  className="mb-2 font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  底层持仓批次拆分（{selectedHolding.lots.length} 项）
                </div>
                <div
                  className="divide-y rounded-xl border"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-default)",
                  }}
                >
                  {selectedHolding.lots.map((lot) => (
                    <div
                      key={lot.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <div>
                        <div
                          className="font-medium"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {lot.notes || formatAccountLabel(lot.accountId)}
                        </div>
                        <div
                          className="text-[11px] font-mono-num"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {formatAccountLabel(lot.accountId)} · 快照{" "}
                          {lot.asOfDate}
                        </div>
                      </div>
                      <div className="text-right font-mono-num">
                        <div
                          className="font-semibold"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {money(lot.computedMarketValue)}
                        </div>
                        {lot.quantity !== null && (
                          <div
                            className="text-[11px]"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {shares(lot.quantity)} 股
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Associated Trade History */}
            {!selectedHolding.isCash && (
              <div>
                <div
                  className="mb-2 font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  关联历史交易与分红（最近 {relatedTradesForSelectedHolding.length}{" "}
                  笔）
                </div>
                {relatedTradesForSelectedHolding.length === 0 ? (
                  <div
                    className="rounded-xl border p-4 text-center"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-muted)",
                    }}
                  >
                    当前已加载交易流水中暂无该标的记录
                  </div>
                ) : (
                  <div
                    className="divide-y rounded-xl border"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-default)",
                    }}
                  >
                    {relatedTradesForSelectedHolding.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className="font-medium"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {t.isRecurringBuy
                                ? "自动定投"
                                : TRADE_ACTION_LABELS[t.action] ?? t.action}
                            </span>
                            <span
                              className="font-mono-num text-[11px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {t.date}
                            </span>
                          </div>
                          {t.quantity !== null && (
                            <div
                              className="mt-0.5 font-mono-num text-[11px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {shares(t.quantity)} 股
                              {t.price !== null
                                ? ` @ ${formatCurrency(t.price)}`
                                : ""}
                            </div>
                          )}
                        </div>
                        <div
                          className="font-mono-num font-semibold"
                          style={{
                            color:
                              t.totalAmount !== null && t.totalAmount > 0
                                ? "var(--positive-text)"
                                : "var(--text-primary)",
                          }}
                        >
                          {money(t.totalAmount, { showPlus: true })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}
