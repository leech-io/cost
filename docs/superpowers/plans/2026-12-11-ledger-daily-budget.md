# 账本首页「日均预算」实施计划

> **For agentic workers:** 待用户确认设计与本计划，并确认新功能分支 `feat/ledger-daily-budget`（基于 `origin/main`）后，按 TDD（红→绿→重构）逐步实施，最后完成一次独立只读代码审查与完成前验证。当前环境未加载 `superpowers` 插件技能，按仓库 `AGENTS.md` 与本机 `developer-workspace-layout` 规则手动履行同等流程。

**Goal:** 后端在月统计预算视图新增 `daily_budget_cent`，账本首页预算卡片右上角展示「日均预算」，与底部「剩余日均」形成基准对照。
**Architecture:** Go `domain.StatsFrom` 复用自然月区间计算 `total / monthDays`（整数分向下截断）；小程序 `pages/ledger` 优先消费 `daily_budget_cent`（缺字段时按当月天数整数分兜底），以左右双栏排版与「超支」徽章共存。
**Tech Stack:** Go 1.23+、`go test -race`、原生微信小程序 JS/WXML/WXSS、`node --test`。
**Spec:** [账本首页预算卡新增「日均预算」设计](../specs/2026-12-11-ledger-daily-budget-design.md)

## Review Focus

- 整数分除法口径一致性（后端 `int64` 截断 vs 前端兜底 `Math.floor(total / dim)`，涵盖 28/29/30/31 天月份）。
- 边界态：未设预算、历史月/未来月、已超支、游客模式。
- 布局兼容性：右上角「日均预算」与左侧「剩余月预算 + 超支徽章 + 大号金额」不冲突、不挤压换行。

---

### Task 0: 分支准备（需用户确认后执行）

- [x] 基于最新 `origin/main`（`a00ce35`）创建并切换到功能分支 `feat/ledger-daily-budget`（并删除已完全合并的本地分支 `feat/readonly-mcp`）。

### Task 1: 后端 `BudgetView.DailyBudget`（TDD）

**Files:**
- Modify: `backend/internal/domain/stats_test.go`
- Modify: `backend/internal/domain/stats.go`

- [x] 在 `backend/internal/domain/stats_test.go` 补充测试：正常 31 天月（如 `10000 / 31 = 322`、`250000 / 31 = 8064`）、2 月平年/闰年（28/29 天）、超支月与历史月仍返回 `DailyBudget`、未设预算时 `DailyBudget == nil` 及 JSON 线格式校验。
- [x] 运行 `cd backend && go test -race ./internal/domain/...`，确认新测试因缺少 `DailyBudget` 字段编译/断言失败（红灯）。
- [x] 在 `backend/internal/domain/stats.go` 为 `BudgetView` 新增 `DailyBudget *int64`（`json:"daily_budget_cent"`），在 `StatsFrom` 月档分支计算 `monthDays` 与 `*budgetTotal / monthDays`。
- [x] 运行 `cd backend && go test -race ./... && go vet ./... && go build -o bin/cost-api ./cmd/api`，确认全部通过（绿灯）。

### Task 2: 小程序账本首页「日均预算」展示与排版（TDD）

**Files:**
- Modify: `miniprogram/tests/p0-pages.test.js`
- Modify: `miniprogram/pages/ledger/index.js`
- Modify: `miniprogram/pages/ledger/index.wxml`
- Modify: `miniprogram/pages/ledger/index.wxss`

- [x] 在 `miniprogram/tests/p0-pages.test.js` 补充用例：
  - 正常月展示 `budget.dailyBudget` 与 `budget.dailyBudgetShown === true`；
  - 超支月仍展示 `dailyBudget` 且 `overspent === true`；
  - 未设预算与 0 预算边界态、登录切游客态清空状态；
  - 后端未返回 `daily_budget_cent` 时按当月天数兜底算出一致金额（如 2026-12 `250000 -> '80.64'`、闰年 2028-02 `250000 -> '86.20'`）；
  - WXML 结构校验左右双栏分离 `over-badge` 与 `日均预算`。
- [x] 运行 `node --test miniprogram/tests/p0-pages.test.js`，确认新测试失败（红灯）。
- [x] 更新 `miniprogram/pages/ledger/index.js`：读取 `b.daily_budget_cent`（`undefined` 时按 `(stats.start || this.data.month)` 的 UTC 当月总天数执行 `Math.trunc(total / dim)` 兜底），写入 `budget.dailyBudget` 与 `budget.dailyBudgetShown`，并在 `loadGuest()` 通过 `emptyBudget()` 重置。
- [x] 更新 `miniprogram/pages/ledger/index.wxml` 与 `miniprogram/pages/ledger/index.wxss`：预算卡上半区改为 `.budget-head` 左右两栏，右侧在 `budgetSet && budget.dailyBudgetShown` 时展示 `日均预算` + `¥{{budget.dailyBudget}}/天`，左侧保留 `剩余月预算` + `超支` 徽章 + 大号金额（含防溢出省略）。
- [x] 运行 `node --test 'miniprogram/tests/*.test.js'` 与 `node miniprogram/tests/validate.js`，确认全部通过（绿灯）。

### Task 3: 文档同步、独立审查与完成前验证

**Files:**
- Modify: `docs/api/2026-10-26-icost-realignment-api.md`
- Modify: `docs/README.md`
- Create: `docs/ops/2026-12-11-ledger-daily-budget-validation.md`

- [x] 在 `docs/api/2026-10-26-icost-realignment-api.md` 补充 `budget.daily_budget_cent` 字段说明；在 `docs/README.md` 登记本次设计、计划与验证文档链接。
- [x] 对全部改动执行一次独立只读代码审查（按 CRITICAL/HIGH/MEDIUM/LOW 分级），修复全部 1 HIGH + 2 MEDIUM + 3 LOW 意见并补齐回归测试。
- [x] 重新运行后端与前端全套验证命令，记录实际输出与退出码至 `docs/ops/2026-12-11-ledger-daily-budget-validation.md`，并明确标注微信开发者工具与真机视觉验证状态为待用户核对。
- [x] 检查 `git status` 与 `git diff`，仅包含本次改动，不主动推送、不合并，等待用户审阅后续操作。

## 执行记录（2026-12-11）

- 实施中按独立代码审查意见做了三处不改变外部设计目标的细节微调：兜底除法由 `Math.floor` 改为 `Math.trunc`（与 Go 整数除法语义完全一致）、`.budget-plan-value` 字重由 `650` 调整为跨端更稳定的 `600`、`loadGuest()` 增加 `emptyBudget()` 重置且模板增加 `budgetSet` 守卫。
- 最终验证：后端 `go test -race ./...`、`go vet ./...`、`go build` 全过；前端 Node 测试 `172/172` 与 `validate.js` 全过。详见证据：[验证记录](../../ops/2026-12-11-ledger-daily-budget-validation.md)。
