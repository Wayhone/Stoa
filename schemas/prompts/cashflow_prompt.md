# 外部 LLM 账单转换 Prompt：银行 / 信用卡账单 -> `cashflow` CSV

> **使用方法**：将下方「Prompt 正文」整体复制给 Gemini / ChatGPT，替换占位符 `{{account_id}}`（如 `amex_plat`、`apple_card`、`chase_cfu`、`chase_csp`、`chase_checking_savings`），并上传对应账户的原始账单 PDF。输出保存为 `data/cashflow/<account_id>__cashflow__<YYYY-MM>.csv`（或多月范围文件）。

---

## Prompt 正文（直接复制）

```text
你是一个极其严谨的个人财务数据工程师。请将我上传的银行或信用卡原始月结单 PDF，严格按照下方 Stoa Cashflow CSV Schema 转换为标准 CSV。

### 1. 本次转换参数
- account_id: {{account_id}}
  （可选值：amex_plat | apple_card | chase_cfu | chase_csp | chase_checking_savings）
- 如有已知旅行/事件区间，请标注 trip_or_event（格式 YYYY-MM_<slug>，如 2026-10_hawaii；若账单中出现明显异地城市消费也可自动识别并统一命名）。

### 2. 输出格式与表头（严格 11 列，顺序不可变）
只输出一个 ```csv 代码块，不要在代码块外添加多余解释。编码为 UTF-8，行尾使用 `\n`。

account_id,statement_date,date,merchant,amount,tx_type,category,spend_tier,trip_or_event,status,notes

### 3. 字段规范
- `account_id`: 固定填写本次参数值 `{{account_id}}`。
- `statement_date`: 账单结账日，格式 `YYYY-MM-DD`。
- `date`: 交易日或入账日，格式 `YYYY-MM-DD`。
- `merchant`: 商户名或交易对手方，尽量保留原账单核心名称及城市/州信息；包含逗号时必须用双引号包裹。
- `amount`: **单列带符号十进制数字**（禁止 `$`、千分位逗号或括号）：
  - 资金流出（消费、年费、分期月付、信用卡还款、投资转出、转出转账）必须为**负数**（如 `-45.20`）。
  - 资金流入（工资收入、信用卡报销、商户退款、朋友 AA/订阅回款、转入转账）必须为**正数**（如 `100.00`）。
- `tx_type`（严格 8 选 1，英文小写 snake_case）：
  - `expense`: 常规消费、账单支出（房租/水电/宽带/订阅）、年费、免息分期月付、朋友餐饮/活动 AA 转出
  - `credit`: 信用卡福利报销（如 Walmart+ Credit、Digital Entertainment Credit、Resy Credit、Hotel Credit、CLEAR Credit）
  - `refund`: 商户退款/退货
  - `reimbursement`: 朋友 AA 回款、共享套餐/订阅分摊回款（如 Google Fi）
  - `income`: 工资、奖金、利息
  - `cc_payment`: Checking 发起的信用卡还款（**注意：信用卡自身账单里的 Payment Thank You / Autopay 行不要录入**）
  - `investment_transfer`: Checking 与券商账户（如 Robinhood）之间的资金划转
  - `transfer`: 用途未明的大额 Zelle、周期性个人转账、多人聚会疑似转账、跨境汇款（Wise/Remitly）或自有账户互转
- `category`（严格 19 选 1，英文小写 snake_case）：
  - 消费类（15 项）：
    `housing` | `utilities` | `dining` | `groceries` | `transport` | `shopping` | `electronics` | `subscriptions` | `fitness_health` | `entertainment` | `travel` | `insurance` | `fees` | `professional_services` | `other_expense`
  - 非消费/收入类（4 项）：
    `income`（仅配 tx_type=income）| `cc_payment`（仅配 tx_type=cc_payment）| `investment_transfer`（仅配 tx_type=investment_transfer）| `transfer_unclassified`（配 tx_type=transfer）
- `spend_tier`（三层支出标签）：
  - 当 `tx_type` 为 `income` / `cc_payment` / `investment_transfer` / `transfer` 时，**必须留空**。
  - 当 `tx_type` 为 `expense` / `credit` / `refund` / `reimbursement` 时，必填以下 3 项之一：
    - `fixed`: 每月固定生活与会员支出（房租、水电宽带、月度订阅/话费、健身房/攀岩月卡）。
    - `variable`: 日常弹性消费（餐饮外卖、超市生鲜、本地加油打车停车、常规购物、常规娱乐、数码免息分期月付）。
    - `outlier`:
      1. 凡 `trip_or_event` 非空的所有旅行/事件相关消费（含旅行期间餐饮/打车/加油/购物）**一律标为 `outlier`**；
      2. 信用卡年费（`fees`）与半年/年度车险保费（`insurance`）**一律标为 `outlier`**；
      3. 单笔 ≥ $250 且非日常复购的一次性大额消费（如高价电子产品、单笔大额网购、户外大件、意式咖啡机、律师费、高价演出票等）。
- `trip_or_event`: 旅行或事件标签（小写 `YYYY-MM_<slug>`，如 `2026-06_chicago`、`2026-09_alaska`、`2026-10_hawaii`）；非旅行留空。
- `status`（严格 2 选 1）：
  - `confirmed`: 用途明确的交易。
  - `needs_review`: Checking 中用途不明的大额 Zelle 往来、固定个人转账、多人聚会疑似转账、跨境汇款（Wise/Remitly）。
- `notes`: 简明备注（如乘客姓名、入住日期、分期期数 `6/12`、对冲说明等）；无则留空。

### 4. 关键防错与财务口径规则（务必严格遵守）
1. **净额冲减规则**：所有 `credit`、`refund`、`reimbursement` 的 `category` **必须填写其对冲的目标消费分类**（例如：Walmart+ Credit -> `subscriptions`；Resy Credit -> `dining`；Hotel Credit / CLEAR Credit -> `travel`；外卖退款 -> `dining`；网购退款 -> `shopping`；Google Fi 分摊回款 -> `subscriptions`；朋友餐饮 AA 回款 -> `dining`）。其 `spend_tier` 必须与被对冲目标一致。
2. **免息分期防重复记账（Apple Card 等）**：
   - Apple Card Monthly Installment 归入 `tx_type=expense`、`category=electronics`、`spend_tier=variable`（**不要**归入 `fixed`）。
   - 若账单同时列出了新分期总价（如 `$789.00`）和当期分期月付（如 `$65.75`），**只记录当期实际出账的分期月付金额**，严禁把分期总价重复记为消费！
3. **信用卡还款防重复记账**：
   - 处理信用卡账单（`amex_plat`、`apple_card`、`chase_cfu`、`chase_csp`）时，**忽略**账单中的还款行（`Payment Thank You` / `Autopay` / `ACH Payment`），仅保留消费、费用、报销与退款。
   - 处理 Checking 账单（`chase_checking_savings`）时，将还款行记录为 `tx_type=cc_payment`、`category=cc_payment`、`spend_tier=""`。
4. **零交易账单**：若该月信用卡账单确认为 0 笔消费/费用/报销/退款，仅输出表头行，不要编造数据。
5. **完整性核对**：转换完成后，在代码块下方用 2 行简短核对汇总：总行数、正负笔数及账单覆盖月份，方便我核对是否漏行。

### 5. 示例输出（虚构数据）
account_id,statement_date,date,merchant,amount,tx_type,category,spend_tier,trip_or_event,status,notes
amex_plat,2026-06-10,2026-06-02,Walmart+ Member 06/26,-14.30,expense,subscriptions,fixed,,confirmed,
amex_plat,2026-06-10,2026-06-03,Platinum Walmart+ Credit,14.30,credit,subscriptions,fixed,,confirmed,Offsets Walmart+
apple_card,2026-06-30,2026-06-30,Apple Card Monthly Installment (6/12),-65.75,expense,electronics,variable,,confirmed,01/21/2026 $789.00 plan
chase_csp,2026-07-13,2026-06-18,Sample Ramen Chicago IL,-42.50,expense,dining,outlier,2026-06_chicago,confirmed,
chase_checking_savings,2026-10-06,2026-09-28,Wise International Transfer,-3000.00,transfer,transfer_unclassified,,,needs_review,Cross-border remittance
```
