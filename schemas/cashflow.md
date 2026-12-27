# Cashflow CSV Schema（现金流流水规范）

- **存放目录**：`data/cashflow/`
- **文件命名**：`<account_id>__cashflow__<YYYY-MM>.csv` 或 `<account_id>__cashflow__<YYYY-MM>_to_<YYYY-MM>.csv`（详见 `docs/DATA_CONVENTIONS.md`）
- **适用范围**：所有信用卡月结单与 Checking / Savings 银行月结单。

---

## 1. 列定义（共 11 列，严格按顺序）

```csv
account_id,statement_date,date,merchant,amount,tx_type,category,spend_tier,trip_or_event,status,notes
```

| 列名 | 类型 | 必填性 | 说明 |
|---|---|---|---|
| `account_id` | `enum` | 必填 | 账户标识（`snake_case`），见 `docs/DATA_CONVENTIONS.md`（如 `amex_plat`、`apple_card`、`chase_cfu`、`chase_csp`、`chase_checking_savings`）。 |
| `statement_date` | `date` | 必填 | 账单结账日（`YYYY-MM-DD`），用于 Stoa 账期覆盖矩阵按 `YYYY-MM` 检测断档。 |
| `date` | `date` | 必填 | 交易发生日或入账日（`YYYY-MM-DD`）。 |
| `merchant` | `string` | 必填 | 商户名或交易对手方描述（尽量保留原账单核心名称与城市/州信息，便于旅行与复盘识别）。 |
| `amount` | `decimal` | 必填 | **单列带符号金额**（USD）。支出/还款/投资转出为**负数**（`< 0`）；收入/报销/退款/回款为**正数**（`> 0`）。不允许为 `0`。 |
| `tx_type` | `enum` | 必填 | 交易类型枚举，见第 2 节。 |
| `category` | `enum` | 必填 | 严格消费/资金流分类枚举，见第 3 节。 |
| `spend_tier` | `enum` | 条件必填 | 三层支出标签：`fixed` / `variable` / `outlier`。当 `tx_type` 为 `expense`/`credit`/`refund`/`reimbursement` 时**必填**；当 `tx_type` 为 `income`/`cc_payment`/`investment_transfer`/`transfer` 时**留空**。 |
| `trip_or_event` | `string` | 可选 | 旅行或专项事件标签，格式 `YYYY-MM_<slug>`（小写 `snake_case`，如 `2026-06_chicago`、`2026-09_alaska`、`2026-10_hawaii`）。非旅行/事件交易留空。 |
| `status` | `enum` | 必填 | 确认状态：`confirmed`（已确认）或 `needs_review`（待确认，如大额未明用途 Zelle、跨境汇款等）。 |
| `notes` | `string` | 可选 | 补充备注（如乘客姓名、入住日期、分期期数 `6/12`、对冲说明等）。 |

---

## 2. `tx_type` 枚举字典（8 项）

| 枚举值 | 中文含义 | 金额符号 | `spend_tier` | 说明 |
|---|---|---|---|---|
| `expense` | 消费支出 | 负（`< 0`） | 必填 | 常规刷卡消费、Checking 账单支出（房租/水电/宽带/订阅）、信用卡年费、免息分期月付、朋友 AA 转出。 |
| `credit` | 信用卡报销 | 正（`> 0`） | 必填 | 信用卡福利报销（如 Walmart+ Credit、Digital Entertainment Credit、Resy Credit、Hotel Credit、CLEAR Credit）。 |
| `refund` | 商户退款 | 正（`> 0`） | 必填 | 商户退货、外卖退款、账单退款。 |
| `reimbursement` | 个人回款/分摊 | 正（`> 0`） | 必填 | 朋友 Zelle/Venmo 转入的餐饮 AA 回款、话费/订阅分摊回款（如 Google Fi）。 |
| `income` | 收入 | 正（`> 0`） | 留空 | 税后工资、奖金、银行利息等。 |
| `cc_payment` | 信用卡还款 | 负（`< 0`） | 留空 | Checking 向信用卡的自动/手动还款（前端一键过滤，防重复计入消费）。 |
| `investment_transfer` | 投资转出/转入 | 负或正 | 留空 | Checking 与券商账户（如 Robinhood）之间的资金划转（非消费）。 |
| `transfer` | 其他/待确认转账 | 负或正 | 留空 | 用途未确认的大额 Zelle、固定个人转账、跨境汇款（Wise/Remitly）或自有账户互转；未确认前 `status` 必须为 `needs_review`。 |

> **信用卡账单内的还款行**：信用卡月结单中自身的 `Payment Thank You` / `Autopay` 行**不录入** `cashflow` CSV（Checking 侧已完整记录 `cc_payment`）。

---

## 3. `category` 严格枚举字典（19 项）

### 3.1 消费与支出类（15 项）

| 枚举值 | 中文展示名 | 典型归类范围 |
|---|---|---|
| `housing` | 房租与居住 | 房租、物业/水杂费、租房管理费 |
| `utilities` | 水电与宽带 | 电费（PSE）、水费、燃气、家庭宽带（Xfinity） |
| `dining` | 餐饮、外卖与咖啡 | 堂食、外卖平台（Fantuan/DoorDash/UberEats）、咖啡甜品、朋友餐饮 AA 转出与回款 |
| `groceries` | 超市与生鲜 | 超市（Fred Meyer、Whole Foods、Asian Family Market）、生鲜网购（Amazon Grocery、Yami）、便利店零食 |
| `transport` | 交通、加油与车辆 | 加油站、打车（Uber/Lyft）、停车费、租车、机场泊车、DMV 车辆注册/牌照续费、搬家租车（U-Haul） |
| `shopping` | 日用、服饰与装备 | Amazon/Walmart/Taobao 日用购物、药店日用（CVS/Walgreens）、服饰、户外装备（REI/Patagonia/Snow Peak）、居家小家电、图书文创 |
| `electronics` | 数码与电子产品 | Apple Store / Apple.com 硬件购买、**Apple Card 免息分期月付**、电脑/手机/外设 |
| `subscriptions` | 订阅与软件服务 | 流媒体（Netflix/Disney+/Spotify/Fox）、会员（Prime/Walmart+）、AI/云服务（Claude/ChatGPT/iCloud）、话费套餐（Google Fi）及其分摊回款 |
| `fitness_health` | 运动健身与医疗 | 健身房（LA Fitness）、攀岩馆（SBP）、在线问诊/医疗服务 |
| `entertainment` | 演出、娱乐与兴趣 | 电影院、演出票务（Ticketmaster/StubHub）、博物馆、球馆/皮划艇、游戏（Nintendo）、乐器设备（Sweetwater）、按摩 Spa |
| `travel` | 旅行机酒与服务 | 机票、酒店、机场快速通道（CLEAR Plus）、旅行当地交通杂费、旅行同行大额结算转账 |
| `insurance` | 保险 | 车险（Progressive）、租客险等 |
| `fees` | 年费与银行费用 | 信用卡年费（Amex Plat / CSP）、银行手续费 |
| `professional_services` | 专业服务 | 律师咨询、报税/会计师等专业服务 |
| `other_expense` | 其他已确认消费 | 极少数确实无法归入上述 14 类的已确认消费（尽量少用） |

### 3.2 收入与非消费资金流类（4 项）

| 枚举值 | 中文展示名 | 允许搭配的 `tx_type` |
|---|---|---|
| `income` | 工资与收入 | `income` |
| `cc_payment` | 信用卡还款 | `cc_payment` |
| `investment_transfer` | 投资资金划转 | `investment_transfer` |
| `transfer_unclassified` | 待确认/其他转账 | `transfer` |

---

## 4. 核心口径与业务规则

### 4.1 净额冲减规则（按现金到账月）
- 所有 `credit`、`refund`、`reimbursement` 的 `category` **必须直接填写其对冲的目标消费分类**（例如：Walmart+ Credit -> `subscriptions`；Resy Credit -> `dining`；Amex Hotel Credit -> `travel`；CLEAR Credit -> `travel`；Taobao Refund -> `shopping`；Google Fi 分摊回款 -> `subscriptions`；朋友餐饮 AA 回款 -> `dining`）。
- Stoa 按**交易/到账日期所在月份**直接对同 `category` 求和冲减，不做跨月回溯摊销。
- 冲减行的 `spend_tier` 必须与被冲减目标一致（如 Walmart+ Credit 为 `fixed`、Resy Credit 为 `variable`、Amex Hotel Credit 为 `outlier`）。

### 4.2 三层支出标签 `spend_tier` 规则
- **`fixed`（固定月度支出）**：每月稳定发生的生活/会员固定开销（房租、水电宽带、月度订阅/话费、健身房/攀岩月卡）。
- **`variable`（日常弹性消费）**：日常餐饮、超市买菜、本地交通加油停车、常规日用购物、常规娱乐、数码免息分期月付。
- **`outlier`（非日常/偶发大额支出）**：
  1. **旅行/事件联动**：凡 `trip_or_event` 非空的消费行，`spend_tier` **统一标为 `outlier`**（包括旅行期间的餐饮、打车、加油、购物等），使前端只需「排除 `outlier`」即可一键还原纯净日常月度基线。
  2. **年缴/半年缴大额账单**：信用卡年费（`fees`）与半年/年度车险保费（`insurance`）统一标为 `outlier`，避免单月基线出现尖峰。
  3. **单笔大额非日常消费**：单笔 ≥ `$250` 且非日常复购的一次性装备/数码/服务支出（如高价电子产品、单笔大额网购、户外大件、意式咖啡机、律师咨询、高价演出票等）。

### 4.3 免息分期防重复记账规则
- 免息分期（如 Apple Card Monthly Installment）归入 `category=electronics`、`spend_tier=variable`（**不归入**房租水电类 `fixed`）。
- **防重复记账**：分期购买当月只记录**当期实际出账的分期月付金额**（如 `-65.75`），**严禁**将分期总额（如 `$789.00`）再次作为 `Purchase` 录入，避免重复计入现金流。

### 4.4 `status=needs_review` 隔离规则
- Checking 中用途尚未确认的大额 Zelle 往来、周期性个人转账、多人聚会疑似转账及跨境汇款（Wise/Remitly），均标为 `tx_type=transfer`、`category=transfer_unclassified`、`spend_tier=""`、`status=needs_review`，彻底隔离出日常消费基线。

---

## 5. 脱敏示例行

```csv
account_id,statement_date,date,merchant,amount,tx_type,category,spend_tier,trip_or_event,status,notes
chase_checking_savings,2026-06-04,2026-06-01,Example Corp Payroll,4500.00,income,income,,,confirmed,Biweekly net salary
chase_checking_savings,2026-06-04,2026-06-04,Sample Apartments Rent,-2800.00,expense,housing,fixed,,confirmed,Monthly rent
amex_plat,2026-06-10,2026-06-02,Walmart+ Member 06/26,-14.30,expense,subscriptions,fixed,,confirmed,
amex_plat,2026-06-10,2026-06-03,Platinum Walmart+ Credit,14.30,credit,subscriptions,fixed,,confirmed,Offsets Walmart+
apple_card,2026-06-30,2026-06-30,Apple Card Monthly Installment (6/12),-65.75,expense,electronics,variable,,confirmed,01/21/2026 $789.00 12m plan
chase_csp,2026-07-13,2026-06-18,Sample Ramen Chicago IL,-42.50,expense,dining,outlier,2026-06_chicago,confirmed,
chase_checking_savings,2026-07-06,2026-06-20,Zelle Payment From Friend A,28.50,reimbursement,subscriptions,fixed,,confirmed,Google Fi split
chase_checking_savings,2026-07-06,2026-06-25,Chase Credit Crd Autopay,-1250.00,cc_payment,cc_payment,,,confirmed,CSP statement autopay
chase_checking_savings,2026-07-06,2026-06-28,Robinhood Funds,-500.00,investment_transfer,investment_transfer,,,confirmed,Biweekly DCA funding
chase_checking_savings,2026-10-06,2026-09-28,Wise International Transfer,-3000.00,transfer,transfer_unclassified,,,needs_review,Confirm if self-transfer or expense
```
