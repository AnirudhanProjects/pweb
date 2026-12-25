/** The voice that explains the papers and hears the answers. Without a key, the browser does both. */
import type { Config } from '../config.ts';
import type { Voice } from '../ports.ts';
import { createElevenLabs } from './elevenlabs.ts';

const browser: Voice = {
  name: 'browser',
  speak: async () => null,
  listen: async () => null,
};

export function createVoice(config: Config): Voice {
  return config.elevenlabs ? createElevenLabs(config.elevenlabs) : browser;
}
