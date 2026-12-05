#!/usr/bin/env node
import { init } from '../src/init.mjs';

process.exitCode = init({ cwd: process.env.INIT_CWD || process.cwd() });
