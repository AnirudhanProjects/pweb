/** Starts the server and the web app together. Both reload when a file changes, and both stop together. */
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lanAddress, loadEnvFile } from '../server/config.ts';

loadEnvFile();

const cwd = fileURLToPath(new URL('..', import.meta.url));
// While developing, pages come from Vite, so that is the address a phone has to open.
const env = { ...process.env, PUBLIC_URL: process.env.PUBLIC_URL || `http://${lanAddress()}:5173` };

const start = (...args) => spawn(process.execPath, args, { cwd, env, stdio: 'inherit' });
const running = [start('--watch', '--watch-preserve-output', 'server/index.ts'), start('node_modules/vite/bin/vite.js', '--strictPort')];

const alive = () => running.filter((child) => child.exitCode === null && child.signalCode === null);

/** Windows ends only the process it is told to, so the server that `--watch` started has to be found through it. */
function end(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
}

for (const child of running) {
  child.on('exit', (code) => {
    alive().forEach(end);
    process.exitCode ||= code ?? 0;
  });
}

// Ctrl+C reaches all of them by itself. This only makes sure that nothing stays behind.
process.on('SIGINT', () => setTimeout(() => alive().forEach(end), 3_000).unref());
process.on('SIGTERM', () => alive().forEach(end));
