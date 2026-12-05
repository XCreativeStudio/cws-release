#!/usr/bin/env node
// `npm run setup — args` runs with the repository root as cwd, whatever the user
// invoked it from. Re-enter the caller's directory so `.cws.json` and the zip
// are resolved where the user actually is (CI `npm run setup` from the root works
// the same way, because installScripts sets INIT_CWD as well).
import { runCli } from '../src/cli.mjs';

process.exitCode = await runCli({
  argv: process.argv.slice(2),
  cwd: process.env.INIT_CWD || process.cwd(),
});
