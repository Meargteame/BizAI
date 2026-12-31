/**
 * Saves a copy of the whole database in ./backups. It only reads.
 *
 *   npm run backup                   the database in .env
 *   npm run backup -- .env.vercel    the live site's
 *
 * The file holds customers' data: keep it private, and delete it when you no
 * longer need it. It needs PostgreSQL's own pg_dump, at least as new as the
 * database. restore.js brings the data back.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';

const FOLDER = path.join(import.meta.dirname, '..', 'backups');
const WINDOWS_FOLDER = 'C:/Program Files/PostgreSQL';

/** The path of a PostgreSQL program, or null. On Windows it is usually not on the PATH; the newest one counts. */
export function findProgram(name) {
  if (spawnSync(name, ['--version']).status === 0) return name;
  const versions = fs.existsSync(WINDOWS_FOLDER) ? fs.readdirSync(WINDOWS_FOLDER).sort((a, b) => Number(b) - Number(a)) : [];
  return versions.map((v) => `${WINDOWS_FOLDER}/${v}/bin/${name}.exe`).find((file) => fs.existsSync(file)) || null;
}

/** The address as settings for PostgreSQL's programs, so that the password is never in a command that others can see. */
export function settingsFor(databaseUrl) {
  const url = new URL(databaseUrl);
  return {
    PGHOST: url.hostname.replace('-pooler.', '.'), // Neon: a copy needs a direct connection
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    ...(url.searchParams.has('sslmode') && { PGSSLMODE: url.searchParams.get('sslmode') }),
    ...(url.searchParams.has('channel_binding') && { PGCHANNELBINDING: url.searchParams.get('channel_binding') }),
  };
}

/** Runs one of PostgreSQL's programs on a database. Throws with its message when it fails. */
export function run(program, args, databaseUrl) {
  const { status, stderr, error } = spawnSync(program, args, { env: { ...process.env, ...settingsFor(databaseUrl) }, encoding: 'utf8', maxBuffer: 1e8 });
  if (status !== 0) throw new Error(stderr?.trim() || error?.message || `${path.basename(program)} failed`);
}

/** Returns the file. It only gets its name when it is complete and can be read back. */
export function backup(databaseUrl, folder = FOLDER) {
  const [dump, restore] = ['pg_dump', 'pg_restore'].map(findProgram);
  if (!dump || !restore) throw new Error('pg_dump is missing. Install PostgreSQL from https://www.postgresql.org/download/');
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `bizai-${new Date().toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '')}.dump`);
  const unfinished = `${file}.unfinished`;
  try {
    run(dump, ['--format=custom', '--no-owner', '--no-privileges', `--file=${unfinished}`], databaseUrl);
    run(restore, ['--list', unfinished], databaseUrl);
    fs.renameSync(unfinished, file);
  } finally {
    fs.rmSync(unfinished, { force: true });
  }
  return file;
}

function main() {
  const source = process.argv[2] || '.env';
  const { DATABASE_URL } = parseEnv(fs.readFileSync(source, 'utf8'));
  if (!DATABASE_URL) throw new Error(`There is no DATABASE_URL in ${source}`);
  const file = backup(DATABASE_URL);
  console.log(`✅ Saved ${path.relative(process.cwd(), file)} (${Math.ceil(fs.statSync(file).size / 1024)} KB)`);
  console.log('It holds customers\' data. Keep it private.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (err) {
    console.error(`❌ No backup was made: ${err.message}`);
    process.exitCode = 1;
  }
}
