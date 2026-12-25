/**
 * The card without a wallet service. Nothing leaves this server: the screen draws the same face the
 * phone would get, and the patient page stands in for the install page.
 */
import { randomBytes } from 'node:crypto';
import type { Wallet } from '../ports.ts';

export const previewWallet: Wallet = {
  name: 'preview',
  create: async () => ({ serial: randomBytes(9).toString('base64url'), installUrl: null }),
  update: async () => ({ ok: true, devices: null }),
  // The first visit to the patient page counts as the install, so there is nothing to ask.
  installs: async () => 0,
  revoke: async () => {},
};
