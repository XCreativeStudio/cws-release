export const API_BASE = 'https://chromewebstore.googleapis.com';

export class StoreError extends Error {
  constructor(message, { status, reason } = {}) {
    super(message);
    this.name = 'StoreError';
    this.status = status;
    this.reason = reason;
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Only Google's error envelope is reported: it names the reason, not the payload. */
export function describeStoreError(status, text) {
  let error;
  try {
    error = JSON.parse(text)?.error;
  } catch {
    // Not JSON: fall through to the bare status.
  }
  const parts = [error?.status, error?.message].filter((part) => typeof part === 'string' && part.length > 0);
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
      throw new StoreError(describeStoreError(response.status, text), { status: response.status });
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
        if (state === 'FAILED') throw new StoreError('the store rejected the package (upload FAILED)');
        if (state === 'NOT_FOUND') throw new StoreError('the store has no record of the upload (NOT_FOUND)');
        if (Date.now() - started >= timeoutMs) {
          throw new StoreError(`upload still ${state ?? 'unknown'} after ${Math.round(timeoutMs / 1000)}s`);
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
