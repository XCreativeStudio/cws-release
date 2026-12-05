# Install

Requires **Node.js 22 or later**. Installing the CLI is only one part of first-time setup: the extension item must already exist, and you must enable the Chrome Web Store API, authorize a service account, and fill in `.cws.json`. Follow the [one-time setup in the README](README.md#one-time-setup) before the first release.

For a quick trial or one-off release, use `npx`. For a project you maintain, use a dev dependency. The four options:

| | Option | What you run | Version lives in | Best for |
| --- | --- | --- | --- | --- |
| A | npx, nothing saved | `npx cws-release release` | nowhere (latest each run) | Trying it out, a one-off hotfix |
| **B** | **dev dependency (recommended)** | `npm i -D cws-release`, then `npm run cws release` | `package.json` + lockfile, per repo | **Several extensions** |
| C | global | `npm i -g cws-release`, then `cws release` | your machine | One extension, or a throwaway VM |
| D | GitHub Action | `uses: XCreativeStudio/cws-release@v1` | the `@v1` tag | Release pipelines |

Every option reads the same `.cws.json` from the repository, so switching
between them later changes nothing else.

## Option B in detail: a dev dependency, for several extensions

```sh
npm i -D cws-release      # in each extension repository
npm pkg set scripts.cws=cws
npm run cws init          # once per repo
npm run cws release       # every release
```

Why this scales to many repositories, while `-g` does not:

- **Each repo pins its own version.** Two extensions can sit on different
  CLI versions at the same time; upgrading one is a one-line diff in *that*
  repo, reviewable like any dependency bump.
- **CI and teammates get the same binary.** The lockfile travels with the
  code, so `npm ci && npm run cws release` behaves identically everywhere.
  A global install pins nothing: today's latest is tomorrow's surprise.
- **`npm run cws` always finds it**, and works from any subdirectory, because
  npm puts `node_modules/.bin` on `PATH` for scripts.
- **`npx cws-release`** in a repo that has it installed uses the *local*
  copy, so even ad-hoc commands respect the pin.

Cost: `node_modules` gains one package (it has no dependencies of its own).

Use `-g` only when the machine is not the project — a scratch VM, a shell
where you publish once. For a laptop that builds several extensions, `-g`
quietly couples every project to one version.

Keep it in `devDependencies`: this is a **publishing tool, not a runtime
dependency** of the extension. The CLI uploads a zip your build already
produced and never packages anything itself, so it has no effect on the
extension's contents.

## Option A: npx — nothing saved

```sh
npx cws-release init      # once
npx cws-release release   # every release
```

The package name goes first, the command second — **no `--` separator**, which
would be forwarded to the CLI and rejected as an unknown option. Both `-y` and
`--no` are unnecessary here: since npm 7 `npx` installs a missing package
without asking. Add `--no` only when you want a missing install to fail fast
instead of fetching (`npx --no cws-release release`).

`npx` caches the package in `~/.npm/_npx`; it writes nothing into the
repository, so it adds no git churn and no lockfile entry. A repository that has
`cws-release` in `devDependencies` gets its **local** copy automatically.

## Option C: install — a `cws` command

Once per machine, for every extension repository:

```sh
npm i -g cws-release        # or: pnpm add -g cws-release
cws init                   # repeat in each extension repo
cws release
```

Or per repository, pinned in `package-lock.json` (the best fit for CI):

```json
{ "scripts": { "cws": "cws" } }
```

```sh
npm install --no-save --no-audit --no-fund cws-release
npm run cws release
```

## Option D: a GitHub Action

```yaml
- uses: XCreativeStudio/cws-release@v1
  with:
    command: release
  env:
    CWS_SERVICE_ACCOUNT: ${{ secrets.CWS_SERVICE_ACCOUNT }}
```

The action needs Node ≥ 22 on the runner (`actions/setup-node`), installs `cws`
and returns the JSON envelope as `result` plus the failure `code`.

## For an agent

Some agents only read a skill directory; they cannot run a command first to
discover one. Give them the skill and let the procedure carry the install
steps:

```sh
mkdir -p .agents/skills
git clone --depth 1 https://github.com/XCreativeStudio/cws-release.git .agents/skills/chrome-web-store-publish
```

The agent then reads `SKILL.md` and runs the CLI from option A, B or C. A
cloned skill directory is version-pinned and works offline, which is what an
agent workspace wants. `cws init` also copies `SKILL.md` and this file into
`.agents/skills/chrome-web-store-publish/`, so a repository that already did B
or C needs no extra step.

## The package name is cws-release

The npm name **`cws-publish` belongs to an unrelated project**, so never run
`npx cws-publish` or `npm i -g cws-publish` — you would install someone else's
code. This CLI is published as **`cws-release`**.
