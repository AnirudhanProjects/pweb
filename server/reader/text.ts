/** Small tools for working with the lines Tesseract found: their words, how sure it was, and where they are. */
import { UNREAD, type TextLine, type Word } from './ocr.ts';

/** Words below this are not trusted. A digit needs more, because a wrong digit does more harm than a wrong letter. */
const SURE_LETTERS = 50;
const SURE_DIGITS = 65;

export const isUnclear = (word: Word): boolean =>
  word.text === UNREAD || word.conf < (/\d/.test(word.text) ? SURE_DIGITS : SURE_LETTERS);

export const textOf = (line: TextLine, from = 0, to = line.words.length - 1): string =>
  line.words
    .slice(from, to + 1)
    .map((w) => w.text)
    .join(' ');

export const unaccented = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '');

/** Letters and digits only, lower case, single spaces. */
export const plain = (s: string): string =>
  unaccented(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Edits to turn one string into the other. */
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row.push(Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    previous = row;
  }
  return previous[b.length]!;
}

/** The fewest edits that make `needle` appear somewhere inside `haystack`. */
export function editsToFind(needle: string, haystack: string): number {
  let previous: number[] = Array.from({ length: haystack.length + 1 }, () => 0);
  for (let i = 1; i <= needle.length; i++) {
    const row = [i];
    for (let j = 1; j <= haystack.length; j++) {
      row.push(Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (needle[i - 1] === haystack[j - 1] ? 0 : 1)));
    }
    previous = row;
  }
  return Math.min(...previous);
}

/** How alike two pieces of text are, 0 to 1, ignoring case and punctuation. */
export function likeness(a: string, b: string): number {
  const x = plain(a);
  const y = plain(b);
  const longest = Math.max(x.length, y.length);
  return longest === 0 ? 1 : 1 - editDistance(x, y) / longest;
}

/**
 * The paper says of itself that it is made up. Only the paper's own words decide this, never a model, and a
 * misread letter or two still counts, so a slightly blurred sample is still a sample.
 */
export function printsSample(lines: TextLine[]): boolean {
  const letters = lines
    .map((line) => textOf(line))
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  return editsToFind('sample', letters) <= 1 && editsToFind('notarealpatient', letters) <= 2;
}

const HEADINGS: { pattern: RegExp; kind: Heading['kind'] }[] = [
  { pattern: /^(?:YOUR )?(?:MEDICINES|MEDICATIONS)(?: TO TAKE)?$/, kind: 'medicines' },
  { pattern: /^STOP TAKING(?: THESE)?$/, kind: 'stop' },
  { pattern: /^EVERY DAY$/, kind: 'care' },
  { pattern: /^CALL 911 IF$/, kind: 'call_911' },
  { pattern: /^CALL (?:THE |YOUR )?(.+?) IF$/, kind: 'call_clinic' },
  { pattern: /^(?:NEXT VISITS?|FOLLOW ?UP(?: VISITS?)?|APPOINTMENTS?)$/, kind: 'followup' },
];

/** The canonical spellings, for headings that came out with a letter wrong. */
const SPELLED: { words: string; kind: Heading['kind'] }[] = [
  { words: 'MEDICINES TO TAKE', kind: 'medicines' },
  { words: 'STOP TAKING', kind: 'stop' },
  { words: 'EVERY DAY', kind: 'care' },
  { words: 'CALL 911 IF', kind: 'call_911' },
  { words: 'NEXT VISIT', kind: 'followup' },
];

export interface Heading {
  kind: 'medicines' | 'stop' | 'care' | 'call_911' | 'call_clinic' | 'followup' | 'other';
  /** For `call_clinic`: the place named, as printed, e.g. "Heart Clinic". */
  place: string | null;
}

/** A section heading is printed in capitals. Returns null for an ordinary line. */
export function headingOf(line: TextLine): Heading | null {
  const text = textOf(line);
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length < 4 || letters.replace(/[^A-Z]/g, '').length < letters.length * 0.85) return null;
  const words = text
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
  for (const { pattern, kind } of HEADINGS) {
    const match = pattern.exec(words);
    if (match) return { kind, place: kind === 'call_clinic' ? titleCase(match[1]!) : null };
  }
  for (const { words: spelled, kind } of SPELLED) {
    if (editDistance(words, spelled) <= Math.floor(spelled.length / 8)) return { kind, place: null };
  }
  return { kind: 'other', place: null };
}

export const titleCase = (s: string): string => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** Splits text into sentences, without breaking after "Dr." or inside "A.M.". */
export function sentences(text: string): string[] {
  return text
    .split(/(?<!\b(?:Dr|Mr|Mrs|Ms|St|vs|[A-Za-z])\.)(?<=[.!?])\s+(?=[A-Z0-9[(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/* ---------------------------------------------------------------- times */

/** "8:00 AM" to "08:00". Null when it is not a clock time. */
export function clockOf(hours: string, minutes: string | undefined, half: string): string | null {
  const h = Number(hours);
  const m = Number(minutes ?? '0');
  if (h < 1 || h > 12 || m > 59) return null;
  const pm = /^p/i.test(half);
  const h24 = (h % 12) + (pm ? 12 : 0);
  return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Every printed clock time in some text, in order of appearance. */
export function clockTimes(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*([AaPp])\.?\s?[Mm]\b\.?/g)) {
    const time = clockOf(m[1]!, m[2], m[3]!);
    if (time) found.push(time);
  }
  if (/\bnoon\b/i.test(text)) found.push('12:00');
  return found;
}

/** "14:00" as it would be printed: "2:00 PM". */
export function printedClock(time: string): { hour: number; minutes: string; half: 'AM' | 'PM' } {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return { hour: h % 12 === 0 ? 12 : h % 12, minutes: String(m).padStart(2, '0'), half: h >= 12 ? 'PM' : 'AM' };
}

/* ---------------------------------------------------------------- dates */

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const DATE =
  /\b(?:(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+(\d{1,2}),?\s+(\d{4})|(\d{1,2})\/(\d{1,2})\/(\d{4}))\b/gi;

/** Every full date in some text, "January 14, 2027" as "2027-01-14". A date without its year is not a date here. */
export function datesIn(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(DATE)) {
    const date = m[1]
      ? isoDate(Number(m[3]), MONTHS.findIndex((name) => name.startsWith(m[1]!.toLowerCase().slice(0, 3))) + 1, Number(m[2]))
      : isoDate(Number(m[6]), Number(m[4]), Number(m[5]));
    if (date) found.push(date);
  }
  return found;
}

export const dateOf = (text: string): string | null => datesIn(text)[0] ?? null;

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

export const PHONE = /(?:\+?1[ .-]?)?(?:\(\d{3}\)\s?|\d{3}[ .-])?\d{3}[ .-]\d{4}\b/;
