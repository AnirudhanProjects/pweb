/**
 * Settings from the environment. Every key is optional: a missing key picks the version of that
 * service that runs without one, so the whole app works before any account exists.
 */
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

export interface Config {
  port: number;
  /** Address phones can reach, no trailing slash. */
  publicUrl: string;
  production: boolean;
  dataDir: string;
  databaseUrl: string | null;
  anthropic: { apiKey: string; model: string; effort: 'low' | 'medium' | 'high' } | null;
  elevenlabs: { apiKey: string; voiceEn: string | null; voiceFr: string | null; ttsModel: string; sttModel: string } | null;
  walletwallet: { apiKey: string; baseUrl: string } | null;
  cloudinary: { cloudName: string; apiKey: string; apiSecret: string } | null;
  /** Days before a plan and its photo are deleted for good. */
  retentionDays: number;
}

const root = fileURLToPath(new URL('..', import.meta.url));

function value(env: NodeJS.ProcessEnv, name: string): string | null {
  const v = env[name]?.trim();
  return v ? v : null;
}

/** Accepts the single line Cloudinary's dashboard gives: cloudinary://key:secret@cloud */
export function parseCloudinaryUrl(url: string | null): Config['cloudinary'] {
  if (!url) return null;
  const match = /^(?:CLOUDINARY_URL=)?cloudinary:\/\/([^:]+):([^@]+)@([\w-]+)/.exec(url);
  if (!match) throw new Error('CLOUDINARY_URL should look like cloudinary://KEY:SECRET@CLOUD_NAME');
  return { apiKey: match[1]!, apiSecret: match[2]!, cloudName: match[3]! };
}

/** The laptop's address on the local network, so a phone on the same wifi can open the links. */
export function lanAddress(): string {
  const found: string[] = [];
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    if (/vethernet|virtual|vmware|docker|wsl|loopback|bluetooth|tailscale/i.test(name)) continue;
    for (const a of addresses ?? []) if (a.family === 'IPv4' && !a.internal) found.push(a.address);
  }
  return found.find((a) => a.startsWith('192.168.')) ?? found.find((a) => a.startsWith('10.')) ?? found[0] ?? 'localhost';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(value(env, 'PORT') ?? 8787);
  const anthropicKey = value(env, 'ANTHROPIC_API_KEY');
  const elevenKey = value(env, 'ELEVENLABS_API_KEY');
  const walletKey = value(env, 'WALLETWALLET_API_KEY');
  const effort = value(env, 'CLAUDE_EFFORT');
  const publicUrl = value(env, 'PUBLIC_URL') ?? value(env, 'RENDER_EXTERNAL_URL') ?? `http://${lanAddress()}:${port}`;

  return {
    port,
    publicUrl: publicUrl.replace(/\/+$/, ''),
    production: env.NODE_ENV === 'production',
    dataDir: value(env, 'DATA_DIR') ?? `${root}.data`,
    databaseUrl: value(env, 'DATABASE_URL'),
    anthropic: anthropicKey
      ? {
          apiKey: anthropicKey,
          model: value(env, 'CLAUDE_MODEL') ?? 'claude-opus-5-6',
          effort: effort === 'low' || effort === 'high' ? effort : 'medium',
        }
      : null,
    elevenlabs: elevenKey
      ? {
          apiKey: elevenKey,
          voiceEn: value(env, 'ELEVENLABS_VOICE_EN'),
          voiceFr: value(env, 'ELEVENLABS_VOICE_FR'),
          ttsModel: value(env, 'ELEVENLABS_TTS_MODEL') ?? 'eleven_v4_turbo',
          sttModel: value(env, 'ELEVENLABS_STT_MODEL') ?? 'scribe_v3',
        }
      : null,
    walletwallet: walletKey
      ? { apiKey: walletKey, baseUrl: value(env, 'WALLETWALLET_URL') ?? 'https://api.walletwallet.dev' }
      : null,
    cloudinary: parseCloudinaryUrl(value(env, 'CLOUDINARY_URL')),
    retentionDays: Number(value(env, 'RETENTION_DAYS') ?? 30),
  };
}

/** Reads .env in the project folder when there is one. Real environment variables win. */
export function loadEnvFile(path = `${root}.env`): void {
  if (existsSync(path)) process.loadEnvFile(path);
}
