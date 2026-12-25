/**
 * Claude copies the paper into fields. It is asked to copy, never to explain, translate or judge, and what
 * it copies is checked word by word against Tesseract's reading of the same photo. Positions on the photo
 * come from Tesseract, which knows where every word is. If Claude cannot be reached or declines, the paper
 * is read by Tesseract alone, as it would be with no key.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import * as z from 'zod';
import type { Leftover, Mark, MedicineItem, PlanItem } from '../../shared/types.ts';
import type { Config } from '../config.ts';
import type { CleanImage, LabelReading, PaperReading, Reader } from '../ports.ts';
import { crossCheck, locate, wasSeen, type Located } from './check.ts';
import { localize, purpose as purposeOf } from './glossary.ts';
import { parseLabel, tidyStrength } from './label.ts';
import { boxAround, markOf, readPage, type TextLine } from './ocr.ts';
import {
  base,
  careItem,
  checkUsable,
  flagOf,
  followupItem,
  headerFacts,
  leftoverOf,
  newItemId,
  parsePaper,
  stopItem,
  tidyTimes,
  warningItem,
} from './paper.ts';
import { clockTimes, dateOf, headingOf, PHONE, plain, printsSample } from './text.ts';

/* ---------------------------------------------------------------- what Claude is asked for */

const lines = z
  .array(z.string())
  .describe('Every printed line that belongs to this item, copied exactly as printed, one string per printed line, top to bottom.');
const unreadable = z
  .boolean()
  .describe('True when any word or number in these lines cannot be read for certain, for example under a stain, a fold or blur.');

const Medicine = z.object({
  lines,
  name: z.string().describe('The medicine name exactly as printed, e.g. "Metoprolol succinate".'),
  strength: z.string().nullable().describe('As printed, e.g. "40 mg". Null when none is printed.'),
  purpose: z.string().nullable().describe('What it is for, copied exactly from the paper, e.g. "water pill". Null when not printed.'),
  amount: z.number().nullable().describe('How many to take each time, as printed. 0.5 for half. Null when it is not printed or cannot be read.'),
  unit: z.enum(['tablet', 'capsule', 'ml', 'puff', 'drop', 'unit', 'patch', 'dose']).nullable().describe('The unit printed with the amount. Null when none is printed.'),
  printedTimes: z.array(z.string()).describe('Clock times printed for taking it, each exactly as printed, e.g. "8:00 AM". Empty when no clock time is printed.'),
  partsOfDay: z
    .array(z.enum(['morning', 'evening', 'bedtime']))
    .describe('Only when the paper names a part of the day instead of a clock time, e.g. "every morning". Empty otherwise.'),
  timesPerDay: z.number().nullable().describe('How many times a day the paper says, e.g. 2 for "2 times a day". Null when not printed.'),
  asNeeded: z.boolean().describe('True only when the paper says to take it as needed.'),
  days: z.number().nullable().describe('For how many days, when printed ("for 5 days"). Null otherwise.'),
  lastDay: z.string().nullable().describe('A last day to take it, exactly as printed, when one is printed. Null otherwise.'),
  food: z.enum(['with', 'without']).nullable().describe('"with" when the paper says to take it with food, "without" for an empty stomach. Null otherwise.'),
  notes: z.array(z.string()).describe('Every other sentence printed with this medicine, copied exactly, one sentence per entry. Not the dosing sentence or the food sentence.'),
  change: z.enum(['new', 'changed', 'same']).nullable().describe('The word NEW, CHANGED or SAME printed next to it, if any.'),
  unreadable,
});

const Stop = z.object({
  lines,
  name: z.string().describe('The medicine to stop, exactly as printed.'),
  aliases: z.array(z.string()).describe('Other names printed with it, e.g. brand names in brackets.'),
  reason: z.string().nullable().describe('The reason printed, copied exactly. Null when none is printed.'),
  unreadable,
});

const Warning = z.object({
  lines,
  sign: z.string().describe('The warning sign, copied exactly, e.g. "You have chest pain."'),
  action: z.enum(['call_911', 'call_clinic']).describe('Which heading the sign is printed under: one that says to call 911, or one that says to call a clinic or doctor.'),
  unreadable,
});

const Followup = z.object({
  lines,
  who: z.string().describe('Who the visit is with, exactly as printed, e.g. "Dr. Okafor".'),
  place: z.string().nullable().describe('Where, exactly as printed. Null when not printed.'),
  date: z.string().nullable().describe('The date exactly as printed, e.g. "Thursday, January 14, 2027". Null when not printed.'),
  time: z.string().nullable().describe('The time exactly as printed, e.g. "10:30 AM". Null when not printed.'),
  phone: z.string().nullable().describe('A phone number printed with this visit. Null when none is printed with it.'),
  unreadable,
});

const Care = z.object({
  lines,
  text: z.string().describe('What to do, copied exactly, e.g. "Drink 6 glasses of water."'),
  unreadable,
});

const Copy = z.object({
  isGoingHomePaper: z.boolean().describe('True when the photo shows hospital or clinic going-home instructions or a similar medical instructions page.'),
  patientName: z.string().nullable().describe('The patient name exactly as printed. Null when none is printed.'),
  clinicName: z.string().nullable().describe('The clinic the paper says to call with questions, exactly as printed, e.g. "Heart Clinic".'),
  clinicPhone: z.string().nullable().describe('That clinic phone number, exactly as printed.'),
  medicines: z.array(Medicine).describe('Medicines to take.'),
  stops: z.array(Stop).describe('Medicines to stop taking.'),
  warnings: z.array(Warning).describe('Warning signs, one per printed sign.'),
  followups: z.array(Followup).describe('Visits and appointments.'),
  care: z.array(Care).describe('Other things to do, such as daily habits.'),
  unusedLines: z.array(z.string()).describe('Every other printed line, exactly as printed, except section headings.'),
});

export type PaperCopy = z.infer<typeof Copy>;

const LabelCopy = z.object({
  name: z.string().nullable().describe('The medicine name printed on the label, exactly as printed. Null when it cannot be read for certain.'),
  strength: z.string().nullable().describe('The strength printed with the name, exactly as printed, e.g. "40 MG". Null when it cannot be read for certain.'),
});

const COPY_PAPER = `You copy printed medical papers into fields, for a nurse who checks every line against the photo.

Copy, never interpret. Every value is the paper's own words and numbers, exactly as printed. Do not explain, translate, correct, summarise or add anything. Do not judge whether anything is right or safe.

When a word or number cannot be read for certain, because of a stain, blur, a fold or a cut-off edge, never guess it. Leave that field null or empty and set unreadable to true for that item.

Each printed line belongs to exactly one item or to unusedLines. Leave section headings out.`;

const COPY_LABEL = `You copy the medicine name and strength from a photo of a medicine bottle label, exactly as printed. Never guess: when either cannot be read for certain, give null. Do not judge anything about the medicine.`;

/* ---------------------------------------------------------------- from Claude's copy to items */

const PART_OF_DAY = { morning: '08:00', evening: '18:00', bedtime: '21:00' } as const;

const marksOf = (found: Located[]): Mark[] => found.map(({ line, from, to }) => markOf(line, from, to));

function itemsOf(copy: PaperCopy, ocr: TextLine[]): { item: PlanItem; found: Located[] }[] {
  const placed = <T extends { lines: string[] }>(part: T) => {
    const found = locate(part.lines, ocr);
    return { found, marks: marksOf(found), source: part.lines.join(' ') };
  };
  return [
    ...copy.medicines.map((m) => {
      const { found, marks, source } = placed(m);
      const printed = m.printedTimes.flatMap(clockTimes);
      const suggested = printed.length === 0 ? m.partsOfDay.map((p) => PART_OF_DAY[p]) : [];
      const times = m.asNeeded ? [] : tidyTimes(printed.length > 0 ? printed : suggested);
      const item: MedicineItem = {
        ...base(source, marks),
        kind: 'medicine',
        name: m.name,
        strength: m.strength,
        purpose: m.purpose ? purposeOf(m.purpose) : null,
        amount: m.amount,
        unit: m.unit ?? 'dose',
        times,
        timesFrom: printed.length === 0 && suggested.length > 0 ? 'suggested' : 'paper',
        asNeeded: m.asNeeded,
        days: m.days,
        lastDay: m.lastDay ? dateOf(m.lastDay) : null,
        food: m.food,
        notes: m.notes.map(localize),
        change: m.change,
      };
      const timesUnclear = m.timesPerDay !== null && times.length > 0 && times.length !== m.timesPerDay;
      return { item: { ...item, flag: flagOf(item, m.unreadable, timesUnclear) }, found };
    }),
    ...copy.stops.map((s) => {
      const { found, marks, source } = placed(s);
      return { item: stopItem({ name: s.name, aliases: s.aliases, reason: s.reason }, source, marks, s.unreadable), found };
    }),
    ...copy.warnings.map((w) => {
      const { found, marks, source } = placed(w);
      return { item: warningItem(w.sign, w.action, source, marks, w.unreadable), found };
    }),
    ...copy.followups.map((f) => {
      const { found, marks, source } = placed(f);
      const parts = { who: f.who, place: f.place, date: f.date ? dateOf(f.date) : null, time: f.time ? (clockTimes(f.time)[0] ?? null) : null, phone: f.phone };
      return { item: followupItem(parts, source, marks, f.unreadable), found };
    }),
    ...copy.care.map((c) => {
      const { found, marks, source } = placed(c);
      return { item: careItem(c.text, source, marks, c.unreadable), found };
    }),
  ];
}

const digitsSeen = (value: string, ocr: TextLine[]) => {
  const seen = ocr.map((line) => line.words.map((w) => w.text).join(' ')).join(' ');
  return (value.match(/\d+/g) ?? []).every((n) => new RegExp(`(?<!\\d)${n}(?!\\d)`).test(seen));
};

/**
 * Claude's copy as a reading, every item checked against Tesseract's lines. Anything Tesseract saw that
 * Claude left out comes back as a line for the person to look at, so nothing on the paper goes missing.
 */
export function readingFromCopy(copy: PaperCopy, ocr: TextLine[]): PaperReading {
  const top = headerFacts(ocr);
  const placed = itemsOf(copy, ocr);
  const position = (found: Located[]) => (found.length > 0 ? Math.min(...found.map((f) => ocr.indexOf(f.line))) : ocr.length);
  const items = crossCheck(
    placed.toSorted((a, b) => position(a.found) - position(b.found)).map((p) => p.item),
    ocr,
  );

  const covered = new Set(placed.flatMap((p) => p.found.map((f) => f.line)));
  const leftovers: Leftover[] = [];
  for (const text of copy.unusedLines) {
    const [found] = locate([text], ocr);
    if (found) covered.add(found.line);
    leftovers.push({ id: newItemId(), text, box: found ? boxAround([markOf(found.line, found.from, found.to)]) : null });
  }
  for (const line of ocr) {
    const heading = headingOf(line);
    if (covered.has(line) || top.used.has(line) || (heading && heading.kind !== 'other')) continue;
    if (/[a-z]{3}/i.test(line.words.map((w) => w.text).join(''))) leftovers.push(leftoverOf(line));
  }

  const firstName = copy.patientName?.trim().split(/\s+/)[0] ?? null;
  const phone = copy.clinicPhone && PHONE.test(copy.clinicPhone) && digitsSeen(copy.clinicPhone, ocr) ? copy.clinicPhone.trim() : top.clinic.phone;
  return {
    firstName: firstName && wasSeen(firstName, ocr) ? firstName : top.firstName,
    clinic: { name: copy.clinicName?.trim() || top.clinic.name, phone },
    items,
    leftovers: leftovers.toSorted((a, b) => (a.box?.y ?? 1) - (b.box?.y ?? 1)),
    crossChecked: true,
    sample: printsSample(ocr),
  };
}

/** Claude's label reading, believed only as far as Tesseract saw the same words. */
export function labelFromCopy(copy: z.infer<typeof LabelCopy>, ocr: TextLine[]): LabelReading {
  const own = parseLabel(ocr);
  if (!copy.name || !wasSeen(copy.name, ocr)) return own;
  const strength = tidyStrength(copy.strength);
  const seen = plain(own.text);
  const strengthSeen = strength !== null && new RegExp(`(?<![\\d.])${plain(strength).replace(/ /g, ' ?')}(?![a-z])`).test(seen);
  return { text: own.text, name: copy.name.trim(), strength: strengthSeen ? strength : own.strength };
}

/* ---------------------------------------------------------------- talking to Claude */

type Settings = NonNullable<Config['anthropic']>;

const imageOf = (image: CleanImage) =>
  ({ type: 'image', source: { type: 'base64', media_type: image.mime, data: Buffer.from(image.bytes).toString('base64') } }) as const;

/** A paper may take Claude a minute. A label has to be answered within the 90 seconds the bottle check allows, retry included. */
const PAPER_MS = 120_000;
const LABEL_MS = 30_000;

/** `baseURL` is for tests, which answer in Claude's place on this machine. */
export function claudeReader(settings: Settings, connection: { baseURL?: string } = {}): Reader {
  const client = new Anthropic({ apiKey: settings.apiKey, baseURL: connection.baseURL, maxRetries: 1 });

  async function ask<T>(system: string, schema: z.ZodType<T>, image: CleanImage, request: string, timeout: number): Promise<T> {
    const response = await client.messages.parse(
      {
        model: settings.model,
        max_tokens: 16_000,
        system,
        output_config: { effort: settings.effort, format: zodOutputFormat(schema) },
        messages: [{ role: 'user', content: [imageOf(image), { type: 'text', text: request }] }],
      },
      { timeout },
    );
    if (response.stop_reason !== 'end_turn' || !response.parsed_output) throw new Error(`Claude stopped: ${response.stop_reason}`);
    return response.parsed_output as T;
  }

  return {
    name: 'claude',
    async readPaper(image, onStage) {
      onStage?.('words');
      // A failed or declined request is not a failed reading: Tesseract still has the page.
      const [ocr, copy] = await Promise.all([readPage(image), ask(COPY_PAPER, Copy, image, 'Copy this paper.', PAPER_MS).catch(() => null)]);
      onStage?.('matching');
      // A photo Tesseract cannot use cannot be checked either, so it is refused whatever Claude made of it.
      checkUsable(ocr);
      return copy?.isGoingHomePaper ? readingFromCopy(copy, ocr) : parsePaper(ocr);
    },
    async readLabel(image) {
      const [ocr, copy] = await Promise.all([readPage(image), ask(COPY_LABEL, LabelCopy, image, 'Copy the name and strength.', LABEL_MS).catch(() => null)]);
      return copy ? labelFromCopy(copy, ocr) : parseLabel(ocr);
    },
  };
}
