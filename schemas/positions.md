# Positions CSV Schema（分账户持仓快照规范）

- **存放目录**：`data/investments/positions/`
- **文件命名**：`<account_id>__positions__<YYYY-MM-DD>.csv`（详见 `docs/DATA_CONVENTIONS.md`）
- **适用范围**：每个券商或公司股权账户独立的持仓快照（如 `robinhood`、`schwab_equity`）。

---

## 1. 列定义（共 10 列，严格按顺序）

```csv
account_id,as_of_date,asset_class,ticker,vesting_status,quantity,avg_cost,market_value,currency,notes
```

| 列名 | 类型 | 必填性 | 说明 |
|---|---|---|---|
| `account_id` | `enum` | 必填 | 券商/股权账户标识（`snake_case`），见 `docs/DATA_CONVENTIONS.md`（如 `robinhood`、`schwab_equity`）。 |
| `as_of_date` | `date` | 必填 | 快照日期（`YYYY-MM-DD`），须与文件名中的日期一致。 |
| `asset_class` | `enum` | 必填 | 资产类别严格枚举：`etf` / `stock` / `cash`。 |
| `ticker` | `string` | 条件必填 | **纯股票/ETF 代码**（大写，如 `GOOG`、`QQQ`、`AAPL`），**严禁**拼接 `_Vested` 或 `_Unvested` 等后缀；当 `asset_class=cash` 时**必须留空**。 |
| `vesting_status` | `enum` | 必填 | 归属状态严格枚举：`vested`（已归属/已落袋）或 `unvested`（未归属）。原 RSU 与 DER 统一归入 `unvested`（在 `notes` 中区分）；现金行与个人主动券商持仓统一填 `vested`。 |
| `quantity` | `decimal` | 条件必填 | 持有股数（正数，支持小数）。当 `asset_class` 为 `etf` 或 `stock` 时**必填**；当 `asset_class=cash` 时**留空**。 |
| `avg_cost` | `decimal` | 可选 | 单股平均持仓成本（正数）。股权激励账户或缺失成本时可留空；`cash` 行留空。 |
| `market_value` | `decimal` | 条件必填 | 快照日市值（正数，单位 `currency`）。`cash` 行**必填**；`etf`/`stock` 行可选（Phase 1 UI 默认通过公开 `ticker` 拉取免费收盘价 × `quantity` 动态计算，离线或拉取失败时回退使用此快照市值）。 |
| `currency` | `string` | 必填 | ISO-4217 大写币种代码（如 `USD`）。 |
| `notes` | `string` | 可选 | 补充说明（如股权类型 `RSU` / `DER`、现金账户说明 `Robinhood Cash` / `Equity Awards Cash`）。 |

---

## 2. 枚举字典

### 2.1 `asset_class`（3 项）
| 枚举值 | 中文含义 | `ticker` | `quantity` | `market_value` |
|---|---|---|---|---|
| `etf` | 指数基金 / ETF（如 `QQQ`、`VOO`） | 必填（纯大写代码） | 必填（`> 0`） | 可选（离线回退用） |
| `stock` | 个股（如 `GOOG`、`AAPL`、`NVDA`） | 必填（纯大写代码） | 必填（`> 0`） | 可选（离线回退用） |
| `cash` | 券商/股权账户内现金 | **留空** | **留空** | **必填（`>= 0`）** |

### 2.2 `vesting_status`（2 项）
| 枚举值 | 中文含义 | 说明 |
|---|---|---|
| `vested` | 已归属（落袋口径） | 个人主动券商全部持仓、已归属股票、账户内现金。UI 默认视角仅统计 `vested`。 |
| `unvested` | 未归属（待归属股权） | 未归属 RSU、未归属 DER（保留独立行并在 `notes` 标注 `RSU` / `DER`，前端按 `ticker + vesting_status` 聚合展示）。 |

---

## 3. 设计说明

- **移除冗余计算列**：不再在 CSV 中存储 `actual_weight_pct` 与 `target_weight_pct`（实际占比由 Stoa 根据实时/快照市值动态计算，目标权重属于策略配置而非客观持仓快照）。
- **不跨账户重复计入**：银行 Checking/Savings 中的待投资现金保留在 `cashflow` 体系中，不重复写入任何券商的 `positions` 文件。

---

## 4. 脱敏示例行

```csv
account_id,as_of_date,asset_class,ticker,vesting_status,quantity,avg_cost,market_value,currency,notes
robinhood,2026-12-26,etf,QQQ,vested,20.5,520.00,,USD,
robinhood,2026-12-26,stock,AAPL,vested,15,210.50,,USD,
robinhood,2026-12-26,cash,,vested,,,5000.00,USD,Robinhood Cash
schwab_equity,2026-12-26,stock,GOOG,vested,100,,18000.00,USD,Vested shares
schwab_equity,2026-12-26,stock,GOOG,unvested,50,,9000.00,USD,RSU
schwab_equity,2026-12-26,stock,GOOG,unvested,1.25,,225.00,USD,DER
schwab_equity,2026-12-26,cash,,vested,,,350.00,USD,Equity Awards Cash
```
