/**
 * Apple and Google Wallet cards through WalletWallet (https://www.walletwallet.dev/docs/).
 * One update replaces the whole card, and a changed `notification` is what makes the phone buzz.
 */
import { codeCaption } from '../../shared/card.ts';
import type { CardFace, CardField } from '../../shared/types.ts';
import type { Config } from '../config.ts';
import type { Wallet } from '../ports.ts';

type Settings = NonNullable<Config['walletwallet']>;
type Options = { organization: string; expiresAt: string };

/** An error that says which call failed and how, and never what was on the card. */
class WalletError extends Error {
  readonly status: number;
  constructor(what: string, status: number) {
    super(`WalletWallet ${what} failed with ${status}`);
    this.name = 'WalletError';
    this.status = status;
  }
}

const fields = (list: CardField[]) => list.map(({ label, value }) => ({ label, value }));

/** The card as WalletWallet wants it. Everything is sent every time, because what is left out is removed. */
export function passBody(face: CardFace, { organization, expiresAt }: Options) {
  return {
    logoText: organization,
    organizationName: organization,
    description: `${organization} plan`,
    colorPreset: 'blue',
    headerFields: fields([face.header]),
    primaryFields: fields([face.primary]),
    secondaryFields: fields(face.secondary),
    backFields: fields(face.back),
    barcodeValue: face.barcode,
    barcodeFormat: 'QR',
    barcodeAltText: codeCaption,
    // Empty clears the lock-screen text. Left out, the old text would stay.
    notification: face.notification ?? '',
    expirationDate: expiresAt,
    sharingProhibited: true,
  };
}

/** What a deleted plan's card is overwritten with before it is switched off, because a voided card keeps its last text. */
const EMPTY: CardFace = {
  header: { label: 'CarryCare', value: '-' },
  primary: { label: 'CarryCare', value: 'Deleted / Borrado' },
  secondary: [],
  back: [],
  barcode: 'deleted',
  notification: null,
};

export function walletWallet({ apiKey, baseUrl }: Settings, fetcher: typeof fetch = fetch): Wallet {
  async function call<T>(what: string, method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetcher(`${baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new WalletError(what, response.status);
    return (await response.json()) as T;
  }

  const pass = (serial: string) => `/api/passes/${encodeURIComponent(serial)}`;

  return {
    name: 'walletwallet',

    async create(face, options) {
      const made = await call<{ serialNumber: string; shareUrl?: string }>('create', 'POST', '/api/passes', passBody(face, options));
      return { serial: made.serialNumber, installUrl: made.shareUrl ?? null };
    },

    async update(serial, face, options) {
      const sent = await call<{ notifiedDevices?: number; unchanged?: boolean }>('update', 'PUT', pass(serial), passBody(face, options));
      return { ok: true, devices: sent.unchanged ? 0 : (sent.notifiedDevices ?? null) };
    },

    async installs(serial) {
      const found = await call<{ devices?: unknown[]; googleSaves?: number }>('status', 'GET', pass(serial));
      return (found.devices?.length ?? 0) + (found.googleSaves ?? 0);
    },

    async revoke(serial) {
      try {
        await call('empty', 'PUT', pass(serial), passBody(EMPTY, { organization: 'CarryCare', expiresAt: new Date(Date.now() + 86_400_000).toISOString() }));
      } catch (error) {
        // Already gone is what was wanted.
        if (!(error instanceof WalletError && error.status === 404)) throw error;
      }
      await call('revoke', 'DELETE', pass(serial)).catch((error: unknown) => {
        if (!(error instanceof WalletError && error.status === 404)) throw error;
      });
    },
  };
}
