export type CashflowTxType =
  | "expense"
  | "credit"
  | "refund"
  | "reimbursement"
  | "income"
  | "cc_payment"
  | "investment_transfer"
  | "transfer";

export type CashflowSpendingCategory =
  | "housing"
  | "utilities"
  | "dining"
  | "groceries"
  | "transport"
  | "shopping"
  | "electronics"
  | "subscriptions"
  | "fitness_health"
  | "entertainment"
  | "travel"
  | "insurance"
  | "fees"
  | "professional_services"
  | "other_expense";

export type CashflowNonSpendingCategory =
  | "income"
  | "cc_payment"
  | "investment_transfer"
  | "transfer_unclassified";

export type CashflowCategory =
  | CashflowSpendingCategory
  | CashflowNonSpendingCategory;

export type SpendTier = "fixed" | "variable" | "outlier" | "";

export type CashflowStatus = "confirmed" | "needs_review";

export interface CashflowRow {
  id: string;
  sourceFile: string;
  accountId: string;
  statementDate: string;
  statementMonth: string;
  date: string;
  txMonth: string;
  merchant: string;
  amount: number;
  txType: CashflowTxType;
  category: CashflowCategory;
  spendTier: SpendTier;
  tripOrEvent: string;
  status: CashflowStatus;
  notes: string;
}

export interface BankBalanceRow {
  id: string;
  sourceFile: string;
  accountId: string;
  statementDate: string;
  statementMonth: string;
  checkingBalance: number | null;
  savingsBalance: number | null;
  endingBalance: number;
  currency: string;
  notes: string;
}

export type TradeAction =
  | "buy"
  | "sell"
  | "dividend"
  | "foreign_tax"
  | "share_receive"
  | "split"
  | "deposit"
  | "withdrawal"
  | "interest"
  | "fee"
  | "other";

export interface TradeRow {
  id: string;
  sourceFile: string;
  accountId: string;
  date: string;
  ticker: string;
  action: TradeAction;
  quantity: number | null;
  price: number | null;
  totalAmount: number | null;
  currency: string;
  notes: string;
  isRecurringBuy: boolean;
}

export type AssetClass = "etf" | "stock" | "cash";
export type VestingStatus = "vested" | "unvested";
export type PriceSource =
  | "live"
  | "cache"
  | "snapshot"
  | "cost_fallback"
  | "cash";

export interface PositionRow {
  id: string;
  sourceFile: string;
  accountId: string;
  asOfDate: string;
  assetClass: AssetClass;
  ticker: string;
  vestingStatus: VestingStatus;
  quantity: number | null;
  avgCost: number | null;
  snapshotMarketValue: number | null;
  currency: string;
  notes: string;
  // Enriched valuation fields
  unitPrice: number | null;
  previousClose: number | null;
  dayChangePct: number | null;
  computedMarketValue: number;
  costBasisTotal: number | null;
  unrealizedPnl: number | null;
  unrealizedPnlPct: number | null;
  priceSource: PriceSource;
  quoteUpdatedAt: string | null;
}

export type CoverageCellStatus =
  | "OK"
  | "EMPTY_CONFIRMED"
  | "UNCONVERTED"
  | "MISSING"
  | "NOT_YET_ISSUED"
  | "INACTIVE";

export interface AccountStatementSchedule {
  /** 0 = same calendar month as statementMonth; 1 = next calendar month (e.g. Apple Card) */
  issueMonthOffset: 0 | 1;
  /** Earliest typical statement closing/issue day of month (1-31) */
  typicalDayStart: number;
  /** Latest typical statement closing/issue day of month (1-31) */
  typicalDayEnd: number;
  /** Extra buffer days for weekends/holidays before flagging MISSING */
  weekendBufferDays: number;
}

export const ACCOUNT_STATEMENT_SCHEDULES: Record<
  string,
  AccountStatementSchedule
> = {
  chase_checking_savings: {
    issueMonthOffset: 0,
    typicalDayStart: 4,
    typicalDayEnd: 7,
    weekendBufferDays: 2,
  },
  amex_plat: {
    issueMonthOffset: 0,
    typicalDayStart: 7,
    typicalDayEnd: 11,
    weekendBufferDays: 2,
  },
  chase_csp: {
    issueMonthOffset: 0,
    typicalDayStart: 13,
    typicalDayEnd: 13,
    weekendBufferDays: 2,
  },
  chase_cfu: {
    issueMonthOffset: 0,
    typicalDayStart: 19,
    typicalDayEnd: 19,
    weekendBufferDays: 2,
  },
  apple_card: {
    issueMonthOffset: 1,
    typicalDayStart: 1,
    typicalDayEnd: 1,
    weekendBufferDays: 1,
  },
};

export interface CoverageCell {
  month: string;
  status: CoverageCellStatus;
  txCount: number;
  statementDates: string[];
  sourceFiles: string[];
  rawFiles: string[];
  expectedIssueDate?: string;
  latestExpectedIssueDate?: string;
}

export interface CoverageAccountRow {
  accountId: string;
  accountLabel: string;
  firstMonth: string | null;
  latestMonth: string | null;
  totalRows: number;
  cells: Record<string, CoverageCell>;
  okCount: number;
  emptyCount: number;
  unconvertedCount: number;
  missingCount: number;
  notYetIssuedCount: number;
}

export interface TradesFileMeta {
  fileName: string;
  accountId: string;
  dateSpan: string;
  rawRowCount: number;
  loadedRowCount: number;
  minDate: string | null;
  maxDate: string | null;
}

export interface PositionsFileMeta {
  fileName: string;
  accountId: string;
  asOfDate: string;
  rowCount: number;
  isLatestForAccount: boolean;
}

export interface BalancesFileMeta {
  fileName: string;
  accountId: string;
  dateSpan: string;
  rowCount: number;
  latestStatementDate: string | null;
}

export interface LatestBankBalanceMeta {
  accountId: string;
  accountLabel: string;
  statementDate: string;
  checkingBalance: number | null;
  savingsBalance: number | null;
  endingBalance: number;
}

export interface CoverageMatrixData {
  months: string[];
  minMonth: string | null;
  maxMonth: string | null;
  accounts: CoverageAccountRow[];
  totalOk: number;
  totalEmptyConfirmed: number;
  totalUnconverted: number;
  totalMissing: number;
  totalNotYetIssued: number;
  cashflowFilesCount: number;
  cashflowRowsCount: number;
  balancesFiles: BalancesFileMeta[];
  balancesRowsCount: number;
  latestBalanceByAccount: Record<string, LatestBankBalanceMeta>;
  tradesFiles: TradesFileMeta[];
  tradesRowsCount: number;
  positionsFiles: PositionsFileMeta[];
  positionsLatestRowsCount: number;
  latestAsOfByAccount: Record<string, string>;
}

export interface QuoteRecord {
  ticker: string;
  price: number;
  previousClose: number | null;
  changePct: number | null;
  currency: string;
  marketTime: string | null;
  fetchedAt: string;
}

export interface QuoteCacheFile {
  updatedAt: string;
  source: "yahoo_finance";
  quotes: Record<string, QuoteRecord>;
}

export interface QuoteServiceStatus {
  mode: "live" | "cache" | "mixed" | "fallback";
  cacheUpdatedAt: string | null;
  requestedTickers: string[];
  liveTickers: string[];
  cachedTickers: string[];
  fallbackTickers: string[];
  warning: string | null;
}

export interface InsightNote {
  fileName: string;
  date: string;
  topicSlug: string;
  title: string;
  content: string;
}

export interface DashboardPayload {
  generatedAt: string;
  coverage: CoverageMatrixData;
  cashflow: CashflowRow[];
  balances: BankBalanceRow[];
  trades: TradeRow[];
  positions: PositionRow[];
  quoteStatus: QuoteServiceStatus;
  insights: InsightNote[];
}

export const STOA_SNAPSHOT_SCHEMA_VERSION = "stoa.snapshot.v1" as const;

export interface StoaSnapshotFile {
  snapshotSchemaVersion: string;
  generatedAt: string;
  payload: DashboardPayload;
}

export type BaselineMode = "all" | "exclude_outlier" | "only_outlier";
export type LedgerTierFilter =
  | "all"
  | "fixed"
  | "variable"
  | "baseline"
  | "outlier";
export type OffsetMode = "net" | "gross";
export type PortfolioScope = "vested" | "all" | "robinhood";

export const ACCOUNT_LABELS: Record<string, string> = {
  amex_plat: "Amex Platinum",
  apple_card: "Apple Card",
  chase_cfu: "Chase Freedom Unlimited",
  chase_csp: "Chase Sapphire Preferred",
  chase_checking_savings: "Chase Checking & Savings",
  robinhood: "Robinhood Brokerage",
  schwab_equity: "Schwab Equity Awards",
};

export function formatAccountLabel(accountId: string): string {
  return ACCOUNT_LABELS[accountId] ?? accountId;
}

export const CATEGORY_LABELS: Record<CashflowCategory, string> = {
  housing: "房租与居住",
  utilities: "水电与宽带",
  dining: "餐饮、外卖与咖啡",
  groceries: "超市与生鲜",
  transport: "交通、加油与车辆",
  shopping: "日用、服饰与装备",
  electronics: "数码与电子产品",
  subscriptions: "订阅与软件服务",
  fitness_health: "运动健身与医疗",
  entertainment: "演出、娱乐与兴趣",
  travel: "旅行机酒与服务",
  insurance: "保险",
  fees: "年费与银行费用",
  professional_services: "专业服务",
  other_expense: "其他已确认消费",
  income: "工资与收入",
  cc_payment: "信用卡还款",
  investment_transfer: "投资资金划转",
  transfer_unclassified: "待确认/其他转账",
};

export const TX_TYPE_LABELS: Record<CashflowTxType, string> = {
  expense: "消费支出",
  credit: "信用卡报销",
  refund: "商户退款",
  reimbursement: "个人回款/分摊",
  income: "收入",
  cc_payment: "信用卡还款",
  investment_transfer: "投资划转",
  transfer: "待确认转账",
};

export const SPEND_TIER_LABELS: Record<Exclude<SpendTier, "">, string> = {
  fixed: "固定支出",
  variable: "日常弹性",
  outlier: "偶发大额",
};

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  etf: "指数基金",
  stock: "个股",
  cash: "账户现金",
};

export const VESTING_STATUS_LABELS: Record<VestingStatus, string> = {
  vested: "已归属",
  unvested: "未归属",
};

export const TRADE_ACTION_LABELS: Record<TradeAction, string> = {
  buy: "买入",
  sell: "卖出",
  dividend: "现金分红",
  foreign_tax: "股息预扣税",
  share_receive: "股份接收",
  split: "拆股/合股",
  deposit: "入金",
  withdrawal: "出金",
  interest: "现金利息",
  fee: "费用",
  other: "其他",
};
