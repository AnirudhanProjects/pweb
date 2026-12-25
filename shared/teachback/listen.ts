/**
 * Turns what a person said into HeardFacts with ordinary code. The steps:
 *
 * 1. plain.ts makes the words alike ("eight", "8:00" and "ocho" all become 8).
 * 2. lexicon.ts reads them into events: a clock time, a moment, a medicine, a "no", a "no wait",
 *    and a mark for any word it cannot explain.
 * 3. The answer is cut at each self-correction, and each part is read on its own.
 * 4. A later part replaces what it restates from the parts before it.
 *
 * Anything the code could not follow sets `unsure`, so the answer is never graded right on a guess.
 * Facts say what was said, never whether it is right. grade.ts decides that.
 */
import type { Lang, PlanItem, QuestionKind } from '../types.ts';
import { noFacts, type HeardAction, type HeardDate, type HeardFacts, type HeardMedicine, type HeardTime } from './facts.ts';
import { overlaps } from './clock.ts';
import { lex, type DatePiece, type Event, type Who } from './lexicon.ts';
import { nameFinder, type NameFinder } from './names.ts';
import { plainWords } from './plain.ts';

export function listen(heard: string, kind: QuestionKind, items: PlanItem[], lang: Lang): HeardFacts {
  const finder = nameFinder(items.filter((item) => item.status !== 'removed'));
  const events = lex(plainWords(heard, lang, kind), kind, finder, lang);
  return partsOf(events)
    .map((part) => readPart(withMoments(part), kind, finder))
    .reduce(corrected, noFacts());
}

const doseKinds: readonly QuestionKind[] = ['medicine_when', 'medicine_amount'];

/** "8 and 9, no, 8 and 2" is two parts. The second one replaces what it restates. */
function partsOf(events: Event[]): Event[][] {
  const parts: Event[][] = [[]];
  for (const event of events) {
    if (event.is === 'fix') parts.push([]);
    else parts.at(-1)!.push(event);
  }
  return parts;
}

const isMoment = (e: Event | undefined): e is Extract<Event, { is: 'moment' }> => e?.is === 'moment';
const isClock = (e: Event | undefined): e is Extract<Event, { is: 'clock' }> => e?.is === 'clock';
/** Events that sit between a clock and its moment without separating them: "at 8, with breakfast" is food and a moment. */
const passesThrough = (e: Event | undefined) => e?.is === 'food' || e?.is === 'skip';

/**
 * Joins a clock time with the moment said right next to it: "8 in the morning", "in the morning at 8",
 * "at 8 with breakfast". Moments said side by side are one moment: "in the morning with breakfast".
 */
function withMoments(events: Event[]): Event[] {
  const out = [...events];
  /** The nearest event before `at` that is not food or filler. */
  const before = (at: number) => {
    let j = at - 1;
    while (j >= 0 && passesThrough(out[j])) j--;
    return j;
  };
  const absorb = (clockAt: number, momentAt: number) => {
    const clock = out[clockAt] as Extract<Event, { is: 'clock' }>;
    const moment = out[momentAt] as Extract<Event, { is: 'moment' }>;
    out[clockAt] = { ...clock, moment: clock.moment ?? moment.moment };
    out.splice(momentAt, 1);
  };

  // A clock takes the moments right after it: "8 in the morning".
  for (let i = 0; i < out.length; i++) {
    if (!isClock(out[i])) continue;
    for (let j = i + 1; j < out.length && (isMoment(out[j]) || passesThrough(out[j])); ) {
      if (isMoment(out[j])) absorb(i, j);
      else j++;
    }
  }
  // A clock with no moment yet takes the one right before it: "in the morning at 8".
  for (let i = 0; i < out.length; i++) {
    const clock = out[i];
    const j = before(i);
    if (isClock(clock) && clock.moment === null && isMoment(out[j])) {
      absorb(i, j);
      i--;
    }
  }
  // Moments side by side are one. So are two that overlap across a comma:
  // "por la mañana, nada más levantarme" says one moment twice, the second time more closely.
  for (let i = out.length - 1; i > 0; i--) {
    const second = out[i];
    if (!isMoment(second)) continue;
    const j = before(i);
    const between = out[j];
    const first = out[before(j)];
    if (isMoment(between)) out.splice(i, 1);
    else if (between?.is === 'break' && between.strength === 'comma' && isMoment(first) && overlaps(first.moment, second.moment)) {
      out.splice(i, 1);
      out.splice(j, 1);
    }
  }
  return out;
}

/** What one part of an answer says. */
function readPart(events: Event[], kind: QuestionKind, finder: NameFinder): HeardFacts {
  const facts = noFacts();
  const dates: { piece: DatePiece; or: boolean }[] = [];

  let not = false; // the next thing said is ruled out
  let or = false; // the next thing said is another possibility
  let loose = false; // times in this clause are limits, not times
  let past = false; // this clause says how it used to be
  // "...at 2, because at night I'd be up all night": the times in a reason are not the answer.
  // Medicines and amounts in it still count: "because I switched to Aleve".
  let explaining = false;
  let timed = false; // a time came after a "between" or "until"
  let stopping = false; // "I stop" with no medicine named in this clause
  let named = false; // this clause names a medicine
  let laterNext = false; // the next action happens only later
  let verb: 'call' | 'go' | null = null;
  let verbUsed = false;
  // Set inside addAction, which TypeScript does not follow, hence the cast.
  let lastAction = null as HeardAction | null; // the last action in this clause

  const alternative = () => {
    const was = or;
    or = false;
    return was;
  };

  const addAction = (doing: HeardAction['do']) => {
    const action: HeardAction = { do: doing, not, later: laterNext, or: alternative() && facts.actions.length > 0 };
    not = false;
    laterNext = false;
    if (!past) facts.actions.push(action);
    lastAction = action;
  };

  const endClause = (strength: 'and' | 'comma' | 'but' | 'end') => {
    if (verb && !verbUsed) addAction('call_someone');
    // A "not" or an "until" that found nothing we understand may be about anything: "I skip it if I go out".
    if (!explaining && ((not && kind !== 'warning_action') || (loose && !timed && strength !== 'and'))) facts.unsure = true;
    // "8 and 2, then I stop when the swelling goes down."
    if (stopping && !named && doseKinds.includes(kind)) facts.unsure = true;
    verb = null;
    not = false;
    lastAction = null;
    stopping = false;
    named = false;
    if (strength !== 'and') {
      loose = false;
      timed = false;
      past = false;
    }
    if (strength === 'end') {
      or = false;
      explaining = false;
    }
  };

  for (let i = 0; i < events.length; i++) {
    const event = events[i]!;
    switch (event.is) {
      case 'break':
        endClause(event.strength);
        break;
      case 'not':
        // "En la mañana no en la noche" reads both ways: not in the morning, or not at night.
        if (isTimeEvent(events[i - 1]) && isTimeEvent(events[i + 1])) facts.unsure = true;
        not = true;
        break;
      case 'or':
        or = true;
        break;
      case 'past':
        past = true;
        break;
      case 'lost':
        facts.lost = true;
        break;
      case 'unsure':
      case 'unknown':
        if (!explaining) facts.unsure = true;
        break;
      case 'reason':
        explaining = true;
        break;
      case 'other':
        not = false;
        break;
      case 'loose':
        if (!explaining) loose = true;
        break;
      case 'clock':
      case 'moment': {
        if (explaining) {
          not = false;
          break;
        }
        timed ||= loose;
        const time: HeardTime = {
          hour: event.is === 'clock' ? event.hour : null,
          minute: event.is === 'clock' ? event.minute : 0,
          moment: event.moment,
          loose,
          or: alternative() && facts.times.length > 0,
        };
        if (past) break;
        if (not) facts.notTimes.push(time);
        else facts.times.push(time);
        not = false;
        break;
      }
      case 'count':
      case 'apart':
      case 'total': {
        const value = event.is === 'apart' ? event.hours : event.n;
        const field = event.is === 'count' ? 'timesPerDay' : event.is === 'apart' ? 'hoursApart' : 'totalPerDay';
        // "Two or three times a day" gives neither number.
        if (alternative() && facts[field] !== null && facts[field] !== value) {
          facts.unsure = true;
          facts[field] = null;
        } else if (!past && !not) facts[field] = value;
        not = false;
        break;
      }
      case 'amount':
        if (alternative() && facts.amounts.length > 0 && facts.amounts.at(-1) !== event.n) {
          facts.unsure = true;
          facts.amounts.pop();
        } else if (!past && !not) facts.amounts.push(event.n);
        not = false;
        break;
      case 'mg':
        facts.milligrams.push(event.n);
        break;
      case 'days':
        if (!not) facts.forDays = event.n;
        not = false;
        break;
      case 'food':
        if (!not) facts.food = event.food;
        not = false;
        break;
      case 'routine':
        if (!past && !not) facts.routine = event.routine;
        not = false;
        break;
      case 'every':
        if (!not) facts.everyMedicine = event.which;
        not = false;
        break;
      case 'medicine': {
        named = true;
        const medicine: HeardMedicine = { said: event.said, stance: past ? 'stop' : stanceAt(events, i) };
        const previous = facts.medicines.at(-1);
        // "Advil or Tylenol" names neither for sure. "Motrin or Advil, same thing" names one.
        if (alternative() && previous && !sameMeaning(finder, previous.said, medicine.said)) {
          facts.unsure = true;
          facts.medicines.pop();
        } else facts.medicines.push(medicine);
        not = false;
        break;
      }
      case 'takes_it': {
        // "Advil, but I still take it": about the medicine just named. In a question about one medicine, it is that one.
        const last = facts.medicines.at(-1);
        if (kind !== 'stop_which') break;
        if (last) last.stance = not ? 'stop' : 'keep';
        not = false;
        break;
      }
      case 'cue':
        if (event.cue === 'stop') stopping = true;
        break;
      case 'call':
      case 'go':
        verb = event.is;
        verbUsed = false;
        break;
      case 'who': {
        const doing = actionFor(event.who, verb);
        verbUsed = true;
        if (doing) addAction(doing);
        break;
      }
      case 'action':
        addAction(event.do);
        break;
      case 'later':
        // "Call 911 if it gets worse" puts off the call before it. "If it doesn't go away, call 911" the one after.
        if (lastAction) lastAction.later = true;
        else laterNext = true;
        break;
      case 'if':
        if (lastAction) lastAction.later = true;
        break;
      case 'date':
        if (not) {
          not = false;
          break;
        }
        addDate(dates, event.date, alternative());
        break;
      case 'fix':
      case 'skip':
        break;
    }
  }
  endClause('end');
  facts.dates = dates.map(({ piece, or: isOr }): HeardDate => ({ ...piece, relative: piece.relative && piece.day === null, or: isOr }));
  return facts;
}

const isTimeEvent = (e: Event | undefined) => e?.is === 'clock' || e?.is === 'moment';

function actionFor(who: Who, verb: 'call' | 'go' | null): HeardAction['do'] | null {
  switch (who) {
    case '911':
      return 'call_911';
    case 'emergency':
      return verb === 'call' ? 'call_911' : 'go_to_hospital';
    case 'hospital':
      return 'go_to_hospital';
    case 'clinic':
      return verb === 'go' ? 'go_to_clinic' : 'call_clinic';
    case 'family':
      // "Have my daughter call 911": the daughter only helps. Calling her is an answer of its own.
      return verb === 'call' ? 'call_family' : null;
    case 'someone':
      return 'call_someone';
  }
}

/** Pieces said together are one date ("Thursday, the 14th"). Two different weekdays are two dates. */
function addDate(dates: { piece: DatePiece; or: boolean }[], piece: DatePiece, isOr: boolean) {
  const current = dates.at(-1);
  const fields = ['weekday', 'day', 'month', 'year'] as const;
  const clashes = current && fields.some((f) => piece[f] !== null && current.piece[f] !== null && piece[f] !== current.piece[f]);
  if (!current || clashes || isOr) {
    dates.push({ piece: { ...piece }, or: isOr && current !== undefined });
    return;
  }
  for (const f of fields) current.piece[f] ??= piece[f];
  current.piece.relative ||= piece.relative;
}

/**
 * What a person says about a medicine, from the nearest words around it in the same clause:
 * "stop the ibuprofen", "I still take the ibuprofen", "not the furosemide", "with my metoprolol".
 */
function stanceAt(events: Event[], at: number): HeardMedicine['stance'] {
  const endsClause = (e: Event) => e.is === 'medicine' || (e.is === 'break' && e.strength !== 'and');
  for (let j = at - 1; j >= 0; j--) {
    const e = events[j]!;
    if (endsClause(e)) break;
    if (e.is === 'cue') return fromCue(e.cue, negated(events, j));
    if (e.is === 'not') return 'not';
  }
  // "El naproxeno, todavía me lo tomo": the verb can come after the name.
  for (let j = at + 1; j < events.length; j++) {
    const e = events[j]!;
    if (endsClause(e)) break;
    if (e.is === 'cue' && e.cue !== 'with') return fromCue(e.cue, negated(events, j));
  }
  return 'answer';
}

/** "Don't take", "ya no tomo", "don't stop". */
function negated(events: Event[], cueAt: number): boolean {
  const before = events[cueAt - 1];
  const cue = events[cueAt];
  return before?.is === 'not' || (before?.is === 'cue' && before.cue === 'stop' && cue?.is === 'cue' && cue.cue === 'take');
}

function fromCue(cue: 'take' | 'stop' | 'with', isNegated: boolean): HeardMedicine['stance'] {
  if (cue === 'with') return 'aside';
  if (cue === 'take') return isNegated ? 'stop' : 'keep';
  return isNegated ? 'keep' : 'stop';
}

/** "Motrin or Advil, same thing" is one answer; "ibuprofen or furosemide" is two. */
function sameMeaning(finder: NameFinder, a: string, b: string): boolean {
  const [one, two] = [finder.in(a), finder.in(b)];
  if (!one || !two || one.is !== two.is) return false;
  if (one.is === 'elsewhere' && two.is === 'elsewhere') return one.name === two.name;
  if (one.is === 'elsewhere' || two.is === 'elsewhere') return false;
  const ids = (items: { id: string }[]) => items.map((item) => item.id).sort().join(' ');
  return ids(one.items) === ids(two.items);
}

/**
 * A self-correction replaces what it restates. When it gives fewer things than were said, it
 * replaces the last ones: in "at 8 and at 9, I mean at 2" only the 9 is taken back.
 */
function corrected(before: HeardFacts, after: HeardFacts): HeardFacts {
  const restated = <T>(old: T[], fresh: T[]) => (fresh.length === 0 ? old : fresh.length >= old.length ? fresh : [...old.slice(0, old.length - fresh.length), ...fresh]);
  return {
    lost: before.lost || after.lost,
    unsure: before.unsure || after.unsure,
    times: restated(before.times, after.times),
    notTimes: [...before.notTimes, ...after.notTimes],
    timesPerDay: after.timesPerDay ?? before.timesPerDay,
    hoursApart: after.hoursApart ?? before.hoursApart,
    amounts: restated(before.amounts, after.amounts),
    totalPerDay: after.totalPerDay ?? before.totalPerDay,
    milligrams: restated(before.milligrams, after.milligrams),
    forDays: after.forDays ?? before.forDays,
    food: after.food ?? before.food,
    routine: after.routine ?? before.routine,
    medicines: restated(before.medicines, after.medicines),
    everyMedicine: after.everyMedicine ?? before.everyMedicine,
    actions: restated(before.actions, after.actions),
    dates: restated(before.dates, after.dates),
  };
}
