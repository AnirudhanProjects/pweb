/** The phone's wallet card. Without a key, a preview that the screen draws instead. */
import type { Config } from '../config.ts';
import type { Wallet } from '../ports.ts';
import { previewWallet } from './preview.ts';
import { walletWallet } from './walletwallet.ts';

export function createWallet(config: Pick<Config, 'walletwallet'>): Wallet {
  return config.walletwallet ? walletWallet(config.walletwallet) : previewWallet;
}
