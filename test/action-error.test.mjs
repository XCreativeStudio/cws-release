import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { clean, parseError } from '../scripts/action-error.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'action-error.mjs');

test('parseError reads the envelope and drops line breaks', () => {
  const raw = JSON.stringify({
    ok: false,
    error: { code: 'PUBLISHER_FORBIDDEN', message: 'line one\nline two', hint: 'Fix it' },
  });
  assert.deepEqual(parseError(raw), {
    code: 'PUBLISHER_FORBIDDEN',
    message: 'line one line two',
    hint: 'Fix it',
  });
});

test('parseError falls back when there is no envelope', () => {
  assert.deepEqual(parseError('not json'), { code: '', message: 'cws failed', hint: '' });
  assert.deepEqual(parseError(''), { code: '', message: 'cws failed', hint: '' });
});

test('clean strips characters that would break a workflow command', () => {
  assert.equal(clean('a\r\nb\n%c'), 'a b %c');
  assert.equal(clean(undefined), '');
});

test('the script writes exactly three lines the workflow step can read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cws-action-'));
  const input = join(dir, 'in.json');
  const output = join(dir, 'out.txt');
  writeFileSync(
    input,
    JSON.stringify({ ok: false, error: { code: 'AUTH_FAILED', message: 'token expired', hint: 'Refresh it' } }),
  );
  execFileSync(process.execPath, [SCRIPT, input, output]);
  assert.deepEqual(readFileSync(output, 'utf8').split('\n'), ['AUTH_FAILED', 'token expired', 'Refresh it', '']);
});

test('a missing input still yields three lines', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cws-action-'));
  const output = join(dir, 'out.txt');
  execFileSync(process.execPath, [SCRIPT, join(dir, 'missing.json'), output]);
  assert.deepEqual(readFileSync(output, 'utf8').split('\n'), ['', 'cws failed', '', '']);
});
