# cws-release

从终端、CI，或让 AI 助手，用 **Chrome Web Store API v2** 发布 Chrome 扩展——
一个零依赖的 Node CLI。

[English](README.md) · **简体中文** · [项目主页](https://xcreativestudio.github.io/cws-release/)

每次发版不用再在开发者后台里点来点去。`cws` 上传你的 zip、提交审核，并告诉你
商店的真实状态——或者它拒绝的准确原因。

## 快速开始

需要 **Node.js 22 或更新版本**，并且扩展条目已在 Chrome Web Store 创建。首次创建条目、填写商店信息和隐私问卷仍需在开发者后台手动完成。

```sh
npm i -D cws-release       # 在扩展仓库中安装
npx cws-release init       # 生成 .cws.json 和 agent skill
# 先完成下方的一次性 Google 授权，并填写 .cws.json 与密钥路径
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
npx cws-release check      # 有两个 ID 时也会验证商店访问权限
npx cws-release release --staged  # 上传并提交审核；审核通过后再手动上线
```

初次配置按这个顺序走：**确认条目已创建 → 启用 API 并授权服务账号 → 填写 `publisherId`、`itemId` 和 zip 路径 → 设置密钥 → 运行 `check` → 发布**。完整步骤见[一次性配置](#一次性配置)，通常只需为每个发布者账号做一次。

`check` 只设置密钥时会验证认证；补齐 `publisherId` 和 `itemId` 后才会验证商店访问。默认 `release` 使用 `DEFAULT_PUBLISH`，审核通过后会自动上线；首次发布建议显式使用 `--staged`。

## 一次性配置

每个**发布者账号**做一次，不是每个扩展做一次。有四处状态必须一致：API 已启用、
密钥、后台里的服务账号条目、`.cws.json`。任一处不一致都会返回
`PUBLISHER_FORBIDDEN`（HTTP 403），即使密钥本身完全正确。**同一个症状，四种可能的
原因**——按下面的顺序走，第一个失败就会告诉你缺的是哪一块。

**1. 在 Google Cloud 项目里启用 Chrome Web Store API：**

<https://console.cloud.google.com/apis/library/chromewebstore.googleapis.com>

点 **Enable**。项目里没启用这个 API 时，请求是在调用阶段被拒的，而不是在认证阶段
——它看起来像权限问题，其实不是。点之前先在控制台顶部的项目选择器里选对项目。

![Google Cloud 里 Chrome Web Store API 的产品页，以及启用按钮](docs/assets/enable-api.webp)

*产品页上的**启用**按钮。菜单文字会跟随控制台语言，谷歌也会不时调整页面布局；如果
界面和这里不同，就找 API 名字和一个启用控件。*

**2. 创建服务账号，不授予任何 IAM 角色：**

<https://console.cloud.google.com/iam-admin/serviceaccounts/create>

起个好认的名字（如 `cws-release`），然后 **Create and continue** → **Continue**
→ **Done**。不要授予角色：权限来自第 4 步，不是 IAM。

**3. 创建并下载 JSON 密钥。** 打开该账号 → **Keys** → **Add key** →
**Create new key** → **JSON**。先把它移出 `~/Downloads` 并收紧权限，再干别的
——见[密钥保护](#密钥保护)：

```sh
mkdir -p ~/.config/cws
mv ~/Downloads/<project>-<hex>.json ~/.config/cws/service-account.json
chmod 700 ~/.config/cws
chmod 600 ~/.config/cws/service-account.json
```

**4. 在开发者后台授权这个服务账号——真正授予权限的是这一步。** 跳过它，任何条目
（真的还是编的）都会返回 `PUBLISHER_FORBIDDEN`：

<https://chrome.google.com/webstore/devconsole>

从侧边栏进入 **Settings** 页。服务账号的填写框在 **Management** 区块里——**不是**
侧边栏 **Account → Profile** 那一组（那里是显示名、联系邮箱、trader 声明和地址）。
粘贴 Google Cloud 控制台里显示的 `…@….iam.gserviceaccount.com` 邮箱并保存；随后它
会出现在表格中，带当天的加入日期。一个发布者只接受**一个**服务账号，且发布者账号
必须已开启两步验证。

![后台 Settings 页，Management 区块里的 Service account 表格](docs/assets/service-account.webp)

***Service account** 表格位于 Settings 页的 **Management** 区块。表中那一行就是该账号，
以邮箱为标识，并带加入日期。谷歌的界面文字可能变，认准区块名而不是某一行的样式。*

**5. 把两个标识符填进 `.cws.json`。** 两者都在 **Settings** 页：

- **Publisher ID** —— Account 组 Profile 区里的一个字段；也出现在该页 URL 的
  `/webstore/devconsole/<publisherId>/settings` 中。
- **Item ID** —— 32 位扩展 ID，来自后台里该条目的 URL，或 `chrome://extensions`。

这些是按发布者区分的值：填你自己的，不要照抄别人项目里的。标识符可以安全提交，
密钥不行。

![Settings 页 Profile 区的 Publisher ID 字段](docs/assets/publisher-id.webp)

***Publisher ID** 是 **Profile** 区里的那个短字段，在显示名和联系邮箱旁边——不在上面
的 **Management** 区块里。图里它做了部分打码；你自己的是一串形如
`7c6b…-…-…-…-…` 的 UUID。*

**6. 让 CLI 找到密钥** —— 写在你要执行发布的 shell 里，或作为 CI 密钥：

```sh
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
```

确保 `.cws.json` 已填写两个标识符后运行 `npx cws-release check`。此时它会换取令牌并调用 `fetchStatus`；若仍返回 `PUBLISHER_FORBIDDEN`，问题在第 4 步或第 5 步，不在密钥。若 ID 尚未填写，`check` 只验证认证，不验证商店访问。

一次性运行也可以完全不用密钥，改用 `CWS_ACCESS_TOKEN`
（`gcloud auth print-access-token --scopes=https://www.googleapis.com/auth/chromewebstore`），
它约一小时后过期。

## 密钥保护

服务账号密钥是该发布者下所有条目的长期凭据。把它当**一个秘密**对待，而不是配置：

- **不要放进仓库。** 放 `~/.config/cws/` 或 CI 密钥变量——绝不放进会被提交的
  `.cws.json`，也绝不粘贴到 issue 或对话里。对话需要"报"密钥时，报它的**路径**和
  账号邮箱即可，两者都不是秘密。
- **目录 `700`、文件 `600`**（即第 3 步的 `chmod`）。谷歌刚把它下载下来就立刻移出
  `~/Downloads`：下载目录会被其他工具同步、索引和扫描。
- **不要在它周围 `set -x`**，也不要给导出它的脚本加 `--verbose`。CLI 从不打印密钥，
  你的 shell 也不该。
- **丢了或泄漏了？** 去 Google Cloud 删掉该密钥（**Keys** → 删除），新建一个，
  再把 `CWS_SERVICE_ACCOUNT_FILE` 指向新文件。后台的那条记录绑定的是账号**邮箱**，
  邮箱不变，所以第 4 步不用重做。
- 作为兜底，每个扩展仓库的 `.gitignore` 可以加一行 `service-account*.json`。兜底不等于
  方案——这个文件本来就不该出现在工作树里。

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
| 试用或临时发布 | `npx cws-release <命令>` | 不固定；使用最新版本 |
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

`publisherId` 和 `itemId` 来自后台的 **Settings** 页（[第 5 步](#一次性配置)）；
`itemId` 是 32 位扩展 ID。`init` 默认写入 `.output/*-chrome.zip`；如果构建产物路径或名称不同，请改成你的 zip 路径。也可使用只匹配一个文件的 `*`/`?` 通配符。

密钥单独通过环境变量指向：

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
| `cws init` | 在当前仓库写入 `.cws.json` 模板和 agent skill；不加 `--force` 时不动已存在的文件 |
| `cws check` | 验证密钥；配置两个 ID 后再验证商店访问 |
| `cws upload [zip]` | 上传包，然后等待异步处理完成 |
| `cws publish` | 把已上传的包提交审核 |
| `cws release [zip]` | 一步完成 上传 → 提交审核 → 状态 |
| `cws status` | 已发布和已提交的版本状态 |
| `cws cancel` | 取消正在审核中的提交 |

参数：`--staged`（审核通过后手动上线）、`--live`（审核通过后自动上线）、
`--block-on-warnings`、`--json`、`--timeout <ms>`（仅用于 `upload`/`release` 的上传等待）、
`--config <path>`、`--api <url>`、`--force`（仅用于 `init`）。多余的位置参数和不适用于当前命令的选项会报用法错误。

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
  "hint":"Add the service-account email in the Developer Dashboard under Settings, in the Management section, then check publisherId in .cws.json."}}
```

用 `sed -n 's/^cws:json //p'` 提取，然后对 `error.code` 分支——它的含义永不改变。
最常见的几个：

| `code` | 通常的修复方式 |
| --- | --- |
| `NO_CREDENTIALS` | 设置 `CWS_SERVICE_ACCOUNT_FILE` 或 `CWS_ACCESS_TOKEN` |
| `CREDENTIALS_UNREADABLE` | 密钥文件不存在或不是合法 JSON——多半是 `private_key` 经 shell 或 CI 变量传递时丢了换行 |
| `AUTH_FAILED` | 重新换取令牌；令牌约一小时有效期，连续两次失败说明密钥本身有问题 |
| `PUBLISHER_FORBIDDEN` | 账号没在后台 **Settings** 页加入，或 `publisherId` 不对。这个 403 也会掩盖"API 未启用"，所以按[第 1–5 步](#一次性配置)顺序排查 |
| `UPLOAD_REJECTED` | 把 manifest 版本号提高到已发布版本之上 |

全部 14 个错误码的完整含义与修复方式见[中文错误码说明](docs/zh-CN/errors.md)。退出码对
shell 保持粗粒度——`0` 成功、`1` 失败、`2` 用法错误——`data` 里的字段是未经改动的
原始 API 响应。

### npm 不可达时

不是每个环境都能从 npm 安装：有些助手只读 skill 目录，隔离的 CI 跑者也可能访问不了
registry。用 `git clone` 或 `npx cws-release init` 都能把同样两个文件放到同一位置，
之后无需安装即可运行 CLI：

```sh
git clone --depth 1 https://github.com/XCreativeStudio/cws-release.git \
  .agents/skills/chrome-web-store-publish
```

全部安装方式的对比见 [INSTALL.md](INSTALL.md)。skill 只是便利——真正的契约是 CLI 和
[一次性配置](#一次性配置)，两者在完全没有助手的终端里同样可用。

### 一次完整运行

把一个 MV3 扩展（构建产物为 `.output/<name>-<version>-chrome.zip`）发布到已拥有该条目
的发布者：

```sh
cd my-extension
npx cws-release init                       # 生成 .cws.json 和 skill
# 从后台 Settings 页填入 publisherId 和 itemId
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"

npx cws-release check                      # 验证凭据和商店访问
npx cws-release upload                     # 通配符匹配唯一 zip，并等待处理完成
npx cws-release publish --staged           # 提交审核，通过后再手动上线
npx cws-release status                     # 当前线上版本与审核中的版本
```

`--staged`（`STAGED_PUBLISH`）适合需要盯着的发版：审核通过后再"上线"是你的明确动作。
`--live`（`DEFAULT_PUBLISH`）则在审核通过后立即上线。条目的首次发版、以及任何改动权限
的版本，都用 `--staged`。CLI 从不声称某个版本已上线——`cws status` 去读商店，由商店
自己说。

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
