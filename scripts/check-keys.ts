/**
 * `npm run check:keys`: one small real request to each service that has a key in .env, and a plain
 * sentence about what works. It never prints a key, and a missing key is not a problem.
 */
import Anthropic from '@anthropic-ai/sdk';
import { loadConfig, loadEnvFile, type Config } from '../server/config.ts';

type Check = { name: string; missing: string; run: (config: Config) => Promise<string> | null };

const statusOf = async (response: Response, what: string): Promise<string> => {
  if (response.ok) return what;
  if (response.status === 401 || response.status === 403) throw new Error('the key was refused. Copy it again from the service and paste it in .env');
  if (response.status === 429) throw new Error('the key works, but its monthly allowance is used up or it is asking too fast');
  throw new Error(`the service answered ${response.status}. Try again in a minute`);
};

const checks: Check[] = [
  {
    name: 'Claude (Anthropic)',
    missing: 'No ANTHROPIC_API_KEY: the built-in reader reads the paper on its own.',
    run: (config) =>
      config.anthropic &&
      new Anthropic({ apiKey: config.anthropic.apiKey, maxRetries: 0 }).models
        .retrieve(config.anthropic.model)
        .then((model) => `works, and can use ${model.id}`),
  },
  {
    name: 'ElevenLabs',
    missing: "No ELEVENLABS_API_KEY: the browser's own voice speaks and listens.",
    run: (config) =>
      config.elevenlabs &&
      fetch('https://api.elevenlabs.io/v1/voices?page_size=1', { headers: { 'xi-api-key': config.elevenlabs.apiKey } }).then((r) =>
        statusOf(r, 'works, and can read voices'),
      ),
  },
  {
    name: 'WalletWallet',
    missing: 'No WALLETWALLET_API_KEY: the card is a preview on screen, and no phone buzzes.',
    run: (config) =>
      config.walletwallet &&
      fetch(`${config.walletwallet.baseUrl}/api/auth/usage`, { headers: { Authorization: `Bearer ${config.walletwallet.apiKey}` } }).then(async (r) => {
        await statusOf(r, '');
        const usage = (await r.json()) as { remaining?: number; plan?: string };
        return `works${usage.plan ? ` on the ${usage.plan} plan` : ''}${usage.remaining === undefined ? '' : `, with ${usage.remaining} card changes left this month`}`;
      }),
  },
  {
    name: 'Cloudinary',
    missing: 'No CLOUDINARY_URL: photos are cleaned and kept on this server.',
    run: (config) =>
      config.cloudinary &&
      import('cloudinary').then(async ({ v2 }) => {
        const { cloudName, apiKey, apiSecret } = config.cloudinary!;
        v2.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
        await v2.api.ping();
        return `works, for the cloud named ${cloudName}`;
      }),
  },
];

loadEnvFile();
let config: Config;
try {
  config = loadConfig();
} catch (error) {
  console.error(`\n${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}

let broken = 0;
console.log('');
for (const check of checks) {
  const running = check.run(config);
  if (!running) {
    console.log(`  ${check.name}: ${check.missing}`);
    continue;
  }
  try {
    console.log(`  ${check.name}: ${await running}.`);
  } catch (error) {
    broken++;
    // The SDKs' own messages can repeat part of a key, so only our own sentences are printed.
    const status = (error as { status?: unknown }).status;
    const reason =
      status === 401 || status === 403
        ? 'the key was refused. Copy it again from the service and paste it in .env'
        : status === 404
          ? 'the model in CLAUDE_MODEL is not available to this key'
          : error instanceof Error && error.message.startsWith('the ')
            ? error.message
            : 'the request failed. Check the internet connection and try again';
    console.log(`  ${check.name}: does not work yet, because ${reason}.`);
  }
}
console.log(broken ? `\n${broken} key(s) need attention. Everything else runs.\n` : '\nEverything that has a key works.\n');
process.exitCode = broken ? 1 : 0;
