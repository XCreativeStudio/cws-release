---
title: cws-release 中文站
description: 从终端、CI 或 AI 助手发布 Chrome 扩展，使用 Chrome Web Store API v2。
---

# cws-release

**从终端、CI，或让 AI 助手，发布 Chrome 扩展。**

每次发版不用再在开发者后台里点来点去。`cws` 上传你的 zip、提交审核，并告诉你商店的
真实状态——或者它拒绝的准确原因。一个 Node CLI，零依赖。

需要 **Node.js 22 或更新版本**，且扩展条目已在 Chrome Web Store 创建。首次创建条目、商店信息和隐私问卷仍需在开发者后台手动完成。

```sh
npm i -D cws-release       # 在扩展仓库中安装
npx cws-release init       # 生成 .cws.json 和 agent skill
# 完成下方的一次性 Google 授权并填写 .cws.json
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
npx cws-release check      # 两个 ID 都填好后也会验证商店访问
npx cws-release release --staged  # 审核通过后再手动上线
```

**简体中文** · [English](/cws-release/)

---

## 它做什么

| 命令 | 作用 |
| --- | --- |
| `cws init` | 在仓库中写入 `.cws.json` 模板和 agent skill |
| `cws check` | 验证密钥；配置两个 ID 后再验证商店访问 |
| `cws upload [zip]` | 上传包，然后等待异步处理完成 |
| `cws publish` | 把已上传的包提交审核 |
| `cws release [zip]` | 一步完成 上传 → 提交审核 → 状态 |
| `cws status` | 已发布和已提交的版本状态 |
| `cws cancel` | 取消正在审核中的提交 |

API 无法创建新条目：首次上传、商店信息、隐私问卷和可见性都需要在开发者后台手动完成。
之后的一切都可以脚本化。

## 为什么用它

**零依赖。** Node ≥ 22 用 `node:crypto` 自签服务账号 JWT，用内置 `fetch` 发请求。
除了那 15 个你能逐行读完的文件，没有别的东西要安装或审计。

**服务账号，不是 refresh token。** 一把密钥在后台加一次，该发布者下所有条目通用，
且不会过期。没有浏览器往返，没有 token 刷新管道。

**诚实的输出。** `publish` 返回的是审核状态，不是"已上线"。CLI 打印商店的真实状态，
不编造，所以 `status` 是"到底上线了吗"的可信答案。

**为 AI 设计。** 一条命令装好 skill，底层 CLI 用 JSON 作答、错误码稳定——
见[配合 AI 助手使用](#配合-ai-助手使用)。

```sh
$ cws release --json 2>err.log
cws:json {"ok":false,"error":{"code":"PUBLISHER_FORBIDDEN","status":403,
  "reason":"PERMISSION_DENIED","message":"HTTP 403: …",
  "hint":"Add the service-account email in the Developer Dashboard under Settings, in the Management section, then check publisherId in .cws.json."}}
```

**不只是 CLI，还有 skill。** [`SKILL.md`](https://github.com/XCreativeStudio/cws-release/blob/main/SKILL.md)
随包提供 agent 需要的操作流程和护栏——什么时候该停、什么绝不能重试、哪些状态意味着
"等人工处理"。

## 安装

| 你的情况 | 用 | 版本固定在哪 |
| --- | --- | --- |
| 维护多个扩展 | `npm i -D cws-release`，然后 `npx cws-release <命令>` | 每个仓库的 `package.json` + lockfile |
| 试用或临时发布 | `npx cws-release <命令>` | 不固定；每次使用最新版本 |
| 发布流水线 | `uses: XCreativeStudio/cws-release@v1` | 标签 |

用 dev dependency 时，每个仓库固定自己的版本，升级一个扩展不会影响另一个，CI 装的正是
你测过的那个。全局安装不固定任何版本——那台机器上所有项目共用一个版本。其他安装方式见 [INSTALL.md](https://github.com/XCreativeStudio/cws-release/blob/main/INSTALL.md)。

## 凭据

`publisherId` 和 `itemId` 写进 `.cws.json` 并提交；密钥永远不要提交。`init` 默认使用 `.output/*-chrome.zip`，若你的构建产物不同，请把 `zip` 改成实际路径。

```json
{
  "publisherId": "…",
  "itemId": "…",
  "zip": ".output/*-chrome.zip"
}
```

```sh
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"   # 本地
export CWS_SERVICE_ACCOUNT="$(cat key.json)"                               # CI 密钥
```

### 一次性配置

每个发布者账号做一次，不是每个扩展做一次。有四处状态必须一致，任一处不一致都表现为
同一个 `PUBLISHER_FORBIDDEN`（403）——所以按顺序排查：

1. **在 Google Cloud 项目里启用 Chrome Web Store API**：
   <https://console.cloud.google.com/apis/library/chromewebstore.googleapis.com>。
   先选对项目；没启用时请求是在调用阶段失败，而不是认证阶段。

   ![Chrome Web Store API 产品页与启用按钮](../assets/enable-api.webp)

2. **创建服务账号**，不授予 IAM 角色，然后 **Keys → Add key → JSON**。将密钥移出下载目录并放在仓库之外：

   ```sh
   mkdir -p ~/.config/cws
   mv ~/Downloads/<project>-<hex>.json ~/.config/cws/service-account.json
   chmod 700 ~/.config/cws
   chmod 600 ~/.config/cws/service-account.json
   ```

3. **在[开发者后台][dashboard]授权它**，位置是 **Settings → Management** 区块（不是
   **Account → Profile**，那里只有显示名和联系邮箱）。粘贴
   `…@….iam.gserviceaccount.com` 邮箱。真正授予权限的是这一步。

   ![Settings 页 Management 区块里的 Service account 表格](../assets/service-account.webp)

4. **从同一个 Settings 页取两个标识符**——Profile 区的 **Publisher ID**，以及 32 位
   的 **item ID**。它们按发布者区分，不要复用别人项目的值。

   ![Settings 页 Profile 区的 Publisher ID 字段](../assets/publisher-id.webp)

发布者账号需要开启两步验证，且一个发布者只接受一个服务账号。密钥是该发布者下所有条目的长期凭据：不要提交、不要放进 `.cws.json`；若有泄漏，去 Google Cloud 删除并新建一个——后台那条记录绑定的是邮箱，不用改。

设置密钥路径并验证：

```sh
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
npx cws-release check
```

`check` 在两个 ID 都已填写时验证商店访问；只设置密钥时只验证认证。

菜单文字会跟随控制台语言，谷歌也会不时调整这些页面；如果布局对不上，就认 API 名字、
**Management** 区块和 **Profile** 字段，而不是具体的像素位置。

## 配合 AI 助手使用

### 第一步：安装 skill

```sh
npx skills add XCreativeStudio/cws-release
```

[`skills`][skills-cli] 是跨 agent 的 skill 安装器，支持 Claude Code、Codex、Cursor、
Copilot 等 70+ 种助手。它会把仓库克隆到 `.agents/skills/chrome-web-store-publish/`，
并为检测到的每个助手建好软链接，不需要其他配置。

这一步同时装好两样东西：**`SKILL.md`**（助手阅读的操作流程与护栏）和**一份可运行的
CLI**，位于 `.agents/skills/chrome-web-store-publish/cws.mjs`。助手可以离线直接运行：

```sh
node .agents/skills/chrome-web-store-publish/cws.mjs check
```

更想走 npm？`npm i -D cws-release && npx cws-release init` 会把同一个 skill 写进同一个
目录，适合不想克隆仓库的项目。

### 第二步：助手拿到的是 JSON，不是日志

所有命令支持 `--json`。成功时向 stdout 写一个信封；进度写 stderr。

```jsonc
{ "ok": true, "command": "release", "data": { "upload": {…}, "publish": {…}, "status": {…} } }
```

失败时 stderr 只写一行，带前缀，便于在进度文本中定位：

```sh
cws:json {"ok":false,"error":{"code":"PUBLISHER_FORBIDDEN","status":403,
  "reason":"PERMISSION_DENIED","message":"HTTP 403: …",
  "hint":"Add the service-account email in the Developer Dashboard under Settings, in the Management section, then check publisherId in .cws.json."}}
```

助手用 `sed -n 's/^cws:json //p'` 提取，然后对 `error.code` 分支——它的含义永不改变：

| `code` | 通常的修复方式 |
| --- | --- |
| `NO_CREDENTIALS` | 设置 `CWS_SERVICE_ACCOUNT_FILE` 或 `CWS_ACCESS_TOKEN` |
| `PUBLISHER_FORBIDDEN` | 在后台加入服务账号；检查 `publisherId` |
| `UPLOAD_REJECTED` | 把 manifest 版本号提高到已发布版本之上 |

### 第三步：拦住错误发布的护栏

`SKILL.md` 告诉助手什么绝对不能做：商店拒绝的包不要重试；上传超时后不要重新上传
（可能重复提交）；除非 `fetchStatus` 返回 `PUBLISHED`，否则不要报告"已上线"；绝不
打印密钥。

全部 14 个错误码的含义与重试建议：[错误码说明](/cws-release/zh-CN/errors.html)。

## CI

作为 GitHub Action——它会安装 CLI、检查 Node 版本，并把 JSON 信封暴露为 `result`、
失败码暴露为 `code`：

```yaml
- uses: actions/checkout@v4
- uses: actions/setup-node@v4
  with:
    node-version: 22
- uses: XCreativeStudio/cws-release@v1
  with:
    command: release
    zip: .output/*-chrome.zip
  env:
    CWS_SERVICE_ACCOUNT: ${{ secrets.CWS_SERVICE_ACCOUNT }}
```

凭据不是输入项：放进步骤的 `env`，这样不会出现在 action 的已解析输入日志里。

## 它不做什么

v2 API 提供的能力多于本 CLI 调用的。未实现：`fetchReviews`、`getRatingSummary`、
`queryMetrics`、`rollback`、`setPublishedDeployPercentage`。

同样不在 API 范围内、只能后台操作：创建新条目、编辑商店信息、截图、隐私问卷、可见性和定价。

## 路线图

| 状态 | 项目 |
| --- | --- |
| ✅ | v2 API、服务账号认证、`upload` / `publish` / `release` / `status` / `cancel` |
| ✅ | 全命令 `--json`，14 个稳定错误码 |
| ✅ | 带 `result` / `code` 输出的 GitHub Action |
| ✅ | `cws init`：一步完成仓库配置和 agent skill |
| 下一步 | `metrics`、`reviews`、`rating`（需要真实凭据联调字段） |
| 更晚 | `deploy-percentage` 分阶段投放 |

不计划：`rollback`——它能破坏线上列表，错误的回滚比手动回滚更糟。

## 相关链接

- [源码与 issue](https://github.com/XCreativeStudio/cws-release)
- [npm 包](https://www.npmjs.com/package/cws-release)
- [Chrome Web Store API v2 文档](https://developer.chrome.com/docs/webstore/api)

[skills-cli]: https://github.com/vercel-labs/skills
[dashboard]: https://chrome.google.com/webstore/devconsole

> **API 版本。** 本项目只使用 Chrome Web Store API v2
> （`chromewebstore.googleapis.com/v2`），即当前版本。如果你在评估更早的工具，
> 先确认它面向哪个 API，再决定是否依赖它。
