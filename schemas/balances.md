# Balances CSV Schema（银行账户期末余额快照规范）

- **存放目录**：`data/balances/`
- **文件命名**：
  - 单月增量：`<account_id>__balances__<YYYY-MM>.csv`
  - 多账期合并：`<account_id>__balances__<YYYY-MM>_to_<YYYY-MM>.csv`
- **适用范围**：银行活期与储蓄账户（如 `chase_checking_savings`）随每月账单结账日提取的期末余额快照（Ending Balance），用于计算「安全垫」金额、安全垫覆盖月数与「流动总资产（Liquid Assets）」。
- **职责边界**：保持与券商持仓 `data/investments/positions/` 严格独立、不混账；401(k) / HSA 等非流动退休账户暂不纳入月度主流程。

---

## 1. 列定义（共 7 列，严格按顺序）

```csv
account_id,statement_date,checking_balance,savings_balance,ending_balance,currency,notes
```

| 列名 | 类型 | 必填性 | 说明 |
|---|---|---|---|
| `account_id` | `enum` | 必填 | 银行账户标识（小写 `snake_case`，如 `chase_checking_savings`），须与文件名前缀一致。 |
| `statement_date` | `date` | 必填 | 账单结账日（`YYYY-MM-DD`），与同期 `cashflow` CSV 中的 `statement_date` 对齐。 |
| `checking_balance` | `decimal` | 可选 | 活期支票子账户（Checking）期末余额（`>= 0`）。纯储蓄账户可留空。 |
| `savings_balance` | `decimal` | 可选 | 储蓄子账户（Savings）期末余额（`>= 0`）。纯支票账户可留空。 |
| `ending_balance` | `decimal` | 必填 | 该银行账户当期总期末余额（`>= 0`）。若填写了 `checking_balance` 或 `savings_balance`，两者之和必须精确等于 `ending_balance`。 |
| `currency` | `string` | 必填 | ISO-4217 大写币种代码（如 `USD`）。 |
| `notes` | `string` | 可选 | 补充说明（如子账户结构说明）；无则留空。 |

---

## 2. 口径与去重约定

1. **安全垫（Safety Cushion）口径**：
   - Stoa 取各银行账户最新一期 `statement_date` 的 `ending_balance` 之和作为当前「安全垫」（银行活期与储蓄总额）。
   - 券商账户内的未投资现金仍保留在 `positions`（投资组合）中，不计入银行安全垫，两者相加即为「流动总资产（Liquid Assets）」，确保零重复计入。
2. **跨文件去重**：
   - 若同一 `(account_id, statement_date)` 在多个文件中重复出现，按确定性键去重（保留最新文件中的记录），并按 `statement_date` 排序生成月度安全垫余额序列。

---

## 3. 脱敏示例行（虚构数据）

```csv
account_id,statement_date,checking_balance,savings_balance,ending_balance,currency,notes
chase_checking_savings,2026-10-06,18500.00,1500.00,20000.00,USD,Consolidated Checking + Savings
chase_checking_savings,2026-11-05,21200.50,1500.01,22700.51,USD,Consolidated Checking + Savings
```
