# 外部 LLM 账单转换 Prompt：券商交易记录 -> `trades` CSV

> **使用方法**：将下方「Prompt 正文」整体复制给 Gemini / ChatGPT，替换占位符 `{{account_id}}`（如 `robinhood`、`schwab_equity`），并上传券商导出的原始 CSV 或 PDF 交易记录。输出保存为 `data/investments/trades/<account_id>__trades__<YYYY-MM-DD>_to_<YYYY-MM-DD>.csv`。

---

## Prompt 正文（直接复制）

```text
你是一个严谨的金融数据工程师。请将我上传的券商原始交易活动记录（CSV 或 PDF），严格按照下方 Stoa Trades CSV Schema 转换为标准 CSV。

### 1. 本次转换参数
- account_id: {{account_id}}
  （可选值：robinhood | schwab_equity，须为小写 snake_case）

### 2. 输出格式与表头（严格 9 列，顺序不可变）
只输出一个 ```csv 代码块，不要在代码块外夹杂多余说明。编码 UTF-8，行尾使用 `\n`。

account_id,date,ticker,action,quantity,price,total_amount,currency,notes

### 3. 字段规范
- `account_id`: 固定填写 `{{account_id}}`。
- `date`: 交易/活动日期（优先取 Activity Date / Trade Date），格式 `YYYY-MM-DD`。
- `ticker`: 纯股票/ETF 代码，全大写（如 `QQQ`、`NVDA`、`TSM`、`GOOG`）。纯账户级现金流（如 `deposit`/`withdrawal`/`interest`）留空。
- `action`（严格 11 选 1，英文小写 snake_case）：
  - `buy`: 买入股票/ETF（含定投，定投在 `notes` 写 `Recurring Buy`）
  - `sell`: 卖出股票/ETF
  - `dividend`: 现金分红（如 `CDIV`、`DIV`）
  - `foreign_tax`: 海外股息预扣税（如 `DTAX`、`Foreign Tax Withholding`）
  - `share_receive`: 碎股接收、公司行动派股、RSU 归属入账（如 `REC`、`RSU Vest`）
  - `split`: 拆股/合股（如 `SPL`）
  - `deposit`: 银行入金（如 `ACH Deposit`）
  - `withdrawal`: 出金至银行（如 `ACH Withdrawal`）
  - `interest`: 闲置现金利息
  - `fee`: 券商/ADR/监管费用
  - `other`: 极罕见无法归类的公司行动（必须在 `notes` 写明原始代码）
- `quantity`: 变动股数（正数，保留原始小数精度，禁止逗号）。无股数变动的纯现金事件（`dividend`/`foreign_tax`/`deposit`/`withdrawal`/`interest`/`fee`）留空。
- `price`: 单股成交价（正数，禁止 `$` 和逗号）。无单价事件留空。
- `total_amount`: **带符号现金净变动**（禁止 `$`、逗号、括号）：
  - 资金流出（`buy`、`foreign_tax`、`withdrawal`、`fee`）为**负数**（如 `-500.00`、`-1.67`）。
  - 资金流入（`sell`、`dividend`、`deposit`、`interest`）为**正数**（如 `1050.00`、`3.54`）。
  - 无现金变动的 `share_receive`、`split` 留空。
- `currency`: ISO-4217 大写币种代码（默认 `USD`）。
- `notes`: 保留关键原始说明（如 `Recurring Buy`、`DTAX: Foreign Tax Withholding`、`REC: CUSIP ...`）；无则留空。

### 4. 关键防错规则
1. **符号检查**：券商导出常用括号表示负数（如 `($500.00)`），必须转为 `-500.00`。
2. **禁止丢行**：除表尾免责声明/汇总空行外，原始记录中的每一笔有效活动（含小额分红、`DTAX`、`REC`）都必须完整保留。
3. **排序**：按 `date` 升序排列（从早到晚）。
4. **核对汇总**：在代码块下方用 2 行输出总行数、日期范围及各 `action` 笔数统计，方便我核对。

### 5. 示例输出（虚构数据）
account_id,date,ticker,action,quantity,price,total_amount,currency,notes
robinhood,2026-01-08,TSM,foreign_tax,,,-1.67,USD,DTAX: Foreign Tax Withholding
robinhood,2026-01-15,QQQ,buy,0.800000,625.00,-500.00,USD,Recurring Buy
robinhood,2026-02-10,UNH,share_receive,0.019,,,USD,REC: Fractional share receipt
robinhood,2026-03-31,QQQ,dividend,,,4.25,USD,
robinhood,2026-06-20,AAPL,sell,5,210.00,1050.00,USD,
```
