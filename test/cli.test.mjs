import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runCli } from '../src/cli.mjs';

const ITEM = 'a'.repeat(32);

function workspace(config = { publisherId: 'pub', itemId: ITEM }) {
  const dir = mkdtempSync(join(tmpdir(), 'cws-cli-'));
  writeFileSync(join(dir, '.cws.json'), JSON.stringify(config));
  writeFileSync(join(dir, 'package.zip'), Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  return dir;
}

function sink() {
  return {
    text: '',
    write(chunk) {
      this.text += chunk;
      return true;
    },
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function store() {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes(':upload')) return json({ itemId: ITEM, crxVersion: '3.1.0', uploadState: 'SUCCEEDED' });
    if (url.includes(':publish')) return json({ itemId: ITEM, state: 'PENDING_REVIEW' });
    return json({
      itemId: ITEM,
      publishedItemRevisionStatus: {
        state: 'PUBLISHED',
        distributionChannels: [{ crxVersion: '3.0.0', deployPercentage: 100 }],
      },
      submittedItemRevisionStatus: { state: 'PENDING_REVIEW' },
    });
  };
  return { fetchImpl, calls };
}

const noopSleep = async () => {};

test('release uploads, publishes and prints the resulting status', async () => {
  const cwd = workspace();
  const { fetchImpl, calls } = store();
  const stdout = sink();
  const stderr = sink();
  const code = await runCli({
    argv: ['release', 'package.zip'],
    env: { CWS_ACCESS_TOKEN: 'tok' },
    cwd,
    stdout,
    stderr,
    fetchImpl,
    sleepImpl: noopSleep,
  });
  assert.equal(code, 0);
  assert.match(stdout.text, /ok {3}authenticated/);
  assert.match(stdout.text, /ok {3}uploaded 3\.1\.0/);
  assert.match(stdout.text, /ok {3}submitted — state PENDING_REVIEW/);
  assert.match(stdout.text, /published {2}3\.0\.0 · 100% · PUBLISHED/);
  assert.equal(calls.length, 3);
  assert.match(calls[1].url, /:publish$/);
  assert.deepEqual(JSON.parse(calls[1].init.body), { publishType: 'DEFAULT_PUBLISH', blockOnWarnings: false });
});

test('--staged switches the publish mode', async () => {
  const cwd = workspace();
  const { fetchImpl, calls } = store();
  const code = await runCli({
    argv: ['release', 'package.zip', '--staged'],
    env: { CWS_ACCESS_TOKEN: 'tok' },
    cwd,
    stdout: sink(),
    stderr: sink(),
    fetchImpl,
    sleepImpl: noopSleep,
  });
  assert.equal(code, 0);
  assert.equal(JSON.parse(calls[1].init.body).publishType, 'STAGED_PUBLISH');
});

test('--json keeps stdout machine-readable', async () => {
  const cwd = workspace();
  const { fetchImpl } = store();
  const stdout = sink();
  const code = await runCli({
    argv: ['release', 'package.zip', '--json'],
    env: { CWS_ACCESS_TOKEN: 'tok' },
    cwd,
    stdout,
    stderr: sink(),
    fetchImpl,
    sleepImpl: noopSleep,
  });
  assert.equal(code, 0);
  const parsed = JSON.parse(stdout.text);
  assert.equal(parsed.publish.state, 'PENDING_REVIEW');
  assert.equal(parsed.status.publishedItemRevisionStatus.state, 'PUBLISHED');
});

test('explains a missing item id instead of failing on the URL', async () => {
  const cwd = workspace({ publisherId: 'pub' });
  const stderr = sink();
  const code = await runCli({
    argv: ['release', 'package.zip'],
    env: { CWS_ACCESS_TOKEN: 'tok' },
    cwd,
    stdout: sink(),
    stderr,
    fetchImpl: async () => json({}),
    sleepImpl: noopSleep,
  });
  assert.equal(code, 1);
  assert.match(stderr.text, /missing itemId/);
});

test('rejects a package that is not a zip', async () => {
  const cwd = workspace();
  writeFileSync(join(cwd, 'package.zip'), 'not a zip');
  const stderr = sink();
  const code = await runCli({
    argv: ['release', 'package.zip'],
    env: { CWS_ACCESS_TOKEN: 'tok' },
    cwd,
    stdout: sink(),
    stderr,
    fetchImpl: async () => json({}),
  });
  assert.equal(code, 2);
  assert.match(stderr.text, /not a zip file/);
});

test('prints usage for a missing or unknown command', async () => {
  const empty = sink();
  assert.equal(await runCli({ argv: [], env: {}, stdout: sink(), stderr: empty }), 2);
  assert.match(empty.text, /Usage/);
  assert.equal(await runCli({ argv: ['deploy'], env: {}, stdout: sink(), stderr: sink() }), 2);
});
