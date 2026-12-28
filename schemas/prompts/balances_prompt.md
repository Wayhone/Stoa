# 外部 LLM 账单转换 Prompt：银行月结单 -> `balances` CSV

> **使用方法**：转换银行月结单（如 `chase_checking_savings`）时，除导出 `cashflow` 流水外，可使用下方 Prompt 提取账单首页/汇总页的期末余额（Ending Balance），保存为 `data/balances/<account_id>__balances__<YYYY-MM>.csv`（或多月范围文件）。

---

## Prompt 正文（直接复制）

```text
请从我上传的银行月结单 PDF 的「Consolidated Balance Summary / Account Summary」汇总表中，提取当期期末余额（Ending Balance），严格按以下 7 列表头输出 UTF-8 CSV 代码块（行尾 `\n`，金额禁止带 `$` 或千分位逗号）：

account_id,statement_date,checking_balance,savings_balance,ending_balance,currency,notes

字段规则：
1. `account_id`: 填写 `{{account_id}}`（如 `chase_checking_savings`）。
2. `statement_date`: 账单结账截止日（`YYYY-MM-DD`，例如 "November 06, 2026 through December 04, 2026" 填 `2026-12-04`）。
3. `checking_balance`: Checking 子账户的 Ending Balance（无则留空）。
4. `savings_balance`: Savings 子账户的 Ending Balance（无则留空）。
5. `ending_balance`: 银行账户总 Ending Balance（若含 Checking 与 Savings，两者相加必须精确等于 `ending_balance`）。
6. `currency`: `USD`。
7. `notes`: 可选简短备注，无则留空。
```
