---
name: chrome-web-store-publish
description: Use when uploading or publishing a Chrome extension to the Chrome Web Store (API v2) — first-time service-account setup, checking credentials, and running upload / publish / release / status / cancel from any extension repository, locally or in CI.
---

# Publish a Chrome extension to the Chrome Web Store (API v2)

`cws` is a zero-dependency Node CLI (≥ 22) for the Chrome Web Store Publish API
v2. It authenticates with a Google Cloud service account, uploads a zip,
submits it for review, and reports status.

## Preconditions

- The item already exists in the store: the **first** upload and the listing,
  privacy and visibility tabs are done by hand in the
  [Developer Dashboard](https://chrome.google.com/webstore/devconsole). The API
  cannot create items.
- The publisher account has 2-step verification enabled.
- A service account has been added once under **Account** in the dashboard.
  Only one service account can be added per publisher; the same key works for
  every item under that publisher.
- The manifest version is strictly greater than the published one.

## One-time setup

1. Google Cloud Console: create/select a project and enable **Chrome Web Store API**.
2. Create a service account (no IAM roles needed) and download a JSON key.
3. Developer Dashboard → **Account** → add the service-account email.
4. Copy the **Publisher ID** (Publisher → Settings) and the **item ID**
   (the 32-character extension ID).

Keep the key outside the repository, for example `~/.config/cws/service-account.json` (mode 600):

```sh
export CWS_SERVICE_ACCOUNT_FILE="$HOME/.config/cws/service-account.json"
```

In CI, put the whole JSON in a secret and export it as `CWS_SERVICE_ACCOUNT`.

## Repository config

Commit identifiers only — never secrets:

```json
{ "publisherId": "...", "itemId": "<32-char extension id>", "zip": ".output/*-chrome.zip" }
```

Environment variables override the file: `CWS_PUBLISHER_ID`, `CWS_ITEM_ID`
(`CWS_EXTENSION_ID` also works), `CWS_ZIP`, `CWS_PUBLISH_TYPE`.

## Commands

Run from the repository root. `node <skill-dir>/cws.mjs …` resolves `.cws.json`
from the working directory.

```sh
cws check              # prove the credentials work, then print the item status
cws upload             # upload .cws.json's zip (or: cws upload path/to.zip)
cws publish            # submit the uploaded package for review
cws release            # upload + publish + print the resulting status
cws status             # published / submitted revision state
cws cancel             # cancel a submission that is under review
```

`cws check` first, every time: it separates "the secret is set" from "the
secret works" in three seconds.

Options: `--staged` (STAGED_PUBLISH: approved but not deployed), `--live`
(DEFAULT_PUBLISH), `--block-on-warnings`, `--json`, `--timeout <ms>`,
`--config <path>`, `--api <url>` (mock stores).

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
- `STAGED_PUBLISH` is the right default when a human should decide when to
  deploy; `DEFAULT_PUBLISH` is right for tag-driven releases that are already
  reviewed.

## CI (GitHub Actions)

```yaml
- run: node .agents/skills/chrome-web-store-publish/cws.mjs release
  env:
    CWS_SERVICE_ACCOUNT: ${{ secrets.CWS_SERVICE_ACCOUNT }}
    CWS_ZIP: .output/*-chrome.zip
```

The job needs no `pnpm install`: the CLI has no dependencies.

## Troubleshooting

| Symptom | Cause |
| --- | --- |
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
