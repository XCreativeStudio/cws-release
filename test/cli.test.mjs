import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { JSON_PREFIX, runCli } from '../src/cli.mjs';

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
  assert.equal(parsed.ok, true);
  assert.equal(parsed.command, 'release');
  assert.equal(parsed.data.publish.state, 'PENDING_REVIEW');
  assert.equal(parsed.data.status.publishedItemRevisionStatus.state, 'PUBLISHED');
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
  assert.equal(code, 1);
  assert.match(stderr.text, /not a zip file/);
});

test('prints usage for a missing or unknown command', async () => {
  const empty = sink();
  assert.equal(await runCli({ argv: [], env: {}, stdout: sink(), stderr: empty }), 2);
  assert.match(empty.text, /Usage/);
  assert.equal(await runCli({ argv: ['deploy'], env: {}, stdout: sink(), stderr: sink() }), 2);
});

// --- stable error contract: agents branch on `code`, not on the message ---

async function failingJson(argv, env = { CWS_ACCESS_TOKEN: 'tok' }, cwd = workspace()) {
  const stdout = sink();
  const stderr = sink();
  const code = await runCli({
    argv: [...argv, '--json'],
    env,
    cwd,
    stdout,
    stderr,
    fetchImpl: store().fetchImpl,
    sleepImpl: noopSleep,
  });
  const line = stderr.text
    .split('\n')
    .find((entry) => entry.startsWith(JSON_PREFIX));
  return { code, stdout: stdout.text, stderr: stderr.text, error: JSON.parse(line.slice(JSON_PREFIX.length)) };
}

test('no credentials fails as NO_CREDENTIALS with a JSON envelope', async () => {
  const { code, stderr, error } = await failingJson(['status'], {}, workspace());
  assert.equal(code, 1);
  assert.equal(error.ok, false);
  assert.equal(error.error.code, 'NO_CREDENTIALS');
  assert.match(error.error.hint, /CWS_SERVICE_ACCOUNT_FILE/);
});

test('missing identifiers fail as MISCONFIGURED', async () => {
  const { code, error } = await failingJson(['status'], { CWS_ACCESS_TOKEN: 'tok' }, workspace({ publisherId: 'pub' }));
  assert.equal(code, 1);
  assert.equal(error.error.code, 'MISCONFIGURED');
});

test('a bad package fails as INVALID_PACKAGE', async () => {
  const cwd = workspace();
  writeFileSync(join(cwd, 'fake.zip'), 'not a zip');
  const { code, error } = await failingJson(['upload', 'fake.zip'], { CWS_ACCESS_TOKEN: 'tok' }, cwd);
  assert.equal(code, 1);
  assert.equal(error.error.code, 'INVALID_PACKAGE');
});

test('an unknown command keeps the usage exit code in JSON mode', async () => {
  const { code, error } = await failingJson(['nope']);
  assert.equal(code, 2);
  assert.equal(error.error.code, 'USAGE');
});

test('HTTP 403 maps to PUBLISHER_FORBIDDEN with the reason and a hint', async () => {
  const forbidden = async (url) => {
    if (url.includes(':fetchStatus')) {
      return json({ error: { code: 403, status: 'PERMISSION_DENIED', message: 'The caller does not have permission' } }, 403);
    }
    return json({});
  };
  const stderr = sink();
  const stdout = sink();
  const code = await runCli({
    argv: ['status', '--json'],
    env: { CWS_ACCESS_TOKEN: 'tok' },
    cwd: workspace(),
    stdout,
    stderr,
    fetchImpl: forbidden,
  });
  assert.equal(code, 1);
  assert.equal(stdout.text, '');
  const line = stderr.text.split('\n').find((entry) => entry.startsWith(JSON_PREFIX));
  const { error } = JSON.parse(line.slice(JSON_PREFIX.length));
  assert.equal(error.code, 'PUBLISHER_FORBIDDEN');
  assert.equal(error.status, 403);
  assert.equal(error.reason, 'PERMISSION_DENIED');
  assert.match(error.hint, /Developer Dashboard/);
});

test('HTTP 404 maps to ITEM_NOT_FOUND and 401 to AUTH_FAILED', async () => {
  const statusOf = (status, googleStatus) => async () =>
    json({ error: { code: status, status: googleStatus, message: 'nope' } }, status);
  const run = async (fetchImpl) => {
    const stderr = sink();
    await runCli({ argv: ['status', '--json'], env: { CWS_ACCESS_TOKEN: 'tok' }, cwd: workspace(), stdout: sink(), stderr, fetchImpl });
    const line = stderr.text.split('\n').find((entry) => entry.startsWith(JSON_PREFIX));
    return JSON.parse(line.slice(JSON_PREFIX.length)).error.code;
  };
  assert.equal(await run(statusOf(404, 'NOT_FOUND')), 'ITEM_NOT_FOUND');
  assert.equal(await run(statusOf(401, 'UNAUTHENTICATED')), 'AUTH_FAILED');
  assert.equal(await run(statusOf(429, 'RESOURCE_EXHAUSTED')), 'RATE_LIMITED');
});
