/**
 * Replaces ALL data in a database with a file made by backup.js:
 *
 *   npm run restore -- backups/bizai-2027-01-31-120000.dump .env.restore
 *
 * The second file has the DATABASE_URL to write to. It may not be the live
 * site's (.env.vercel): restore into a new branch first. See docs/vercel.md.
 */
import fs from 'node:fs';
import { parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';
import { findProgram, run, settingsFor } from './backup.js';

const LIVE = '.env.vercel';

export function isSameDatabase(a, b) {
  const [one, two] = [a, b].map(settingsFor);
  return ['PGHOST', 'PGPORT', 'PGDATABASE'].every((name) => one[name] === two[name]);
}

/** All or nothing: after an error the database is as it was. */
export function restore(file, databaseUrl) {
  const program = findProgram('pg_restore');
  if (!program) throw new Error('pg_restore is missing. Install PostgreSQL from https://www.postgresql.org/download/');
  run(program, ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--single-transaction', `--dbname=${settingsFor(databaseUrl).PGDATABASE}`, file], databaseUrl);
}

function main() {
  const [file, target] = process.argv.slice(2);
  if (!file || !target) throw new Error('Say which backup, and which file has the DATABASE_URL to write to: npm run restore -- backups/FILE .env.restore');
  const addressIn = (name) => parseEnv(fs.readFileSync(name, 'utf8')).DATABASE_URL;
  const databaseUrl = addressIn(target);
  if (!databaseUrl) throw new Error(`There is no DATABASE_URL in ${target}`);
  const live = fs.existsSync(LIVE) && addressIn(LIVE);
  if (live && isSameDatabase(databaseUrl, live)) throw new Error('This is the live database. Restore into a new branch, look at it, and then let the site use it.');
  restore(file, databaseUrl);
  console.log(`✅ ${target} now has the data of ${file}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (err) {
    console.error(`❌ Nothing was restored: ${err.message}`);
    process.exitCode = 1;
  }
}
