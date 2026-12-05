# cws-release

Publish Chrome extensions from the terminal, your CI, or an AI agent — with the
**Chrome Web Store API v2**, from one zero-dependency Node CLI.

**English** · [简体中文](README.zh-CN.md) · [Project site](https://xcreativestudio.github.io/cws-release/)

Stop clicking through the developer dashboard for every release. `cws` uploads
your zip, submits it for review, and tells you the store's real state — or the
exact reason it refused.

## Quick start

```sh
npm i -D cws-release       # in your extension repository
npx cws-release init       # once: writes .cws.json + the agent skill

export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
npx cws-release check      # proves the credentials work, in three seconds
npx cws-release release    # upload -> submit for review -> print the state
```

Prerequisites (`check` will tell you what is missing): the item already exists
in the store, the publisher has 2FA on, and the service account is added under
**Account** in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole).
The API cannot create a new item — the first upload and the listing tabs are
manual.

## Why this one

- **No dependencies.** Node ≥ 22 signs the service-account JWT with `node:crypto`
  and uses the built-in `fetch`; there is nothing to install or audit.
- **Service account, not a refresh token.** One key, added once in the Web Store
  dashboard, covers every item under that publisher and does not expire.
- **Honest output.** `publish` returns a review state, not "live"; the CLI prints
  the store's state instead of inventing one.
- **Built for agents.** One command installs the skill
  (`npx skills add XCreativeStudio/cws-release`), and the CLI underneath answers
  in JSON with stable error codes — see [Using it with an AI agent](#using-it-with-an-ai-agent).

## Install

| You have… | Use | Pin |
| --- | --- | --- |
| **Several extensions** | `npm i -D cws-release`, then `npx cws-release <cmd>` | `package.json` + lockfile, per repo |
| One extension, or trying it | `npm i -g cws-release` | your machine |
| A release pipeline | `uses: XCreativeStudio/cws-release@v1` | the tag |

With a dev dependency each repository pins its own version, so upgrading one
extension never changes another and CI installs exactly what you tested. A
global install pins nothing — every project on that machine shares one version.
[INSTALL.md](INSTALL.md) compares all four options, including running `cws` from
an agent skill directory.

No build step, and no `npm install` inside this repository.

## Configure

Commit identifiers, never secrets, in `.cws.json` (`init` writes the template):

```json
{
  "publisherId": "…",
  "itemId": "…",
  "zip": ".output/*-chrome.zip"
}
```

`itemId` is the 32-character extension id; `zip` may be a single `*`/`?` glob
because build output usually carries the version. Point the CLI at the key:

```sh
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"   # local
export CWS_SERVICE_ACCOUNT="$(cat key.json)"                               # CI secret
export CWS_ACCESS_TOKEN="$(gcloud auth print-access-token \
  --scopes=https://www.googleapis.com/auth/chromewebstore)"                # short-lived
```

Environment overrides the file; `--zip` overrides both. `CWS_PUBLISHER_ID`,
`CWS_ITEM_ID` (`CWS_EXTENSION_ID` also works), `CWS_ZIP` and `CWS_PUBLISH_TYPE`
override the matching keys.

## Commands

| Command | What it does |
| --- | --- |
| `cws init` | Write a `.cws.json` template and the agent skill into this repository |
| `cws check` | Exchange the token and call `fetchStatus`; separates "the secret is set" from "the secret works" |
| `cws upload [zip]` | Upload the package, then wait for asynchronous processing |
| `cws publish` | Submit the uploaded package for review |
| `cws release [zip]` | upload → publish → status, in one step |
| `cws status` | Published and submitted revision state |
| `cws cancel` | Cancel a submission that is under review |

Flags: `--staged` (`STAGED_PUBLISH`), `--live` (`DEFAULT_PUBLISH`),
`--block-on-warnings`, `--json`, `--timeout <ms>`, `--config <path>`,
`--api <url>`, `--force` (with `init`).

`status` is the honest answer to "is it live yet?": `PUBLISHED` in
`publishedItemRevisionStatus` means live, anything else is still in review.

## Using it with an AI agent

Install the skill — the [skills CLI][skills-cli] handles Claude Code, Codex,
Cursor, Copilot and 70+ other agents:

```sh
npx skills add XCreativeStudio/cws-release
```

It lands in `.agents/skills/chrome-web-store-publish/` and brings **both** the
procedure ([`SKILL.md`](SKILL.md)) and a working copy of the CLI, so the agent can
run `node .agents/skills/chrome-web-store-publish/cws.mjs check` offline.

Then the CLI answers in JSON instead of logs. Success goes to stdout; progress
lines go to stderr.

```jsonc
// cws release --json      (stdout)
{ "ok": true, "command": "release", "data": { "upload": {…}, "publish": {…}, "status": {…} } }
```

A failure writes exactly one structured line to stderr, prefixed so it can be
found among the progress lines:

```sh
cws:json {"ok":false,"error":{"code":"PUBLISHER_FORBIDDEN","status":403,
  "reason":"PERMISSION_DENIED","message":"HTTP 403: PERMISSION_DENIED: …",
  "hint":"Add the service-account email under Account in the Developer Dashboard, and check publisherId in .cws.json."}}
```

Extract it with `sed -n 's/^cws:json //p'` and branch on `error.code`, which
never changes meaning. The most common ones:

| `code` | Usual fix |
| --- | --- |
| `NO_CREDENTIALS` | Set `CWS_SERVICE_ACCOUNT_FILE` or `CWS_ACCESS_TOKEN` |
| `PUBLISHER_FORBIDDEN` | Add the service account in the dashboard; check `publisherId` |
| `UPLOAD_REJECTED` | Raise the manifest version above the published one |

All 14 codes, with meanings and fixes: [docs/errors.md](docs/errors.md). Exit
codes stay coarse for shells — `0` success, `1` failure, `2` usage — and the
keys of `data` are the raw API responses, unchanged.

## CI

As a GitHub Action — it installs the CLI, checks the Node version, and exposes
the JSON envelope as `result` and the failure code as `code`:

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

Inputs: `command`, `zip`, `staged`, `block_on_warnings`, `timeout`, `json`,
`cli_version`. Credentials are **not** inputs — keep them in the step `env` so
they never appear in the action's resolved inputs.

Other CI systems: [docs/ci.md](docs/ci.md).

## What this CLI does and does not do

Implemented: `upload`, `publish` (DEFAULT and STAGED), `fetchStatus`,
`cancelSubmission`.

Not implemented: `fetchReviews`, `getRatingSummary`, `queryMetrics`, `rollback`,
`setPublishedDeployPercentage`. The v2 API offers them; this CLI does not call
them — see the roadmap on the [project site](https://xcreativestudio.github.io/cws-release/).

Outside the API's reach, so do these by hand in the dashboard: creating a new
item, editing the listing, screenshots, privacy answers, visibility and
pricing.

## Development

```sh
node --test
```

The suite covers JWT signing, config precedence, upload/publish request shapes,
asynchronous polling, error mapping, the JSON error contract, and real HTTP
round trips against a local server. No credentials needed.

[skills-cli]: https://github.com/vercel-labs/skills

## License

MIT
