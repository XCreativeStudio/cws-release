---
title: cws-release 中文站
description: 从终端、CI 或 AI 助手发布 Chrome 扩展，使用 Chrome Web Store API v2。
---

# cws-release

**从终端、CI，或让 AI 助手，发布 Chrome 扩展。**

每次发版不用再在开发者后台里点来点去。`cws` 上传你的 zip、提交审核，并告诉你商店的
真实状态——或者它拒绝的准确原因。一个 Node CLI，零依赖。

```sh
npm i -D cws-release       # 在你的扩展仓库里
npx cws-release init       # 一次性：生成 .cws.json 和 agent skill
npx cws-release check      # 三秒内验证凭据可用
npx cws-release release    # 上传 → 提交审核 → 打印状态
```

**简体中文** · [English](/)

---

## 它做什么

| 命令 | 作用 |
| --- | --- |
| `cws init` | 在仓库中写入 `.cws.json` 模板和 agent skill |
| `cws check` | 换取令牌并调用 `fetchStatus`；区分"密钥已配置"和"密钥可用" |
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

**为 AI 设计。** 所有命令支持 `--json`，返回 `{ ok, command, data }`；失败返回稳定的
`error.code` 和修复提示，带前缀写在 stderr 上，便于在进度行中定位。不需要爬日志。

```sh
$ cws release --json 2>err.log
cws:json {"ok":false,"error":{"code":"PUBLISHER_FORBIDDEN","status":403,
  "reason":"PERMISSION_DENIED","message":"HTTP 403: …",
  "hint":"Add the service-account email under Account in the Developer Dashboard, and check publisherId in .cws.json."}}
```

**不只是 CLI，还有 skill。** [`SKILL.md`](https://github.com/XCreativeStudio/cws-release/blob/main/SKILL.md)
随包提供 agent 需要的操作流程和护栏——什么时候该停、什么绝不能重试、哪些状态意味着
"等人工处理"。

## 安装

| 你的情况 | 用 | 版本固定在哪 |
| --- | --- | --- |
| 维护多个扩展 | `npm i -D cws-release`，然后 `npx cws-release <命令>` | 每个仓库的 `package.json` + lockfile |
| 只有一个扩展，或试用 | `npm i -g cws-release` | 你的机器 |
| 发布流水线 | `uses: XCreativeStudio/cws-release@v1` | 标签 |

用 dev dependency 时，每个仓库固定自己的版本，升级一个扩展不会影响另一个，CI 装的正是
你测过的那个。全局安装不固定任何版本——那台机器上所有项目共用一个版本。

## 凭据

标识符写进 `.cws.json` 并提交；密钥永远不要提交：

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

完整配置：在 Google Cloud 启用 **Chrome Web Store API**，创建服务账号，下载 JSON 密钥，
然后在[开发者后台](https://chrome.google.com/webstore/devconsole)的 **Account** 页加入
服务账号邮箱。发布者账号需要开启两步验证。

## 给 AI 和脚本使用

`--json` 把 CLI 变成接口，而不是日志。成功写 stdout；进度写 stderr。

```jsonc
{ "ok": true, "command": "release", "data": { "upload": {…}, "publish": {…}, "status": {…} } }
```

对 `error.code` 分支——它的含义永不改变：

| `code` | 通常的修复方式 |
| --- | --- |
| `NO_CREDENTIALS` | 设置 `CWS_SERVICE_ACCOUNT_FILE` 或 `CWS_ACCESS_TOKEN` |
| `PUBLISHER_FORBIDDEN` | 在后台加入服务账号；检查 `publisherId` |
| `UPLOAD_REJECTED` | 把 manifest 版本号提高到已发布版本之上 |

全部 14 个错误码的含义与重试建议：[错误码说明](errors/)。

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

> **API 版本。** 本项目只使用 Chrome Web Store API v2
> （`chromewebstore.googleapis.com/v2`），即当前版本。如果你在评估更早的工具，
> 先确认它面向哪个 API，再决定是否依赖它。
