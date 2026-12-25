/**
 * One small database interface with two homes: a Postgres server when DATABASE_URL is set, and
 * otherwise real Postgres compiled to WebAssembly, kept in a local folder. The SQL is the same.
 */
import { join } from 'node:path';
import type { Config } from '../config.ts';
import { openEmbedded } from './embedded.ts';
import { openPostgres } from './postgres.ts';
import { createTables } from './schema.ts';

export interface Queries {
  query<Row = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<Row[]>;
}

export interface Db extends Queries {
  readonly name: 'postgres' | 'embedded';
  /**
   * Inside `work` use only `tx`. The embedded database does one thing at a time, so an ordinary
   * query made in there would wait for the transaction that is waiting for it.
   */
  transaction<T>(work: (tx: Queries) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function openDb(config: Pick<Config, 'databaseUrl' | 'dataDir'>): Promise<Db> {
  const db = config.databaseUrl ? await openPostgres(config.databaseUrl) : await openEmbedded(join(config.dataDir, 'pg'));
  await createTables(db);
  return db;
}
