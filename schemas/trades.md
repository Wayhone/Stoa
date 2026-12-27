# Trades CSV Schema（券商活动流水规范）

- **存放目录**：`data/investments/trades/`
- **文件命名**：`<account_id>__trades__<YYYY-MM-DD>_to_<YYYY-MM-DD>.csv`（沿用 `trades` 命名，详见 `docs/DATA_CONVENTIONS.md`）
- **适用范围**：券商及股权账户的全部活动流水，涵盖买卖、定投、分红、海外预扣税（如 `DTAX`）、碎股/股权接收（如 `REC`）与出入金。

---

## 1. 列定义（共 9 列，严格按顺序）

```csv
account_id,date,ticker,action,quantity,price,total_amount,currency,notes
```

| 列名 | 类型 | 必填性 | 说明 |
|---|---|---|---|
| `account_id` | `enum` | 必填 | 券商/股权账户标识（`snake_case`），见 `docs/DATA_CONVENTIONS.md`（如 `robinhood`、`schwab_equity`）。 |
| `date` | `date` | 必填 | 交易或事件发生日（`YYYY-MM-DD`）。 |
| `ticker` | `string` | 条件必填 | 纯股票/ETF 代码（大写，如 `QQQ`、`NVDA`、`TSM`、`GOOG`）。证券相关操作必填；纯账户级现金流（如 `deposit`/`withdrawal`/`interest`）可留空。 |
| `action` | `enum` | 必填 | 规范活动类型枚举（小写 `snake_case`），见第 2 节。 |
| `quantity` | `decimal` | 条件必填 | 成交或变动股数（正数，支持小数碎股如 `0.70134`）。`buy`、`sell`、`share_receive`、`split` 必填；纯现金事件（`dividend`、`foreign_tax`、`deposit` 等）留空。 |
| `price` | `decimal` | 可选 | 单股成交价（正数）。`buy`、`sell` 必填；无单价事件留空。 |
| `total_amount` | `decimal` | 条件必填 | **带符号现金净变动**（流出为负、流入为正）。`buy`/`foreign_tax`/`withdrawal`/`fee` 为**负数**；`sell`/`dividend`/`deposit`/`interest` 为**正数**；无现金变动的 `share_receive`/`split` 留空。 |
| `currency` | `string` | 必填 | ISO-4217 大写币种代码（如 `USD`）。 |
| `notes` | `string` | 可选 | 券商原始代码或补充说明（如 `Recurring Buy`、`DTAX: Foreign Tax Withholding`、`REC: CUSIP ...`）。 |

---

## 2. `action` 严格枚举字典（11 项）

| 枚举值 | 中文含义 | 常见券商原始代码 | `quantity` | `total_amount` 符号 | 说明 |
|---|---|---|---|---|---|
| `buy` | 买入（含定投） | `Buy`, `Recurring Buy` | 必填（`> 0`） | 负（`< 0`） | 主动买入或自动定投（定投在 `notes` 注明 `Recurring Buy`）。 |
| `sell` | 卖出 | `Sell` | 必填（`> 0`） | 正（`> 0`） | 卖出股票/ETF。 |
| `dividend` | 现金分红 | `CDIV`, `DIV`, `Qualified Div` | 留空 | 正（`> 0`） | 收到现金股息。 |
| `foreign_tax` | 海外股息预扣税 | `DTAX`, `Foreign Tax` | 留空 | 负（`< 0`） | ADR/海外标的股息预扣税（如 TSM 的 `DTAX`）。 |
| `share_receive` | 股份接收/归属 | `REC`, `RSU Vest`, `DRIP` | 必填（`> 0`） | 留空（或成本） | 碎股接收、公司行动派股、RSU 归属入账等。 |
| `split` | 拆股/合股 | `SPL`, `Stock Split` | 必填 | 留空 | 股票拆分或合并导致的股数变动。 |
| `deposit` | 账户入金 | `ACH Deposit`, `Wire In` | 留空 | 正（`> 0`） | 外部银行向券商转入资金。 |
| `withdrawal` | 账户出金 | `ACH Withdrawal` | 留空 | 负（`< 0`） | 券商向外部银行转出资金。 |
| `interest` | 现金利息 | `INT`, `Gold Interest` | 留空 | 正（`> 0`） | 闲置现金利息收入。 |
| `fee` | 券商/监管费用 | `ADR Fee`, `Gold Fee` | 留空 | 负（`< 0`） | ADR 托管费、会员费、监管杂费等。 |
| `other` | 其他公司行动 | 其他罕见代码 | 按实际 | 按实际 | 无法归入上述 10 类的极罕见活动，必须在 `notes` 中写明原始代码与原因。 |

---

## 3. 去重与排序规则

- **确定性行指纹**：Stoa 加载同一账户多个区间文件时，按 `(account_id, date, ticker, action, quantity, total_amount)` 去重，防止导出区间边界日重叠导致重复计算。
- **推荐排序**：按 `date` 升序排列（从早到晚）。

---

## 4. 脱敏示例行

```csv
account_id,date,ticker,action,quantity,price,total_amount,currency,notes
robinhood,2026-01-08,TSM,foreign_tax,,,-1.67,USD,DTAX: Foreign Tax Withholding
robinhood,2026-01-15,QQQ,buy,0.800000,625.00,-500.00,USD,Recurring Buy
robinhood,2026-02-10,UNH,share_receive,0.019,,,USD,REC: Fractional share receipt
robinhood,2026-03-31,QQQ,dividend,,,4.25,USD,Quarterly dividend
robinhood,2026-06-20,AAPL,sell,5,210.00,1050.00,USD,Partial trim
```
