/**
 * The built-in reader on the two sample photos, with real OCR. The contract prints every line of both
 * papers; every field of every item is checked against it. Slow, so it has a file of its own.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import type { PlanItem, ReadingStage } from '../shared/types.ts';
import { loadConfig } from '../server/config.ts';
import { cleanPicture } from '../server/media/clean.ts';
import type { CleanImage, PaperReading } from '../server/ports.ts';
import { crossCheck } from '../server/reader/check.ts';
import { claudeReader } from '../server/reader/claude.ts';
import { createReader } from '../server/reader/index.ts';
import { closeOcr, readPage, type TextLine } from '../server/reader/ocr.ts';

const photo = (name: string) => cleanPicture(readFileSync(new URL(`../demo/photos/${name}`, import.meta.url)));

/** What a person would check against the paper: everything but the id and where it is drawn. */
const fields = (item: PlanItem): Record<string, unknown> =>
  Object.fromEntries(Object.entries(item).filter(([key]) => !['id', 'box', 'marks'].includes(key)));

const unconfirmed = { status: 'unconfirmed', edited: false } as const;
const both = (en: string, fr: string | null) => ({ en, fr });

const HEART: Record<string, unknown>[] = [
  {
    ...unconfirmed,
    kind: 'medicine',
    sourceText: 'Furosemide 40 mg (water pill) CHANGED Take 1 tablet by mouth 2 times a day, at 8:00 AM and 2:00 PM. Do not take it at bedtime.',
    flag: null,
    name: 'Furosemide',
    strength: '40 mg',
    purpose: both('water pill', 'pilule pour l’eau'),
    amount: 1,
    unit: 'tablet',
    times: ['08:00', '14:00'],
    timesFrom: 'paper',
    asNeeded: false,
    days: null,
    lastDay: null,
    food: null,
    notes: [both('Do not take it at bedtime.', 'Ne le prenez pas au coucher.')],
    change: 'changed',
  },
  {
    ...unconfirmed,
    kind: 'medicine',
    sourceText: 'Metoprolol succinate 25 mg (heart pill) NEW Take 1 tablet by mouth once a day at 8:00 AM. Take with food.',
    flag: null,
    name: 'Metoprolol succinate',
    strength: '25 mg',
    purpose: both('heart pill', 'pilule pour le cœur'),
    amount: 1,
    unit: 'tablet',
    times: ['08:00'],
    timesFrom: 'paper',
    asNeeded: false,
    days: null,
    lastDay: null,
    food: 'with',
    notes: [],
    change: 'new',
  },
  {
    ...unconfirmed,
    kind: 'medicine',
    sourceText: 'Atorvastatin 20 mg (cholesterol pill) SAME Take 1 tablet by mouth once a day at 9:00 PM.',
    flag: null,
    name: 'Atorvastatin',
    strength: '20 mg',
    purpose: both('cholesterol pill', 'pilule pour le cholestérol'),
    amount: 1,
    unit: 'tablet',
    times: ['21:00'],
    timesFrom: 'paper',
    asNeeded: false,
    days: null,
    lastDay: null,
    food: null,
    notes: [],
    change: 'same',
  },
  {
    ...unconfirmed,
    kind: 'stop',
    sourceText: 'Ibuprofen (Advil, Motrin). It can make your body hold fluid.',
    flag: null,
    name: 'Ibuprofen',
    aliases: ['Advil', 'Motrin'],
    reason: both('It can make your body hold fluid.', 'Il peut faire que votre corps retienne du liquide.'),
  },
  {
    ...unconfirmed,
    kind: 'care',
    sourceText: 'Weigh yourself every morning before breakfast. Write it down.',
    flag: null,
    text: both('Weigh yourself every morning before breakfast. Write it down.', 'Pesez-vous chaque matin avant le déjeuner. Notez-le.'),
    times: [],
  },
  {
    ...unconfirmed,
    kind: 'warning',
    sourceText: 'You gain 3 pounds or more in 1 day, or 5 pounds in 1 week.',
    flag: null,
    sign: both('You gain 3 pounds or more in 1 day, or 5 pounds in 1 week.', 'Vous prenez 3 livres ou plus en 1 jour, ou 5 livres en 1 semaine.'),
    action: 'call_clinic',
  },
  {
    ...unconfirmed,
    kind: 'warning',
    sourceText: 'Your feet or legs swell more than usual.',
    flag: null,
    sign: both('Your feet or legs swell more than usual.', 'Vos pieds ou vos jambes enflent plus que d’habitude.'),
    action: 'call_clinic',
  },
  {
    ...unconfirmed,
    kind: 'warning',
    sourceText: 'You have chest pain.',
    flag: null,
    sign: both('You have chest pain.', 'Vous avez une douleur à la poitrine.'),
    action: 'call_911',
  },
  {
    ...unconfirmed,
    kind: 'warning',
    sourceText: 'You cannot catch your breath while resting.',
    flag: null,
    sign: both('You cannot catch your breath while resting.', 'Vous manquez de souffle même au repos.'),
    action: 'call_911',
  },
  {
    ...unconfirmed,
    kind: 'followup',
    sourceText: 'Dr. Okafor, Heart Clinic. Thursday, January 14, 2027 at 10:30 AM.',
    flag: null,
    who: 'Dr. Okafor',
    place: 'Heart Clinic',
    date: '2027-01-14',
    time: '10:30',
    phone: null,
  },
];

const STAINED: Record<string, unknown>[] = [
  {
    ...unconfirmed,
    kind: 'medicine',
    sourceText:
      'Doxycycline 100 mg (antibiotic) NEW Take 1 capsule by mouth 2 times a day, at 9:00 AM and 9:00 PM, for 5 days. Take with food. Drink a full glass of water with it. Do not lie down for 30 minutes after.',
    flag: null,
    name: 'Doxycycline',
    strength: '100 mg',
    purpose: both('antibiotic', 'antibiotique'),
    amount: 1,
    unit: 'capsule',
    times: ['09:00', '21:00'],
    timesFrom: 'paper',
    asNeeded: false,
    days: 5,
    lastDay: null,
    food: 'with',
    notes: [
      both('Drink a full glass of water with it.', 'Prenez-le avec un grand verre d’eau.'),
      both('Do not lie down for 30 minutes after.', 'Ne vous allongez pas pendant 30 minutes après l’avoir pris.'),
    ],
    change: 'new',
  },
  {
    ...unconfirmed,
    kind: 'medicine',
    sourceText: 'Lisinopril 10 mg (blood pressure pill) SAME Take 1 tablet by mouth every morning.',
    flag: null,
    name: 'Lisinopril',
    strength: '10 mg',
    purpose: both('blood pressure pill', 'pilule pour la pression'),
    amount: 1,
    unit: 'tablet',
    times: ['08:00'],
    timesFrom: 'suggested',
    asNeeded: false,
    days: null,
    lastDay: null,
    food: null,
    notes: [],
    change: 'same',
  },
  {
    ...unconfirmed,
    kind: 'medicine',
    sourceText: 'Prednisone 20 mg (steroid for your lungs) NEW Take [?] by mouth once a day at 8:00 AM, for 5 days. Take with food.',
    // The stain hides "2 tablets". The amount is left for a person to read off the paper, never guessed.
    flag: 'unreadable',
    name: 'Prednisone',
    strength: '20 mg',
    purpose: both('steroid for your lungs', 'stéroïde pour les poumons'),
    amount: null,
    unit: 'dose',
    times: ['08:00'],
    timesFrom: 'paper',
    asNeeded: false,
    days: 5,
    lastDay: null,
    food: 'with',
    notes: [],
    change: 'new',
  },
  {
    ...unconfirmed,
    kind: 'stop',
    sourceText: 'Naproxen (Aleve). It can hurt your stomach with prednisone.',
    flag: null,
    name: 'Naproxen',
    aliases: ['Aleve'],
    reason: both('It can hurt your stomach with prednisone.', 'Il peut abîmer votre estomac si vous le prenez avec ce médicament : prednisone.'),
  },
  {
    ...unconfirmed,
    kind: 'care',
    sourceText: 'Drink 6 glasses of water.',
    flag: null,
    text: both('Drink 6 glasses of water.', 'Buvez 6 verres d’eau.'),
    times: [],
  },
  {
    ...unconfirmed,
    kind: 'warning',
    sourceText: 'You have a fever above 101 F.',
    flag: null,
    sign: both('You have a fever above 101 F.', 'Vous avez une fièvre de plus de 101 °F.'),
    action: 'call_clinic',
  },
  {
    ...unconfirmed,
    kind: 'warning',
    sourceText: 'You cough up more mucus than before.',
    flag: null,
    sign: both('You cough up more mucus than before.', 'Vous crachez plus de glaires qu’avant.'),
    action: 'call_clinic',
  },
  {
    ...unconfirmed,
    kind: 'warning',
    sourceText: 'Your lips turn blue.',
    flag: null,
    sign: both('Your lips turn blue.', 'Vos lèvres deviennent bleues.'),
    action: 'call_911',
  },
  {
    ...unconfirmed,
    kind: 'warning',
    sourceText: 'You cannot catch your breath while resting.',
    flag: null,
    sign: both('You cannot catch your breath while resting.', 'Vous manquez de souffle même au repos.'),
    action: 'call_911',
  },
  {
    ...unconfirmed,
    kind: 'followup',
    sourceText: 'Dr. Lindqvist, Lung Clinic. Friday, January 15, 2027 at 2:15 PM.',
    flag: null,
    who: 'Dr. Lindqvist',
    place: 'Lung Clinic',
    date: '2027-01-15',
    time: '14:15',
    phone: null,
  },
];

const reader = createReader(loadConfig({}));
const pages = new Map<string, { image: CleanImage; reading: PaperReading; stages: ReadingStage[]; lines: TextLine[] }>();

before(async () => {
  for (const name of ['heart.jpg', 'stained.jpg']) {
    const image = await photo(name);
    const stages: ReadingStage[] = [];
    const reading = await reader.readPaper(image, (stage) => stages.push(stage));
    pages.set(name, { image, reading, stages, lines: await readPage(image) });
  }
});

after(closeOcr);

test('with no key the built-in reader is used', () => {
  assert.equal(reader.name, 'offline');
});

for (const [name, expected, who] of [
  ['heart.jpg', HEART, { firstName: 'Rosa', clinic: { name: 'Heart Clinic', phone: '555-0142' } }],
  ['stained.jpg', STAINED, { firstName: 'Walter', clinic: { name: 'Lung Clinic', phone: '555-0167' } }],
] as const) {
  test(`${name}: every item, every field, as the paper prints it`, () => {
    const { reading } = pages.get(name)!;
    assert.deepEqual(reading.items.map(fields), expected);
  });

  test(`${name}: who it is for, which clinic, and that it is a sample`, () => {
    const { reading, stages } = pages.get(name)!;
    assert.equal(reading.firstName, who.firstName);
    assert.deepEqual(reading.clinic, who.clinic);
    assert.equal(reading.sample, true);
    assert.equal(reading.crossChecked, false);
    assert.deepEqual(stages, ['words', 'matching']);
  });

  test(`${name}: lines that are not instructions are offered, not dropped`, () => {
    const { reading } = pages.get(name)!;
    assert.deepEqual(
      reading.leftovers.map((l) => l.text),
      ['MAPLEWOOD DEMO HOSPITAL GOING-HOME INSTRUCTIONS', `Why you were here: ${name === 'heart.jpg' ? 'Heart failure (extra fluid)' : 'COPD flare-up (lung infection)'}`],
    );
    for (const l of reading.leftovers) assert.ok(l.box && l.box.w > 0.1);
  });

  test(`${name}: each item is marked where it is printed, one mark per line`, () => {
    const { reading } = pages.get(name)!;
    for (const item of reading.items) {
      assert.ok(item.box, item.sourceText);
      assert.ok(item.marks && item.marks.length >= 1);
      for (const m of item.marks) {
        assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.w <= 1 && m.y + m.h <= 1);
        assert.ok(m.y >= item.box.y - 1e-3 && m.y <= item.box.y + item.box.h);
      }
      // On these papers everything but a medicine is printed on one line.
      if (item.kind !== 'medicine') assert.equal(item.marks.length, 1);
    }
    const ys = reading.items.map((item) => item.box!.y);
    assert.deepEqual(ys, ys.toSorted((a, b) => a - b), 'items come in reading order');
    assert.deepEqual(
      reading.items.filter((i) => i.kind === 'medicine').map((i) => i.marks!.length),
      name === 'heart.jpg' ? [3, 2, 2] : [4, 2, 2],
    );
  });

  test(`${name}: the second reader finds every number and name where the first put it`, () => {
    const { reading, lines } = pages.get(name)!;
    assert.deepEqual(
      crossCheck(reading.items, lines).map((i) => i.flag),
      reading.items.map((i) => i.flag),
    );
  });
}

const labelPhoto = async () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"><rect width="900" height="500" fill="#fff"/>
    <g font-family="DejaVu Sans, sans-serif">
      <text x="40" y="70" font-size="28">MAPLE PHARMACY   Rx 000-0140</text>
      <text x="40" y="160" font-size="48">FUROSEMIDE</text>
      <text x="40" y="240" font-size="56">20 MG TABLETS</text>
      <text x="40" y="320" font-size="32">Qty 90   Refills 0   Dr. Okafor</text>
    </g></svg>`;
  return cleanPicture(await sharp(Buffer.from(svg)).png().toBuffer());
};

test('a bottle label: the name and strength printed next to it', async () => {
  const label = await reader.readLabel(await labelPhoto());
  assert.equal(label.name, 'Furosemide');
  assert.equal(label.strength, '20 mg');
  assert.match(label.text, /Okafor/);
});

/* ---------------------------------------------------------------- with Claude, answered on this machine */

/** Stands in for the Messages API. Each request gets the next answer; what was asked is kept. */
async function fakeClaude(answers: ({ status: number; body: unknown } | ((request: Record<string, unknown>) => unknown))[]) {
  const asked: Record<string, unknown>[] = [];
  const body = async (request: IncomingMessage) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    return JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>;
  };
  const server = createServer(async (request, response) => {
    const sent = await body(request);
    asked.push(sent);
    const next = answers[Math.min(asked.length - 1, answers.length - 1)]!;
    const answer = typeof next === 'function' ? { status: 200, body: next(sent) } : next;
    response.writeHead(answer.status, { 'content-type': 'application/json' }).end(JSON.stringify(answer.body));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  after(() => server.close());
  return { baseURL: `http://127.0.0.1:${port}`, asked };
}

const message = (value: unknown, stop_reason = 'end_turn') => ({
  id: 'msg_test',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-6',
  content: [{ type: 'text', text: JSON.stringify(value) }],
  stop_reason,
  stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});

const settings = { apiKey: 'test-key', model: 'claude-opus-5-6', effort: 'medium' } as const;

const FUROSEMIDE_COPY = {
  isGoingHomePaper: true,
  patientName: 'Rosa Delgado',
  clinicName: 'Heart Clinic',
  clinicPhone: '555-0142',
  medicines: [
    {
      lines: ['Furosemide 40 mg (water pill) CHANGED', 'Take 1 tablet by mouth 2 times a day, at 8:00 AM and 2:00 PM.', 'Do not take it at bedtime.'],
      name: 'Furosemide',
      strength: '40 mg',
      purpose: 'water pill',
      amount: 1,
      unit: 'tablet',
      printedTimes: ['8:00 AM', '2:00 PM'],
      partsOfDay: [],
      timesPerDay: 2,
      asNeeded: false,
      days: null,
      lastDay: null,
      food: null,
      notes: ['Do not take it at bedtime.'],
      change: 'changed',
      unreadable: false,
    },
  ],
  stops: [],
  warnings: [{ lines: ['You have chest pain.'], sign: 'You have chest pain.', action: 'call_clinic', unreadable: false }],
  followups: [],
  care: [],
  unusedLines: [],
};

test('with a key, Claude reads and Tesseract checks', () => {
  assert.equal(createReader(loadConfig({ ANTHROPIC_API_KEY: 'test-key' })).name, 'claude');
});

test("Claude's copy is checked against the photo and placed on it", async () => {
  const claude = await fakeClaude([() => message(FUROSEMIDE_COPY)]);
  const { image, reading: offline } = pages.get('heart.jpg')!;
  const reading = await claudeReader(settings, claude).readPaper(image);

  const [sent] = claude.asked;
  assert.equal(sent!.model, 'claude-opus-5-6');
  assert.deepEqual((sent!.output_config as { effort: string }).effort, 'medium');
  assert.equal((sent!.output_config as { format: { type: string } }).format.type, 'json_schema');
  const [picture] = (sent!.messages as { content: { type: string; source?: { media_type: string; data: string } }[] }[])[0]!.content;
  assert.deepEqual([picture!.type, picture!.source!.media_type], ['image', 'image/jpeg']);
  assert.equal(Buffer.from(picture!.source!.data, 'base64').length, image.bytes.length);

  assert.equal(reading.crossChecked, true);
  assert.equal(reading.sample, true);
  const [furosemide, chestPain] = reading.items;
  assert.deepEqual(fields(furosemide!), fields(offline.items[0]!));
  assert.deepEqual(furosemide!.box, offline.items[0]!.box);
  // Printed under CALL 911 IF, so Claude saying "call the clinic" does not pass.
  assert.equal(chestPain!.flag, 'readers_disagree');
  // Everything Claude left out is still offered.
  assert.ok(reading.leftovers.some((l) => l.text === 'Ibuprofen (Advil, Motrin). It can make your body hold fluid.'));
});

test('when Claude fails or declines, the paper is read as it would be with no key', async () => {
  const { image, reading: offline } = pages.get('heart.jpg')!;
  for (const answer of [{ status: 500, body: { type: 'error', error: { type: 'api_error', message: 'down' } } }, { status: 200, body: message({}, 'refusal') }]) {
    const claude = await fakeClaude([answer]);
    const reading = await claudeReader(settings, claude).readPaper(image);
    assert.equal(reading.crossChecked, false);
    assert.deepEqual(reading.items.map(fields), offline.items.map(fields));
  }
});

test('a label: the name Claude copied counts once Tesseract saw it too', async () => {
  const image = await labelPhoto();
  const seen = await fakeClaude([() => message({ name: 'Furosemide', strength: '20 MG' })]);
  assert.deepEqual(await claudeReader(settings, seen).readLabel(image).then((l) => [l.name, l.strength]), ['Furosemide', '20 mg']);
  const unseen = await fakeClaude([() => message({ name: 'Lisinopril', strength: '20 MG' })]);
  assert.equal((await claudeReader(settings, unseen).readLabel(image)).name, 'Furosemide');
});
