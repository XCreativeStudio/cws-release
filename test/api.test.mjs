import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StoreError, createStoreClient, describeStoreError } from '../src/api.mjs';

const ITEM = 'a'.repeat(32);
const item = { publisherId: 'pub', itemId: ITEM };

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function recorder(handler) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    return handler(url, init, calls.length);
  };
  return { fetchImpl, calls };
}

test('uploads the zip as a media request to the item', async () => {
  const { fetchImpl, calls } = recorder(() => json({ itemId: ITEM, crxVersion: '3.1.0', uploadState: 'SUCCEEDED' }));
  const client = createStoreClient({ token: 'tok', fetchImpl });
  const bytes = new Uint8Array([0x50, 0x4b, 3, 4]);
  const result = await client.upload({ ...item, bytes });
  assert.equal(result.crxVersion, '3.1.0');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://chromewebstore.googleapis.com/upload/v2/publishers/pub/items/${ITEM}:upload?uploadType=media`);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.authorization, 'Bearer tok');
  assert.equal(calls[0].init.headers['content-type'], 'application/zip');
  assert.deepEqual(Buffer.from(calls[0].init.body), Buffer.from(bytes));
});

test('publishes with the requested mode and warning behaviour', async () => {
  const { fetchImpl, calls } = recorder(() => json({ itemId: ITEM, state: 'PENDING_REVIEW' }));
  const client = createStoreClient({ token: 'tok', fetchImpl });
  await client.publish({ ...item, publishType: 'STAGED_PUBLISH', blockOnWarnings: true });
  assert.equal(calls[0].url, `https://chromewebstore.googleapis.com/v2/publishers/pub/items/${ITEM}:publish`);
  assert.deepEqual(JSON.parse(calls[0].init.body), { publishType: 'STAGED_PUBLISH', blockOnWarnings: true });
});

test('polls until the asynchronous upload settles', async () => {
  const { fetchImpl, calls } = recorder((_url, _init, count) =>
    count === 1 ? json({ lastAsyncUploadState: 'IN_PROGRESS' }) : json({ lastAsyncUploadState: 'SUCCEEDED' }),
  );
  const slept = [];
  const client = createStoreClient({ token: 'tok', fetchImpl, sleepImpl: async (ms) => slept.push(ms) });
  const status = await client.waitForUpload(item, { intervalMs: 5 });
  assert.equal(status.lastAsyncUploadState, 'SUCCEEDED');
  assert.equal(calls.length, 2);
  assert.deepEqual(slept, [5]);
});

test('fails fast when the store reports a failed upload', async () => {
  const { fetchImpl } = recorder(() => json({ lastAsyncUploadState: 'FAILED' }));
  const client = createStoreClient({ token: 'tok', fetchImpl, sleepImpl: async () => {} });
  await assert.rejects(client.waitForUpload(item), /rejected the package/);
});

test('reports the reason from Google’s error envelope without the token', async () => {
  const { fetchImpl } = recorder(() =>
    json({ error: { code: 403, status: 'PERMISSION_DENIED', message: 'The caller does not have permission' } }, 403),
  );
  const client = createStoreClient({ token: 'secret-token', fetchImpl });
  await assert.rejects(client.fetchStatus(item), (error) => {
    assert.ok(error instanceof StoreError);
    assert.match(error.message, /HTTP 403/);
    assert.match(error.message, /PERMISSION_DENIED/);
    assert.doesNotMatch(error.message, /secret-token/);
    return true;
  });
});

test('handles a non-JSON error body', async () => {
  const { fetchImpl } = recorder(() => new Response('<html>oops</html>', { status: 502 }));
  const client = createStoreClient({ token: 'tok', fetchImpl });
  await assert.rejects(client.fetchStatus(item), /HTTP 502$/);
  assert.equal(describeStoreError(502, '<html>'), 'HTTP 502');
});
