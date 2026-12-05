# cws-release

Publish Chrome extensions from the terminal, your CI, or an AI agent — with the
**Chrome Web Store API v2**, from one zero-dependency Node CLI.

**English** · [简体中文](README.zh-CN.md) · [Project site](https://xcreativestudio.github.io/cws-release/)

Stop clicking through the developer dashboard for every release. `cws` uploads
your zip, submits it for review, and tells you the store's real state — or the
exact reason it refused.

## Quick start

Requires **Node.js 22 or later** and an extension item that already exists in the Chrome Web Store. Creating the item and completing its listing and privacy details still require the Developer Dashboard.

```sh
npm i -D cws-release       # in your extension repository
npx cws-release init       # once: writes .cws.json + the agent skill
# Complete the one-time Google setup below; fill in .cws.json and the key path
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
npx cws-release check      # also checks store access when both IDs are set
npx cws-release release --staged  # submit for review; deploy manually after approval
```

First-time path: **confirm the item exists → enable the API and authorize a service account → fill in `publisherId`, `itemId` and the zip path → set the key → run `check` → publish**. See [one-time setup](#one-time-setup); it is done once per publisher account.

With only the key configured, `check` verifies authentication. It checks store access only when both `publisherId` and `itemId` are set. Plain `release` uses `DEFAULT_PUBLISH` and goes live automatically after review; use `--staged` for a first release or whenever you want to deploy manually.

## One-time setup

Once per **publisher account**, not per extension. Four pieces of state have to
agree — the API enabled, the key, the dashboard's service-account entry, and
`.cws.json` — and any mismatch fails with `PUBLISHER_FORBIDDEN` (HTTP 403) even
when the key itself is perfectly valid. One symptom, four possible causes: work
through them in this order and the first failure names the piece that is wrong.

**1. Enable the Chrome Web Store API** in a Google Cloud project:

<https://console.cloud.google.com/apis/library/chromewebstore.googleapis.com>

An account that is otherwise fine but runs in a project with this API disabled
is rejected at the call, not at authentication — it looks like a permissions
bug and is not one. Select the right project in the console's project picker
before you click **Enable**.

![The Chrome Web Store API product page in Google Cloud, with the Enable button](docs/assets/enable-api.webp)

*The product page carries the **Enable** button. Menu labels follow your console
language, and Google rearranges these pages from time to time — if the layout
differs, look for the API name and an enable control.*

**2. Create a service account, with no IAM roles:**

<https://console.cloud.google.com/iam-admin/serviceaccounts/create>

Name it something recognisable (`cws-release`), then **Create and continue** →
**Continue** → **Done**. Grant no role: access comes from step 4, not from IAM.

**3. Create and download a JSON key.** Open the account → **Keys** → **Add key**
→ **Create new key** → **JSON**. Move it out of `~/Downloads` and lock it down
before you do anything else — see [Key handling](#key-handling):

```sh
mkdir -p ~/.config/cws
mv ~/Downloads/<project>-<hex>.json ~/.config/cws/service-account.json
chmod 700 ~/.config/cws
chmod 600 ~/.config/cws/service-account.json
```

**4. Authorize the account in the Developer Dashboard — this is the step that
actually grants access.** Skipping it returns `PUBLISHER_FORBIDDEN` for every
item, real or invented:

<https://chrome.google.com/webstore/devconsole>

Open **Settings** from the sidebar. The service-account field is in the
**Management** section — *not* under the **Account → Profile** group, which
holds the display name, contact email, trader declaration and address.
Paste the `…@….iam.gserviceaccount.com` email shown in the Google Cloud console
and save; it then appears in the table with today's join date. One publisher
accepts **one** service account, and the publisher account needs 2-step
verification enabled.

![The dashboard Settings page, with the Service account table in the Management section](docs/assets/service-account.webp)

*The **Service account** table sits in the **Management** block of Settings.
The one row is the account, keyed by email, with its join date. Google's own
labels may change; the block name is the anchor, not the row.*

**5. Copy the two identifiers into `.cws.json`.** Both are on the **Settings**
page:

- **Publisher ID** — a field under **Profile** in the Account group; it is also
  the `/webstore/devconsole/<publisherId>/settings` segment of the URL.
- **Item ID** — the 32-character extension id, from the item's own URL in the
  dashboard or from `chrome://extensions`.

These are per-publisher values: copy yours, never another project's. Identifiers
are safe to commit; the key is not.

![The Settings page showing the Publisher ID field under Profile](docs/assets/publisher-id.webp)

*The **Publisher ID** is the short field under **Profile**, next to the display
name and contact email — not in the **Management** block above. In this shot
it is partly redacted; yours is a UUID-like string such as
`7c6b…-…-…-…-…`.*

**6. Point the CLI at the key** — in the shell you will release from, or as a CI
secret:

```sh
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
```

With both identifiers filled in `.cws.json`, run `npx cws-release check`. It exchanges the token and calls `fetchStatus`, so a `PUBLISHER_FORBIDDEN` at this point means step 4 or 5 — not the key. Without the IDs, `check` verifies authentication only.

`CWS_ACCESS_TOKEN` skips the key entirely for a one-off run
(`gcloud auth print-access-token --scopes=https://www.googleapis.com/auth/chromewebstore`);
it expires in about an hour.

## Key handling

The service-account key is a long-lived credential for every item under the
publisher. Treat it as one secret, not as config:

- **Keep it out of the repository.** `~/.config/cws/` or a CI secret variable —
  never `.cws.json`, which is committed, and never pasted into an issue or a
  chat. When a conversation means to *report* a key, report its path and the
  account email instead; neither is a secret.
- **Directory `700`, file `600`** (the `chmod` in step 3). Move it out of
  `~/Downloads` straight after Google hands it over: download folders are
  synced, indexed and scanned by other tools.
- **No `set -x` around it**, and no `--verbose` on a script that exports it. The
  CLI never prints the key; your shell should not either.
- **Lost or exposed?** Delete the key in Google Cloud (**Keys** → delete),
  create a new one, and point `CWS_SERVICE_ACCOUNT_FILE` at it. The dashboard
  entry keys off the account *email*, which does not change, so step 4 stands.
- Doubling as a backstop, `.gitignore` in every extension repository can carry
  `service-account*.json`. A backstop is not a plan — the file does not belong
  in the working tree in the first place.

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
| Trying it or a one-off release | `npx cws-release <cmd>` | not pinned; latest each run |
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

`publisherId` and `itemId` come from the dashboard's **Settings** page
([step 5](#one-time-setup)); `itemId` is the 32-character extension id. `init`
defaults `zip` to `.output/*-chrome.zip`; change it to your build output path if
needed. A `*`/`?` glob is supported when it matches exactly one file.

The key is pointed at separately, by environment variable:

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
| `cws init` | Write a `.cws.json` template plus the agent skill into this repository; leaves existing files alone without `--force` |
| `cws check` | Verify credentials; checks store access when both IDs are configured |
| `cws upload [zip]` | Upload the package, then wait for asynchronous processing |
| `cws publish` | Submit the uploaded package for review |
| `cws release [zip]` | upload → publish → status, in one step |
| `cws status` | Published and submitted revision state |
| `cws cancel` | Cancel a submission that is under review |

Flags: `--staged` (manual deploy after approval), `--live` (automatic deploy after approval),
`--block-on-warnings`, `--json`, `--timeout <ms>` (upload polling for `upload`/`release`),
`--config <path>`, `--api <url>`, `--force` (only with `init`). Extra positional arguments
and flags that do not apply to the selected command are rejected.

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
  "hint":"Add the service-account email in the Developer Dashboard under Settings, in the Management section, then check publisherId in .cws.json."}}
```

Extract it with `sed -n 's/^cws:json //p'` and branch on `error.code`, which
never changes meaning. The most common ones:

| `code` | Usual fix |
| --- | --- |
| `NO_CREDENTIALS` | Set `CWS_SERVICE_ACCOUNT_FILE` or `CWS_ACCESS_TOKEN` |
| `CREDENTIALS_UNREADABLE` | The key file is missing or not valid JSON — usually newlines lost when passing `private_key` through a shell or CI variable |
| `AUTH_FAILED` | Re-exchange the token; tokens last about an hour, and a twice-failed exchange means the key itself is wrong |
| `PUBLISHER_FORBIDDEN` | The account is not added on the dashboard's **Settings** page — or `publisherId` is wrong. This 403 also masks a disabled API, so work through [steps 1–5](#one-time-setup) in order |
| `UPLOAD_REJECTED` | Raise the manifest version above the published one |

All 14 codes, with meanings and fixes: [docs/errors.md](docs/errors.md). Exit
codes stay coarse for shells — `0` success, `1` failure, `2` usage — and the
keys of `data` are the raw API responses, unchanged.

### When npm is not reachable

Not every environment can install from npm: some agents only read a skill
directory, and a locked-down CI runner may have no registry access at all.
Either a `git clone` or `npx cws-release init` drops the same two files into the
same place, and the CLI runs from there with no install:

```sh
git clone --depth 1 https://github.com/XCreativeStudio/cws-release.git \
  .agents/skills/chrome-web-store-publish
```

[INSTALL.md](INSTALL.md) compares every option. The skill is a convenience — the
CLI and the [one-time setup](#one-time-setup) are the contract, and both work
from a terminal with no agent in the loop.

### A worked run

Publishing an MV3 extension whose build output is
`.output/<name>-<version>-chrome.zip` to a publisher that already owns the item:

```sh
cd my-extension
npx cws-release init                       # writes .cws.json + the skill
# paste publisherId and itemId from the dashboard Settings page
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"

npx cws-release check                      # credentials + store access
npx cws-release upload                     # glob picks the only zip; waits for processing
npx cws-release publish --staged            # submit for review, deploy manually later
npx cws-release status                     # current live version and the one in review
```

`--staged` (`STAGED_PUBLISH`) is the version for a release you want to watch:
the review approves it, then deploying is your explicit act. `--live`
(`DEFAULT_PUBLISH`) goes live as soon as review passes. Use `--staged` for the
first release of an item and for anything that touches permissions; the CLI
never claims a version is live — `cws status` reads the store and says so.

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
