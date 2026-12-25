/**
 * Turns the printed lines of a going-home paper into items. Ordinary code, no model: it copies what the
 * paper says into fields, and where the paper is unclear it says so instead of filling the gap.
 */
import { randomBytes } from 'node:crypto';
import type {
  CareItem,
  Clinic,
  DoseUnit,
  FlagReason,
  FollowupItem,
  Leftover,
  Localized,
  Mark,
  MedicineItem,
  PlanItem,
  StopItem,
  WarningItem,
} from '../../shared/types.ts';
import { ReadFailure, type PaperReading } from '../ports.ts';
import { localize, purpose as purposeOf } from './glossary.ts';
import { boxAround, markOf, type TextLine } from './ocr.ts';
import {
  clockTimes,
  dateOf,
  editsToFind,
  headingOf,
  isUnclear,
  PHONE,
  printsSample,
  sentences,
  textOf,
  type Heading,
} from './text.ts';

export const newItemId = (): string => randomBytes(9).toString('base64url');

/* ---------------------------------------------------------------- fields from words */

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, 'a half': 0.5, '½': 0.5 };

export function numberOf(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (t in NUMBER_WORDS) return NUMBER_WORDS[t]!;
  const mixed = /^(\d+) (\d+)\/(\d+)$/.exec(t);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = /^(\d+)\/(\d+)$/.exec(t);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  return /^\d+(?:\.\d+)?$/.test(t) ? Number(t) : null;
}

const UNITS: [RegExp, DoseUnit][] = [
  [/^(?:tablets?|pills?|tabs?)$/i, 'tablet'],
  [/^(?:capsules?|caps?)$/i, 'capsule'],
  [/^(?:ml|milliliters?|millilitres?)$/i, 'ml'],
  [/^puffs?$/i, 'puff'],
  [/^drops?$/i, 'drop'],
  [/^units?$/i, 'unit'],
  [/^patch(?:es)?$/i, 'patch'],
  [/^doses?$/i, 'dose'],
];

export const unitOf = (word: string | undefined): DoseUnit => UNITS.find(([pattern]) => word && pattern.test(word))?.[1] ?? 'dose';

const VERB = '(?:take|use|inhale|apply|put|place|chew|give|inject|spray)';
const AMOUNT = new RegExp(`\\b${VERB}\\s+(\\d+ \\d+/\\d+|\\d+/\\d+|\\d+(?:\\.\\d+)?|one|two|three|four|a half|half|½)\\s*([a-z]+)?`, 'i');
const DOSING = new RegExp(`^${VERB}\\b`, 'i');
const FOOD_ONLY = /^Take (?:it |this )?(?:with food|with a meal|with meals|without food|on an empty stomach)\.?$/i;
export const STRENGTH = /\b(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)\s?(mg\/ml|mg|mcg|g|ml|units?|%)(?![a-z])/i;
const CHANGE = /\b(NEW|CHANGED|SAME)\s*$/;

/** "every morning" is a clear part of the day, so a clock time is suggested for the person to confirm. */
const PARTS_OF_DAY: [RegExp, string][] = [
  [/\b(?:every|each|in the) morning\b|\bwith breakfast\b/i, '08:00'],
  [/\b(?:every|each|in the) evening\b|\bwith (?:dinner|supper)\b/i, '18:00'],
  [/\bat bedtime\b|\b(?:every|each|at) night\b/i, '21:00'],
];

export function suggestedTimes(text: string): string[] {
  return PARTS_OF_DAY.filter(([pattern]) => pattern.test(text)).map(([, time]) => time);
}

export const tidyTimes = (times: string[]): string[] => [...new Set(times)].toSorted();

function timesPerDay(text: string): number | null {
  if (/\bonce (?:a|per) day\b|\bonce daily\b|\bdaily\b/i.test(text)) return 1;
  if (/\btwice (?:a|per) day\b/i.test(text)) return 2;
  const m = /\b(\d+|two|three|four) times (?:a|per) day\b/i.exec(text);
  return m ? numberOf(m[1]!) : null;
}

export function foodOf(text: string): MedicineItem['food'] {
  if (/\bwithout food\b|\bon an empty stomach\b/i.test(text)) return 'without';
  if (/\b(?:do not|don't) take (?:it )?with food\b/i.test(text)) return 'without';
  return /\bwith (?:food|a meal|meals)\b/i.test(text) ? 'with' : null;
}

export function daysOf(text: string): number | null {
  const m = /\bfor (\d+|one|two|three|four|five|six|seven|eight|nine|ten) (?:more )?days?\b/i.exec(text);
  return m ? numberOf(m[1]!) : null;
}

export function lastDayOf(text: string): string | null {
  const m = /\b(?:until|through|last day:?)\s+(.+)$/i.exec(text);
  return m ? dateOf(m[1]!) : null;
}

const texts = (item: PlanItem): Localized[] => {
  if (item.kind === 'warning') return [item.sign];
  if (item.kind === 'care') return [item.text];
  if (item.kind === 'stop') return item.reason ? [item.reason] : [];
  return item.kind === 'medicine' ? [...(item.purpose ? [item.purpose] : []), ...item.notes] : [];
};

/** Why a person has to look again, the most serious reason first. */
export function flagOf(item: PlanItem, unreadable: boolean, timesUnclear = false): FlagReason | null {
  if (unreadable) return 'unreadable';
  if (item.kind === 'medicine') {
    if (item.amount === null && !item.asNeeded) return 'missing_amount';
    if (!item.asNeeded && (item.times.length === 0 || timesUnclear)) return 'missing_time';
  }
  return texts(item).some((t) => t.fr === null) ? 'not_translated' : null;
}

/* ---------------------------------------------------------------- items */

export interface Medicine {
  name: string;
  strength: string | null;
  purpose: string | null;
  change: MedicineItem['change'];
  /** The rest of what is printed about it. */
  body: string;
}

/** The line that names a medicine: "Furosemide 40 mg (water pill) CHANGED". */
export function medicineHeader(text: string): Omit<Medicine, 'body'> | null {
  if (DOSING.test(text) || /^(?:do|don't|drink|eat|avoid|stop|if|call|you|your|it)\b/i.test(text)) return null;
  const strength = STRENGTH.exec(text);
  const change = CHANGE.exec(text);
  if (!strength && !change) return null;
  const cut = Math.min(...[strength?.index, text.indexOf('('), change?.index].filter((i): i is number => i !== undefined && i >= 0));
  const name = text.slice(0, cut).replace(/[\s,.:;-]+$/, '').trim();
  if (!/[a-z]{3}/i.test(name)) return null;
  const purpose = /\(([^)]+)\)/.exec(text)?.[1]?.trim() ?? null;
  const changeWord = change?.[1]?.toLowerCase() as MedicineItem['change'] | undefined;
  return { name, strength: strength ? strength[0].replace(/\s+/g, ' ') : null, purpose, change: changeWord ?? null };
}

type Base = Pick<PlanItem, 'id' | 'sourceText' | 'box' | 'marks' | 'status' | 'flag' | 'edited'>;

export function base(sourceText: string, marks: Mark[]): Base {
  return { id: newItemId(), sourceText, box: boxAround(marks), marks, status: 'unconfirmed', flag: null, edited: false };
}

export function medicineItem(m: Medicine, sourceText: string, marks: Mark[], unreadable: boolean): MedicineItem {
  const parts = sentences(m.body);
  const dosing = parts.find((s) => DOSING.test(s) && !FOOD_ONLY.test(s)) ?? '';
  const amount = AMOUNT.exec(dosing);
  const asNeeded = /\b(?:as|if|when) needed\b/i.test(m.body);
  const printed = clockTimes(dosing);
  const suggested = printed.length === 0 ? suggestedTimes(dosing) : [];
  const times = asNeeded ? [] : tidyTimes(printed.length > 0 ? printed : suggested);
  const perDay = timesPerDay(dosing);
  const item: MedicineItem = {
    ...base(sourceText, marks),
    kind: 'medicine',
    name: m.name,
    strength: m.strength,
    purpose: m.purpose ? purposeOf(m.purpose) : null,
    amount: amount ? numberOf(amount[1]!) : null,
    unit: unitOf(amount?.[2]),
    times,
    timesFrom: printed.length === 0 && suggested.length > 0 ? 'suggested' : 'paper',
    asNeeded,
    days: daysOf(m.body),
    lastDay: lastDayOf(dosing),
    food: foodOf(m.body),
    notes: parts.filter((s) => s !== dosing && !FOOD_ONLY.test(s) && !/^For \w+ days?\.?$/i.test(s)).map(localize),
    change: m.change,
  };
  return { ...item, flag: flagOf(item, unreadable, perDay !== null && times.length > 0 && times.length !== perDay) };
}

/** "Ibuprofen (Advil, Motrin). It can make your body hold fluid." */
export function stopParts(text: string): { name: string; aliases: string[]; reason: string | null } {
  const cut = text.search(/[(.,:;]/);
  const name = (cut < 0 ? text : text.slice(0, cut)).trim();
  const inParens = /^[^(]*\(([^)]*)\)/.exec(text)?.[1] ?? '';
  const aliases = inParens
    .split(/,|\/|\bor\b|\band\b/)
    .map((a) => a.trim())
    .filter((a) => /[a-z]{2}/i.test(a));
  const end = inParens ? text.indexOf(')') + 1 : Math.max(0, cut);
  const reason = text.slice(end).replace(/^[\s.,:;-]+/, '').trim();
  return { name, aliases, reason: reason || null };
}

export function stopItem(parts: ReturnType<typeof stopParts>, sourceText: string, marks: Mark[], unreadable: boolean): StopItem {
  const item: StopItem = { ...base(sourceText, marks), kind: 'stop', name: parts.name, aliases: parts.aliases, reason: parts.reason ? localize(parts.reason) : null };
  return { ...item, flag: flagOf(item, unreadable) };
}

export function warningItem(sign: string, action: WarningItem['action'], sourceText: string, marks: Mark[], unreadable: boolean): WarningItem {
  const item: WarningItem = { ...base(sourceText, marks), kind: 'warning', sign: localize(sign), action };
  return { ...item, flag: flagOf(item, unreadable) };
}

export function careItem(text: string, sourceText: string, marks: Mark[], unreadable: boolean): CareItem {
  const item: CareItem = { ...base(sourceText, marks), kind: 'care', text: localize(text), times: [] };
  return { ...item, flag: flagOf(item, unreadable) };
}

/** "Dr. Okafor, Heart Clinic. Thursday, January 14, 2027 at 10:30 AM." */
export function followupParts(text: string): Pick<FollowupItem, 'who' | 'date' | 'time' | 'place' | 'phone'> {
  const [first = '', ...rest] = sentences(text);
  const opening = first.replace(/\.$/, '');
  const comma = opening.indexOf(',');
  const dated = dateOf(opening) !== null;
  const who = dated ? (/\b(Dr\.? [A-Z][\w'-]+)/.exec(text)?.[1] ?? opening) : comma < 0 ? opening : opening.slice(0, comma).trim();
  const place = dated || comma < 0 ? null : opening.slice(comma + 1).trim() || null;
  const later = dated ? text : rest.join(' ');
  return { who, place, date: dateOf(later), time: clockTimes(later)[0] ?? null, phone: PHONE.exec(text)?.[0] ?? null };
}

export function followupItem(parts: ReturnType<typeof followupParts>, sourceText: string, marks: Mark[], unreadable: boolean): FollowupItem {
  return { ...base(sourceText, marks), kind: 'followup', ...parts, flag: unreadable ? 'unreadable' : null };
}

/* ---------------------------------------------------------------- the page */

const lettersIn = (lines: TextLine[]) => lines.flatMap((l) => l.words).filter((w) => !isUnclear(w) && /[a-z]{2}/i.test(w.text));

/** Refuses a photo with nothing to read on it, or with too little of it clear. */
export function checkUsable(lines: TextLine[]): void {
  const words = lines.flatMap((l) => l.words).filter((w) => /[a-z0-9[]/i.test(w.text));
  const clear = lettersIn(lines);
  if (clear.reduce((n, w) => n + w.text.length, 0) < 20) {
    throw new ReadFailure('not_a_paper', 'No printed words were found on this photo.');
  }
  if (words.filter(isUnclear).length > words.length * 0.4) {
    throw new ReadFailure('too_blurry', 'Too many words on this photo could not be read.');
  }
}

const unclearIn = (lines: TextLine[]) => lines.some((l) => l.words.some(isUnclear));
const joined = (lines: TextLine[]) => lines.map((l) => textOf(l)).join(' ');
const endsSentence = (line: TextLine) => /[.!?:]["')]?$/.test(textOf(line));

/** Who the paper is for and which clinic to call, from the lines at the top. */
export function headerFacts(lines: TextLine[]): { firstName: string | null; clinic: Clinic; used: Set<TextLine> } {
  let firstName: string | null = null;
  const clinic: Clinic = { name: null, phone: null };
  const used = new Set<TextLine>();
  for (const line of lines) {
    const text = textOf(line);
    const patient = /\bPatient(?: name)?:\s*(\S+)/i.exec(text);
    if (patient && firstName === null) {
      const word = line.words.find((w) => w.text === patient[1]);
      if (word && !isUnclear(word) && /^[A-Z][A-Za-z'-]+$/.test(word.text)) firstName = word.text;
      used.add(line);
    }
    const call = new RegExp(`\\bCall (?:the |your )?([A-Z][\\w .'-]*?),? (?:at|on) (${PHONE.source})`).exec(text);
    if (call && clinic.phone === null) {
      const phoneWords = line.words.filter((w) => call[2]!.includes(w.text.replace(/[.,]$/, '')));
      clinic.name = call[1]!.trim();
      clinic.phone = phoneWords.some(isUnclear) ? null : call[2]!.trim();
      used.add(line);
    }
    const letters = text.toLowerCase().replace(/[^a-z]/g, '');
    if (editsToFind('notarealpatient', letters) <= 2) used.add(line);
  }
  return { firstName, clinic, used };
}

type Section = Heading['kind'] | 'top';

interface Group {
  section: Section;
  lines: TextLine[];
}

/** Which lines belong together as one item, section by section. */
function groupsOf(lines: TextLine[]): { groups: Group[]; leftover: TextLine[]; headings: Set<TextLine> } {
  const groups: Group[] = [];
  const leftover: TextLine[] = [];
  const headings = new Set<TextLine>();
  let section: Section = 'top';
  let current: Group | null = null;

  for (const line of lines) {
    const text = textOf(line);
    const heading: Heading | null = section === 'medicines' && STRENGTH.test(text) ? null : headingOf(line);
    if (heading && heading.kind !== 'other') {
      section = heading.kind;
      current = null;
      headings.add(line);
      continue;
    }
    if (heading || section === 'top' || section === 'other') {
      if (heading && section !== 'top') section = 'other';
      leftover.push(line);
      continue;
    }
    const startsNew = (() => {
      if (!current) return true;
      if (section === 'medicines') return medicineHeader(text) !== null;
      const previous = current.lines.at(-1)!;
      return endsSentence(previous) && /^[A-Z[]/.test(text);
    })();
    if (section === 'medicines' && !current && !medicineHeader(text)) {
      leftover.push(line);
      continue;
    }
    if (startsNew) {
      current = { section, lines: [line] };
      groups.push(current);
    } else current!.lines.push(line);
  }
  return { groups, leftover, headings };
}

function itemOf(group: Group): PlanItem | null {
  const text = joined(group.lines);
  const marks = group.lines.map((l) => markOf(l));
  const unreadable = unclearIn(group.lines);
  switch (group.section) {
    case 'medicines': {
      const header = medicineHeader(textOf(group.lines[0]!));
      if (!header) return null;
      return medicineItem({ ...header, body: joined(group.lines.slice(1)) }, text, marks, unreadable);
    }
    case 'stop':
      return stopItem(stopParts(text), text, marks, unreadable);
    case 'care':
      return careItem(text, text, marks, unreadable);
    case 'call_911':
      return warningItem(text, 'call_911', text, marks, unreadable);
    case 'call_clinic':
      return warningItem(text, 'call_clinic', text, marks, unreadable);
    case 'followup':
      return followupItem(followupParts(text), text, marks, unreadable);
    default:
      return null;
  }
}

export const leftoverOf = (line: TextLine): Leftover => ({ id: newItemId(), text: textOf(line), box: boxAround([markOf(line)]) });

/** Every line of a going-home paper, read into items. */
export function parsePaper(lines: TextLine[]): PaperReading {
  checkUsable(lines);
  const { groups, leftover, headings } = groupsOf(lines);
  const top = headerFacts(leftover);
  const items: PlanItem[] = [];
  const unused = leftover.filter((l) => !top.used.has(l));
  for (const group of groups) {
    const item = itemOf(group);
    if (item) items.push(item);
    else unused.push(...group.lines);
  }
  const order = new Map(lines.map((l, i) => [l, i]));
  return {
    firstName: top.firstName,
    clinic: top.clinic,
    items,
    leftovers: unused.filter((l) => !headings.has(l)).toSorted((a, b) => order.get(a)! - order.get(b)!).map(leftoverOf),
    crossChecked: false,
    sample: printsSample(lines),
  };
}
