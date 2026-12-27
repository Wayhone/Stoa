"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from "lucide-react";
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
import { computePortfolioAnalytics } from "@/lib/analytics";
import {
  formatCurrency,
  formatPercent,
  formatQuantity,
  formatTimestampShort,
  priceSourceLabel,
} from "@/lib/format";
import {
  formatAccountLabel,
  InsightNote,
  PortfolioScope,
  PositionRow,
  QuoteServiceStatus,
  TRADE_ACTION_LABELS,
  TradeRow,
} from "@/lib/types";

interface InvestmentsSectionProps {
  positions: PositionRow[];
  trades: TradeRow[];
  quoteStatus: QuoteServiceStatus;
  insights: InsightNote[];
  isRefreshingQuotes: boolean;
  onRefreshQuotes: () => void;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  // Tokenize **bold** and `code` safely into React elements
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono-num text-[11px] text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SimpleMarkdownView({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-slate-700">
      {lines.map((rawLine, idx) => {
        const trimmedEnd = rawLine.trimEnd();
        if (!trimmedEnd.trim()) {
          return <div key={idx} className="h-1" />;
        }
        if (trimmedEnd.startsWith("# ")) {
          // Skip top H1 since card header already shows title
          return null;
        }
        if (trimmedEnd.startsWith("## ")) {
          return (
            <h4
              key={idx}
              className="pt-2 text-xs font-semibold tracking-tight text-slate-900 first:pt-0"
            >
              {renderInlineMarkdown(trimmedEnd.slice(3))}
            </h4>
          );
        }
        if (trimmedEnd.startsWith("### ")) {
          return (
            <h5 key={idx} className="pt-1 text-xs font-medium text-slate-800">
              {renderInlineMarkdown(trimmedEnd.slice(4))}
            </h5>
          );
        }
        if (/^\s{2,}[-*]\s+/.test(trimmedEnd)) {
          const body = trimmedEnd.replace(/^\s{2,}[-*]\s+/, "");
          return (
            <div key={idx} className="flex items-start gap-2 pl-5 text-slate-600">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" />
              <div>{renderInlineMarkdown(body)}</div>
            </div>
          );
        }
        if (/^[-*]\s+/.test(trimmedEnd)) {
          const body = trimmedEnd.replace(/^[-*]\s+/, "");
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-500" />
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
}: InvestmentsSectionProps) {
  // Default scope: vested (落袋已归属)
  const [scope, setScope] = useState<PortfolioScope>("vested");
  const [notesExpanded, setNotesExpanded] = useState<boolean>(true);
  const [selectedNoteIdx, setSelectedNoteIdx] = useState<number>(0);

  // Trades filter state
  const [tradeActionFilter, setTradeActionFilter] = useState<string>("all");
  const [tradeTickerFilter, setTradeTickerFilter] = useState<string>("all");
  const [tradeRowLimit, setTradeRowLimit] = useState<number>(30);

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
            ? `${h.accountIds[0] === "robinhood" ? "RH" : "Schwab"} Cash`
            : h.displaySymbol,
        marketValue: h.marketValue,
        weightPct: h.weightPct,
        isCash: h.isCash,
        vestingStatus: h.vestingStatus,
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

  const activeNote = insights[selectedNoteIdx] ?? insights[0] ?? null;

  return (
    <section className="space-y-4">
      {/* Header: 3-Scope Switcher & Quote Refresh */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            03 · Portfolio & Equity Valuation
          </span>
          <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">
            投资全景看板
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>
              行情来源:{" "}
              <strong className="font-medium text-slate-700">
                {quoteStatus.mode === "live"
                  ? "Yahoo Finance 最新收盘价"
                  : quoteStatus.mode === "cache"
                  ? "本地缓存 (.quote_cache.json)"
                  : quoteStatus.mode === "mixed"
                  ? "混合 (实时/缓存/快照)"
                  : "离线回退 (CSV快照/成本)"}
              </strong>
            </span>
            <span>·</span>
            <span className="tabular-nums">
              更新于 {formatTimestampShort(quoteStatus.cacheUpdatedAt)}
            </span>
            <span>·</span>
            <span className="text-slate-400">
              隐私保护：仅请求 {quoteStatus.requestedTickers.length} 个去重公开 Ticker
            </span>
          </div>
          {quoteStatus.warning && (
            <p className="mt-1 text-xs text-amber-700">{quoteStatus.warning}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* 3-Scope Switcher */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setScope("vested")}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                scope === "vested"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              落袋已归属 (默认)
            </button>
            <button
              type="button"
              onClick={() => setScope("all")}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                scope === "all"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              全口径资产 (含未归属)
            </button>
            <button
              type="button"
              onClick={() => setScope("robinhood")}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                scope === "robinhood"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              个人主动账户 (Robinhood)
            </button>
          </div>

          <button
            type="button"
            onClick={onRefreshQuotes}
            disabled={isRefreshingQuotes}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshingQuotes ? "animate-spin" : ""}`}
            />
            <span>{isRefreshingQuotes ? "刷新中..." : "刷新行情"}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-200/90 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            {scope === "vested"
              ? "落袋已归属总市值 (Vested)"
              : scope === "all"
              ? "全口径总资产 (Vested + Unvested)"
              : "个人主动账户总市值 (Robinhood)"}
          </div>
          <div className="mt-1.5 tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
            {formatCurrency(portfolio.totalMarketValue)}
          </div>
          <div className="mt-1 tabular-nums text-xs text-slate-500">
            权益 {formatCurrency(portfolio.equityMarketValue)} · 匹配{" "}
            {portfolio.rawRowCount} 条持仓快照行
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/90 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            账户现金与资产结构
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
              {formatCurrency(portfolio.cashMarketValue)}
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 tabular-nums text-xs font-semibold text-slate-700">
              现金 {formatPercent(portfolio.cashWeightPct)}
            </span>
          </div>
          <div className="mt-1 tabular-nums text-xs text-slate-500">
            个股 {formatPercent(portfolio.stockWeightPct)} · ETF{" "}
            {formatPercent(portfolio.etfWeightPct)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/90 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">账户分布占比</div>
          <div className="mt-2 space-y-1.5">
            {portfolio.accountAllocations.map((acct) => (
              <div key={acct.accountId} className="text-xs">
                <div className="flex justify-between tabular-nums">
                  <span className="font-medium text-slate-700">
                    {acct.accountLabel}
                  </span>
                  <span className="text-slate-900">
                    {formatCurrency(acct.marketValue)}{" "}
                    <span className="text-slate-400">
                      ({formatPercent(acct.weightPct)})
                    </span>
                  </span>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-slate-700"
                    style={{ width: `${Math.min(100, acct.weightPct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/90 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            含成本基准持仓浮盈亏
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`tabular-nums text-2xl font-semibold tracking-tight ${
                portfolio.totalUnrealizedPnl === null
                  ? "text-slate-400"
                  : portfolio.totalUnrealizedPnl >= 0
                  ? "text-emerald-700"
                  : "text-rose-700"
              }`}
            >
              {formatCurrency(portfolio.totalUnrealizedPnl, { showPlus: true })}
            </span>
            {portfolio.totalUnrealizedPnlPct !== null && (
              <span
                className={`rounded px-1.5 py-0.5 tabular-nums text-xs font-semibold ${
                  portfolio.totalUnrealizedPnlPct >= 0
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-rose-50 text-rose-800"
                }`}
              >
                {formatPercent(portfolio.totalUnrealizedPnlPct, {
                  showPlus: true,
                })}
              </span>
            )}
          </div>
          <div className="mt-1 tabular-nums text-xs text-slate-500">
            成本基准 {formatCurrency(portfolio.totalCostBasis)}
            {portfolio.untrackedCostMarketValue > 0 && " (股权激励无成本列不混算)"}
          </div>
        </div>
      </div>

      {/* Middle Row: Top Weights Chart + Read-Only Strategy Notes Card */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Top Holdings Weight Chart */}
        <div className="rounded-lg border border-slate-200/90 bg-white p-4 xl:col-span-5">
          <div className="mb-2">
            <h3 className="text-sm font-semibold text-slate-900">
              主要仓位权重分布 (Top 8)
            </h3>
            <p className="text-xs text-slate-500">
              当前口径下各标的与现金占组合总市值比例
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topChartHoldings}
                layout="vertical"
                margin={{ top: 6, right: 20, left: 16, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#e5e7eb"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  unit="%"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="symbol"
                  width={92}
                  tick={{ fontSize: 11, fill: "#334155", fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0]
                      .payload as (typeof topChartHoldings)[number];
                    return (
                      <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-md tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {item.symbol}
                        </div>
                        <div className="mt-1 text-slate-600">
                          市值: <strong>{formatCurrency(item.marketValue)}</strong>
                        </div>
                        <div className="text-slate-600">
                          占比: <strong>{formatPercent(item.weightPct)}</strong>
                        </div>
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
                          ? "#0f766e"
                          : entry.vestingStatus === "unvested"
                          ? "#94a3b8"
                          : "#334155"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Strategy Notes Read-Only Card (notes/insights/) */}
        <div className="rounded-lg border border-slate-200/90 bg-white xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 text-slate-600" />
              <span className="text-xs font-semibold text-slate-800">
                投资策略与复盘纪律卡片 (只读 · notes/insights/)
              </span>
              {activeNote?.date && (
                <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono-num text-[10px] text-slate-500">
                  {activeNote.date}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {insights.length > 1 && (
                <select
                  value={selectedNoteIdx}
                  onChange={(e) => setSelectedNoteIdx(Number(e.target.value))}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-700"
                >
                  {insights.map((n, i) => (
                    <option key={n.fileName} value={i}>
                      {n.fileName}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => setNotesExpanded((v) => !v)}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <span>{notesExpanded ? "折叠笔记" : "展开笔记"}</span>
                {notesExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {activeNote ? (
            notesExpanded ? (
              <div className="max-h-64 overflow-y-auto px-4 py-3">
                <div className="mb-2 flex items-baseline justify-between border-b border-slate-100 pb-1.5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {activeNote.title}
                  </h3>
                  <span className="font-mono-num text-[11px] text-slate-400">
                    {activeNote.fileName}
                  </span>
                </div>
                <SimpleMarkdownView content={activeNote.content} />
              </div>
            ) : (
              <div className="px-4 py-3 text-xs text-slate-500">
                已折叠《{activeNote.title}》（
                <code className="font-mono-num text-[11px]">
                  {activeNote.fileName}
                </code>
                ）— 点击右上角展开对照持仓纪律。
              </div>
            )
          ) : (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              notes/insights/ 目录下暂无 Markdown 策略笔记
            </div>
          )}
        </div>
      </div>

      {/* Holdings Detail & Weight Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200/90 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-4 py-2.5">
          <div className="text-xs font-semibold text-slate-800">
            持仓明细与权重表（按 ticker + vesting_status 聚合）
          </div>
          <div className="tabular-nums text-xs text-slate-500">
            共 {portfolio.holdings.length} 项聚合仓位（源自 {portfolio.rawRowCount}{" "}
            行快照）
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/40 font-medium text-slate-500">
                <th className="py-2.5 pl-4 pr-3">标的 (Ticker)</th>
                <th className="px-3 py-2.5">账户 / 归属状态</th>
                <th className="px-3 py-2.5 text-right">持有数量</th>
                <th className="px-3 py-2.5 text-right">均价成本</th>
                <th className="px-3 py-2.5 text-right">现价 / 来源</th>
                <th className="px-3 py-2.5 text-right">当前市值</th>
                <th className="px-3 py-2.5 text-right">浮动盈亏</th>
                <th className="py-2.5 pl-3 pr-4 text-right">组合权重</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {portfolio.holdings.map((h) => (
                <tr key={h.key} className="hover:bg-slate-50/70">
                  <td className="py-2.5 pl-4 pr-3">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-num text-sm font-semibold text-slate-900">
                        {h.displaySymbol}
                      </span>
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.2 text-[10px] uppercase text-slate-500">
                        {h.assetClass}
                      </span>
                    </div>
                    {h.notesSummary && (
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {h.notesSummary}
                      </div>
                    )}
                  </td>

                  <td className="px-3 py-2.5">
                    <div className="text-slate-700">
                      {h.accountLabels.join(" / ")}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.2 text-[10px] font-medium ${
                          h.vestingStatus === "vested"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200/70"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        {h.vestingStatus}
                      </span>
                      <span className="font-mono-num text-[10px] text-slate-400">
                        快照 {h.asOfDate}
                      </span>
                    </div>
                  </td>

                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono-num text-slate-800">
                    {formatQuantity(h.quantity)}
                  </td>

                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono-num text-slate-600">
                    {formatCurrency(h.avgCost)}
                  </td>

                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <div className="font-mono-num font-medium text-slate-900">
                      {h.isCash ? "1.00" : formatCurrency(h.unitPrice)}
                    </div>
                    <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px]">
                      <span
                        className={`rounded px-1 py-0.1 ${
                          h.priceSource === "live"
                            ? "bg-emerald-50 text-emerald-700"
                            : h.priceSource === "cache"
                            ? "bg-slate-100 text-slate-600"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {priceSourceLabel(h.priceSource)}
                      </span>
                      {h.dayChangePct !== null && (
                        <span
                          className={`font-mono-num ${
                            h.dayChangePct >= 0
                              ? "text-emerald-700"
                              : "text-rose-700"
                          }`}
                        >
                          {formatPercent(h.dayChangePct, { showPlus: true })}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono-num font-semibold text-slate-900">
                    {formatCurrency(h.marketValue)}
                  </td>

                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono-num">
                    {h.unrealizedPnl !== null ? (
                      <div>
                        <div
                          className={`font-semibold ${
                            h.unrealizedPnl >= 0
                              ? "text-emerald-700"
                              : "text-rose-700"
                          }`}
                        >
                          {formatCurrency(h.unrealizedPnl, { showPlus: true })}
                        </div>
                        <div
                          className={`text-[10px] ${
                            (h.unrealizedPnlPct ?? 0) >= 0
                              ? "text-emerald-700/80"
                              : "text-rose-700/80"
                          }`}
                        >
                          {formatPercent(h.unrealizedPnlPct, { showPlus: true })}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>

                  <td className="whitespace-nowrap py-2.5 pl-3 pr-4 text-right">
                    <div className="font-mono-num font-semibold text-slate-900">
                      {formatPercent(h.weightPct)}
                    </div>
                    <div className="ml-auto mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-slate-700"
                        style={{ width: `${Math.min(100, h.weightPct)}%` }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Trades & Dividend Activity Summary + Table */}
      <div className="rounded-lg border border-slate-200/90 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-4 py-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-800">
              券商交易与分红活动记录（已按规范行指纹去重 · 共{" "}
              <span className="tabular-nums">
                {portfolio.tradesSummary.totalRows}
              </span>{" "}
              条）
            </h3>
            <p className="mt-0.5 tabular-nums text-[11px] text-slate-500">
              区间 {portfolio.tradesSummary.minDate ?? "—"} →{" "}
              {portfolio.tradesSummary.maxDate ?? "—"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={tradeActionFilter}
              onChange={(e) => setTradeActionFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
            >
              <option value="all">全部活动类型</option>
              <option value="buy">买入 (含定投)</option>
              <option value="recurring_buy">仅自动定投 (Recurring Buy)</option>
              <option value="sell">卖出 (Sell)</option>
              <option value="dividend">现金分红 (Dividend)</option>
              <option value="foreign_tax">海外股息预扣税 (Foreign Tax)</option>
              <option value="share_receive">股份接收 (Share Receive)</option>
            </select>

            <select
              value={tradeTickerFilter}
              onChange={(e) => setTradeTickerFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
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

        {/* Summary Strip */}
        <div className="grid grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50/30 px-4 py-3 text-xs sm:grid-cols-5">
          <div>
            <div className="text-slate-500">买入总额 ({portfolio.tradesSummary.buyCount} 笔)</div>
            <div className="mt-0.5 tabular-nums font-semibold text-slate-900">
              {formatCurrency(portfolio.tradesSummary.buyTotalOutflow)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">
              其中自动定投 ({portfolio.tradesSummary.recurringBuyCount} 笔)
            </div>
            <div className="mt-0.5 tabular-nums font-semibold text-slate-800">
              {formatCurrency(portfolio.tradesSummary.recurringBuyOutflow)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">
              卖出回笼 ({portfolio.tradesSummary.sellCount} 笔)
            </div>
            <div className="mt-0.5 tabular-nums font-semibold text-emerald-700">
              {formatCurrency(portfolio.tradesSummary.sellTotalProceeds)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">
              税前现金分红 ({portfolio.tradesSummary.dividendCount} 笔)
            </div>
            <div className="mt-0.5 tabular-nums font-semibold text-emerald-700">
              {formatCurrency(portfolio.tradesSummary.grossDividends, {
                showPlus: true,
              })}
            </div>
          </div>
          <div>
            <div className="text-slate-500">
              预扣税 ({portfolio.tradesSummary.foreignTaxCount} 笔) / 净分红
            </div>
            <div className="mt-0.5 tabular-nums font-semibold text-slate-900">
              <span className="text-slate-500">
                {formatCurrency(portfolio.tradesSummary.foreignTaxTotal)}
              </span>{" "}
              /{" "}
              <span className="text-emerald-700">
                {formatCurrency(portfolio.tradesSummary.netDividends, {
                  showPlus: true,
                })}
              </span>
            </div>
          </div>
        </div>

        {/* Trades Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/40 font-medium text-slate-500">
                <th className="py-2 pl-4 pr-3">日期</th>
                <th className="px-3 py-2">账户</th>
                <th className="px-3 py-2">标的</th>
                <th className="px-3 py-2">操作类型</th>
                <th className="px-3 py-2 text-right">股数</th>
                <th className="px-3 py-2 text-right">成交单价</th>
                <th className="px-3 py-2 text-right">净现金变动</th>
                <th className="py-2 pl-3 pr-4">备注</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTrades.slice(0, tradeRowLimit).map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap py-2 pl-4 pr-3 font-mono-num text-slate-600">
                    {t.date}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                    {formatAccountLabel(t.accountId)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono-num font-semibold text-slate-900">
                    {t.ticker || "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span
                      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        t.action === "buy"
                          ? "bg-slate-100 text-slate-800"
                          : t.action === "sell"
                          ? "bg-emerald-50 text-emerald-800"
                          : t.action === "dividend"
                          ? "bg-emerald-50/70 text-emerald-700"
                          : t.action === "foreign_tax"
                          ? "bg-rose-50 text-rose-700"
                          : "bg-slate-50 text-slate-600"
                      }`}
                    >
                      {t.isRecurringBuy
                        ? "定投买入 (DCA)"
                        : TRADE_ACTION_LABELS[t.action] ?? t.action}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-slate-700">
                    {formatQuantity(t.quantity)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono-num text-slate-600">
                    {formatCurrency(t.price)}
                  </td>
                  <td
                    className={`whitespace-nowrap px-3 py-2 text-right font-mono-num font-semibold ${
                      t.totalAmount === null
                        ? "text-slate-400"
                        : t.totalAmount > 0
                        ? "text-emerald-700"
                        : "text-slate-900"
                    }`}
                  >
                    {formatCurrency(t.totalAmount, { showPlus: true })}
                  </td>
                  <td className="max-w-xs truncate py-2 pl-3 pr-4 text-slate-500">
                    {t.notes || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredTrades.length > 30 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
            <span className="tabular-nums">
              显示前 {Math.min(tradeRowLimit, filteredTrades.length)} /{" "}
              {filteredTrades.length} 条记录
            </span>
            {tradeRowLimit < filteredTrades.length ? (
              <button
                type="button"
                onClick={() => setTradeRowLimit(filteredTrades.length)}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
              >
                展开全部 ({filteredTrades.length} 条)
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTradeRowLimit(30)}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
              >
                收起至前 30 条
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
