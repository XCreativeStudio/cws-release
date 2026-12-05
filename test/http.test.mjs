import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createStoreClient } from '../src/api.mjs';

/** One real round trip, so fetch/HTTP semantics are covered, not just mocks. */
test('speaks HTTP to a real server', async () => {
  const seen = {};
  const server = createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      seen.method = request.method;
      seen.url = request.url;
      seen.authorization = request.headers.authorization;
      seen.contentType = request.headers['content-type'];
      seen.body = Buffer.concat(chunks);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ uploadState: 'SUCCEEDED', crxVersion: '1.2.3' }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const client = createStoreClient({ token: 'tok', baseUrl: `http://127.0.0.1:${port}` });
    const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const result = await client.upload({ publisherId: 'pub', itemId: 'a'.repeat(32), bytes });

    assert.equal(result.crxVersion, '1.2.3');
    assert.equal(seen.method, 'POST');
    assert.equal(seen.url, `/upload/v2/publishers/pub/items/${'a'.repeat(32)}:upload?uploadType=media`);
    assert.equal(seen.authorization, 'Bearer tok');
    assert.equal(seen.contentType, 'application/zip');
    assert.deepEqual(seen.body, bytes);
  } finally {
    server.close();
  }
});
