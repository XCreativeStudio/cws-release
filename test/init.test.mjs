import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { init } from '../src/init.mjs';

const SKILL = join('.agents', 'skills', 'chrome-web-store-publish', 'SKILL.md');

function workspace() {
  return mkdtempSync(join(tmpdir(), 'cws-init-'));
}

function quiet() {
  const lines = [];
  return { lines, log: (line) => lines.push(line) };
}

test('init writes a config template and the skill file', () => {
  const cwd = workspace();
  const { log, lines } = quiet();
  assert.equal(init({ cwd, log }), 0);

  const config = JSON.parse(readFileSync(join(cwd, '.cws.json'), 'utf8'));
  assert.deepEqual(Object.keys(config), ['publisherId', 'itemId', 'zip']);
  assert.ok(existsSync(join(cwd, SKILL)));
  assert.match(readFileSync(join(cwd, SKILL), 'utf8'), /^---\nname: chrome-web-store-publish/);
  assert.ok(existsSync(join(cwd, join('.agents', 'skills', 'chrome-web-store-publish', 'INSTALL.md'))));
  assert.ok(lines.some((line) => line.includes('publisherId')));
});

test('init is idempotent and leaves existing files alone', () => {
  const cwd = workspace();
  writeFileSync(join(cwd, '.cws.json'), JSON.stringify({ publisherId: 'pub', itemId: 'a'.repeat(32) }));
  const { log, lines } = quiet();
  assert.equal(init({ cwd, log }), 0);

  assert.equal(JSON.parse(readFileSync(join(cwd, '.cws.json'), 'utf8')).publisherId, 'pub');
  assert.ok(lines.some((line) => line.includes('.cws.json already exists')));
  // Nothing to fill in once the file is complete.
  assert.ok(!lines.some((line) => line.includes('fill publisherId')));
});

test('init --force overwrites an existing config', () => {
  const cwd = workspace();
  writeFileSync(join(cwd, '.cws.json'), JSON.stringify({ publisherId: 'pub', itemId: 'a'.repeat(32) }));
  const { log } = quiet();
  init({ cwd, force: true, log });
  assert.equal(JSON.parse(readFileSync(join(cwd, '.cws.json'), 'utf8')).publisherId, '');
});

test('the CLI routes `init` without touching credentials', async () => {
  const { runCli } = await import('../src/cli.mjs');
  const cwd = workspace();
  const stdout = { text: '', write(chunk) { this.text += chunk; return true; } };
  const fetchImpl = async () => {
    throw new Error('init must not reach the network');
  };
  const code = await runCli({ argv: ['init'], env: {}, cwd, stdout, fetchImpl });
  assert.equal(code, 0);
  assert.ok(existsSync(join(cwd, '.cws.json')));
  assert.match(stdout.text, /wrote\s+\.cws\.json/);
});
