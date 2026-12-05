# cws-publish

Upload and publish Chrome extensions with the **Chrome Web Store API v2**, from
one zero-dependency Node CLI.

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

It also ships as a [skill](SKILL.md) for coding agents: symlink this directory
into a repository's `.agents/skills/` and the agent gets the procedure, the
guardrails and the CLI together.

## Install

```sh
git clone https://github.com/niexia/cws-publish.git ~/dev/cws-publish
ln -s ~/dev/cws-publish .agents/skills/chrome-web-store-publish   # optional, for agents
node ~/dev/cws-publish/cws.mjs --help
```

No build step, no `npm install`.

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
| `cws check` | Token exchange + `fetchStatus`; separates "the secret is set" from "the secret works" |
| `cws upload [zip]` | `upload` the package and wait for asynchronous processing |
| `cws publish` | `publish` the uploaded package for review |
| `cws release [zip]` | upload + publish + status |
| `cws status` | published and submitted revision state |
| `cws cancel` | cancel a submission under review |

Flags: `--staged` (`STAGED_PUBLISH`), `--live` (`DEFAULT_PUBLISH`),
`--block-on-warnings`, `--json`, `--timeout <ms>`, `--config <path>`,
`--api <url>`.

`--json` prints the final API response on stdout and moves progress lines to
stderr, so it composes with `jq`.

## CI

```yaml
- run: node .agents/skills/chrome-web-store-publish/cws.mjs release
  env:
    CWS_SERVICE_ACCOUNT: ${{ secrets.CWS_SERVICE_ACCOUNT }}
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
