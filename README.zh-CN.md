# cws-release

从终端、CI，或让 AI 助手，用 **Chrome Web Store API v2** 发布 Chrome 扩展——
一个零依赖的 Node CLI。

[English](README.md) · **简体中文** · [项目主页](https://xcreativestudio.github.io/cws-release/)

每次发版不用再在开发者后台里点来点去。`cws` 上传你的 zip、提交审核，并告诉你
商店的真实状态——或者它拒绝的准确原因。

## 快速开始

```sh
npm i -D cws-release       # 在你的扩展仓库里
npx cws-release init       # 一次性：生成 .cws.json + agent skill

export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
npx cws-release check      # 三秒内验证凭据可用
npx cws-release release    # 上传 → 提交审核 → 打印状态
```

前置条件（`check` 会告诉你还差什么）：条目已在商店中存在、发布者已开启两步验证、
服务账号已加入[开发者后台](https://chrome.google.com/webstore/devconsole)的
**Account** 页。API 无法创建新条目——首次上传和商店信息页需手动完成。

## 为什么用它

- **零依赖。** Node ≥ 22 用 `node:crypto` 自签服务账号 JWT，用内置 `fetch` 发请求；
  没有东西需要安装或审计。
- **服务账号，不是 refresh token。** 一把密钥在后台加一次，该发布者下所有条目通用，
  且不会过期。
- **诚实的输出。** `publish` 返回的是审核状态而不是"已上线"；CLI 打印商店的真实状态，
  不编造。
- **为 AI 设计。** 一条命令装好 skill（`npx skills add XCreativeStudio/cws-release`），
  底层 CLI 用 JSON 作答、错误码稳定——见[配合 AI 助手使用](#配合-ai-助手使用)。

## 安装

| 你的情况 | 用 | 版本固定在哪 |
| --- | --- | --- |
| **维护多个扩展** | `npm i -D cws-release`，然后 `npx cws-release <命令>` | 每个仓库的 `package.json` + lockfile |
| 只有一个扩展，或试用 | `npm i -g cws-release` | 你的机器 |
| 发布流水线 | `uses: XCreativeStudio/cws-release@v1` | 标签 |

用 dev dependency 时，每个仓库固定自己的版本，升级一个扩展不会影响另一个，CI 装的
正是你测过的那个。全局安装不固定任何版本——那台机器上所有项目共用一个版本。
[INSTALL.md](INSTALL.md) 对比了全部四种方式，包括从 agent skill 目录运行。

没有构建步骤，本仓库内部也不需要 `npm install`。

## 配置

把标识符（不是密钥）提交进 `.cws.json`（`init` 会生成模板）：

```json
{
  "publisherId": "…",
  "itemId": "…",
  "zip": ".output/*-chrome.zip"
}
```

`itemId` 是 32 位的扩展 ID；`zip` 可以是单个 `*`/`?` 通配符，因为构建产物通常带版本号。
让 CLI 找到密钥：

```sh
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"   # 本地
export CWS_SERVICE_ACCOUNT="$(cat key.json)"                               # CI 密钥
export CWS_ACCESS_TOKEN="$(gcloud auth print-access-token \
  --scopes=https://www.googleapis.com/auth/chromewebstore)"                # 短期令牌
```

环境变量覆盖配置文件；`--zip` 覆盖两者。`CWS_PUBLISHER_ID`、`CWS_ITEM_ID`
（`CWS_EXTENSION_ID` 也可）、`CWS_ZIP`、`CWS_PUBLISH_TYPE` 覆盖对应字段。

## 命令

| 命令 | 作用 |
| --- | --- |
| `cws init` | 在当前仓库写入 `.cws.json` 模板和 agent skill |
| `cws check` | 换取令牌并调用 `fetchStatus`；区分"密钥已配置"和"密钥可用" |
| `cws upload [zip]` | 上传包，然后等待异步处理完成 |
| `cws publish` | 把已上传的包提交审核 |
| `cws release [zip]` | 一步完成 上传 → 提交审核 → 状态 |
| `cws status` | 已发布和已提交的版本状态 |
| `cws cancel` | 取消正在审核中的提交 |

参数：`--staged`（`STAGED_PUBLISH`）、`--live`（`DEFAULT_PUBLISH`）、
`--block-on-warnings`、`--json`、`--timeout <ms>`、`--config <path>`、
`--api <url>`、`--force`（配合 `init`）。

"到底上线了吗"——用 `status` 回答：`publishedItemRevisionStatus` 里的
`PUBLISHED` 才算已上线，其余都还在审核中。

## 配合 AI 助手使用

安装 skill——[skills CLI][skills-cli] 支持 Claude Code、Codex、Cursor、Copilot 等 70+ 种助手：

```sh
npx skills add XCreativeStudio/cws-release
```

它会把内容装到 `.agents/skills/chrome-web-store-publish/`，同时带上**操作流程**
（[`SKILL.md`](SKILL.md)）和**一份可运行的 CLI**，所以助手可以离线执行
`node .agents/skills/chrome-web-store-publish/cws.mjs check`。

之后 CLI 用 JSON 而非日志作答。成功写 stdout；进度行写 stderr。

```jsonc
// cws release --json      (stdout)
{ "ok": true, "command": "release", "data": { "upload": {…}, "publish": {…}, "status": {…} } }
```

失败时 stderr 恰好写一行结构化数据，带前缀，便于在进度行中定位：

```sh
cws:json {"ok":false,"error":{"code":"PUBLISHER_FORBIDDEN","status":403,
  "reason":"PERMISSION_DENIED","message":"HTTP 403: PERMISSION_DENIED: …",
  "hint":"Add the service-account email under Account in the Developer Dashboard, and check publisherId in .cws.json."}}
```

用 `sed -n 's/^cws:json //p'` 提取，然后对 `error.code` 分支——它的含义永不改变。
最常见的几个：

| `code` | 通常的修复方式 |
| --- | --- |
| `NO_CREDENTIALS` | 设置 `CWS_SERVICE_ACCOUNT_FILE` 或 `CWS_ACCESS_TOKEN` |
| `PUBLISHER_FORBIDDEN` | 在后台加入服务账号；检查 `publisherId` |
| `UPLOAD_REJECTED` | 把 manifest 版本号提高到已发布版本之上 |

全部 14 个错误码的完整含义与修复方式见 [docs/errors.md](docs/errors.md)。退出码对
shell 保持粗粒度——`0` 成功、`1` 失败、`2` 用法错误——`data` 里的字段是未经改动的
原始 API 响应。

## CI

作为 GitHub Action——它会安装 CLI、检查 Node 版本，并把 JSON 信封暴露为 `result`、
把失败码暴露为 `code`：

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

输入：`command`、`zip`、`staged`、`block_on_warnings`、`timeout`、`json`、
`cli_version`。凭据**不是**输入项——放进步骤的 `env`，这样它们不会出现在 action
的已解析输入日志里。

其他 CI 系统见 [docs/ci.md](docs/ci.md)。

## 本 CLI 能做与不能做

已实现：`upload`、`publish`（DEFAULT 与 STAGED）、`fetchStatus`、`cancelSubmission`。

未实现：`fetchReviews`、`getRatingSummary`、`queryMetrics`、`rollback`、
`setPublishedDeployPercentage`。v2 API 提供了它们，但本 CLI 不调用——路线图见
[项目主页](https://xcreativestudio.github.io/cws-release/)。

API 边界之外、需要在后台手动完成的：创建新条目、编辑商店信息、截图、隐私问卷、
可见性和定价。

## 开发

```sh
node --test
```

测试覆盖 JWT 签名、配置优先级、上传/发布请求结构、异步轮询、错误映射、JSON 错误契约，
以及针对本地服务器的真实 HTTP 往返。无需任何凭据。

[skills-cli]: https://github.com/vercel-labs/skills

## 许可证

MIT
