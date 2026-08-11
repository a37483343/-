import { mkdir, readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';

const databasePath = path.resolve(
  process.env.BUSINESS_DATABASE_PATH ?? path.join('server', 'data', 'business.sqlite'),
);
const backupDirectory = path.resolve(
  process.env.BUSINESS_BACKUP_DIRECTORY ?? 'backups',
);
const retentionDays = Math.max(1, Number.parseInt(
  process.env.BUSINESS_BACKUP_RETENTION_DAYS ?? '14',
  10,
) || 14);
const intervalHours = Math.max(1, Number.parseInt(
  process.env.BUSINESS_BACKUP_INTERVAL_HOURS ?? '24',
  10,
) || 24);
const loop = process.argv.includes('--loop');

function sqliteLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function timestamp() {
  return new Date().toISOString().replaceAll(':', '-').replace(/\.\d{3}Z$/, 'Z');
}

async function pruneExpiredBackups() {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  for (const name of await readdir(backupDirectory)) {
    if (!/^business-\d{4}-\d{2}-\d{2}T.*Z\.sqlite$/.test(name)) continue;
    const target = path.join(backupDirectory, name);
    if ((await stat(target)).mtimeMs < cutoff) await unlink(target);
  }
}

async function createBackup() {
  await mkdir(backupDirectory, { recursive: true });
  const source = await stat(databasePath).catch(() => undefined);
  if (!source?.isFile()) throw new Error(`SQLite database does not exist: ${databasePath}`);
  const destination = path.join(backupDirectory, `business-${timestamp()}.sqlite`);
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try {
    database.exec(`VACUUM INTO ${sqliteLiteral(destination)}`);
  } finally {
    database.close();
  }
  await pruneExpiredBackups();
  process.stdout.write(`[backup] created ${destination}\n`);
}

do {
  let succeeded = false;
  try {
    await createBackup();
    succeeded = true;
  } catch (error) {
    process.stderr.write(`[backup] ${error instanceof Error ? error.message : String(error)}\n`);
    if (!loop) process.exitCode = 1;
  }
  if (loop) {
    const nextDelay = succeeded ? intervalHours * 60 * 60 * 1000 : 5 * 60 * 1000;
    await new Promise((resolve) => setTimeout(resolve, nextDelay));
  }
} while (loop);
