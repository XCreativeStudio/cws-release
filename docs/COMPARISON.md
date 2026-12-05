# cws-publish 对比决策文档

对照对象：[MobileFirstLLC/cws-publish](https://github.com/MobileFirstLLC/cws-publish)（npm `cws-publish@2.1.1`，87 star，我们最初撞名的那个）。

调研日期 2026-12-05。结论先行：**对方的主干已过期（v1 被 Google 关停），胜负不在于“做得更像它”，而在于“把 v2 和能力边界讲清楚，并且让 AI 能可靠地使用它”。**

---

## 1. 硬事实（有据可查）

| # | 事实 | 证据 |
| --- | --- | --- |
| F1 | CWS API **v1 已于 2026-10-15 停止支持**，之后必须用 v2 | [Chrome for Developers: Introducing the Chrome Web Store API](https://developer.chrome.com/blog/cws-api-v2)、[v1 归档页告警](https://developer.chrome.com/docs/webstore/api/v1.md.txt) |
| F2 | 对方**仍在用 v1.1**：`PUT /upload/chromewebstore/v1.1/items/{id}`、`POST /chromewebstore/v1.1/items/{id}/publish` | 其 `src/cws.ts`；**`src/` 最后一次提交是 2022-06-06**（其后仅依赖更新） |
| F3 | 对方团队**知情但未迁移**：issue #632「Google shuts off the v1 API on October 15 2026」于 **2026-11-24 直接关闭，0 条评论**；关闭后 `src/` 仍无 v2 改动（仍停在 2022-06-06） | [issue #632](https://github.com/MobileFirstLLC/cws-publish/issues/632) |
| F4 | v2 **官方支持服务账号**；v1 时代对服务账号是"未测试" | [API 总览: Service accounts](https://developer.chrome.com/docs/webstore/api.md.txt)；对方 README FAQ#2 自述 untested |
| F5 | 对方 GitHub Action 定义 `runs.using: 'node16'`，而 GitHub Actions 已弃用 Node 16 运行时（较新的 runner 已不再内置） | 其 `action.yml` |
| F6 | 对方 CLI 把 `client_id`、`client_secret`、`refresh_token` 作为**位置参数**传，密钥会出现在进程参数、shell 历史与 CI 日志里 | 其 `src/upload.ts`、`src/publish.ts`、README 示例 |
| F7 | v2 的可用面远大于上传+发布：`fetchStatus`、`fetchReviews`、`getRatingSummary`、`queryMetrics`、`rollback`、`setPublishedDeployPercentage`、`cancelSubmission` | v2 Discovery Document（`https://chromewebstore.googleapis.com/$discovery/rest?version=v2`） |
| F8 | v2 支持 `STAGED_PUBLISH` 与 `deployInfos`（初始投放比例）、`blockOnWarnings`、`skipReview` | `PublishItemRequest` schema |
| F9 | npm 上已有 `cws-mcp`（MCP server，2.0.13） | npm registry 搜索 |
| F10 | 工具自身的单次能力上限：需要上传后另有等待异步处理的轮询（`lastAsyncUploadState`），而我们已实现 | 我们 `src/api.mjs` |

**对 F1–F3 的判断**：在 2026-10-15 之后，对方的 CLI 与 Action 对真实 API 基本只会失败。对方生态位是"能用的旧工具 × 已死的 API"。这既是我们的窗口，也是警示：**只做一个"更好看的同类工具"没有意义，必须把 v2 + 边界 + AI 三者同时讲清楚。**

---

## 2. 逐项对比

图例：✅ 已具备　⚠️ 部分具备　❌ 缺失

| 维度 | 对方 MobileFirstLLC | 我们当前 | 差距判断 |
| --- | --- | --- | --- |
| API 版本 | v1.1（已关停） | ✅ v2 | **决定性优势**，但文档要主动点明 |
| 认证 | OAuth refresh token，3 个参数 | ✅ 服务账号 / access token，文件或环境变量 | 我们更好：免刷新、可多项目复用 |
| 密钥传递 | ❌ 位置参数 | ✅ 仅环境变量 / 文件，不入参数 | 安全优势 |
| 命令粒度 | upload / publish / testers | ✅ check、upload、publish、release、status、cancel | 我们多出可诊断性 |
| 发布目标 | `--testers`（publishTarget） | ❌ 无测试者发布目标 | **对方有、我们无**，需评估 v2 是否提供等价能力 |
| GitHub Action | ✅ 有（但 node16） | ❌ 无 | **对方的头号分发入口**，是真实差距 |
| 非 GitHub CI 示例 | ✅ GitLab/Travis | ⚠️ 仅一页 README | 文档差距 |
| 指标 / 评论 / 评分 | ❌ | ❌（客户端未实现） | 双方都缺；这是 v2 独有的差异化空间 |
| 回滚 / 部署比例 | ❌ | ❌ | 同上；`rollback` 需要 4 个必填字段，适合做"半自动" |
| 仓库内脚手架 | ❌ | ✅ `cws init`（配置模板 + skill） | 我们更好 |
| Agent 集成 | ❌ 完全没有 | ⚠️ 有 SKILL.md，但只能"读文档 + grep 日志" | **主战场，见第 4 节** |
| 测试 | mocha + 桩，依赖第三方库 | ✅ 34 个用例、零依赖、含真实 HTTP 往返 | 我们更好 |
| 依赖面 | commander + google-auth-library + superagent | ✅ 零依赖 | 供应链与审计优势 |

---

## 3. "能做得比它好"的清单（按证据强度排序）

### 3.1 已经是事实优势，只需要讲出来

1. **v2 是唯一能用的版本**（F1–F3）。建议 README 顶部放一句"v1 已于 2026-10-15 关停"，配迁移说明与指向 Google 公告的链接。竞品的存量用户会自己搜过来。
2. **服务账号是官方推荐路径**（F4）。竞品把服务账号标为 untested，我们应当把"一次配置、全 publisher 通用、不过期"当作核心卖点，并把配置流程做成可复制的最小步骤。
3. **凭据永不进命令行**（F6）。对 AI 尤其关键：agent 会频繁拼命令，位置参数密钥几乎必然泄漏进日志。

### 3.2 值得补的"功能对等项"（对方有、我们无）

4. **GitHub Action**。对方最省事的一步是 `uses: mobilefirstllc/cws-publish@latest` + 5 个 `with`。我们可以用 composite action（`action.yml`，两行 `npm i -g` + `cws release`）拿回同等体验，且没有 node16 问题。
5. **非 GitHub CI 的最小示例**（GitLab、Travis、Bitbucket、buildkite 各 10 行）。这是纯文档收益。

### 3.3 对方结构上做不到、我们能做的（v2 独有）

6. **`cws metrics`**：`queryMetrics` 支持 `installs` / `users` / `uninstalls` / `impressions` / `page-views` / `-7d`，可按 `os`、`country`、`language`、`app-version` 等维度切分（F7）。对"发布之后效果如何"这类问题，这是唯一权威来源。
7. **`cws reviews` / `cws rating`**：`fetchReviews`、`getRatingSummary`，把评分和差评主题作为"下线/回滚决策"的输入。
8. **`cws rollback`**：`rollback` 需要 `targetCrxVersion`、`rollbackReason`、`newVersion`，且有 `validateOnly` 干跑。适合做成"先 validate 再执行"的两步命令，既安全又适合 agent 使用。
9. **`cws deploy-percentage`**：`setPublishedDeployPercentage` 与 `--staged` 配合，才能构成真正的分阶段发布。

> 注意：6–9 都是 **写入或计费无关的只读或半破坏性操作**，实现时必须保留"先看状态、再执行"的护栏，不能因为要"做得比它多"而削弱安全边界。

---

## 4. 给 AI 使用（本次核心，按"结构化输出优先"定调）

现状：我们有多模态文档（SKILL.md + INSTALL.md），但 agent 真正依赖的是**输出的可解析性**与**失败的可恢复性**。当前实现有三处会让 AI 不可靠：

| 问题 | 现状（代码位置） | 对 AI 的后果 |
| --- | --- | --- |
| 成功输出是人读文本 | `printStatus` 逐行 `log()`（`src/cli.mjs`） | AI 只能猜字段，`--json` 只覆盖部分命令 |
| 错误是裸字符串 | `StoreError` 只带 `HTTP 404: NOT_FOUND: ...`（`src/api.mjs`） | AI 无法判断"该改配置还是该重试" |
| 无稳定错误码 | 退出码只有 0/1/2 | AI 无法按错误类型分支处理 |

### 4.1 建议的目标形态：`--json` 全命令覆盖 + 稳定错误契约

```jsonc
// 成功：cws status --json
{ "ok": true, "command": "status", "data": { "itemId": "...", "published": {...}, "submitted": {...} } }

// 失败：任何命令 --json 时的 stderr 结构化（退出码非 0）
{ "ok": false,
  "error": { "code": "PUBLISHER_FORBIDDEN", "status": 403, "reason": "PERMISSION_DENIED",
             "message": "...", "hint": "把服务账号邮箱加入 Developer Dashboard → Account" } }
```

设计约束：

- **`code` 稳定、可枚举**（如 `NO_CREDENTIALS`、`AUTH_FAILED`、`PUBLISHER_FORBIDDEN`、`ITEM_NOT_FOUND`、`ITEM_NOT_PUBLISHED`、`VERSION_NOT_INCREASED`、`UPLOAD_REJECTED`、`UPLOAD_TIMEOUT`、`REVIEW_PENDING`、`API_DEPRECATED`）。
- **`hint` 是给人看的修复建议**，AI 可以直接转述，不必自己编。
- **退出码与 code 分离**：退出码保持粗粒度（0/1/2）兼容 shell，细节靠 `code`。
- 默认输出保持现状（人读），`--json` 才切换——**不破坏已有脚本**。

### 4.2 `cws explain`：把"为什么是你"讲清楚

面向人和 AI 的只读命令：连不上凭据时告诉差哪一项、403 时告诉是账号还是 publisher、版本未递增时告诉当前已发布版本。它是 `check` 的"自然语言补充"，两者共用同一份错误映射。

### 4.3 Agent 侧需要补齐的三件事

1. **机器可读的 `--json` + 错误码**（4.1）——优先级最高。
2. **SKILL.md 里的"决策表"**：把常见失败与下一步动作写成表，agent 不必推理。
3. **幂等与安全默认**：`release` 前自动 `status`，版本未递增时直接拒绝并给出明确 code（而不是把 API 的错误透传）。

> **不推荐现在做 MCP server**：npm 上已有 `cws-mcp`（F9），而 MCP 只能包一层 CLI；在"结构化输出"没打好之前做 MCP，等于把不可靠的输出暴露给更多客户端。

---

## 5. 建议的路线图（含验收标准）

| 优先级 | 工作项 | 验收标准 | 风险 |
| --- | --- | --- | --- |
| ~~P0~~ ✅ | `--json` 全命令 + 稳定错误码 | 已实现：`{ ok, command, data }` / `cws:json {...}`，14 个 `code`，40 个用例 | 已交付 |
| ~~P0~~ ✅ | README 顶部 v1 关停说明 + 迁移指引 | 已实现；另加「For agents and scripts」契约小节 | 已交付 |
| ~~P1~~ ✅ | GitHub composite Action | 已实现：action.yml + v1 标签；本地模拟覆盖成功/403/崩溃三种路径 | 已交付 |
| ~~P1~~ ⚠️ | `cws explain` + 错误 `hint` | `hint` 已随每个 `code` 输出（无凭据/403/超时等）；独立 `explain` 命令暂不需要 | 大部分已交付 |
| P2 | `metrics` / `reviews` / `rating` | 对真实 item 拉到数据；无数据时返回空而非报错 | 中（需要真实凭据验证字段） |
| P2 | `rollback`（validateOnly 两步） | 干跑不改变线上；正式执行需显式确认 | **高**：破坏性 |
| P3 | `deploy-percentage` + 分阶段发布 | 与 `--staged` 联动；有回退路径 | 中 |
| P3 | MCP server | 仅在 P0 完成、错误契约稳定后评估 | 低 |

---

## 6. 已决事项

1. ~~测试者发布目标~~ → **放弃**（v2 无等价入口，dashboard 手动处理）。
2. ~~是否改名~~ → **`cws-release`**（`cws-release` 被 npm 以“与 cws-publish 太相似”拒绝）；命令名仍为 `cws`。
3. ~~`rollback` 是否纳入~~ → **放弃**（破坏性，不在路线图内）。

剩余待决：`metrics`/`reviews`/`rating`（P2）是否需要真实凭据联调后再上线。
