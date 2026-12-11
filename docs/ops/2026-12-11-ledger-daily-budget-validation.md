# 账本首页「日均预算」验证记录

日期：2026-12-11  
分支：`feat/ledger-daily-budget`（基于 `origin/main` `a00ce35`）  
设计：[2026-12-11-ledger-daily-budget-design.md](../superpowers/specs/2026-12-11-ledger-daily-budget-design.md)  
计划：[2026-12-11-ledger-daily-budget.md](../superpowers/plans/2026-12-11-ledger-daily-budget.md)

## 1. 变更范围

- **后端**：
  - `backend/internal/domain/stats.go`：`BudgetView` 新增 `DailyBudget *int64`（`json:"daily_budget_cent"`），月档统计在 `budgetTotal != nil` 时按 `*budgetTotal / monthDays`（整数分向下截断）返回日均预算；未设总预算时为 `nil`。
  - `backend/internal/domain/stats_test.go`：补充 28/29/30/31 天月份、超支月、历史月、未来月、0 预算、未设预算及 JSON 线格式单测。
- **小程序**：
  - `miniprogram/pages/ledger/index.js`：抽取 `emptyBudget()`；读取 `daily_budget_cent`（旧版后端缺字段时按 `(stats.start || this.data.month)` 的 UTC 当月总天数执行 `Math.trunc(total / dim)` 兜底）；在 `loadGuest()` 中重置 `budget`，防止登录态切游客态残留预算展示。
  - `miniprogram/pages/ledger/index.wxml` & `index.wxss`：预算卡上半区改为 `.budget-head` 左右双栏布局，左栏保留「剩余月预算 + `超支` 徽章 + 大号主金额（增加单行省略防溢出）」，右栏在 `budgetSet && budget.dailyBudgetShown` 时展示「日均预算」与次级金额 `¥xx.xx/天`。
  - `miniprogram/tests/p0-pages.test.js`：补充正常月、超支月、未设预算、0 预算、旧后端兜底（含闰年 2 月）、登录态切游客态清空及 WXML 结构断言。
- **文档**：
  - `docs/api/2026-10-26-icost-realignment-api.md`、`docs/README.md`、本验证记录与设计/计划文档。

## 2. 验证命令与结果

| 检查项 | 命令 | 退出码 | 实际结果 |
|---|---|---|---|
| 后端红灯（TDD） | `cd backend && go test -race ./internal/domain/...` | `1` | 预期失败：`s.Budget.DailyBudget undefined` |
| 后端全套测试与构建 | `cd backend && go test -race ./... && go vet ./... && go build -o bin/cost-api ./cmd/api` | `0` | `cmd/api`、`internal/api`、`internal/auth`、`internal/cache`、`internal/domain`、`internal/store` 全部 `ok`，`go vet` 与编译均无错误 |
| 前端红灯（TDD） | `node --test miniprogram/tests/p0-pages.test.js` | `1` | 预期失败：2 项（`budget.dailyBudget` / `dailyBudgetShown` 缺失） |
| 审查回归红灯（TDD） | `node --test miniprogram/tests/p0-pages.test.js` | `1` | 预期失败：1 项（`loadGuest()` 未清除 `budget.dailyBudgetShown`） |
| 前端全套测试与页面校验 | `node --test 'miniprogram/tests/*.test.js' && node miniprogram/tests/validate.js` | `0` | 172/172 通过，`JavaScript syntax, JSON and page files validated` |

## 3. 独立只读代码审查记录

通过独立只读子代理审查所有变更文件，分级结论与处理结果如下：

- **CRITICAL**：无。
- **HIGH（1 项，已修复并补红绿回归测试）**：
  - 登录态切游客态时 `loadGuest()` 未清空 `budget`，且模板未叠加 `budgetSet` 条件，重登加载或失败瞬间会残留上个账号的 `日均预算`。已抽 `emptyBudget()` 在 `loadGuest()` 重置并在 WXML 改为 `budgetSet && budget.dailyBudgetShown`。
- **MEDIUM（2 项，已全部修复）**：
  - `.budget-value` 缺少省略保护，大额金额可能覆盖右侧 `日均预算`；已补 `overflow:hidden; white-space:nowrap; text-overflow:ellipsis`。
  - 前端兜底月天数改从 `(stats.start || this.data.month)` 提取并用 `Date.UTC(y, m, 0)` 计算，避免时区或 `ref/month` 漂移。
- **LOW（3 项，已采纳处理）**：
  - 前端兜底除法改为 `Math.trunc(total / dim)`，与 Go 整数除法语义完全一致；
  - 补充 `total_cent: 0`、登录切游客态、WXML 双栏结构与后端 JSON 线格式单测；
  - `.budget-plan-value` 字重调整为标准 `600` 以提升各端 WebView 渲染一致性。

## 4. 未覆盖项与后续步骤

- **隔离 MySQL 集成测试**：本次未涉及 SQL、表结构或迁移，未运行 `COST_TEST_MYSQL_ADMIN_DSN` 集成测试。
- **微信开发者工具编译与真机视觉验收**：**待用户执行**。建议在微信开发者工具与真机检查正常月、超支月（含 `超支` 徽章）与大额预算下的卡片双栏对齐效果。
- **分支与发布**：用户已确认改动，已提交并推送至远端分支 `feat/ledger-daily-budget`；合并 `main`（自动触发后端部署）与微信小程序上传/提审/发布由用户按需执行。
