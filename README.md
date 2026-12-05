# cws-publish

Upload and publish Chrome extensions with the **Chrome Web Store API v2**, from
one zero-dependency Node CLI.

> **API v1 is gone.** Google supports the old Chrome Web Store API only until
> **2026-10-15** ([announcement](https://developer.chrome.com/blog/cws-api-v2)).
> Tools built on `chromewebstore/v1.1` stop working after that date; this one
> talks to `/v2/` only. If you are migrating, [docs/COMPARISON.md](docs/COMPARISON.md)
> covers what changed and what v2 unlocks.

```sh
cws check      # prove the credentials work, then print the item status
cws release    # upload the zip, submit for review, print the result
cws status     # published / submitted revision state
```

- **No dependencies.** Node ≥ 22 signs the service-account JWT with `node:crypto`
  and uses the built-in `fetch`; there is nothing to install or audit.
- **Service account, not a refresh token.** One key, added once in the Web Store
  dashboard, covers every item under that publisher and does not expire.
- **Honest output.** `publish` returns a review state, not "live"; the CLI prints
  the store's state instead of inventing one.
- **Built for agents.** Every command accepts `--json` and returns
  `{ ok, command, data }`; a failure returns a stable `error.code` and a hint on
  what to fix. No log scraping.

It also ships as a [skill](SKILL.md) for coding agents: the skill directory
holds the procedure, the guardrails and the CLI together.

## Install

Two ways, same CLI. **npx** — nothing to install, ready now:

```sh
npx -y --package=github:niexia/cws-publish -- cws init      # once
npx -y --package=github:niexia/cws-publish -- cws release   # every release
```

**Install** — a permanent `cws` command, for regular publishers and CI:

```sh
npm i -g github:niexia/cws-publish     # or, once the package is on npm: npm i -g cwspublish
cws release
```

Run `init` once in each extension repository: it writes a `.cws.json` template
and copies the agent skill into `.agents/skills/chrome-web-store-publish/`.
Installing into an agent instead? Clone the repo into that skill directory and
the agent follows [SKILL.md](SKILL.md) — that is option C in
[INSTALL.md](INSTALL.md).

Install from GitHub, not npm: the registry name `cws-publish` belongs to an
unrelated project (that is also why the package is named `cwspublish`). No build
step, no `npm install` inside this repository.

## One-time setup

1. Google Cloud Console: enable **Chrome Web Store API**, create a service
   account, download a JSON key.
2. [Developer Dashboard](https://chrome.google.com/webstore/devconsole) →
   **Account** → add the service-account email (one per publisher).
3. Note the **Publisher ID** and the **item ID** (the extension ID).

The API cannot create items: the first upload and the listing/privacy tabs are
manual. After that, everything below is scriptable.

## Configure

Commit identifiers in `.cws.json`:

```json
{
  "publisherId": "…",
  "itemId": "…",
  "zip": ".output/*-chrome.zip"
}
```

Keep the key out of the repository:

```sh
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
# or, in CI:
export CWS_SERVICE_ACCOUNT="$(cat key.json)"
# or reuse a token from gcloud / the OAuth playground:
export CWS_ACCESS_TOKEN="$(gcloud auth print-access-token --scopes=https://www.googleapis.com/auth/chromewebstore)"
```

Environment overrides the file; `--zip` overrides both.

## Commands

| Command | What it does |
| --- | --- |
| `cws init` | Write a `.cws.json` template and the skill into the current repository |
| `cws check` | Token exchange + `fetchStatus`; separates "the secret is set" from "the secret works" |
| `cws upload [zip]` | `upload` the package and wait for asynchronous processing |
| `cws publish` | `publish` the uploaded package for review |
| `cws release [zip]` | upload + publish + status |
| `cws status` | published and submitted revision state |
| `cws cancel` | cancel a submission under review |

Flags: `--staged` (`STAGED_PUBLISH`), `--live` (`DEFAULT_PUBLISH`),
`--block-on-warnings`, `--json`, `--timeout <ms>`, `--config <path>`,
`--api <url>`.

## For agents and scripts

`--json` turns the CLI into an interface an agent can trust, instead of a log to
scrape. Success goes to stdout, progress lines go to stderr.

```jsonc
// cws release --json  (success, stdout)
{ "ok": true, "command": "release", "data": { "upload": {...}, "publish": {...}, "status": {...} } }
```

Failure writes exactly one structured line to stderr, prefixed so it can be
found among the progress lines:

```sh
cws:json {"ok":false,"error":{"code":"PUBLISHER_FORBIDDEN","status":403,"reason":"PERMISSION_DENIED","message":"HTTP 403: PERMISSION_DENIED: ...","hint":"Add the service-account email under Account in the Developer Dashboard, and check publisherId in .cws.json."}}
```

`error.code` is stable and safe to branch on:

| `code` | Meaning | Usual fix |
| --- | --- | --- |
| `NO_CREDENTIALS` | No key or token configured | Set `CWS_SERVICE_ACCOUNT_FILE` / `CWS_ACCESS_TOKEN` |
| `CREDENTIALS_UNREADABLE` | Key file missing or malformed | Paste the whole JSON key, newlines included |
| `AUTH_FAILED` | Google rejected the token | Token expired (≈1 h) or key is wrong |
| `PUBLISHER_FORBIDDEN` | Account not authorized for the item | Add the service account in the dashboard |
| `ITEM_NOT_FOUND` | Wrong `itemId`/`publisherId` | Fix `.cws.json` |
| `ITEM_STATE_CONFLICT` | State blocks the request | Run `cws status`, act on the state |
| `RATE_LIMITED` | Store throttled the call | Back off and retry |
| `UPLOAD_REJECTED` | Store rejected the package | Raise the manifest version; check the manifest |
| `UPLOAD_TIMEOUT` | Async upload did not settle | `--timeout`, or check the dashboard |
| `MISCONFIGURED` | `.cws.json` is invalid | Fill the identifiers |
| `INVALID_PACKAGE` | Zip missing, ambiguous or not a zip | Build the package, or pass an exact path |
| `USAGE` | Command line could not be parsed | Fix arguments (exit code 2) |
| `API_ERROR` | Unclassified store error | Read `status`/`reason` |

Exit codes stay coarse for shells: `0` success, `1` failure, `2` usage. The
`--json` shape for success is `{ ok, command, data }`; the keys of `data` are the
raw API responses, unchanged.

## CI

As a GitHub Action (no install step, `result` and `code` as outputs):

```yaml
- uses: actions/checkout@v4
- uses: actions/setup-node@v4
  with:
    node-version: 22          # the CLI needs Node ≥ 22; the action checks this
- uses: niexia/cws-publish@v1
  with:
    command: release
    zip: .output/*-chrome.zip
  env:
    CWS_SERVICE_ACCOUNT: ${{ secrets.CWS_SERVICE_ACCOUNT }}
```

Inputs: `command` (`release`, `upload`, `publish`, `status`, `check`, `cancel`),
`zip`, `staged`, `block_on_warnings`, `timeout`, `json`, `cli_version`.
Credentials are **not** inputs — put them in the step `env`, so they never show
up in the action's resolved inputs.

As a plain command, on any CI:

```yaml
- run: npx -y --package=github:niexia/cws-publish -- cws release
  env:
    CWS_SERVICE_ACCOUNT: ${{ secrets.CWS_SERVICE_ACCOUNT }}
```

Or, as a script that fails with the API's own reason and hint:

```sh
out=$(npx -y --package=github:niexia/cws-publish -- cws release --json 2>err.log) || {
  sed -n 's/^cws:json //p' err.log | jq -r '.error | "\(.code): \(.message) — \(.hint // "")"'
  exit 1
}
echo "$out" | jq -r '.data.status.publishedItemRevisionStatus.state'
```

## What the API can and cannot do

| Can | Cannot |
| --- | --- |
| `upload` a package | create a new item |
| `publish` (DEFAULT or STAGED) | edit the listing, screenshots or privacy answers |
| `fetchStatus`, `fetchReviews`, `queryMetrics` | change visibility |
| `cancelSubmission`, `rollback`, `setPublishedDeployPercentage` | — |

Details: [Using the API](https://developer.chrome.com/docs/webstore/using-api),
[service accounts](https://developer.chrome.com/docs/webstore/service-accounts),
[REST v2](https://developer.chrome.com/docs/webstore/api/reference/rest).

## Development

```sh
node --test
```

The suite covers JWT signing, config precedence, upload/publish request shapes,
asynchronous polling, error mapping, and one real HTTP round trip against a
local server. No credentials needed.

## License

MIT
