/**
 * The reader's own code, without OCR or a network: making items from lines, the second reader's check
 * with misreadings planted in it, Claude's copy turned into items, and labels.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MedicineItem, PlanItem } from '../shared/types.ts';
import { ReadFailure } from '../server/ports.ts';
import { crossCheck, locate } from '../server/reader/check.ts';
import { labelFromCopy, readingFromCopy, type PaperCopy } from '../server/reader/claude.ts';
import { localize, purpose } from '../server/reader/glossary.ts';
import { parseLabel } from '../server/reader/label.ts';
import { UNREAD, type TextLine } from '../server/reader/ocr.ts';
import { parsePaper } from '../server/reader/paper.ts';
import { clockTimes, printsSample, sentences } from '../server/reader/text.ts';

/** Printed lines as Tesseract would give them: one row each, top to bottom, every word sure unless marked. */
function page(text: string, unsure: Record<string, number> = {}): TextLine[] {
  return text
    .trim()
    .split('\n')
    .map((row, index) => {
      const y = 0.04 + index * 0.03;
      let x = 0.06;
      return {
        height: 0.012,
        words: row
          .trim()
          .split(/\s+/)
          .map((word, i) => {
            const left = { x, y };
            x += word.length * 0.011;
            const right = { x, y };
            x += 0.008;
            return { text: word, conf: word === UNREAD ? 0 : (unsure[word] ?? 95), gap: i === 0 ? 0 : 0.6, left, right };
          }),
      };
    });
}

const HEART = `
MAPLEWOOD DEMO HOSPITAL GOING-HOME INSTRUCTIONS
Sample for demonstration. Not a real patient.
Patient: Rosa Delgado Left hospital: Friday, January 8, 2027
Why you were here: Heart failure (extra fluid)
Questions? Call the Heart Clinic at 555-0142.
MEDICINES TO TAKE
Furosemide 40 mg (water pill) CHANGED
Take 1 tablet by mouth 2 times a day, at 8:00 AM and 2:00 PM.
Do not take it at bedtime.
Metoprolol succinate 25 mg (heart pill) NEW
Take 1 tablet by mouth once a day at 8:00 AM. Take with food.
Atorvastatin 20 mg (cholesterol pill) SAME
Take 1 tablet by mouth once a day at 9:00 PM.
STOP TAKING
Ibuprofen (Advil, Motrin). It can make your body hold fluid.
EVERY DAY
Weigh yourself every morning before breakfast. Write it down.
CALL THE HEART CLINIC IF
You gain 3 pounds or more in 1 day, or 5 pounds in 1 week.
Your feet or legs swell more than usual.
CALL 911 IF
You have chest pain.
You cannot catch your breath while resting.
NEXT VISIT
Dr. Okafor, Heart Clinic. Thursday, January 14, 2027 at 10:30 AM.`;

const STAINED_MEDICINES = `
MEDICINES TO TAKE
Lisinopril 10 mg (blood pressure pill) SAME
Take 1 tablet by mouth every morning.
Prednisone 20 mg (steroid for your lungs) NEW
Take ${UNREAD} by mouth once a day at 8:00 AM, for 5 days. Take with food.`;

const medicines = (items: PlanItem[]) => items.filter((i): i is MedicineItem => i.kind === 'medicine');
const byKind = (items: PlanItem[], kind: PlanItem['kind']) => items.filter((i) => i.kind === kind);

/* ---------------------------------------------------------------- reading lines into items */

test('a going-home paper becomes typed items, in the order printed', () => {
  const reading = parsePaper(page(HEART));
  assert.deepEqual(
    reading.items.map((i) => i.kind),
    ['medicine', 'medicine', 'medicine', 'stop', 'care', 'warning', 'warning', 'warning', 'warning', 'followup'],
  );
  assert.equal(reading.firstName, 'Rosa');
  assert.deepEqual(reading.clinic, { name: 'Heart Clinic', phone: '555-0142' });
  assert.equal(reading.sample, true);
  assert.equal(reading.crossChecked, false);
  for (const item of reading.items) {
    assert.equal(item.status, 'unconfirmed');
    assert.equal(item.edited, false);
    assert.equal(item.flag, null, item.sourceText);
  }
  const [furosemide] = medicines(reading.items);
  assert.deepEqual(
    { times: furosemide!.times, amount: furosemide!.amount, unit: furosemide!.unit, change: furosemide!.change, marks: furosemide!.marks!.length },
    { times: ['08:00', '14:00'], amount: 1, unit: 'tablet', change: 'changed', marks: 3 },
  );
  assert.deepEqual(
    byKind(reading.items, 'warning').map((w) => w.kind === 'warning' && w.action),
    ['call_clinic', 'call_clinic', 'call_911', 'call_911'],
  );
});

test('"every morning" is a clear part of the day: 08:00 is suggested, not printed', () => {
  const [lisinopril] = medicines(parsePaper(page(STAINED_MEDICINES)).items);
  assert.deepEqual([lisinopril!.times, lisinopril!.timesFrom, lisinopril!.flag], [['08:00'], 'suggested', null]);
});

test('words that could not be read leave the amount empty and flag the line', () => {
  const [, prednisone] = medicines(parsePaper(page(STAINED_MEDICINES)).items);
  assert.equal(prednisone!.amount, null);
  assert.equal(prednisone!.flag, 'unreadable');
  assert.match(prednisone!.sourceText, /Take \[\?\] by mouth/);
  assert.equal(prednisone!.days, 5);
});

test('a word Tesseract was unsure of counts as unreadable too', () => {
  const lines = page('MEDICINES TO TAKE\nWarfarin 5 mg (blood thinner) NEW\nTake 1 tablet by mouth once a day at 6:00 PM.', { '6:00': 40 });
  const [warfarin] = medicines(parsePaper(lines).items);
  assert.equal(warfarin!.flag, 'unreadable');
});

test('no clear time of day, or no amount, is said plainly', () => {
  const lines = page(`MEDICINES TO TAKE
Aspirin 81 mg (blood thinner) NEW
Take 1 tablet by mouth once a day.
Insulin glargine (sugar shot) NEW
Inject under the skin at bedtime.
Albuterol inhaler (breathing medicine) SAME
Use 2 puffs as needed.`);
  const [aspirin, insulin, albuterol] = medicines(parsePaper(lines).items);
  assert.deepEqual([aspirin!.times, aspirin!.flag], [[], 'missing_time']);
  assert.deepEqual([insulin!.amount, insulin!.flag, insulin!.strength], [null, 'missing_amount', null]);
  assert.deepEqual([albuterol!.asNeeded, albuterol!.times, albuterol!.amount, albuterol!.unit], [true, [], 2, 'puff']);
});

test('"2 times a day" with one clock time is not a clear time', () => {
  const [item] = medicines(parsePaper(page('MEDICINES TO TAKE\nCarvedilol 6.25 mg (heart pill) NEW\nTake 1 tablet by mouth 2 times a day at 8:00 AM.')).items);
  assert.equal(item!.strength, '6.25 mg');
  assert.equal(item!.flag, 'missing_time');
});

test('a purpose or sentence the glossary does not know keeps the English and says so', () => {
  const [item] = medicines(parsePaper(page('MEDICINES TO TAKE\nZembrinol 5 mg (for your zorbs) NEW\nTake 1 tablet by mouth once a day at 8:00 AM.')).items);
  assert.deepEqual(item!.purpose, { en: 'for your zorbs', es: null });
  assert.equal(item!.flag, 'not_translated');
  assert.deepEqual(purpose('blood pressure pill'), { en: 'blood pressure pill', es: 'pastilla para la presión' });
  assert.deepEqual(localize('You have chest pain. Dance a jig.'), { en: 'You have chest pain. Dance a jig.', es: null });
});

test('a sign spread over two printed lines is one item', () => {
  const reading = parsePaper(page(`CALL 911 IF
You have chest pain that does not go away
after resting.
Your lips turn blue.`));
  assert.deepEqual(
    reading.items.map((i) => [i.sourceText, i.marks!.length]),
    [
      ['You have chest pain that does not go away after resting.', 2],
      ['Your lips turn blue.', 1],
    ],
  );
});

test('lines under a heading the reader does not know are offered as leftovers', () => {
  const reading = parsePaper(page(`${HEART}\nDIET\nEat less salt.`));
  assert.deepEqual(
    reading.leftovers.map((l) => l.text),
    ['MAPLEWOOD DEMO HOSPITAL GOING-HOME INSTRUCTIONS', 'Why you were here: Heart failure (extra fluid)', 'DIET', 'Eat less salt.'],
  );
});

test('"Not a real patient" decides a sample, with a misread letter or two, and nothing else does', () => {
  assert.equal(printsSample(page('Sample for demonstration. Not a real patient.')), true);
  assert.equal(printsSample(page('Sample for demonstration. Not a reel patlent.')), true);
  assert.equal(printsSample(page('Sampie for demonstration. Not a real patient.')), true);
  assert.equal(printsSample(page('Sample for demonstration. Nat a reel patlent.')), false);
  assert.equal(printsSample(page('Sample for demonstration.')), false);
  assert.equal(printsSample(page('Not a real patient.')), false);
  assert.equal(printsSample(page('Patient: Rosa Delgado. A real patient.')), false);
  assert.equal(parsePaper(page(HEART.replace('Sample for demonstration. Not a real patient.', ''))).sample, false);
});

test('a photo with nothing to read, or too little clear, is refused with a reason', () => {
  const failure = (lines: TextLine[]) => {
    try {
      parsePaper(lines);
    } catch (error) {
      return error instanceof ReadFailure ? error.code : 'other';
    }
    return null;
  };
  assert.equal(failure([]), 'not_a_paper');
  assert.equal(failure(page('a b')), 'not_a_paper');
  assert.equal(failure(page(`Take ${UNREAD} ${UNREAD} ${UNREAD} by ${UNREAD}\n${UNREAD} ${UNREAD} mouth daily ${UNREAD}\nCall the clinic`)), 'too_blurry');
});

test('times and sentences are read the way papers print them', () => {
  assert.deepEqual(clockTimes('at 8:00 AM and 2:00 PM, then 12:00 AM, 12 PM and 9 p.m.'), ['08:00', '14:00', '00:00', '12:00', '21:00']);
  assert.deepEqual(sentences('Dr. Okafor, Heart Clinic. Thursday at 10:30 A.M. Bring your pills.'), [
    'Dr. Okafor, Heart Clinic.',
    'Thursday at 10:30 A.M. Bring your pills.',
  ]);
});

/* ---------------------------------------------------------------- the second reader */

type Plant = [string, (items: PlanItem[]) => PlanItem[]];

const change = <K extends PlanItem['kind']>(kind: K, index: number, edit: (item: Extract<PlanItem, { kind: K }>) => Partial<Extract<PlanItem, { kind: K }>>) => (items: PlanItem[]) => {
  let seen = -1;
  return items.map((item) => (item.kind === kind && ++seen === index ? ({ ...item, ...edit(item as Extract<PlanItem, { kind: K }>) } as PlanItem) : item));
};

const PLANTS: Plant[] = [
  ['an amount', change('medicine', 0, () => ({ amount: 2 }))],
  ['a strength', change('medicine', 1, () => ({ strength: '50 mg' }))],
  ['a name', change('medicine', 2, () => ({ name: 'Atorvastatine' }))],
  ['a clock time', change('medicine', 0, () => ({ times: ['08:00', '20:00'] }))],
  ['morning for evening', change('medicine', 2, () => ({ times: ['09:00'] }))],
  ['a unit', change('medicine', 1, () => ({ unit: 'capsule' }))],
  ['a number of days', change('medicine', 0, () => ({ days: 7 }))],
  ['a medicine to stop', change('stop', 0, () => ({ name: 'Naproxen' }))],
  ['a brand name', change('stop', 0, () => ({ aliases: ['Advil', 'Aleve'] }))],
  ['who to call', change('warning', 2, () => ({ action: 'call_clinic' }))],
  ['a number in a sign', change('warning', 0, (w) => ({ sign: { ...w.sign, en: w.sign.en.replace('3 pounds', '8 pounds') } }))],
  ['a visit date', change('followup', 0, () => ({ date: '2027-01-15' }))],
  ['a visit time', change('followup', 0, () => ({ time: '10:00' }))],
  ['a doctor', change('followup', 0, () => ({ who: 'Dr. Okoro' }))],
];

test('the second reader agrees with a correct reading: no false alarms', () => {
  const lines = page(HEART);
  const items = parsePaper(lines).items;
  assert.deepEqual(crossCheck(items, lines), items);
});

for (const [what, plant] of PLANTS) {
  test(`the second reader catches a misread ${what}`, () => {
    const lines = page(HEART);
    const clean = parsePaper(lines).items;
    const planted = plant(clean);
    const checked = crossCheck(planted, lines);
    const changed = planted.map((item, i) => item !== clean[i]);
    assert.ok(changed.some(Boolean));
    assert.deepEqual(
      checked.map((item) => item.flag === 'readers_disagree'),
      changed,
    );
  });
}

test('the second reader places an item by its words when it has no marks', () => {
  const lines = page(HEART);
  const items = parsePaper(lines).items.map((item) => ({ ...item, marks: undefined, box: null }));
  assert.deepEqual(crossCheck(items, lines), items);
  const wrong = change('medicine', 0, () => ({ amount: 2 }))(items);
  assert.equal(crossCheck(wrong, lines)[0]!.flag, 'readers_disagree');
});

test('the second reader flags an item it cannot find on the paper at all', () => {
  const lines = page(HEART);
  const [item] = parsePaper(page('EVERY DAY\nWalk for 20 minutes.')).items;
  assert.equal(crossCheck([{ ...item!, marks: undefined }], lines)[0]!.flag, 'readers_disagree');
});

test('an unreadable line stays unreadable', () => {
  const lines = page(STAINED_MEDICINES);
  const items = parsePaper(lines).items;
  const guessed = change('medicine', 1, () => ({ amount: 2 }))(items);
  assert.equal(crossCheck(guessed, lines)[1]!.flag, 'unreadable');
});

/* ---------------------------------------------------------------- Claude's copy */

const copyOfHeart = (): PaperCopy => ({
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
    {
      lines: ['Atorvastatin 20 mg (cholesterol pill) SAME', 'Take 1 tablet by mouth once a day at 9:00 PM.'],
      name: 'Atorvastatin',
      strength: '20 mg',
      purpose: 'cholesterol pill',
      amount: 1,
      unit: 'tablet',
      printedTimes: ['9:00 PM'],
      partsOfDay: [],
      timesPerDay: 1,
      asNeeded: false,
      days: null,
      lastDay: null,
      food: null,
      notes: [],
      change: 'same',
      unreadable: false,
    },
  ],
  stops: [{ lines: ['Ibuprofen (Advil, Motrin). It can make your body hold fluid.'], name: 'Ibuprofen', aliases: ['Advil', 'Motrin'], reason: 'It can make your body hold fluid.', unreadable: false }],
  warnings: [
    { lines: ['You have chest pain.'], sign: 'You have chest pain.', action: 'call_911', unreadable: false },
    { lines: ['Your feet or legs swell more than usual.'], sign: 'Your feet or legs swell more than usual.', action: 'call_clinic', unreadable: false },
  ],
  followups: [
    {
      lines: ['Dr. Okafor, Heart Clinic. Thursday, January 14, 2027 at 10:30 AM.'],
      who: 'Dr. Okafor',
      place: 'Heart Clinic',
      date: 'Thursday, January 14, 2027',
      time: '10:30 AM',
      phone: null,
      unreadable: false,
    },
  ],
  care: [{ lines: ['Weigh yourself every morning before breakfast. Write it down.'], text: 'Weigh yourself every morning before breakfast. Write it down.', unreadable: false }],
  unusedLines: ['MAPLEWOOD DEMO HOSPITAL GOING-HOME INSTRUCTIONS'],
});

test("Claude's copy becomes items placed on the photo by Tesseract's words, checked by both", () => {
  const lines = page(HEART);
  const reading = readingFromCopy(copyOfHeart(), lines);
  assert.equal(reading.crossChecked, true);
  assert.equal(reading.sample, true);
  assert.equal(reading.firstName, 'Rosa');
  assert.deepEqual(reading.clinic, { name: 'Heart Clinic', phone: '555-0142' });
  assert.deepEqual(
    reading.items.map((i) => [i.kind, i.flag, i.marks?.length]),
    [
      ['medicine', null, 3],
      ['medicine', null, 2],
      ['stop', null, 1],
      ['care', null, 1],
      ['warning', null, 1],
      ['warning', null, 1],
      ['followup', null, 1],
    ],
  );
  const offline = parsePaper(lines).items;
  assert.deepEqual(reading.items[0]!.box, offline[0]!.box);
  const [furosemide] = medicines(reading.items);
  assert.deepEqual([furosemide!.times, furosemide!.purpose, furosemide!.notes], [['08:00', '14:00'], { en: 'water pill', es: 'pastilla para el agua' }, [{ en: 'Do not take it at bedtime.', es: 'No la tome a la hora de dormir.' }]]);
});

test('lines Claude left out still reach the person', () => {
  const reading = readingFromCopy(copyOfHeart(), page(HEART));
  assert.deepEqual(
    reading.leftovers.map((l) => l.text),
    [
      'MAPLEWOOD DEMO HOSPITAL GOING-HOME INSTRUCTIONS',
      'Why you were here: Heart failure (extra fluid)',
      'Metoprolol succinate 25 mg (heart pill) NEW',
      'Take 1 tablet by mouth once a day at 8:00 AM. Take with food.',
      'You gain 3 pounds or more in 1 day, or 5 pounds in 1 week.',
      'You cannot catch your breath while resting.',
    ],
  );
});

test('a number Claude read through a stain is held for a person, not believed', () => {
  const lines = page(STAINED_MEDICINES);
  const copy: PaperCopy = {
    ...copyOfHeart(),
    patientName: null,
    clinicName: null,
    clinicPhone: null,
    stops: [],
    warnings: [],
    followups: [],
    care: [],
    unusedLines: [],
    medicines: [
      {
        ...copyOfHeart().medicines[0]!,
        lines: ['Prednisone 20 mg (steroid for your lungs) NEW', 'Take 2 tablets by mouth once a day at 8:00 AM, for 5 days. Take with food.'],
        name: 'Prednisone',
        strength: '20 mg',
        purpose: 'steroid for your lungs',
        amount: 2,
        printedTimes: ['8:00 AM'],
        timesPerDay: 1,
        days: 5,
        food: 'with',
        notes: [],
        change: 'new',
      },
    ],
  };
  const [prednisone] = readingFromCopy(copy, lines).items;
  assert.equal(prednisone!.flag, 'readers_disagree');
  assert.ok(prednisone!.marks!.length === 2);
});

test("a clinic phone number Tesseract did not see is not taken from Claude's copy", () => {
  const reading = readingFromCopy({ ...copyOfHeart(), clinicPhone: '555-0199', patientName: 'Rhonda' }, page(HEART));
  assert.deepEqual(reading.clinic.phone, '555-0142');
  assert.equal(reading.firstName, 'Rosa');
});

test('copied lines are found on the photo, even when part of a line', () => {
  const lines = page(HEART);
  const [whole, part, missing] = [
    locate(['Take 1 tablet by mouth once a day at 9:00 PM.'], lines),
    locate(['Patient: Rosa Delgado'], lines),
    locate(['Bring all your pill bottles to the visit.'], lines),
  ];
  assert.equal(whole[0]!.line, lines[12]);
  assert.deepEqual([part[0]!.line, part[0]!.from, part[0]!.to], [lines[2], 0, 2]);
  assert.deepEqual(missing, []);
});

/* ---------------------------------------------------------------- labels */

const LABEL = page(`MAPLE PHARMACY Rx 000-0140
FUROSEMIDE
40 MG TABLETS
Take 1 tablet by mouth 2 times a day, at 8:00 AM and 2:00 PM.
Qty 60 Refills 2 Dr. Okafor`);

test('a label gives the name and the strength printed by it', () => {
  assert.deepEqual(parseLabel(LABEL), { text: LABEL.map((l) => l.words.map((w) => w.text).join(' ')).join('\n'), name: 'Furosemide', strength: '40 mg' });
  assert.equal(parseLabel(page('Advil\nIbuprofen tablets 200 mg\nPain reliever / fever reducer')).name, 'Advil');
  assert.deepEqual(parseLabel(page('ZEMBRINOL\n5 mg tablets')), { text: 'ZEMBRINOL\n5 mg tablets', name: 'Zembrinol', strength: '5 mg' });
  assert.deepEqual(parseLabel(page(`MAPLE PHARMACY\n${UNREAD} ${UNREAD}\nQty 60 Dr. Okafor`)).name, null);
});

test("Claude's label reading counts only where Tesseract saw the same name", () => {
  assert.deepEqual(labelFromCopy({ name: 'Furosemide', strength: '40 MG' }, LABEL).name, 'Furosemide');
  assert.deepEqual(labelFromCopy({ name: 'Furosemide', strength: '40 MG' }, LABEL).strength, '40 mg');
  assert.deepEqual(labelFromCopy({ name: 'Furosemide', strength: '20 MG' }, LABEL).strength, '40 mg');
  assert.deepEqual(labelFromCopy({ name: 'Lisinopril', strength: '40 MG' }, LABEL), parseLabel(LABEL));
  assert.deepEqual(labelFromCopy({ name: null, strength: null }, LABEL), parseLabel(LABEL));
});
