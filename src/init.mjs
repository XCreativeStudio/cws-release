import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_FILE } from './config.mjs';

const SKILL_DIR = '.agents/skills/chrome-web-store-publish';
const SKILL_FILE = 'SKILL.md';
const INSTALL_FILE = 'INSTALL.md';

/** The smallest repository config: the zip glob covers pnpm/chrome-extension style builds. */
const DEFAULT_CONFIG = {
  publisherId: '',
  itemId: '',
  zip: '.output/*-chrome.zip',
};

/**
 * Write the committed boilerplate a repository needs for the CLI and the skill.
 * Existing files are left alone unless `force` is set, so re-running is safe.
 */
export function init({ cwd = process.cwd(), force = false, log = (line) => process.stdout.write(`${line}\n`) } = {}) {
  const configPath = join(cwd, CONFIG_FILE);
  if (existsSync(configPath) && !force) {
    log(`${CONFIG_FILE} already exists — left unchanged`);
  } else {
    writeFileSync(configPath, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`);
    log(`wrote   ${CONFIG_FILE}`);
  }

  const skillPath = join(cwd, SKILL_DIR);
  if (existsSync(skillPath) && !existsSync(join(skillPath, SKILL_FILE))) {
    log(`skipped ${SKILL_DIR} — path exists but is not a skill directory`);
  } else if (existsSync(join(skillPath, SKILL_FILE)) && !force) {
    log(`${SKILL_DIR} already exists — left unchanged`);
  } else {
    mkdirSync(skillPath, { recursive: true });
    for (const file of [SKILL_FILE, INSTALL_FILE]) {
      writeFileSync(join(skillPath, file), readFileSync(new URL(`../${file}`, import.meta.url)));
    }
    log(`wrote   ${SKILL_DIR}/{${SKILL_FILE},${INSTALL_FILE}}`);
  }

  if (!existsSync(configPath) || defaultsOnly(configPath)) {
    log(`\nnext    fill publisherId and itemId in ${CONFIG_FILE} (never the key)`);
  }
  log('        check   npx -y --package=github:XCreativeStudio/cws-release -- cws check');
  return 0;
}

function defaultsOnly(configPath) {
  try {
    const file = JSON.parse(readFileSync(configPath, 'utf8'));
    return file.publisherId === '' || file.itemId === '';
  } catch {
    return false;
  }
}


