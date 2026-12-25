import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, realpath, rename, rm, unlink } from 'node:fs/promises';
import { connect, createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import type { Db, Queries } from './index.ts';

/** Opens the database in `dir`, or a throwaway one in memory when `dir` is null. */
export async function openEmbedded(dir: string | null, start?: ConstructorParameters<typeof PGlite>[0]): Promise<Db> {
  const lock = dir ? await holdFolder(dir) : null;
  let pglite: PGlite;
  try {
    if (dir) await prepare(dir);
    pglite = await PGlite.create({ ...(typeof start === 'object' ? start : {}), ...(dir ? { dataDir: dir } : {}) });
  } catch (error) {
    lock?.close();
    throw error;
  }

  const on = (runner: PGlite | Transaction): Queries => ({
    query: async <Row>(sql: string, params: readonly unknown[] = []) => (await runner.query<Row>(sql, [...params])).rows,
  });

  return {
    name: 'embedded',
    ...on(pglite),
    transaction: (work) => pglite.transaction((tx) => work(on(tx))),
    async close() {
      await pglite.close();
      lock?.close();
    },
  };
}

/**
 * The first start takes several seconds, long enough for someone to press Ctrl+C. That would leave
 * half a database that never opens again, so it is made next door and moved into place when complete.
 */
async function prepare(dir: string): Promise<void> {
  if (existsSync(dir)) return;
  const draft = `${dir}.new`;
  await rm(draft, { recursive: true, force: true });
  await (await PGlite.create(draft)).close();
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(draft, dir);
    } catch (error) {
      // On Windows a virus scanner can hold new files for a moment.
      if (attempt === 20) throw error;
      await delay(250);
    }
  }
}

/**
 * Two processes can open the same folder without any error, and quietly ruin it. So while we run we
 * hold a named pipe (a socket file on Mac and Linux). Unlike a lock file, the system lets go of it
 * even after a crash.
 */
async function holdFolder(dir: string): Promise<Server> {
  await mkdir(dirname(dir), { recursive: true });
  const folder = join(await realpath(dirname(dir)), basename(dir));
  const id = createHash('sha256').update(folder).digest('hex').slice(0, 16);
  const windows = process.platform === 'win32';
  const address = windows ? `\\\\.\\pipe\\carrycare-${id}` : join(tmpdir(), `carrycare-${id}.sock`);

  // A server that was just told to stop may still be finishing, so ask for a little while.
  for (let attempt = 1; ; attempt++) {
    try {
      return await listen(address);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    }
    if (!windows && !(await answers(address))) {
      await unlink(address).catch(() => {});
      continue;
    }
    if (attempt === 12) {
      throw new Error(`CarryCare is already running and using the data in ${folder}. Stop the other one first, or set DATA_DIR to a different folder.`);
    }
    await delay(250);
  }
}

function listen(address: string): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.destroy());
    server.once('error', reject);
    server.listen(address, () => {
      server.unref();
      resolve(server);
    });
  });
}

function answers(address: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(address);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}
