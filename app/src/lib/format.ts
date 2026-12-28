import { PriceSource } from "./types";

export function formatCurrency(
  value: number | null | undefined,
  options: { showPlus?: boolean; compact?: boolean } = {}
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const isNeg = value < 0;
  const isPos = value > 0;
  const abs = Math.abs(value);

  if (options.compact && abs >= 1000) {
    const sign = isNeg ? "-" : options.showPlus && isPos ? "+" : "";
    if (abs >= 1_000_000) {
      return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    }
    return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  }

  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (isNeg) return `-$${formatted}`;
  if (options.showPlus && isPos) return `+$${formatted}`;
  return `$${formatted}`;
}

export function formatPercent(
  value: number | null | undefined,
  options: { showPlus?: boolean; digits?: number } = {}
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const digits = options.digits ?? 1;
  const sign = value > 0 && options.showPlus ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatQuantity(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  if (Number.isInteger(value)) {
    return value.toLocaleString("en-US");
  }
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

export function formatTimestampShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const PRIVACY_MONEY_MASK = "$••••";
export const PRIVACY_QTY_MASK = "••••";

export function formatMoney(
  value: number | null | undefined,
  privacyHidden: boolean,
  options: { showPlus?: boolean; compact?: boolean } = {}
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  if (privacyHidden) {
    return PRIVACY_MONEY_MASK;
  }
  return formatCurrency(value, options);
}

export function formatShares(
  value: number | null | undefined,
  privacyHidden: boolean
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  if (privacyHidden) {
    return PRIVACY_QTY_MASK;
  }
  return formatQuantity(value);
}

export function formatMonthsCoverage(
  months: number | null | undefined
): string {
  if (months === null || months === undefined || !Number.isFinite(months)) {
    return "—";
  }
  return `${months.toFixed(1)} 个月`;
}

export function priceSourceLabel(source: PriceSource): string {
  switch (source) {
    case "live":
      return "实时收盘";
    case "cache":
      return "本地缓存";
    case "snapshot":
      return "快照估值";
    case "cost_fallback":
      return "成本估值";
    case "cash":
      return "账户现金";
  }
}
