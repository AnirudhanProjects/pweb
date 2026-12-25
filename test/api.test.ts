/**
 * The whole API with small stand-ins for the outside services: a reader that returns the sample
 * paper, the preview wallet and a clock the test moves. No network, no key, no fixed port.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { scenarios } from '../eval/scenarios.ts';
import type { CreatedPlan, PersonView, PlanItem, PlanView } from '../shared/types.ts';
import { createApp, type Deps } from '../server/app.ts';
import { openEmbedded } from '../server/db/embedded.ts';
import type { Db } from '../server/db/index.ts';
import { createTables } from '../server/db/schema.ts';
import { localMedia } from '../server/media/local.ts';
import type { PaperReading, Reader, Voice } from '../server/ports.ts';
import { previewWallet } from '../server/wallet/preview.ts';

const project = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** Friday, January 8, 2027, 10:00 AM in Toronto: the day the sample patient goes home. */
let clock = new Date('2027-01-08T15:00:00Z');
let sample = true;
const failures: string[] = [];

const unconfirmed = (items: PlanItem[]): PlanItem[] =>
  structuredClone(items).map((item) => ({ ...item, status: 'unconfirmed' as const, flag: item.id === 'metoprolol' ? ('readers_disagree' as const) : null }));

const reader: Reader = {
  name: 'offline',
  async readPaper(_image, onStage) {
    onStage?.('words');
    return { firstName: 'Rosa', clinic: { name: 'Heart Clinic', phone: '555-0142' }, items: unconfirmed(scenarios.heart), leftovers: [], crossChecked: false, sample } satisfies PaperReading;
  },
  readLabel: async () => ({ text: 'LASIX 40 mg', name: 'Lasix', strength: '40 mg' }),
};
const voice: Voice = { name: 'browser', speak: async () => null, listen: async () => null };

let db: Db;
let app: ReturnType<typeof createApp>;

before(async () => {
  db = await openEmbedded(null);
  await createTables(db);
  const deps: Deps = {
    db,
    reader,
    media: localMedia(db),
    voice,
    wallet: previewWallet,
    interpret: null,
    publicUrl: 'http://carrycare.test',
    retentionDays: 30,
    onRender: false,
    files: { dist: project('dist'), samples: project('demo/photos'), evaluation: project('eval/no-results.json') },
    now: () => clock,
    report: (where) => failures.push(where),
  };
  app = createApp(deps);
});

after(async () => {
  await app.stop(0);
  await db.close();
});

async function call<T>(method: string, path: string, { token, body }: { token?: string; body?: unknown } = {}): Promise<{ status: number; data: T }> {
  const response = await app.fetch(
    new Request(`http://carrycare.test${path}`, {
      method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const text = await response.text();
  return { status: response.status, data: (text ? JSON.parse(text) : null) as T };
}

async function readPlan(lang: 'en' | 'es'): Promise<{ id: string; token: string; plan: PlanView }> {
  const { data } = await call<CreatedPlan>('POST', '/api/plans', { body: { lang, timezone: 'America/Toronto' } });
  const { id } = data.plan;
  const token = data.ownerToken;
  assert.equal((await call('POST', `/api/plans/${id}/sample`, { token, body: { sample: 'heart' } })).status, 202);
  for (let i = 0; i < 100; i++) {
    const { data: plan } = await call<PlanView>('GET', `/api/plans/${id}`, { token });
    if (plan.status !== 'reading') return { id, token, plan };
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The photo was never read');
}

async function checkEverything(id: string, token: string, plan: PlanView): Promise<PlanView> {
  for (const item of plan.items.filter((i) => i.flag === 'readers_disagree')) {
    // Saving the edit form unchanged is how a person says "I looked, and it is right".
    await call('PATCH', `/api/plans/${id}/items/${item.id}`, { token, body: { edits: {} } });
  }
  const { data } = await call<PlanView>('POST', `/api/plans/${id}/items/confirm`, { token, body: { ids: plan.items.map((i) => i.id) } });
  return data;
}

test('a plan goes from the photo to the phone, and is gone after deleting it', async () => {
  const { id, token, plan } = await readPlan('en');
  assert.equal(plan.status, 'checking');
  assert.equal(plan.sample, true);

  // The second reader disagreed about the heart pill, so it cannot be confirmed until a person looked.
  const disputed = plan.items.find((i) => i.flag === 'readers_disagree')!;
  assert.equal((await call('PATCH', `/api/plans/${id}/items/${disputed.id}`, { token, body: { status: 'confirmed' } })).status, 409);
  assert.equal((await call('POST', `/api/plans/${id}/check-done`, { token })).status, 409);

  const checked = await checkEverything(id, token, plan);
  assert.ok(checked.items.every((i) => i.status === 'confirmed'));
  const { data: talking } = await call<PlanView>('POST', `/api/plans/${id}/check-done`, { token });
  assert.equal(talking.status, 'teaching');
  assert.ok(talking.teachback!.questions.length > 0 && talking.teachback!.questions.length <= 3);

  // The water pill trap: "morning and night" is not right, and the same question comes back.
  const first = talking.teachback!.questions[0]!;
  assert.equal(first.itemId, 'furosemide');
  const { data: afterWrong } = await call<PlanView>('POST', `/api/plans/${id}/answers`, { token, body: { questionId: first.id, heard: 'morning and night', via: 'text' } });
  const asked = afterWrong.teachback!.questions[0]!;
  assert.equal(asked.attempts[0]!.verdict, 'wrong');
  assert.equal(asked.outcome, 'pending');
  assert.ok(!asked.attempts[0]!.reply.some((line) => /wrong|oops/i.test(line.text)));

  let current: PlanView = afterWrong;
  const answers: Record<string, string> = { medicine_when: '8 in the morning and 2 in the afternoon', stop_which: 'Advil', warning_action: 'call 911' };
  while (current.teachback!.current) {
    const question = current.teachback!.questions.find((q) => q.id === current.teachback!.current)!;
    current = (await call<PlanView>('POST', `/api/plans/${id}/answers`, { token, body: { questionId: question.id, heard: answers[question.kind] ?? "I don't know", via: 'text' } })).data;
  }
  assert.equal(current.status, 'ready');
  assert.deepEqual(current.teachback!.questions.map((q) => q.outcome), ['after_review', 'first_try', 'first_try']);

  // A line is spoken only by its id. Anything else is refused.
  assert.equal((await call('POST', `/api/plans/${id}/lines/${current.teachback!.intro[0]!.id}/audio`, { token })).status, 204);
  assert.equal((await call('POST', `/api/plans/${id}/lines/not-a-line/audio`, { token })).status, 404);

  const { data: carried } = await call<PlanView>('POST', `/api/plans/${id}/card`, { token });
  assert.equal(carried.card!.provider, 'preview');
  assert.ok(carried.steps.length > 0);
  // The sample patient's card may name the medicine on the front.
  assert.match(JSON.stringify(carried.card!.face), /Furosemide|Water pill/);

  const { data: reminded } = await call<PlanView>('POST', `/api/plans/${id}/remind`, { token });
  const pushed = reminded.card!.lastPush!;
  assert.equal(pushed.ok, true);
  assert.doesNotMatch(pushed.text, /furosemide|metoprolol|atorvastatin|pill|heart/i);

  const patient = carried.card!.patientUrl.split('/').pop()!;
  const carer = carried.card!.caregiverUrl.split('/').pop()!;
  const { data: mine } = await call<PersonView>('GET', `/api/card/${patient}`);
  assert.equal(mine.role, 'patient');
  assert.ok(mine.items.every((item) => item.box === null));
  const sent = mine.steps.find((s) => s.state === 'sent')!;
  const { data: marked } = await call<PersonView>('POST', `/api/card/${patient}/steps/${sent.id}`, { body: { done: true } });
  assert.equal(marked.steps.find((s) => s.id === sent.id)!.state, 'done');

  const { data: theirs } = await call<PersonView>('GET', `/api/care/${carer}`);
  assert.equal(theirs.role, 'caregiver');
  assert.deepEqual(theirs.understanding.map((u) => u.outcome), ['after_review', 'first_try', 'first_try']);

  // A Lasix bottle is the furosemide on the paper, under its brand name.
  const form = new FormData();
  form.append('photo', new Blob([await readFile(project('demo/photos/heart.jpg'))], { type: 'image/jpeg' }), 'bottle.jpg');
  const checked2 = await app.fetch(new Request(`http://carrycare.test/api/card/${patient}/bottle`, { method: 'POST', body: form }));
  const bottle = (await checked2.json()) as { verdict: string; itemId: string };
  assert.equal(bottle.verdict, 'take');
  assert.equal(bottle.itemId, 'furosemide');

  assert.equal((await call('DELETE', `/api/plans/${id}`, { token })).status, 204);
  assert.equal((await call('GET', `/api/plans/${id}`, { token })).status, 404);
  assert.equal((await call('GET', `/api/card/${patient}`)).status, 404);
  assert.equal((await call('GET', `/api/care/${carer}`)).status, 404);
});

test('a wrong or missing token looks exactly like a plan that does not exist', async () => {
  const { id } = await readPlan('en');
  assert.equal((await call('GET', `/api/plans/${id}`)).status, 404);
  assert.equal((await call('GET', `/api/plans/${id}`, { token: 'x'.repeat(43) })).status, 404);
  assert.equal((await call('GET', '/api/plans/nothing', { token: 'x'.repeat(43) })).status, 404);
});

test("a real person's card names no medicine, clinic or person, on the front or the back", async () => {
  sample = false;
  try {
    const { id, token, plan } = await readPlan('es');
    assert.equal(plan.sample, false);
    await checkEverything(id, token, plan);
    let current = (await call<PlanView>('POST', `/api/plans/${id}/check-done`, { token })).data;
    current = (await call<PlanView>('POST', `/api/plans/${id}/finish-early`, { token })).data;
    assert.equal(current.status, 'ready');
    assert.ok(current.teachback!.questions.every((q) => q.outcome === 'needs_help'));
    const { data: carried } = await call<PlanView>('POST', `/api/plans/${id}/card`, { token });
    const face = JSON.stringify(carried.card!.face);
    assert.doesNotMatch(face, /furosemid|metoprolol|atorvastatin|ibuprofen|advil|pastilla|tableta|clinic|clínica|911|rosa|okafor|pecho|corazón/i);
    assert.match(face, /card\//, 'the back links to the patient page');
  } finally {
    sample = true;
  }
});

test('a reminder that comes too late is never sent', async () => {
  const { id, token, plan } = await readPlan('en');
  await checkEverything(id, token, plan);
  await call('POST', `/api/plans/${id}/check-done`, { token });
  await call('POST', `/api/plans/${id}/finish-early`, { token });
  const { data: carried } = await call<PlanView>('POST', `/api/plans/${id}/card`, { token });
  const first = carried.steps[0]!;

  // The server slept through the first step and woke an hour after it.
  clock = new Date(Date.parse(first.dueAt) + 60 * 60_000);
  try {
    await app.reminders.tick();
    const { data: later } = await call<PlanView>('GET', `/api/plans/${id}`, { token });
    const missed = later.steps.find((s) => s.id === first.id)!;
    assert.equal(missed.state, 'sent');
    assert.equal(missed.sentAt, null, 'no reminder went out');
    assert.equal(later.card!.lastPush, null, 'nothing buzzed');
  } finally {
    clock = new Date('2027-01-08T15:00:00Z');
  }
});

test('the status says plainly which services are running', async () => {
  const { data } = await call<{ reader: string; wallet: string; samples: unknown[] }>('GET', '/api/status');
  assert.equal(data.reader, 'offline');
  assert.equal(data.wallet, 'preview');
  assert.equal(data.samples.length, 2);
  assert.deepEqual(failures, []);
});
