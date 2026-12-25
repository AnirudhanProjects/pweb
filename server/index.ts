/** Starts CarryCare: settings, database, services, then the server. */
import { serve } from '@hono/node-server';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { lanAddress, loadConfig, loadEnvFile, type Config } from './config.ts';
import { openDb } from './db/index.ts';
import { createInterpreter } from './interpret.ts';
import { createMedia } from './media/index.ts';
import { createReader } from './reader/index.ts';
import { createVoice } from './voice/index.ts';
import { createWallet } from './wallet/index.ts';

const project = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** Render allows 30 seconds between asking a service to stop and ending it. */
const GRACE_MS = 20_000;

/**
 * One line per failure: where, what kind, and the place in our code. Never the message, because an
 * outside service may repeat a name, a medicine or a key in it.
 */
function report(where: string, error: unknown): void {
  const { name, code, status, stack } = (error ?? {}) as { name?: unknown; code?: unknown; status?: unknown; stack?: unknown };
  const plain = [name, code, status].map(String).filter((word) => /^[\w.-]{1,60}$/.test(word) && word !== 'undefined');
  const place = /(?:server|shared)[\\/][\w\\/.-]+\.ts:\d+/.exec(String(stack))?.[0];
  console.error(`Problem while ${where}: ${plain.join(' ') || 'unknown'}${place ? `, ${place}` : ''}`);
}

function summary(config: Config, onRender: boolean): string {
  const address = new URL(config.publicUrl);
  const nearby = address.hostname === lanAddress();
  const here = nearby ? `http://localhost:${address.port}` : `http://localhost:${config.port}`;
  const rows: [string, string][] = [];
  if (!onRender) rows.push(['This computer', here]);
  if (address.hostname !== 'localhost') rows.push([nearby ? 'A phone on the same wifi' : 'Public address', config.publicUrl]);
  rows.push(
    ['Reader', config.anthropic ? 'Claude, double-checked by the built-in reader' : 'built in (ANTHROPIC_API_KEY adds Claude)'],
    ['Photos', config.cloudinary ? 'Cloudinary' : 'kept here (CLOUDINARY_URL adds Cloudinary)'],
    ['Voice', config.elevenlabs ? 'ElevenLabs' : "the browser's own (ELEVENLABS_API_KEY adds ElevenLabs)"],
    ['Wallet card', config.walletwallet ? 'WalletWallet' : 'preview (WALLETWALLET_API_KEY makes it real)'],
    ['Database', config.databaseUrl ? 'Postgres' : config.dataDir],
  );
  return ['', 'CarryCare is running.', '', ...rows.map(([label, value]) => `  ${label.padEnd(26)}${value}`), ''].join('\n');
}

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig();
  const onRender = Boolean(process.env.RENDER);

  if (!config.databaseUrl && !existsSync(join(config.dataDir, 'pg'))) console.log('Setting up the database. This takes a few seconds, the first time only.');
  const db = await openDb(config);

  const app = createApp({
    db,
    reader: createReader(config),
    media: createMedia(config, db),
    voice: createVoice(config),
    wallet: createWallet(config),
    interpret: createInterpreter(config),
    publicUrl: config.publicUrl,
    retentionDays: config.retentionDays,
    onRender,
    files: { dist: project('dist'), samples: project('demo/photos'), evaluation: project('eval/results.json') },
    now: () => new Date(),
    report,
  });
  await app.start();

  // One forgotten promise somewhere must not end the service for everyone using it.
  process.on('unhandledRejection', (error) => report('working in the background', error));

  const server = serve({ fetch: app.fetch, port: config.port }, () => console.log(summary(config, onRender)));
  server.on('error', (error: NodeJS.ErrnoException) => {
    giveUp(error.code === 'EADDRINUSE' ? `Something else is already using port ${config.port}. Stop it, or set PORT to another number.` : error.message);
  });

  let stopping = false;
  async function stop(graceMs: number): Promise<void> {
    // Asked twice: whoever is asking does not want to wait.
    if (stopping) process.exit(1);
    stopping = true;
    const answered = new Promise((resolve) => server.close(resolve));
    await app.stop(graceMs);
    await Promise.race([answered, new Promise((resolve) => setTimeout(resolve, 2_000))]);
    await db.close();
    process.exit(0);
  }
  process.on('SIGTERM', () => void stop(GRACE_MS));
  process.on('SIGINT', () => void stop(1_000));
}

function giveUp(reason: string): never {
  console.error(`\nCarryCare could not start. ${reason}\n`);
  process.exit(1);
}

main().catch((error: unknown) => giveUp(error instanceof Error ? error.message : String(error)));
