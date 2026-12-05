export const API_BASE = 'https://chromewebstore.googleapis.com';

/**
 * Stable machine-readable failure codes. Agents branch on these; the message is
 * for humans. Adding a code is a compatible change, renaming one is not.
 */
export const ERROR_CODES = {
  NO_CREDENTIALS: 'no credentials were configured',
  CREDENTIALS_UNREADABLE: 'the service-account key could not be read or parsed',
  AUTH_FAILED: 'Google rejected the credentials',
  PUBLISHER_FORBIDDEN: 'the publisher/account is not authorized for this item',
  ITEM_NOT_FOUND: 'the item or publisher does not exist',
  ITEM_STATE_CONFLICT: 'the item is in a state that blocks this request',
  RATE_LIMITED: 'the store asked us to slow down',
  API_ERROR: 'the store returned an error that is not classified',
  UPLOAD_REJECTED: 'the store rejected the package',
  UPLOAD_TIMEOUT: 'the upload did not settle within the timeout',
  MISCONFIGURED: 'the repository configuration is invalid',
  INVALID_PACKAGE: 'the package path is invalid or not a zip',
  USAGE: 'the command line could not be parsed',
  INTERNAL: 'an unexpected failure',
};

/** HTTP status + Google reason -> code. Order matters: the first match wins. */
function classify(status, reason) {
  if (status === 401) return 'AUTH_FAILED';
  if (status === 403) return 'PUBLISHER_FORBIDDEN';
  if (status === 404) return 'ITEM_NOT_FOUND';
  if (status === 409) return 'ITEM_STATE_CONFLICT';
  if (status === 429) return 'RATE_LIMITED';
  const upper = (reason ?? '').toUpperCase();
  if (upper.includes('FAILED_PRECONDITION')) return 'ITEM_STATE_CONFLICT';
  if (upper.includes('NOT_FOUND')) return 'ITEM_NOT_FOUND';
  return 'API_ERROR';
}

/** The fix a human would try next, so an agent can relay it instead of guessing. */
function hintFor(code) {
  switch (code) {
    case 'AUTH_FAILED':
      return 'The token expired (about 1 hour) or the key is wrong; re-run the token exchange.';
    case 'PUBLISHER_FORBIDDEN':
      return 'Add the service-account email in the Developer Dashboard under Settings, in the Management section, then check publisherId in .cws.json.';
    case 'ITEM_NOT_FOUND':
      return 'Check itemId (the 32-character extension id) and publisherId; the item must exist in the store.';
    case 'ITEM_STATE_CONFLICT':
      return 'The item is not in a state that allows this; run `cws status` and act on the state it prints.';
    case 'RATE_LIMITED':
      return 'Wait and retry; the store rate-limits the Publish API.';
    default:
      return undefined;
  }
}

export class StoreError extends Error {
  constructor(message, { status, reason, code, hint } = {}) {
    super(message);
    this.name = 'StoreError';
    this.status = status;
    this.reason = reason;
    this.code = code ?? classify(status, reason);
    this.hint = hint ?? hintFor(this.code);
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Parse Google's error envelope: it names the reason, not the payload. */
export function parseStoreError(status, text) {
  let error;
  try {
    error = JSON.parse(text)?.error;
  } catch {
    // Not JSON: fall through to the bare status.
  }
  const detail = {};
  if (error && typeof error === 'object') {
    const message = Array.isArray(error.errors) ? error.errors[0]?.message : error.message;
    detail.reason = typeof error.status === 'string' ? error.status : undefined;
    detail.message = typeof message === 'string' ? message : undefined;
  }
  return { status, ...detail };
}

/** Only Google's error envelope is reported: it names the reason, not the payload. */
export function describeStoreError(status, text) {
  const { reason, message } = parseStoreError(status, text);
  const parts = [reason, message].filter((part) => typeof part === 'string' && part.length > 0);
  return parts.length > 0 ? `HTTP ${status}: ${parts.join(': ').slice(0, 400)}` : `HTTP ${status}`;
}

export function createStoreClient({
  token,
  baseUrl = API_BASE,
  fetchImpl = globalThis.fetch,
  sleepImpl = sleep,
} = {}) {
  if (!token) throw new StoreError('no access token');

  async function request(path, init = {}) {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    });
    const text = await response.text();
    if (!response.ok) {
      const detail = parseStoreError(response.status, text);
      throw new StoreError(describeStoreError(response.status, text), detail);
    }
    return text ? JSON.parse(text) : {};
  }

  const name = (publisherId, itemId) => `publishers/${publisherId}/items/${itemId}`;

  async function fetchStatus(item) {
    return request(`/v2/${name(item.publisherId, item.itemId)}:fetchStatus`);
  }

  return {
    async upload({ publisherId, itemId, bytes }) {
      return request(`/upload/v2/${name(publisherId, itemId)}:upload?uploadType=media`, {
        method: 'POST',
        headers: { 'content-type': 'application/zip' },
        body: bytes,
      });
    },

    fetchStatus,

    /**
     * Uploads can be processed asynchronously; the store only reports
     * `crxVersion` once the state settles.
     */
    async waitForUpload(item, { timeoutMs = 180_000, intervalMs = 1_000 } = {}) {
      const started = Date.now();
      for (;;) {
        const status = await fetchStatus(item);
        const state = status.lastAsyncUploadState;
        if (state === 'SUCCEEDED') return status;
        if (state === 'FAILED') {
          throw new StoreError('the store rejected the package (upload FAILED)', {
            code: 'UPLOAD_REJECTED',
            hint: 'Raise the manifest version above the published one and check the manifest and package size.',
          });
        }
        if (state === 'NOT_FOUND') throw new StoreError('the store has no record of the upload (NOT_FOUND)', { code: 'ITEM_NOT_FOUND' });
        if (Date.now() - started >= timeoutMs) {
          throw new StoreError(`upload still ${state ?? 'unknown'} after ${Math.round(timeoutMs / 1000)}s`, {
            code: 'UPLOAD_TIMEOUT',
            hint: 'Poll longer with --timeout, or check the Developer Dashboard.',
          });
        }
        await sleepImpl(intervalMs);
      }
    },

    async publish({ publisherId, itemId, publishType = 'DEFAULT_PUBLISH', blockOnWarnings = false }) {
      return request(`/v2/${name(publisherId, itemId)}:publish`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ publishType, blockOnWarnings }),
      });
    },

    async cancel({ publisherId, itemId }) {
      return request(`/v2/${name(publisherId, itemId)}:cancelSubmission`, { method: 'POST' });
    },
  };
}
