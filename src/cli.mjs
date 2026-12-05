import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { AuthError, getAccessToken } from './auth.mjs';
import { StoreError, createStoreClient } from './api.mjs';
import { ConfigError, loadConfig, requireFields, resolveZipPath } from './config.mjs';
import { init } from './init.mjs';

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const USAGE = `cws — Chrome Web Store API v2 CLI

Usage
  cws init               write .cws.json and the skill into the current repository
  cws check              prove the credentials work, and read the item status
  cws upload [zip]       upload a package to an existing item
  cws publish            submit the uploaded package for review
  cws release [zip]      upload, then publish, then print the status
  cws status             print the published and submitted revision state
  cws cancel             cancel a submission that is under review

Options
  --config <path>      .cws.json to use (default: ./.cws.json)
  --zip <path>         package path or a single * / ? glob
  --staged             publish with STAGED_PUBLISH (approve now, deploy later)
  --live               publish with DEFAULT_PUBLISH (overrides .cws.json)
  --block-on-warnings  make the publish request fail when validation warns
  --api <url>          override the API base URL (tests, mock store)
  --json               print { ok, command, data } on stdout; progress goes to stderr
  --timeout <ms>       upload polling timeout (default: 180000)
  --force              with init: overwrite existing files
  -h, --help
  -v, --version

  On failure with --json, stderr carries one line: "cws:json {...}" whose
  error.code is stable (e.g. NO_CREDENTIALS, AUTH_FAILED, PUBLISHER_FORBIDDEN,
  ITEM_NOT_FOUND, MISCONFIGURED, UPLOAD_REJECTED, UPLOAD_TIMEOUT), plus a hint.

Config (.cws.json, committed — identifiers only, never secrets)
  { "publisherId": "...", "itemId": "<32-char extension id>", "zip": ".output/*-chrome.zip" }

Environment
  CWS_SERVICE_ACCOUNT        service-account key JSON (CI secret)
  CWS_SERVICE_ACCOUNT_FILE   path to the key JSON (local)
  CWS_ACCESS_TOKEN           use an existing token instead of a key
  CWS_PUBLISHER_ID           overrides publisherId
  CWS_ITEM_ID                overrides itemId (CWS_EXTENSION_ID also works)
  CWS_ZIP, CWS_PUBLISH_TYPE  override the package and publish mode
`;

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
    this.code = 'USAGE';
  }
}

export function parseArgs(argv) {
  const options = {};
  const positionals = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--version' || arg === '-v') options.version = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--staged') options.staged = true;
    else if (arg === '--live') options.live = true;
    else if (arg === '--block-on-warnings') options.blockOnWarnings = true;
    else if (arg === '--force') options.force = true;
    else if (arg === '--config' || arg === '--zip' || arg === '--api' || arg === '--timeout') {
      const value = argv[index + 1];
      if (value === undefined) throw new UsageError(`${arg} needs a value`);
      index += 1;
      options[arg.slice(2)] = value;
    } else if (arg.startsWith('-')) {
      throw new UsageError(`unknown option ${arg}`);
    } else {
      positionals.push(arg);
    }
  }

  if (options.staged && options.live) throw new UsageError('--staged and --live are mutually exclusive');
  if (options.timeout !== undefined) {
    const timeout = Number(options.timeout);
    if (!Number.isFinite(timeout) || timeout <= 0) throw new UsageError('--timeout must be a positive number of milliseconds');
    options.timeout = timeout;
  }
  return { command: positionals[0], args: positionals.slice(1), options };
}

function printStatus(log, status, fallbackItemId) {
  log(`item       ${status.itemId ?? fallbackItemId}`);
  const published = status.publishedItemRevisionStatus;
  const submitted = status.submittedItemRevisionStatus;
  if (published) {
    const channel = published.distributionChannels?.[0];
    log(
      `published  ${channel?.crxVersion ?? 'unknown version'} · ${channel?.deployPercentage ?? 100}% · ${published.state ?? 'unknown'}`,
    );
  } else {
    log('published  —');
  }
  if (submitted) log(`submitted  ${submitted.state ?? 'unknown'}`);
  else log('submitted  —');
  if (status.takenDown) log('warning    taken down for a policy violation — open the developer dashboard');
  if (status.warned) log('warning    warned for a policy violation — open the developer dashboard');
}

/** Marks the one-line JSON envelope among the human progress lines on stderr. */
export const JSON_PREFIX = 'cws:json ';

/** JSON success envelope: stable key order, so agents can diff outputs over time. */
export function envelope(command, data) {
  return { ok: true, command, data };
}

/** JSON failure envelope: the whole point is that `code` never changes meaning. */
export function failureEnvelope(error) {
  const known = error?.name && ['UsageError', 'ConfigError', 'AuthError', 'StoreError'].includes(error.name);
  const code = known ? (error.code ?? 'INTERNAL') : 'INTERNAL';
  const error_ = { code, message: known ? error.message : 'unexpected failure; set CWS_DEBUG=1 for a stack trace' };
  if (typeof error.status === 'number') error_.status = error.status;
  if (error.reason !== undefined) error_.reason = error.reason;
  if (error.hint !== undefined) error_.hint = error.hint;
  return { ok: false, error: error_ };
}

export async function runCli({
  argv = process.argv.slice(2),
  env = process.env,
  cwd = process.cwd(),
  stdout = process.stdout,
  stderr = process.stderr,
  fetchImpl = globalThis.fetch,
  sleepImpl,
} = {}) {
  try {
    const { command, args, options } = parseArgs(argv);
    if (options.help) {
      stdout.write(USAGE);
      return 0;
    }
    if (options.version) {
      stdout.write(`${VERSION}\n`);
      return 0;
    }
    if (command === undefined) {
      stderr.write(USAGE);
      return 2;
    }
    if (!['init', 'check', 'upload', 'publish', 'release', 'status', 'cancel'].includes(command)) {
      throw new UsageError(`unknown command: ${command}`);
    }
    if (command === 'init') {
      const lines = [];
      const result = init({ cwd, force: options.force === true, log: (line) => lines.push(line) });
      for (const line of lines) (options.json ? stderr : stdout).write(`${line}\n`);
      if (options.json) emit({ lines });
      return result;
    }

    const log = options.json
      ? (line) => stderr.write(`${line}\n`)
      : (line) => stdout.write(`${line}\n`);
    const emit = (data) => stdout.write(`${JSON.stringify(envelope(command, data), null, 2)}\n`);

    const config = loadConfig({ cwd, configPath: options.config, env });
    const access = await getAccessToken({ env, fetchImpl });
    log(`ok   authenticated (${access.source})`);
    const client = createStoreClient({
      token: access.token,
      baseUrl: options.api,
      fetchImpl,
      sleepImpl,
    });

    if (command === 'check') {
      if (config.publisherId !== undefined && config.itemId !== undefined) {
        const status = await client.fetchStatus(config);
        log(`ok   store access confirmed for ${config.itemId}`);
        printStatus(log, status, config.itemId);
        if (options.json) emit(status);
      } else {
        log('hint set publisherId and itemId in .cws.json to verify store access too');
        if (options.json) emit({ authenticated: true, source: access.source });
      }
      return 0;
    }

    requireFields(config, ['publisherId', 'itemId']);

    if (command === 'status') {
      const status = await client.fetchStatus(config);
      printStatus(log, status, config.itemId);
      if (options.json) emit(status);
      return 0;
    }

    if (command === 'cancel') {
      await client.cancel(config);
      log('ok   submission cancelled');
      if (options.json) emit({ cancelled: true });
      return 0;
    }

    if (command === 'publish') {
      const result = await client.publish({
        ...config,
        publishType: options.staged ? 'STAGED_PUBLISH' : options.live ? 'DEFAULT_PUBLISH' : config.publishType,
        blockOnWarnings: options.blockOnWarnings === true,
      });
      log(`ok   submitted — state ${result.state ?? 'unknown'}`);
      const warnings = result.warningInfo?.warnings ?? [];
      for (const warning of warnings) log(`warn ${warning.reason ?? 'warning'}: ${warning.description ?? ''}`.trim());
      if (options.json) emit(result);
      return 0;
    }

    const zipPath = resolveZipPath(args[0] ?? options.zip ?? config.zip, cwd);
    const bytes = readFileSync(zipPath);
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      throw new UsageError(`${zipPath} is not a zip file`);
    }
    log(`...  uploading ${basename(zipPath)} (${bytes.length.toLocaleString('en-US')} bytes)`);

    const uploaded = await client.upload({ ...config, bytes });
    let status = null;
    if (uploaded.uploadState === 'IN_PROGRESS') {
      status = await client.waitForUpload(config, { timeoutMs: options.timeout ?? 180_000 });
    }
    const version = uploaded.crxVersion ?? status?.submittedItemRevisionStatus?.distributionChannels?.[0]?.crxVersion;
    log(`ok   uploaded${version ? ` ${version}` : ''}`);

    if (command === 'upload') {
      if (options.json) emit(status ?? uploaded);
      return 0;
    }

    const published = await client.publish({
      ...config,
      publishType: options.staged ? 'STAGED_PUBLISH' : options.live ? 'DEFAULT_PUBLISH' : config.publishType,
      blockOnWarnings: options.blockOnWarnings === true,
    });
    log(`ok   submitted — state ${published.state ?? 'unknown'}`);
    const warnings = published.warningInfo?.warnings ?? [];
    for (const warning of warnings) log(`warn ${warning.reason ?? 'warning'}: ${warning.description ?? ''}`.trim());

    const finalStatus = await client.fetchStatus(config);
    printStatus(log, finalStatus, config.itemId);
    if (options.json) emit({ upload: status ?? uploaded, publish: published, status: finalStatus });
    return 0;
  } catch (error) {
    const wantsJson = Array.isArray(argv) && argv.includes('--json');
    // stderr also carries progress lines, so the envelope gets a prefix that
    // cannot appear in them: agents extract the line after it, no guessing.
    if (wantsJson) stderr.write(`${JSON_PREFIX}${JSON.stringify(failureEnvelope(error))}\n`);
    if (error instanceof UsageError) {
      if (!wantsJson) stderr.write(`cws: ${error.message}\n\n${USAGE}`);
      return 2;
    }
    const known =
      error instanceof ConfigError || error instanceof AuthError || error instanceof StoreError;
    if (!wantsJson) {
      stderr.write(`cws: ${known ? error.message : 'unexpected failure; set CWS_DEBUG=1 for a stack trace'}\n`);
      if (known && error.hint) stderr.write(`hint: ${error.hint}\n`);
    }
    if (!known && env.CWS_DEBUG) stderr.write(`${error.stack}\n`);
    return 1;
  }
}
