/**
 * The second reader. Whatever another reader says a paper says, every number, clock time and medicine name
 * has to be found again in the words Tesseract saw at the same place on the photo. Where it is not, the item
 * is flagged `readers_disagree`, and a person has to look at the paper before it can be confirmed.
 *
 * It only ever adds doubt. It never changes what an item says.
 */
import type { Mark, MedicineItem, PlanItem } from '../../shared/types.ts';
import { markOf, UNREAD, type TextLine } from './ocr.ts';
import { suggestedTimes } from './paper.ts';
import { clockTimes, datesIn, editDistance, editsToFind, headingOf, likeness, plain, textOf } from './text.ts';

/* ---------------------------------------------------------------- where an item is */

const centreAt = (m: Mark, x: number) => m.y + m.h / 2 + (m.w > 0 ? (m.drop * (x - m.x)) / m.w : 0);

/** The printed lines that lie under an item's marks. */
function linesUnder(marks: Mark[], lines: TextLine[]): TextLine[] {
  return lines.filter((line) => {
    const own = markOf(line);
    return marks.some((m) => {
      const from = Math.max(m.x, own.x);
      const to = Math.min(m.x + m.w, own.x + own.w);
      if (to <= from) return false;
      const x = (from + to) / 2;
      return Math.abs(centreAt(m, x) - centreAt(own, x)) < Math.max(m.h, own.h) * 0.6;
    });
  });
}

/** The printed lines whose words make up some copied text, for an item that has no marks. */
function linesWithin(text: string, lines: TextLine[]): TextLine[] {
  const copied = plain(text);
  return lines.filter((line) => {
    const own = plain(textOf(line).replaceAll(UNREAD, ''));
    return own.length >= 3 && editsToFind(own, copied) <= Math.max(1, own.length * 0.15);
  });
}

export interface Located {
  line: TextLine;
  from: number;
  to: number;
}

/**
 * Finds each copied line on the photo: the printed line, or the run of words on it, most like it. A copied
 * line that is not found anywhere stays unplaced, which is itself a reason to doubt it.
 */
export function locate(copied: string[], lines: TextLine[]): Located[] {
  const found: Located[] = [];
  let after = 0;
  for (const text of copied) {
    const size = plain(text).split(' ').length;
    let best: { at: Located; score: number; index: number } | null = null;
    for (const [index, line] of lines.entries()) {
      const n = line.words.length;
      for (let from = 0; from < n; from++) {
        for (let to = Math.max(from, from + size - 3); to < Math.min(n, from + size + 2); to++) {
          // Ties go to a line below the last one found, since a paper reads top to bottom.
          const score = likeness(text, textOf(line, from, to)) + (index >= after ? 0.001 : 0);
          if (!best || score > best.score) best = { at: { line, from, to }, score, index };
        }
      }
    }
    if (best && best.score >= 0.6) {
      found.push(best.at);
      after = best.index + 1;
    }
  }
  return found;
}

/* ---------------------------------------------------------------- what must be found */

type Test = (words: string) => boolean;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const findsWord = (word: string): Test => {
  const pattern = new RegExp(`(?<![A-Za-z])${escape(word)}(?![A-Za-z])`, 'i');
  return (words) => pattern.test(words);
};

const WORDS: Record<number, string> = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten' };

/** The ways a paper may print an amount. */
function numberForms(n: number): string {
  if (n === 0.5) return '1/2|half|a half|0\\.5|½';
  const whole = Math.floor(n);
  if (n - whole === 0.5) return `${whole} 1/2|${whole}\\.5|${whole} and a half`;
  return [escape(String(n)), WORDS[n]].filter(Boolean).join('|');
}

const UNIT_WORDS: Record<MedicineItem['unit'], string> = {
  tablet: 'tablets?|pills?|tabs?',
  capsule: 'capsules?|caps?',
  ml: 'ml|milliliters?|millilitres?',
  puff: 'puffs?',
  drop: 'drops?',
  unit: 'units?',
  patch: 'patch(?:es)?',
  dose: '[a-z]+',
};

const digitRuns = (text: string): string[] => text.match(/\d+(?:\.\d+)?/g) ?? [];

/** Every number in some copied words must be among the numbers on the paper there. */
const findsNumbersOf = (text: string): Test[] =>
  digitRuns(text).map((n) => (words) => digitRuns(words).includes(n));

const findsName = (name: string): Test[] =>
  name
    .split(/[\s/-]+/)
    .map((w) => w.replace(/[^A-Za-z]/g, ''))
    .filter((w) => w.length >= 3 && !/^(?:dr|the|and|clinic)$/i.test(w))
    .map(findsWord);

const findsTime = (time: string, suggested: boolean): Test =>
  suggested ? (words) => suggestedTimes(words).includes(time) : (words) => clockTimes(words).includes(time);

const findsDate = (date: string): Test => (words) => datesIn(words).includes(date);

function testsFor(item: PlanItem): Test[] {
  switch (item.kind) {
    case 'medicine': {
      const tests = [...findsName(item.name)];
      if (item.strength) {
        const [, n = '', unit = ''] = /^([\d./]+)\s*(.*)$/.exec(item.strength.trim()) ?? [];
        const pattern = new RegExp(`(?<![\\d.])${escape(n)}\\s?${escape(unit)}(?![a-z])`, 'i');
        tests.push((words) => pattern.test(words));
      }
      if (item.amount !== null) {
        const pattern = new RegExp(`(?<![\\d./])(?:${numberForms(item.amount)})\\s+(?:a\\s+)?(?:${UNIT_WORDS[item.unit]})\\b`, 'i');
        tests.push((words) => pattern.test(words));
      }
      tests.push(...item.times.map((t) => findsTime(t, item.timesFrom === 'suggested')));
      if (item.days !== null) {
        const pattern = new RegExp(`\\bfor (?:${numberForms(item.days)}) (?:more )?days?\\b`, 'i');
        tests.push((words) => pattern.test(words));
      }
      if (item.lastDay) tests.push(findsDate(item.lastDay));
      for (const text of [item.purpose, ...item.notes]) if (text) tests.push(...findsNumbersOf(text.en));
      return tests;
    }
    case 'stop':
      return [...findsName(item.name), ...item.aliases.flatMap(findsName), ...findsNumbersOf(item.reason?.en ?? '')];
    case 'warning':
      return findsNumbersOf(item.sign.en);
    case 'care':
      return [...findsNumbersOf(item.text.en), ...item.times.map((t) => findsTime(t, true))];
    case 'followup': {
      const tests = [...findsName(item.who), ...findsName(item.place ?? '')];
      if (item.date) tests.push(findsDate(item.date));
      if (item.time) tests.push(findsTime(item.time, false));
      if (item.phone) tests.push(...findsNumbersOf(item.phone));
      return tests;
    }
  }
}

/** Calling 911 and calling the clinic are told apart only by the heading the sign sits under. */
function underRightHeading(item: PlanItem, region: TextLine[], lines: TextLine[]): boolean {
  if (item.kind !== 'warning') return true;
  const first = Math.min(...region.map((line) => lines.indexOf(line)));
  for (let i = first; i >= 0; i--) {
    const heading = headingOf(lines[i]!);
    if (!heading || heading.kind === 'other') continue;
    if (heading.kind === 'call_911') return item.action === 'call_911';
    if (heading.kind === 'call_clinic') return item.action === 'call_clinic';
    return false;
  }
  return false;
}

/**
 * Flags every item whose numbers, times or names the OCR words at the item's place do not show.
 * Items are placed by their marks when they have them, otherwise by their copied words. An item already
 * flagged `unreadable` keeps that flag, which blocks it just as well and says more.
 */
export function crossCheck(items: PlanItem[], lines: TextLine[]): PlanItem[] {
  return items.map((item) => {
    const region = item.marks?.length ? linesUnder(item.marks, lines) : item.sourceText ? linesWithin(item.sourceText, lines) : [];
    const words = region
      .map((line) => line.words.filter((w) => w.text !== UNREAD).map((w) => w.text).join(' '))
      .join(' ');
    const agrees = region.length > 0 && testsFor(item).every((test) => test(words)) && underRightHeading(item, region, lines);
    if (agrees || item.flag === 'unreadable' || item.flag === 'readers_disagree') return item;
    return { ...item, flag: 'readers_disagree' };
  });
}

/** A name copied by another reader is believed only when Tesseract saw it too, allowing a letter or two. */
export function wasSeen(name: string, lines: TextLine[]): boolean {
  const wanted = plain(name).replace(/ /g, '');
  if (wanted.length < 3) return false;
  const words = lines.flatMap((line) => line.words.map((w) => plain(w.text).replace(/ /g, ''))).filter(Boolean);
  const runs = words.flatMap((w, i) => [w, w + (words[i + 1] ?? '')]);
  return runs.some((w) => editDistance(w, wanted) <= Math.floor(wanted.length / 6));
}
