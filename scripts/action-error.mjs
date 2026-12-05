#!/usr/bin/env node
// The action's failure path: turn a `cws:json {...}` envelope into the three
// plain lines the workflow step reads. Kept in a file (not inline `node -e`)
// so quoting can never mangle it, and so it is unit-testable.
//
// Usage: node action-error.mjs <envelope.json> <out.txt>
// out.txt gets exactly three lines: code, message, hint (empty when absent).
import { readFileSync, writeFileSync } from 'node:fs';

/** Strip characters that would break the line-oriented output or a workflow command. */
export function clean(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

export function parseError(raw, fallback = {}) {
  let error = {};
  try {
    error = JSON.parse(raw)?.error ?? {};
  } catch {
    // Keep the fallback: the message is still useful.
  }
  return {
    code: clean(error.code ?? fallback.code),
    message: clean(error.message ?? fallback.message ?? 'cws failed'),
    hint: clean(error.hint ?? fallback.hint),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , input, output] = process.argv;
  if (!input || !output) {
    process.stderr.write('usage: action-error.mjs <envelope.json> <out.txt>\n');
    process.exit(2);
  }
  let raw = '';
  try {
    raw = readFileSync(input, 'utf8');
  } catch {
    // No envelope: fall through with the generic message.
  }
  const { code, message, hint } = parseError(raw);
  writeFileSync(output, `${code}\n${message}\n${hint}\n`);
}
