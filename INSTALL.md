# Install

Two ways, one trade-off:

| | Way | What you run | When |
| --- | --- | --- | --- |
| **A** | **npx** — no install | `npx -y --package=github:niexia/cws-publish -- cws release` | Try it, or one-off releases from a terminal or CI |
| **B** | **Install** — a permanent `cws` command | `npm i -g github:niexia/cws-publish`, then `cws release` | You publish regularly; nothing to re-type |

Both handle the same repository config. If an agent maintains the release
flow, **B** costs one more step and removes a long command from every run
afterwards.

## A. npx — nothing to install

```sh
npx -y --package=github:niexia/cws-publish -- cws init      # once
npx -y --package=github:niexia/cws-publish -- cws release   # every release
```

The bare `npx -y <spec> <args>` form does **not** work here — npx passes `init`
to `cws` as if it were a package name, and you get the `--help` text instead.
Keep `--package=<spec> -- cws <command>`.

`npx` caches the package in `~/.npm/_npx`; it writes nothing into the
repository, so it adds no git churn and no lockfile entry. `npm run cws`
still works if you prefer a script alias:

```json
{ "scripts": { "cws": "npx -y --package=github:niexia/cws-publish -- cws" } }
```

## B. Install — a `cws` command

Once per machine, for every extension repository:

```sh
npm i -g github:niexia/cws-publish     # or: pnpm add -g github:niexia/cws-publish
cws init                               # repeat in each extension repo
cws release
```

Or per repository, pinned in `package-lock.json` (the best fit for CI):

```json
{ "scripts": { "cws": "cws" } }
```

```sh
npm install --no-save --no-audit --no-fund github:niexia/cws-publish
npm run cws release
```

## CI / as a GitHub Action

```yaml
- uses: niexia/cws-publish@v1
  with:
    command: release
  env:
    CWS_SERVICE_ACCOUNT: ${{ secrets.CWS_SERVICE_ACCOUNT }}
```

The action needs Node ≥ 22 on the runner (`actions/setup-node`), installs `cws`
and returns the JSON envelope as `result` plus the failure `code`.

## C. For an agent

Some agents only read a skill directory; they cannot run a command first to
discover one. Give them the skill and let the procedure carry the install
steps:

```sh
mkdir -p .agents/skills
git clone --depth 1 https://github.com/niexia/cws-publish.git .agents/skills/chrome-web-store-publish
```

The agent then reads `SKILL.md` and runs the npx or installed form from
options A/B. A cloned skill directory is version-pinned and works offline,
which is what an agent workspace wants. `cws init` also copies `SKILL.md`
and this file into `.agents/skills/chrome-web-store-publish/`, so in a
repository that has already done A or B the agent needs no extra step.

## Install from GitHub, not npm (for now)

The npm registry name `cws-publish` belongs to an unrelated project, so a bare
`npx cws-publish` would install someone else's package. This CLI reserves the
name **`cwspublish`**; until it is published there, always pass the `github:`
specifier. Once `npm i -g cwspublish` is listed here, it only needs the update
to this file — the commands above do not change.
