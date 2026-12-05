import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ConfigError, loadConfig, normalizePublishType, resolveZipPath } from '../src/config.mjs';

const ITEM = 'a'.repeat(32);

function workspace(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cws-config-'));
  for (const [name, contents] of Object.entries(files)) {
    writeFileSync(join(dir, name), contents);
  }
  return dir;
}

test('reads .cws.json and defaults the publish type', () => {
  const cwd = workspace({ '.cws.json': JSON.stringify({ publisherId: 'pub', itemId: ITEM }) });
  const config = loadConfig({ cwd, env: {} });
  assert.equal(config.publisherId, 'pub');
  assert.equal(config.itemId, ITEM);
  assert.equal(config.publishType, 'DEFAULT_PUBLISH');
});

test('environment wins over the file, overrides win over both', () => {
  const cwd = workspace({ '.cws.json': JSON.stringify({ publisherId: 'file', itemId: ITEM, zip: 'a.zip' }) });
  const config = loadConfig({ cwd, env: { CWS_PUBLISHER_ID: 'env', CWS_ZIP: 'b.zip' }, overrides: { zip: 'c.zip' } });
  assert.equal(config.publisherId, 'env');
  assert.equal(config.zip, 'c.zip');
});

test('empty environment values behave like unset', () => {
  const cwd = workspace({ '.cws.json': JSON.stringify({ publisherId: 'file' }) });
  assert.equal(loadConfig({ cwd, env: { CWS_PUBLISHER_ID: '  ' } }).publisherId, 'file');
});

test('accepts the extension id under either env name', () => {
  const cwd = workspace();
  assert.equal(loadConfig({ cwd, env: { CWS_EXTENSION_ID: ITEM } }).itemId, ITEM);
  assert.equal(loadConfig({ cwd, env: { CWS_ITEM_ID: ITEM } }).itemId, ITEM);
});

test('rejects a malformed item id with the expected shape', () => {
  const cwd = workspace({ '.cws.json': JSON.stringify({ itemId: 'not-an-id' }) });
  assert.throws(() => loadConfig({ cwd, env: {} }), (error) => {
    assert.ok(error instanceof ConfigError);
    assert.match(error.message, /32-character extension id/);
    return true;
  });
});

test('rejects an unreadable config file', () => {
  const cwd = workspace({ '.cws.json': '{ nope' });
  assert.throws(() => loadConfig({ cwd, env: {} }), /is not valid JSON/);
});

test('normalizes publish types and rejects unknown ones', () => {
  assert.equal(normalizePublishType('staged'), 'STAGED_PUBLISH');
  assert.equal(normalizePublishType('live'), 'DEFAULT_PUBLISH');
  assert.equal(normalizePublishType(undefined), 'DEFAULT_PUBLISH');
  assert.throws(() => normalizePublishType('maybe'), /publishType/);
});

test('expands a single glob in the package name', () => {
  const cwd = workspace({
    'cws-3.1.0.zip': 'PK',
    'cws-3.0.0.zip': 'PK',
  });
  assert.equal(resolveZipPath('cws-3.1.0.zip', cwd), join(cwd, 'cws-3.1.0.zip'));
  assert.equal(resolveZipPath('cws-3.1.*.zip', cwd), join(cwd, 'cws-3.1.0.zip'));
});

test('reports an ambiguous glob instead of picking one', () => {
  const cwd = workspace({ 'a-1.zip': 'PK', 'b-1.zip': 'PK' });
  assert.throws(() => resolveZipPath('*-1.zip', cwd), /ambiguous/);
});
