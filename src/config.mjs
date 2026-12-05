import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export const CONFIG_FILE = '.cws.json';
export const DEFAULT_PUBLISH_TYPE = 'DEFAULT_PUBLISH';
export const PUBLISH_TYPES = ['DEFAULT_PUBLISH', 'STAGED_PUBLISH'];

const ITEM_ID = /^[a-p]{32}$/;

export class ConfigError extends Error {
  constructor(message, { code = 'MISCONFIGURED', hint } = {}) {
    super(message);
    this.name = 'ConfigError';
    this.code = code;
    this.hint = hint;
  }
}

/** Trimmed, non-empty strings only — empty env vars behave like unset ones. */
function defined(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

export function normalizePublishType(value, fallback = DEFAULT_PUBLISH_TYPE) {
  const raw = defined(value)?.toUpperCase().replace(/^STAGED$/, 'STAGED_PUBLISH').replace(/^LIVE$/, 'DEFAULT_PUBLISH');
  if (!raw) return fallback;
  if (!PUBLISH_TYPES.includes(raw)) {
    throw new ConfigError(`publishType must be one of ${PUBLISH_TYPES.join(', ')}; got ${JSON.stringify(value)}`);
  }
  return raw;
}

/**
 * Merge the repository config file with environment variables and overrides.
 * Precedence: explicit overrides (CLI) > environment > `.cws.json`.
 */
export function loadConfig({ cwd = process.cwd(), configPath, env = process.env, overrides = {} } = {}) {
  const path = resolve(cwd, configPath ?? CONFIG_FILE);
  let file = {};
  if (existsSync(path)) {
    try {
      file = JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
      throw new ConfigError(`${path} is not valid JSON (${error.message})`);
    }
    if (typeof file !== 'object' || file === null || Array.isArray(file)) {
      throw new ConfigError(`${path} must contain a JSON object`);
    }
  }

  const config = {
    publisherId: defined(overrides.publisherId) ?? defined(env.CWS_PUBLISHER_ID) ?? defined(file.publisherId),
    itemId:
      defined(overrides.itemId) ??
      defined(env.CWS_ITEM_ID) ??
      defined(env.CWS_EXTENSION_ID) ??
      defined(file.itemId),
    zip: defined(overrides.zip) ?? defined(env.CWS_ZIP) ?? defined(file.zip),
    publishType: normalizePublishType(overrides.publishType ?? env.CWS_PUBLISH_TYPE ?? file.publishType),
    configPath: existsSync(path) ? path : undefined,
  };

  if (config.itemId !== undefined && !ITEM_ID.test(config.itemId)) {
    throw new ConfigError(
      `itemId must be the 32-character extension id (a–p), got ${JSON.stringify(config.itemId)}`,
    );
  }
  if (config.publisherId !== undefined && !/^[^\s/]+$/.test(config.publisherId)) {
    throw new ConfigError(`publisherId must not contain spaces or slashes, got ${JSON.stringify(config.publisherId)}`);
  }
  return config;
}

export function requireFields(config, fields) {
  const missing = fields.filter((field) => config[field] === undefined);
  if (missing.length > 0) {
    throw new ConfigError(
      `missing ${missing.join(', ')} — set it in ${CONFIG_FILE} or pass the matching CWS_* environment variable`,
    );
  }
  return config;
}

/**
 * Resolve a zip path, expanding a single `*`/`?` glob in the file name.
 * The project's zip name carries the version, so a glob is the common case.
 */
export function resolveZipPath(spec, cwd = process.cwd()) {
  if (!spec) {
    throw new ConfigError('no package: pass a zip path, or set "zip" in .cws.json', { code: 'INVALID_PACKAGE' });
  }
  if (!/[*?]/.test(spec)) {
    const path = resolve(cwd, spec);
    if (!existsSync(path)) throw new ConfigError(`package not found: ${path}`, { code: 'INVALID_PACKAGE' });
    return path;
  }

  const dir = resolve(cwd, dirname(spec));
  const pattern = basename(spec);
  if (!existsSync(dir)) throw new ConfigError(`package directory not found: ${dir}`, { code: 'INVALID_PACKAGE' });
  const source = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  const matcher = new RegExp(`^${source}$`);
  const matches = readdirSync(dir)
    .filter((name) => matcher.test(name))
    .sort();
  if (matches.length === 0) throw new ConfigError(`no package matches ${spec}`, { code: 'INVALID_PACKAGE' });
  if (matches.length > 1) {
    throw new ConfigError(`ambiguous package: ${matches.length} files match ${spec} (${matches.join(', ')})`, {
      code: 'INVALID_PACKAGE',
      hint: 'Remove the stale zips or pass the exact file path.',
    });
  }
  return join(dir, matches[0]);
}
