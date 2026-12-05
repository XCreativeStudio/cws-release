---
name: chrome-web-store-publish
description: Use when uploading or publishing a Chrome extension to the Chrome Web Store (API v2) — first-time service-account setup, checking credentials, and running upload / publish / release / status / cancel from any extension repository, locally or in CI.
---

# Publish a Chrome extension to the Chrome Web Store (API v2)

`cws` is a zero-dependency Node CLI (≥ 22) for the Chrome Web Store Publish API
v2. It authenticates with a Google Cloud service account, uploads a zip,
submits it for review, and reports status.

## How this skill was installed

```sh
npx skills add XCreativeStudio/cws-release   # installs this skill into .agents/skills/
```

That command copies the whole repository, so `<skill-dir>/cws.mjs` — a working
CLI — is already next to this file. Prefer it: no network, no version drift.
The repository also has `npx cws-release init`, which writes the skill for
projects that would rather not clone the repository.

## Running the CLI

From the repository root, use whichever form is available:

```sh
node <skill-dir>/cws.mjs <command>     # this install: self-contained, no network
npx cws-release <command>              # dev dependency, or fetched from npm
npm run cws <command>                  # if package.json has "scripts": { "cws": "cws" }
```

The package name comes first and the command second — **no `--` separator**,
which the CLI would reject as an unknown option. Both npm forms run with the
repository root as cwd, so `.cws.json` resolves correctly. Never run
`npx cws-publish` — that npm name is an unrelated project.

A clone whose `cws.mjs --help` shows no `init` line predates `init`; run it with
the npx form above.

## Preconditions

- The item already exists in the store: the **first** upload and the listing,
  privacy and visibility tabs are done by hand in the
  [Developer Dashboard](https://chrome.google.com/webstore/devconsole). The API
  cannot create items.
- The publisher account has 2-step verification enabled.
- A service account has been added once on the dashboard's **Settings** page,
  which is what actually grants access. Only one service account can be added
  per publisher; the same key works for every item under that publisher.
- The manifest version is strictly greater than the published one.

## One-time setup

Per publisher account, not per extension. Four pieces of state must agree, and
any mismatch returns `PUBLISHER_FORBIDDEN` (HTTP 403) even with a valid key.

1. **Enable the API.** In the Google Cloud project:
   <https://console.cloud.google.com/apis/library/chromewebstore.googleapis.com>
   Disabled here, calls fail at the API, not at authentication.
2. **Create a service account** with no IAM roles, then **Keys → Add key → JSON**.
3. **Authorize it in the dashboard,** under **Settings → Management** — *not*
   under **Account → Profile**, which holds the display name and contact email.
   Paste the `<name>@<project>.iam.gserviceaccount.com` email. This is the step
   that grants access; skip it and every item returns 403.
4. **Read both identifiers** on the same **Settings** page: the **Publisher ID**
   (a field under Profile, also in the URL as
   `/webstore/devconsole/<publisherId>/settings`) and the **item ID** (the
   32-character extension ID). They are per-publisher — never copy another
   project's values.

Keep the key outside the repository, for example `~/.config/cws/service-account.json` (mode 600),

```sh
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
```

In CI, put the whole JSON in a secret and export it as `CWS_SERVICE_ACCOUNT`.

**Key handling.** The key is a long-lived credential for every item under the
publisher. Keep it at `~/.config/cws/` with directory `700` and file `600`, out
of the repository and out of `.cws.json`. Never print it, never echo it, never
put it in a command line that lands in shell history, and never add `set -x` to
a script that exports it. If a task needs to *report* on the key, report its
path and the account email — neither is a secret. If it may have been exposed:
delete the key in Google Cloud (**Keys** → delete), create a new one, and point
`CWS_SERVICE_ACCOUNT_FILE` at it; the dashboard entry is keyed by email and
needs no change.

## Repository config

Commit identifiers only — never secrets:

```json
{ "publisherId": "...", "itemId": "<32-char extension id>", "zip": ".output/*-chrome.zip" }
```

Environment variables override the file: `CWS_PUBLISHER_ID`, `CWS_ITEM_ID`
(`CWS_EXTENSION_ID` also works), `CWS_ZIP`, `CWS_PUBLISH_TYPE`.

## Commands

Run from the repository root. `node <skill-dir>/cws.mjs …` and
`npm run cws …` both resolve `.cws.json` from there.

```sh
cws init               # write .cws.json + this skill into the current repository
cws check              # verify credentials; checks item status when both IDs are set
cws upload             # upload .cws.json's zip (or: cws upload path/to.zip)
cws publish            # submit the uploaded package for review
cws release            # upload + publish + print the resulting status
cws status             # published / submitted revision state
cws cancel             # cancel a submission that is under review
```

Run `cws check` before publishing. With only credentials configured it verifies authentication; when both IDs are set it also checks store access and prints the item status.

Options: `--staged` (STAGED_PUBLISH: approved but not deployed), `--live`
(DEFAULT_PUBLISH), `--block-on-warnings`, `--json`, `--timeout <ms>`,
`--config <path>`, `--api <url>` (mock stores), `--force` (with `init`).

## Always pass `--json`

Do not parse the human output. With `--json`:

- success: stdout is `{ "ok": true, "command": "<name>", "data": { ...raw API } }`;
- failure: stderr holds one line starting with `cws:json ` followed by
  `{ "ok": false, "error": { "code", "status", "reason", "message", "hint" } }`.

Branch on `error.code`, never on the message text:

| `code` | What it means | Do next |
| --- | --- | --- |
| `NO_CREDENTIALS` | No key or token in the environment | Ask the user for `CWS_SERVICE_ACCOUNT_FILE`; do not retry |
| `CREDENTIALS_UNREADABLE` | Key file missing or malformed | Ask for the whole key file; newlines are often lost |
| `AUTH_FAILED` | Google rejected the token | Re-run the token exchange once; two failures means the key is wrong |
| `PUBLISHER_FORBIDDEN` | Account not authorized | The user must add the service account under **Settings → Management**; check `publisherId` |
| `ITEM_NOT_FOUND` | Wrong `itemId`/`publisherId` | Fix `.cws.json`; do not retry |
| `ITEM_STATE_CONFLICT` | State blocks this | Run `cws status`, report the state |
| `RATE_LIMITED` | Throttled | Back off (seconds to minutes), then retry once |
| `UPLOAD_REJECTED` | Package rejected | Report the reason; usually the version did not increase |
| `UPLOAD_TIMEOUT` | Async upload did not settle | Report and suggest `--timeout`; do not re-upload blindly |
| `MISCONFIGURED` / `INVALID_PACKAGE` | Repository problem | Fix, then retry |
| `USAGE` | Bad arguments (exit 2) | Fix the command; never retry unchanged |

Extract the envelope with `sed -n 's/^cws:json //p' <stderr>` and parse it as
JSON; everything else on stderr is progress text.

## Guardrails

- **Publishing is not going live.** `DEFAULT_PUBLISH` means "publish after
  approval"; the item is in review until Google approves it. Report the state,
  never say "live" unless `fetchStatus` says `PUBLISHED`.
- **Version must increase.** The store rejects an upload whose manifest version
  is not greater than the published one.
- **The API does not touch the listing.** Screenshots, description, privacy
  answers, visibility and pricing are dashboard-only.
- **Visibility changes need one manual publish** before the API can publish
  again.
- Never commit, echo, or log the service-account key. Do not put it in
  `.cws.json`, and do not include tokens in error output.
- Use `--staged` for a first release or whenever a human should decide when to
  deploy. Plain `release` defaults to `DEFAULT_PUBLISH`, which goes live after
  approval; use it only when that automatic deployment is intended.

## CI (GitHub Actions)

Prefer the Action — it installs the CLI and returns `result` (the JSON
envelope) and `code` (the error code) as outputs:

```yaml
- uses: XCreativeStudio/cws-release@v1
  with:
    command: release
    zip: .output/*-chrome.zip
  env:
    CWS_SERVICE_ACCOUNT: ${{ secrets.CWS_SERVICE_ACCOUNT }}
```

Or inline, with no extra action:

```yaml
- run: npm i -g cws-release
- run: cws release
  env:
    CWS_SERVICE_ACCOUNT: ${{ secrets.CWS_SERVICE_ACCOUNT }}
    CWS_ZIP: .output/*-chrome.zip
```

The CLI has no dependencies, so the install step only clones and caches it; no
`pnpm install` is needed. `npx cws-release release` also works as a single
step — the cache warm-up is the only cost from then on.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| `error.code` is the first thing to read | See the table above; the message is for the user |
| `HTTP 401` from the API | Token expired (≈1 h) or the key is wrong; re-run the token exchange |
| `HTTP 403 PERMISSION_DENIED` | Service account not added to this publisher, or wrong `publisherId` |
| `HTTP 404` on `:fetchStatus` | Wrong `itemId`/`publisherId`, or the item does not exist yet |
| `upload FAILED` | Version not increased, invalid manifest, or package too large (2 GB) |
| `upload still IN_PROGRESS` | Poll longer with `--timeout`; check the dashboard |
| `not valid JSON` for `CWS_SERVICE_ACCOUNT` | Newlines in `private_key` were lost — paste the whole file |

## Output

Report the uploaded version, the publish state returned by the API, and the
published/submitted status. If anything fails, quote the API's reason and stop;
do not retry a publish blindly.
