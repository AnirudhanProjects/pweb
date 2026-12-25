import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import type { Db, Queries } from './index.ts';

/** A new Render database can take a minute to accept its first connection. */
const PATIENCE_MS = 60_000;

/** Refused, not found, timed out, or still starting up. Anything else will not fix itself. */
const NOT_READY = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'ECONNRESET', '57P03']);

/**
 * Render's internal address is a bare name on a private network and has no certificate to check.
 * Its external address is on the public internet and has a normal one, so that is checked in full.
 * An `sslmode` written in the URL wins over this.
 */
export function needsTls(url: string): boolean {
  const host = new URL(url).hostname;
  const local = !host.includes('.') || host.startsWith('[') || /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host);
  return !local && !/\.(internal|local)$/.test(host);
}

export async function openPostgres(url: string): Promise<Db> {
  const pool = new pg.Pool({ connectionString: url, ssl: needsTls(url), max: 5, connectionTimeoutMillis: 10_000 });
  // A database restart drops idle connections. Without a listener that would stop the whole server;
  // the next query opens a new connection by itself.
  pool.on('error', () => {});
  await firstAnswer(pool);

  const on = (runner: pg.Pool | pg.PoolClient): Queries => ({
    query: async <Row>(sql: string, params: readonly unknown[] = []) => (await runner.query(sql, [...params])).rows as Row[],
  });

  return {
    name: 'postgres',
    ...on(pool),
    async transaction(work) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query('begin');
        const result = await work(on(client));
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch(() => {
          broken = true;
        });
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

async function firstAnswer(pool: pg.Pool): Promise<void> {
  const giveUpAt = Date.now() + PATIENCE_MS;
  for (;;) {
    try {
      await pool.query('select 1');
      return;
    } catch (error) {
      const code = (error as { code?: string }).code ?? '';
      const timedOut = error instanceof Error && /timeout/i.test(error.message);
      if ((!NOT_READY.has(code) && !timedOut) || Date.now() > giveUpAt) {
        await pool.end();
        throw new Error(`Could not open the database in DATABASE_URL (${code || 'no answer'}). Check the address and password, or remove DATABASE_URL to use the built-in one.`, { cause: error });
      }
      await delay(1500);
    }
  }
}
