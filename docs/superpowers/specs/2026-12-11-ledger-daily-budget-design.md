# 账本首页预算卡新增「日均预算」设计

日期：2026-12-11。

## 1. 背景与目标

账本首页（`pages/ledger`）的「剩余月预算」卡片目前已展示剩余月预算大字、总预算以及动态的「剩余日均（本月剩 N 天）」，但缺少静态基准线对照。用户希望在卡片右上角空白区域新增 **「日均预算」**（即按月总预算平摊到当月每一天的金额），方便与底部实时变化的「剩余日均」直观对比，判断当前消费节奏偏快还是偏松。

### 非目标

- 不变更数据库表结构，无迁移。
- 不改变现有 `remaining_daily_cent`（剩余日均）与 `daily_avg_expense_cent`（已支出日均）的计算逻辑。
- 不在游客模式（未登录、无后端预算）展示预算卡片。
- 本次不调整统计页（`pages/stats`）和预算设置页（`pages/budget`）布局，两页后续可按需复用同一接口字段。

## 2. 数据与接口设计

### 后端：`GET /api/v1/stats?range=month&ref=YYYY-MM-DD`

在 `domain.BudgetView`（[stats.go](../../../backend/internal/domain/stats.go)）中新增字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `daily_budget_cent` | `*int64` | 月总预算 ÷ 当月总天数（向下取整到分）；未设置总预算时为 `null` |

计算口径：
- 仅在 `range == "month"` 返回 `budget` 对象时生效。
- 当 `budgetTotal == nil`（未设置总预算）时，`daily_budget_cent` 为 `nil`。
- 当 `budgetTotal != nil` 时：
  - 当月总天数 `monthDays = int64(r.End.Sub(r.Start).Hours() / 24)`（按 `Asia/Shanghai` 自然月左闭右开区间，覆盖 28/29/30/31 天）。
  - `dailyBudget = *budgetTotal / monthDays`（`int64` 分整数除法，向下截断到分，与 `remaining_daily_cent` 和 `daily_avg_expense_cent` 保持同一取整规则；例如 `¥2,500.00 / 31 = 250000 / 31 = 8064` 分 → `¥80.64/天`）。
- **历史月、未来月与已超支月份**：只要设置了总预算，`daily_budget_cent` 仍照常返回，便于对照原定基准；`remaining_daily_cent` 仍按既有规则在非当月或 `remaining <= 0` 时返回 `nil`。

### 权限与边界

- 复用 `GET /api/v1/stats` 现有微信登录会话校验与单人账本隔离，无新增端点或权限变更。

## 3. 小程序展示与排版设计

涉及 `miniprogram/pages/ledger/index.{js,wxml,wxss}`：

### 布局结构

将预算卡片上半部分改为左右双栏布局（`.budget-head`）：
- **左侧（`.budget-main`）**：保持原有层级——顶部 `剩余月预算` 标签 + 紧贴其右侧的红色 `超支` 徽章（仅超支显示），下方为大号主金额（`56rpx`）。
- **右侧（`.budget-daily-plan`，仅 `budget.dailyBudgetShown` 为真时显示）**：右对齐、垂直两行，不换行：
  - 上行：浅灰小字 `日均预算`（`24rpx`、`#8B9199`，与左侧 `剩余月预算` 视觉齐平）；
  - 下行：次级深灰数值 `¥{{budget.dailyBudget}}/天`（`30rpx`、`font-weight: 650`、`#4E5560`），弱于主金额，不抢主焦点。
- **下半部分不变**：进度条 + `总预算 ¥... · 剩余日均 ¥.../天（本月剩 N 天）`。

### 兼容与状态处理

- 正常设预算：展示右上角 `日均预算 ¥xx.xx/天`；若为当月未超支，同时在底部展示 `剩余日均`，形成上下基准/实时对比。
- 已超支：左侧显示红字金额与 `超支` 徽章，底部隐藏 `剩余日均`，右上角仍显示 `日均预算`，两栏独立不重叠。
- 未设置预算 / 游客模式：不显示 `日均预算`（`dailyBudgetShown = false`）。
- 前后端灰度兼容：前端优先使用服务端返回的 `budget.daily_budget_cent`；若服务端尚未升级返回 `undefined` 且已设置总预算，前端按 `Math.floor(total / dim)` 兜底计算（与后端整数分除法结果一致）。

## 4. 验收标准

1. **后端单测**：`StatsFrom` 覆盖 31 天正常月、28/29 天 2 月、超支月、历史月返回正确 `daily_budget_cent`（向下取整到分），未设预算返回 `nil`。
2. **前端单测**：`pages/ledger` 测试覆盖正常设预算、超支、未设预算、旧接口缺 `daily_budget_cent` 兜底计算，以及模板包含「日均预算」与不与超支徽章冲突的结构校验。
3. **项目检查**：`go test -race ./...`、`go vet ./...`、`go build`、`node --test 'miniprogram/tests/*.test.js'`、`node miniprogram/tests/validate.js` 全部通过。
4. **真机/开发者工具视觉验证**：代码完成后由用户在微信开发者工具与真机核对视觉效果，未执行真机前在验证记录中明确标注待验证。

## 5. 风险与回滚

- **兼容性风险极低**：后端仅为新增可空 JSON 字段，对旧版小程序完全向后兼容；前端带兜底公式，对旧版后端亦向后兼容。
- **样式溢出风险**：大额预算（如 6 位数以上）配合 `flex-shrink: 0` 与 `min-width: 0` 保护左栏不挤压右栏换行；需在开发者工具窄屏机型下目视确认。
