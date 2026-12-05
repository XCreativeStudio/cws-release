import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export class AuthError extends Error {
  constructor(message, { code = 'AUTH_FAILED', hint } = {}) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.hint = hint;
  }
}

const EXPIRED_HINT = 'Access tokens last about an hour; re-run the token exchange (or refresh CWS_ACCESS_TOKEN).';

/** base64url, which JWTs use and Node's base64 is one replace away from. */
export function base64url(input) {
  return Buffer.from(input).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Self-signed JWT: the service-account flow, no browser and no refresh token. */
export function buildAssertion(key, { now = Math.floor(Date.now() / 1000), scope = SCOPE } = {}) {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: key.client_email,
      scope,
      aud: key.token_uri ?? TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${signer.sign(key.private_key, 'base64url')}`;
}

/** Read and sanity-check the service-account key before any network call. */
export function readServiceAccount(env = process.env) {
  const inline = env.CWS_SERVICE_ACCOUNT;
  const file = env.CWS_SERVICE_ACCOUNT_FILE;
  if (!inline && !file) {
    throw new AuthError(
      'no credentials: set CWS_SERVICE_ACCOUNT (key JSON) or CWS_SERVICE_ACCOUNT_FILE, or CWS_ACCESS_TOKEN',
      { code: 'NO_CREDENTIALS', hint: 'Export CWS_SERVICE_ACCOUNT_FILE to the service-account key, or CWS_ACCESS_TOKEN for a one-off run.' },
    );
  }

  let raw = inline;
  if (!raw) {
    try {
      raw = readFileSync(file, 'utf8');
    } catch (error) {
      throw new AuthError(`cannot read CWS_SERVICE_ACCOUNT_FILE (${file}): ${error.message}`, {
        code: 'CREDENTIALS_UNREADABLE',
        hint: 'CWS_SERVICE_ACCOUNT_FILE must point at the downloaded JSON key file.',
      });
    }
  }

  let key;
  try {
    key = JSON.parse(raw);
  } catch {
    throw new AuthError(
      'the service-account JSON is not valid JSON — paste the whole key file; a private_key pasted through a shell or CI variable usually loses its newlines',
      { code: 'CREDENTIALS_UNREADABLE', hint: 'Store the key in a CI secret as the exact file contents, newlines included.' },
    );
  }
  if (typeof key.private_key !== 'string' || !key.private_key.includes('BEGIN PRIVATE KEY')) {
    throw new AuthError('the service-account JSON has no usable private_key; paste the whole key file', { code: 'CREDENTIALS_UNREADABLE' });
  }
  if (typeof key.client_email !== 'string' || !key.client_email.includes('@')) {
    throw new AuthError('the service-account JSON has no client_email; paste the whole key file', { code: 'CREDENTIALS_UNREADABLE' });
  }
  return key;
}

/**
 * Exchange a service-account key for an access token, unless one is already
 * provided. `CWS_ACCESS_TOKEN` keeps `gcloud auth print-access-token` and the
 * OAuth 2.0 Playground usable without a key file.
 */
export async function getAccessToken({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  if (env.CWS_ACCESS_TOKEN) {
    return { token: env.CWS_ACCESS_TOKEN, source: 'CWS_ACCESS_TOKEN' };
  }

  const key = readServiceAccount(env);
  const assertion = buildAssertion(key);
  const response = await fetchImpl(key.token_uri ?? TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || typeof body.access_token !== 'string') {
    const detail = body.error_description ?? body.error ?? 'no error details in the response';
    throw new AuthError(`could not get an access token: HTTP ${response.status} (${detail})`, { hint: EXPIRED_HINT });
  }
  return { token: body.access_token, source: 'service account', expiresIn: body.expires_in };
}
