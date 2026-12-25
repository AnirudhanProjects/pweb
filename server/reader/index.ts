/** Claude when ANTHROPIC_API_KEY is set, double-checked by Tesseract. Tesseract alone otherwise. */
import type { Config } from '../config.ts';
import type { Reader } from '../ports.ts';
import { claudeReader } from './claude.ts';
import { warmUp } from './ocr.ts';
import { offlineReader } from './offline.ts';

export function createReader(config: Config): Reader {
  // Both readers need Tesseract, and its first start takes a few seconds nobody should wait for.
  warmUp();
  return config.anthropic ? claudeReader(config.anthropic) : offlineReader();
}
