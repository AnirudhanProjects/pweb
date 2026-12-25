/**
 * The HTTP API and the built web app. Every outside service is passed in, so the tests run all of
 * this with small fakes. The routes are described in docs/CONTRACT.md.
 */
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { HttpBindings } from '@hono/node-server';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';
import type { HeardFacts } from '../shared/teachback/index.ts';
import type { ApiError, AppStatus, EvalSummary, Lang, QuestionKind } from '../shared/types.ts';
import type { Db } from './db/index.ts';
import { findByLink, findByOwner, type PlanRecord } from './db/plans.ts';
import { webApp } from './files.ts';
import { createRateLimit, HttpProblem, notFound, readJson, readUpload, type Costly } from './limits.ts';
import { BadPicture } from './media/index.ts';
import { createPlans } from './plans.ts';
import type { Media, Reader, Voice, Wallet } from './ports.ts';
import { createReminders, within } from './steps.ts';

export interface Deps {
  db: Db;
  reader: Reader;
  media: Media;
  voice: Voice;
  wallet: Wallet;
  /** Turns words the code could not follow into plain facts, without seeing the right answer. Null when there is no key for it. */
  interpret: ((kind: QuestionKind, heard: string, lang: Lang) => Promise<HeardFacts | null>) | null;
  /** Address phones can reach, no trailing slash. */
  publicUrl: string;
  retentionDays: number;
  /** Behind Render's proxy, where the visitor's address arrives in a header. */
  onRender: boolean;
  /** Folder of the built web app, folder of the sample photos, and the file `npm run eval` writes. */
  files: { dist: string; samples: string; evaluation: string };
  now(): Date;
  /** Notes a failure for whoever runs this. Must not repeat the error's message, which can contain a person's details. */
  report(where: string, error: unknown): void;
}

const HOUR = 60 * 60_000;

const SAMPLES: AppStatus['samples'] = [
  { id: 'heart', title: { en: 'Heart failure papers', es: 'Papeles de insuficiencia cardíaca' } },
  { id: 'stained', title: { en: 'Lung papers with a coffee stain', es: 'Papeles de los pulmones, con una mancha de café' } },
];

/* ------------------------------------------------------------------ what a request may contain */

const lang = z.enum(['en', 'es']);
const id = z.string().max(100);

function isTimezone(name: string): boolean {
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: name }));
  } catch {
    return false;
  }
}

const NewPlan = z.object({ lang, timezone: z.string().max(64).refine(isTimezone) });
const NewLang = z.object({ lang });
const Sample = z.object({ sample: z.enum(['heart', 'stained']) });
const ItemChange = z.object({
  edits: z.record(z.string(), z.unknown()).optional(),
  status: z.enum(['unconfirmed', 'confirmed', 'ask', 'removed']).optional(),
});
const Confirmed = z.object({ ids: z.array(id).min(1, 'Choose at least one line.').max(200) });
const NewItem = z
  .object({ leftoverId: id.optional(), text: z.string().trim().min(1, 'Write what the line says.').max(600, 'That is too long for one line.').optional() })
  .refine((from) => (from.leftoverId === undefined) !== (from.text === undefined));
const Answer = z.object({
  questionId: id,
  // Never cut short: what was cut off could be the part that contradicts the paper.
  heard: z.string().trim().min(1, 'No answer arrived. Please say it again.').max(2000, 'That answer is too long. Please say it in a few words.'),
  via: z.enum(['voice', 'text', 'button']),
});
const Marked = z.object({ done: z.boolean() });

const Evaluation: z.ZodType<EvalSummary> = z.object({
  ranAt: z.string(),
  answers: z.object({ total: z.number(), correct: z.number(), falseAccepts: z.number(), falseRejects: z.number(), askedAgain: z.number() }),
  misreads: z.object({ planted: z.number(), caught: z.number(), falseAlarms: z.number(), cleanItems: z.number() }),
});

async function body<T>(c: Context, form: z.ZodType<T>): Promise<T> {
  const result = form.safeParse(await readJson(c.req.raw));
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  // Only the limits above have words written for a person.
  const forPeople = issue.code === 'too_small' || issue.code === 'too_big';
  throw new HttpProblem(400, 'bad_request', forPeople ? issue.message : 'That request could not be understood.');
}

/* ------------------------------------------------------------------ headers */

function securityHeaders(publicUrl: string): [string, string][] {
  const policy = [
    `default-src 'self'`,
    `script-src 'self'`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data: https://res.cloudinary.com`,
    `font-src 'self' data:`,
    `media-src 'self' blob:`,
    `connect-src 'self' https://res.cloudinary.com`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ];
  return [
    ['Content-Security-Policy', policy.join('; ')],
    ['Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()'],
    // Addresses of plans and cards contain their secret, so they are never passed on or listed.
    ['Referrer-Policy', 'no-referrer'],
    ['X-Robots-Tag', 'noindex, nofollow'],
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'DENY'],
    ['Cross-Origin-Opener-Policy', 'same-origin'],
    ...(publicUrl.startsWith('https:') ? [['Strict-Transport-Security', 'max-age=31536000'] satisfies [string, string]] : []),
  ];
}

const PICTURE_STATUS = { not_a_picture: 415, picture_too_large: 413, picture_too_small: 400 } as const;

/* ------------------------------------------------------------------ the app */

type Env = { Bindings: Partial<HttpBindings>; Variables: { plan: PlanRecord } };

export type App = ReturnType<typeof createApp>;

export function createApp(deps: Deps) {
  const { db, files, now, report } = deps;
  const reminders = createReminders(deps);
  const plans = createPlans(deps, reminders);
  const allow = createRateLimit(() => now().getTime());
  const app = new Hono<Env>();

  /* ---------------------------------------------------------------- who is asking */

  /**
   * On Render the address comes from Cloudflare, which stands in front and overwrites whatever a
   * visitor claims in this header. Anywhere else the header could be made up, so the connection counts.
   */
  function sender(c: Context<Env>): string {
    const claimed = deps.onRender ? c.req.header('cf-connecting-ip') : undefined;
    return claimed ?? c.env?.incoming?.socket.remoteAddress ?? 'unknown';
  }

  const costs = (kind: Costly) =>
    createMiddleware<Env>(async (c, next) => {
      allow(kind, sender(c));
      await next();
    });

  const TOKEN = /^[\w-]{43}$/;

  const owner = createMiddleware<Env>(async (c, next) => {
    const token = (c.req.header('authorization') ?? '').replace(/^Bearer /i, '');
    const plan = TOKEN.test(token) ? await findByOwner(db, c.req.param('id') ?? '', token, now()) : null;
    if (!plan) throw notFound();
    c.set('plan', plan);
    await next();
  });

  const link = (kind: 'snap' | 'card' | 'care') =>
    createMiddleware<Env>(async (c, next) => {
      const token = c.req.param('token') ?? '';
      const plan = TOKEN.test(token) ? await findByLink(db, kind, token, now()) : null;
      if (!plan) throw notFound();
      c.set('plan', plan);
      await next();
    });

  /* ---------------------------------------------------------------- every answer */

  const headers = securityHeaders(deps.publicUrl);
  app.use(async (c, next) => {
    await next();
    for (const [name, value] of headers) c.res.headers.set(name, value);
  });
  app.use('/api/*', async (c, next) => {
    await next();
    c.res.headers.set('Cache-Control', 'no-store');
  });

  app.onError((error, c) => {
    if (error instanceof HttpProblem) {
      if (error.retryAfter) c.header('Retry-After', String(error.retryAfter));
      return c.json(error.toJSON(), error.status);
    }
    if (error instanceof BadPicture) return c.json({ error: error.code, message: error.message } satisfies ApiError, PICTURE_STATUS[error.code]);
    report(`${c.req.method} ${c.req.routePath}`, error);
    return c.json({ error: 'unexpected', message: 'Something went wrong on our side. Please try again.' } satisfies ApiError, 500);
  });
  app.notFound((c) => c.json(notFound().toJSON(), 404));

  /* ---------------------------------------------------------------- the service itself */

  /** For Render, and for a free pinger that keeps the service awake so that reminders go out. */
  app.get('/healthz', async (c) => {
    try {
      await within(5_000, db.query('select 1'));
      return c.text('ok');
    } catch (error) {
      report('the health check', error);
      return c.text('The database does not answer.', 503);
    }
  });

  app.get('/api/status', async (c) => {
    const results = await readFile(files.evaluation, 'utf8').then(JSON.parse).catch(() => null);
    return c.json({
      reader: deps.reader.name,
      media: deps.media.name,
      voice: deps.voice.name,
      wallet: deps.wallet.name,
      database: db.name,
      samples: SAMPLES.filter((sample) => existsSync(join(files.samples, `${sample.id}.jpg`))),
      evaluation: Evaluation.safeParse(results).data ?? null,
    } satisfies AppStatus);
  });

  /* ---------------------------------------------------------------- the device that made the plan */

  app.post('/api/plans', costs('create'), async (c) => {
    const { lang, timezone } = await body(c, NewPlan);
    return c.json(await plans.create(lang, timezone), 201);
  });

  app.use('/api/plans/:id/*', owner);

  /** The version the asker already has, from `?after=`. */
  const after = (c: Context): number | null => (c.req.query('after') === undefined ? null : Number(c.req.query('after')));

  app.get('/api/plans/:id', async (c) => {
    const view = await plans.look(c.var.plan, after(c));
    return view ? c.json(view) : c.body(null, 204);
  });

  app.patch('/api/plans/:id', async (c) => c.json(await plans.setLang(c.var.plan, (await body(c, NewLang)).lang)));

  app.delete('/api/plans/:id', async (c) => {
    await plans.erase(c.var.plan.id);
    return c.body(null, 204);
  });

  app.post('/api/plans/:id/photo', costs('photo'), async (c) => {
    const plan = await plans.attachPhoto(c.var.plan.id, await readUpload(c.req.raw, 'photo'));
    return c.json(await plans.view(plan), 202);
  });

  app.post('/api/plans/:id/sample', costs('photo'), async (c) => {
    const { sample } = await body(c, Sample);
    const plan = await plans.attachPhoto(c.var.plan.id, await readFile(join(files.samples, `${sample}.jpg`)));
    return c.json(await plans.view(plan), 202);
  });

  app.get('/api/plans/:id/photo', async (c) => {
    const photo = await plans.photo(c.var.plan);
    if (!photo) throw notFound();
    return c.body(new Uint8Array(photo.bytes), 200, { 'Content-Type': photo.mime });
  });

  app.patch('/api/plans/:id/items/:itemId', async (c) => c.json(await plans.updateItem(c.var.plan.id, c.req.param('itemId'), await body(c, ItemChange))));
  app.post('/api/plans/:id/items/confirm', async (c) => c.json(await plans.confirmItems(c.var.plan.id, (await body(c, Confirmed)).ids)));
  app.post('/api/plans/:id/items', async (c) => {
    const { leftoverId, text } = await body(c, NewItem);
    return c.json(await plans.addItem(c.var.plan.id, text === undefined ? { leftoverId: leftoverId! } : { text }));
  });
  app.post('/api/plans/:id/check-done', async (c) => c.json(await plans.checkDone(c.var.plan.id)));

  app.post('/api/plans/:id/answers', costs('answers'), async (c) => c.json(await plans.answer(c.var.plan.id, await body(c, Answer))));
  app.post('/api/plans/:id/finish-early', async (c) => c.json(await plans.finishEarly(c.var.plan.id)));

  app.post('/api/plans/:id/lines/:lineId/audio', costs('audio'), async (c) => {
    const sound = await plans.speak(c.var.plan, c.req.param('lineId'));
    return sound ? c.body(new Uint8Array(sound.bytes), 200, { 'Content-Type': sound.mime }) : c.body(null, 204);
  });
  app.post('/api/plans/:id/listen', costs('listen'), async (c) => {
    const heard = await plans.listen(c.var.plan, await readUpload(c.req.raw, 'audio'));
    return heard === null ? c.body(null, 204) : c.json({ heard });
  });

  app.post('/api/plans/:id/card', costs('card'), async (c) => c.json(await plans.makeCard(c.var.plan)));
  app.post('/api/plans/:id/remind', costs('card'), async (c) => c.json(await plans.remind(c.var.plan)));

  const bottle = async (c: Context<Env>) => c.json(await plans.bottle(c.var.plan, await readUpload(c.req.raw, 'photo')));
  app.post('/api/plans/:id/bottle', costs('bottle'), bottle);

  /* ---------------------------------------------------------------- the phone that takes the photo */

  app.use('/api/snap/:token', link('snap'));
  /** All that phone may know. The plan itself stays on the device that made it. */
  const progress = ({ lang, status }: PlanRecord) => ({ lang, status });
  app.get('/api/snap/:token', (c) => c.json(progress(c.var.plan)));
  app.post('/api/snap/:token', costs('photo'), async (c) =>
    c.json(progress(await plans.attachPhoto(c.var.plan.id, await readUpload(c.req.raw, 'photo'))), 202),
  );

  /* ---------------------------------------------------------------- the patient's phone and the caregiver */

  app.use('/api/card/:token/*', link('card'));
  app.get('/api/card/:token', async (c) => {
    const plan = await plans.openedCard(c.var.plan);
    return plan.version === after(c) ? c.body(null, 204) : c.json(await plans.person(plan, 'patient'));
  });
  app.post('/api/card/:token/steps/:stepId', async (c) =>
    c.json(await plans.markStep(c.var.plan.id, c.req.param('stepId'), (await body(c, Marked)).done)),
  );
  app.post('/api/card/:token/bottle', costs('bottle'), bottle);

  app.use('/api/care/:token', link('care'));
  app.get('/api/care/:token', async (c) =>
    c.var.plan.version === after(c) ? c.body(null, 204) : c.json(await plans.person(c.var.plan, 'caregiver')),
  );

  /* ---------------------------------------------------------------- pages */

  app.all('/api/*', () => {
    throw notFound();
  });
  app.get('*', webApp(files.dist));

  /* ---------------------------------------------------------------- running */

  let timer: NodeJS.Timeout | undefined;
  let tidying: Promise<void> = Promise.resolve();
  const tidy = () => {
    tidying = plans.tidy().catch((error: unknown) => report('the cleanup pass', error));
  };

  return {
    fetch: app.fetch,
    reminders,
    plans,

    /** Picks up after a restart, then sends reminders and deletes what has expired until stopped. */
    async start(): Promise<void> {
      await plans.recover();
      reminders.start();
      tidy();
      timer = setInterval(tidy, HOUR);
    },

    /** Finishes what is on its way. `graceMs` is how long a photo being read may still take. */
    async stop(graceMs: number): Promise<void> {
      clearInterval(timer);
      await Promise.all([reminders.stop(), tidying, plans.stop(graceMs)]);
    },
  };
}
