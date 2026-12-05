---
title: 错误码说明 — cws-release
description: cws-release 的 14 个稳定错误码、含义、修复方式与重试建议。
---

# 错误码说明

[English](/cws-release/errors.html) · **简体中文**

配合 `--json` 使用时，每次失败都会向 stderr 写一行：

```
cws:json {"ok":false,"error":{"code":"…","status":403,"reason":"…","message":"…","hint":"…"}}
```

请对 `error.code` 分支——它的含义永不改变，新增错误码是兼容性变更。`status` 和 `reason`
来自 Google；`message` 给人看；`hint` 是我们接下来会尝试的修复方式。

提取方式：

```sh
cws release --json 2>err.log || sed -n 's/^cws:json //p' err.log | jq -r .error.code
```

| `code` | 含义 | 通常的修复方式 |
| --- | --- | --- |
| `NO_CREDENTIALS` | 未配置密钥或令牌 | 设置 `CWS_SERVICE_ACCOUNT_FILE` 或 `CWS_ACCESS_TOKEN` |
| `CREDENTIALS_UNREADABLE` | 密钥文件缺失，或不是合法 JSON | 粘贴完整密钥文件；经 shell 或 CI 变量传递的 `private_key` 通常会丢失换行 |
| `AUTH_FAILED` | Google 拒绝了凭据（HTTP 401） | 访问令牌约 1 小时过期，重新换取一次。连续两次失败说明密钥本身有问题 |
| `PUBLISHER_FORBIDDEN` | 账号对该条目无权限（HTTP 403） | 在开发者后台 **Settings → Management** 区块加入服务账号邮箱；检查 `publisherId`。未启用 Chrome Web Store API 也会表现为这个 403 |
| `ITEM_NOT_FOUND` | `itemId`/`publisherId` 错误，或条目不存在（HTTP 404） | 修正 `.cws.json`；条目必须已在商店中存在 |
| `ITEM_STATE_CONFLICT` | 条目状态阻止了本次请求（HTTP 409 / `FAILED_PRECONDITION`） | 运行 `cws status`，按它打印的状态处理 |
| `RATE_LIMITED` | 商店限流（HTTP 429） | 退避后重试一次 |
| `API_ERROR` | 未归类的商店错误 | 读取信封里的 `status` 和 `reason` |
| `UPLOAD_REJECTED` | 商店拒绝了包（上传 `FAILED`） | 把 manifest 版本号提高到已发布版本之上；检查 manifest 和包大小 |
| `UPLOAD_TIMEOUT` | 异步上传未在限期内完成 | 先到后台确认处理状态；不要直接重传。确认仍在处理时可增大 `--timeout` 后等待 |
| `MISCONFIGURED` | `.cws.json` 非法或不完整 | 填写 `publisherId` 和 `itemId` |
| `INVALID_PACKAGE` | zip 缺失、有歧义，或不是 zip | 先构建产物，或传入精确路径 |
| `USAGE` | 命令行无法解析 | 修正参数；退出码为 2 |
| `INTERNAL` | 意外故障 | 设置 `CWS_DEBUG=1` 重跑以获取堆栈 |

## 退出码

对 shell 保持粗粒度：`0` 成功、`1` 失败、`2` 用法错误。细节看 `error.code`。

## 给 agent 的重试策略

- **不要重试**：`NO_CREDENTIALS`、`CREDENTIALS_UNREADABLE`、`MISCONFIGURED`、
  `INVALID_PACKAGE`、`USAGE`、`ITEM_NOT_FOUND`——重试不会改变结果，仓库或环境必须改动。
- **退避后重试一次**：`RATE_LIMITED`。
- **重新换取令牌后重试一次**：`AUTH_FAILED`。
- **不要盲目重试** `UPLOAD_TIMEOUT`——重复上传可能导致重复提交。应上报，并建议调大
  `--timeout`。
- **只上报、不重试**：`UPLOAD_REJECTED`、`PUBLISHER_FORBIDDEN`、`ITEM_STATE_CONFLICT`
  ——都需要人工决策。

## 成功时的结构

```jsonc
{ "ok": true, "command": "release", "data": { "upload": {…}, "publish": {…}, "status": {…} } }
```

`data` 里是未经改动的原始 API 响应。对 `release` 而言，`data.status` 是条目最终状态：
`publishedItemRevisionStatus.state === "PUBLISHED"` 才表示已上线。
