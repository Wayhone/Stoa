# 外部 LLM 账单转换 Prompt：持仓截图 / 导出 -> `positions` CSV

> **使用方法**：将下方「Prompt 正文」整体复制给 Gemini / ChatGPT，替换占位符 `{{account_id}}`（如 `robinhood`、`schwab_equity`）与 `{{as_of_date}}`（如 `2026-12-26`），并上传券商持仓页面截图或导出的持仓表。输出保存为 `data/investments/positions/<account_id>__positions__<YYYY-MM-DD>.csv`。

---

## Prompt 正文（直接复制）

```text
你是一个严谨的金融数据工程师。请将我上传的券商或公司股权账户持仓截图/导出表，严格按照下方 Stoa Positions CSV Schema 转换为标准 CSV。

### 1. 本次转换参数
- account_id: {{account_id}}
  （可选值：robinhood | schwab_equity，须为小写 snake_case）
- as_of_date: {{as_of_date}}
  （快照日期，格式 YYYY-MM-DD）

### 2. 输出格式与表头（严格 10 列，顺序不可变）
只输出一个 ```csv 代码块，编码 UTF-8，行尾使用 `\n`。

account_id,as_of_date,asset_class,ticker,vesting_status,quantity,avg_cost,market_value,currency,notes

### 3. 字段规范
- `account_id`: 固定填写 `{{account_id}}`。
- `as_of_date`: 固定填写 `{{as_of_date}}`。
- `asset_class`（严格 3 选 1，英文小写）：
  - `etf`: 指数基金 / ETF（如 `QQQ`、`VOO`、`SPY`）
  - `stock`: 个股（如 `GOOG`、`AAPL`、`NVDA`）
  - `cash`: 券商或股权账户内的闲置现金（购买力/现金余额）
- `ticker`:
  - `etf` / `stock` 行：填写**纯大写股票代码**（如 `GOOG`、`QQQ`），**严禁**附加 `_Vested`、`_Unvested` 等后缀！
  - `cash` 行：**必须留空**。
- `vesting_status`（严格 2 选 1，英文小写）：
  - `vested`: 已归属股票、个人主动券商全部持仓、以及所有 `cash` 行。
  - `unvested`: 未归属公司股权（含 Unvested RSU 与 Unvested DER；RSU 与 DER 保持独立行，在 `notes` 中分别注明 `RSU` / `DER`）。
- `quantity`: 持有股数（正数，保留原始小数精度，禁止逗号）。`etf`/`stock` 行必填；`cash` 行**留空**。
- `avg_cost`: 单股平均成本（正数，禁止 `$` 和逗号）。若页面未提供（如股权账户）或为 `cash` 行，**留空**。
- `market_value`: 快照日市值（正数，禁止 `$` 和逗号）。`cash` 行**必填**；`etf`/`stock` 行若截图/导出有市值则填写（作为离线回退值），无则留空。
- `currency`: ISO-4217 大写币种代码（默认 `USD`）。
- `notes`: 补充说明（如 `RSU`、`DER`、`Vested shares`、`Robinhood Cash`、`Equity Awards Cash`）；无则留空。

### 4. 关键防错规则
1. **禁止跨账户重复计入**：只记录本账户（`{{account_id}}`）内的真实持仓与现金，**不要**加入银行 Checking/Savings 里的待投现金。
2. **禁止输出权重列**：不要输出 `actual_weight_pct` 或 `target_weight_pct`（由 Stoa 前端动态计算）。
3. **纯 Ticker 原则**：`ticker` 必须能直接用于公开股票行情 API 查询（如 Yahoo Finance），绝不掺杂状态文字。
4. **核对汇总**：在代码块下方用 2 行输出总行数、已归属/未归属股数汇总与现金余额，方便我核对。

### 5. 示例输出（虚构数据）
account_id,as_of_date,asset_class,ticker,vesting_status,quantity,avg_cost,market_value,currency,notes
robinhood,2026-12-26,etf,QQQ,vested,20.5,520.00,,USD,
robinhood,2026-12-26,stock,AAPL,vested,15,210.50,,USD,
robinhood,2026-12-26,cash,,vested,,,5000.00,USD,Robinhood Cash
schwab_equity,2026-12-26,stock,GOOG,vested,100,,18000.00,USD,Vested shares
schwab_equity,2026-12-26,stock,GOOG,unvested,50,,9000.00,USD,RSU
schwab_equity,2026-12-26,stock,GOOG,unvested,1.25,,225.00,USD,DER
schwab_equity,2026-12-26,cash,,vested,,,350.00,USD,Equity Awards Cash
```
