#!/usr/bin/env node
import { runCli } from './src/cli.mjs';

process.exitCode = await runCli({ argv: process.argv.slice(2) });
