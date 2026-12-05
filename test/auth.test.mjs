import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  AuthError,
  SCOPE,
  TOKEN_URL,
  buildAssertion,
  getAccessToken,
  readServiceAccount,
} from '../src/auth.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const serviceAccount = {
  type: 'service_account',
  client_email: 'cws@example.iam.gserviceaccount.com',
  private_key: privateKey,
};

test('signs a JWT the service-account flow can verify', () => {
  const assertion = buildAssertion(serviceAccount, { now: 1_700_000_000 });
  const [header, claims, signature] = assertion.split('.');

  const decodedHeader = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
  assert.deepEqual(decodedHeader, { alg: 'RS256', typ: 'JWT' });

  const decodedClaims = JSON.parse(Buffer.from(claims, 'base64url').toString('utf8'));
  assert.equal(decodedClaims.iss, serviceAccount.client_email);
  assert.equal(decodedClaims.scope, SCOPE);
  assert.equal(decodedClaims.aud, TOKEN_URL);
  assert.equal(decodedClaims.iat, 1_700_000_000);
  assert.equal(decodedClaims.exp, 1_700_003_600);

  assert.equal(verify('RSA-SHA256', Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, 'base64url')), true);
});

test('reads the key from an inline environment variable', () => {
  const key = readServiceAccount({ CWS_SERVICE_ACCOUNT: JSON.stringify(serviceAccount) });
  assert.equal(key.client_email, serviceAccount.client_email);
});

test('reads the key from a file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cws-auth-'));
  const file = join(dir, 'key.json');
  writeFileSync(file, JSON.stringify(serviceAccount));
  const key = readServiceAccount({ CWS_SERVICE_ACCOUNT_FILE: file });
  assert.equal(key.client_email, serviceAccount.client_email);
});

test('explains the usual CI failure: mutilated JSON', () => {
  assert.throws(() => readServiceAccount({ CWS_SERVICE_ACCOUNT: '{ "private_key": "---' }), (error) => {
    assert.ok(error instanceof AuthError);
    assert.match(error.message, /not valid JSON/);
    assert.match(error.message, /newlines/);
    return true;
  });
});

test('rejects a key without a private key or client_email', () => {
  assert.throws(() => readServiceAccount({ CWS_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'a@b' }) }), /private_key/);
  assert.throws(() => readServiceAccount({ CWS_SERVICE_ACCOUNT: JSON.stringify({ private_key: privateKey }) }), /client_email/);
});

test('exchanges the assertion for a token', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ access_token: 'tok-123', expires_in: 3599 }), { status: 200 });
  };
  const result = await getAccessToken({ env: { CWS_SERVICE_ACCOUNT: JSON.stringify(serviceAccount) }, fetchImpl });
  assert.equal(result.token, 'tok-123');
  assert.equal(result.source, 'service account');
  assert.equal(calls[0].url, TOKEN_URL);
  assert.equal(calls[0].init.method, 'POST');
  const body = calls[0].init.body;
  assert.equal(body.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
  assert.equal(body.get('assertion').split('.').length, 3);
});

test('surfaces the token endpoint error without leaking the assertion', async () => {
  const fetchImpl = async () =>
    new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid JWT' }), { status: 400 });
  await assert.rejects(
    getAccessToken({ env: { CWS_SERVICE_ACCOUNT: JSON.stringify(serviceAccount) }, fetchImpl }),
    (error) => {
      assert.ok(error instanceof AuthError);
      assert.match(error.message, /HTTP 400/);
      assert.match(error.message, /Invalid JWT/);
      assert.doesNotMatch(error.message, /eyJ/);
      return true;
    },
  );
});

test('uses CWS_ACCESS_TOKEN without a key or a network call', async () => {
  let called = false;
  const result = await getAccessToken({
    env: { CWS_ACCESS_TOKEN: 'pre-fetched' },
    fetchImpl: async () => {
      called = true;
      throw new Error('must not be called');
    },
  });
  assert.deepEqual(result, { token: 'pre-fetched', source: 'CWS_ACCESS_TOKEN' });
  assert.equal(called, false);
});
