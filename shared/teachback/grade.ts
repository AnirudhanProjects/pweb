/**
 * Decides whether an answer fits the paper. Ordinary code, the same rules every time.
 *
 * The facts may come from listen.ts or from a model that turned hard-to-follow words into facts;
 * either way only this file compares them with the paper, and only with items a person confirmed.
 *
 * Accepting a wrong answer as right is the worst thing that can happen here. So an answer is right
 * only when it gives everything the question asks for, contradicts nothing, and leaves no doubt.
 * Anything we cannot follow is "unclear", never "right".
 */
import type { FollowupItem, Lang, MedicineItem, PlanItem, QuestionKind, StopItem, WarningItem } from '../types.ts';
import { clockOf, isBare, minutesOf, momentFits, partOfDay, readings } from './clock.ts';
import { actions, moments, type Action, type Clash, type Graded, type HeardFacts, type HeardTime } from './facts.ts';
import { listen } from './listen.ts';
import { nameFinder, type NameFinder } from './names.ts';
import { longestAnswer } from './plain.ts';

type Asked = { kind: QuestionKind; itemId: string };

/** What an answer gave and what it got wrong, collected while checking it against the paper. */
interface Tally {
  got: string[];
  missing: string[];
  clashes: Clash[];
  /** Something could be taken two ways, or is about something other than the question. */
  doubt: boolean;
  halfOpen: boolean;
}

export function grade(question: Asked, heard: string, items: PlanItem[], lang: Lang): Graded {
  // plain.ts reads only the start of a very long answer, so we cannot know what the rest said.
  if (heard.length > longestAnswer) return unclear();
  return gradeFacts(question, listen(heard, question.kind, items, lang), items, lang);
}

export function gradeFacts(question: Asked, heardFacts: HeardFacts, items: PlanItem[], _lang: Lang): Graded {
  const facts = wellFormed(heardFacts);
  const onPaper = items.filter((item) => item.status !== 'removed');
  const finder = nameFinder(onPaper);
  const tally: Tally = { got: [], missing: [], clashes: [], doubt: false, halfOpen: false };
  const item = onPaper.find((it) => it.id === question.itemId);
  // A question about a line nobody confirmed, or that changed kind, has no answer we may compare with.
  if (!item || item.status !== 'confirmed') return unclear();

  if (question.kind === 'medicine_when' && item.kind === 'medicine') checkWhen(tally, item, facts, finder);
  else if (question.kind === 'medicine_amount' && item.kind === 'medicine') checkAmount(tally, item, facts, finder);
  else if (question.kind === 'stop_which' && item.kind === 'stop') checkStop(tally, item, facts, finder);
  else if (question.kind === 'warning_action' && item.kind === 'warning') checkWarning(tally, item, facts);
  else if (question.kind === 'followup_when' && item.kind === 'followup') checkVisit(tally, item, facts);
  else return unclear();

  return decide(tally, facts);
}

/**
 * Facts from a model are checked before they are used: a time with neither an hour nor a moment, a
 * moment or action we do not know, or a count that is not a number would otherwise be read as
 * something it is not. Whatever is malformed is left out, and the answer cannot be right.
 */
function wellFormed(facts: HeardFacts): HeardFacts {
  let malformed = false;
  const kept = <T>(list: readonly T[] | undefined, ok: (value: T) => boolean): T[] => {
    const all = Array.isArray(list) ? list : [];
    const good = all.filter(ok);
    if (good.length !== all.length) malformed = true;
    return good;
  };
  const oneOf = <T>(value: T | null | undefined, allowed: readonly T[]): T | null => {
    if (value === null || value === undefined) return null;
    if (allowed.includes(value)) return value;
    malformed = true;
    return null;
  };
  const amount = (n: number | null | undefined): number | null => {
    if (n === null || n === undefined) return null;
    if (Number.isFinite(n) && n >= 0) return n;
    malformed = true;
    return null;
  };
  const isTime = (t: HeardTime) =>
    (t.hour === null || (Number.isInteger(t.hour) && t.hour >= 0 && t.hour <= 24)) &&
    Number.isInteger(t.minute) &&
    t.minute >= 0 &&
    t.minute < 60 &&
    (t.moment === null || moments.includes(t.moment)) &&
    (t.hour !== null || t.moment !== null);
  const isDay = (n: number | null) => n === null || Number.isInteger(n);
  const checked: HeardFacts = {
    lost: facts.lost === true,
    unsure: facts.unsure === true,
    times: kept(facts.times, isTime),
    notTimes: kept(facts.notTimes, isTime),
    timesPerDay: amount(facts.timesPerDay),
    hoursApart: amount(facts.hoursApart),
    amounts: kept(facts.amounts, (n) => amount(n) !== null),
    totalPerDay: amount(facts.totalPerDay),
    milligrams: kept(facts.milligrams, (n) => amount(n) !== null),
    forDays: amount(facts.forDays),
    food: oneOf(facts.food, ['with', 'without'] as const),
    routine: oneOf(facts.routine, ['as_needed', 'not_daily', 'not_taking', 'any_time', 'until_better'] as const),
    medicines: kept(facts.medicines, (m) => typeof m.said === 'string' && ['answer', 'stop', 'keep', 'not', 'aside'].includes(m.stance)),
    everyMedicine: oneOf(facts.everyMedicine, ['all', 'none'] as const),
    actions: kept(facts.actions, (a) => actions.includes(a.do)),
    dates: kept(facts.dates, (d) => isDay(d.weekday) && isDay(d.day) && isDay(d.month) && isDay(d.year)),
  };
  if (malformed) checked.unsure = true;
  return checked;
}

function unclear(): Graded {
  return { verdict: 'unclear', got: [], missing: [], clashes: [], halfOpen: false };
}

function decide(tally: Tally, facts: HeardFacts): Graded {
  const clashes = [...new Set(tally.clashes)];
  // Naming a medicine whose line nobody could read is not wrong, and not right either: we cannot tell.
  const contradicts = clashes.some((clash) => clash !== 'ask_medicine');
  const doubt = tally.doubt || facts.unsure || clashes.includes('ask_medicine');
  const graded = (verdict: Graded['verdict']): Graded => ({ verdict, got: tally.got, missing: tally.missing, clashes, halfOpen: tally.halfOpen });
  if (contradicts) return graded('wrong');
  // "I don't know" with nothing usable is a request for help, not a wrong answer.
  if (facts.lost && tally.got.length === 0) return graded('help');
  if (doubt || tally.got.length === 0) return graded('unclear');
  // Someone who says they are unsure has not shown they know it, even when the words fit.
  if (tally.missing.length > 0 || facts.lost) return graded('partly');
  return graded('right');
}

/* ------------------------------------------------ which medicine they mean */

/**
 * A question is about one medicine. Talking about another one ("the metoprolol at 8") means we
 * cannot tell which times belong to which. Still taking a medicine the paper says to stop is wrong
 * whatever else is said.
 */
function checkNamed(tally: Tally, asked: MedicineItem, facts: HeardFacts, finder: NameFinder) {
  for (const heard of facts.medicines) {
    if (heard.stance === 'not') continue;
    const meaning = finder.in(heard.said);
    if (!meaning) continue;
    if (meaning.is !== 'on_paper') {
      // "With my pain pills" may be the ibuprofen the paper stops, or something else.
      if (heard.stance !== 'stop') tally.doubt = true;
      continue;
    }
    const stopped = meaning.items.filter((item) => item.kind === 'stop');
    if (heard.stance !== 'stop' && stopped.some((item) => item.status === 'confirmed')) tally.clashes.push('takes_stopped');
    if (heard.stance === 'aside') continue;
    const medicines = meaning.items.filter((item) => item.kind === 'medicine');
    if (heard.stance === 'stop') {
      if (medicines.some((item) => item.status === 'confirmed')) tally.clashes.push('keep_medicine');
      continue;
    }
    if (medicines.length !== 1 || medicines[0]!.id !== asked.id) tally.doubt = true;
  }
}

/* ------------------------------------------------ how and how often */

/** Everything a medicine line says besides its clock times: how many times, how much, with food, for how long. */
function checkSchedule(tally: Tally, medicine: MedicineItem, facts: HeardFacts, paper: number[]) {
  if (facts.routine && !(facts.routine === 'as_needed' && medicine.asNeeded)) tally.clashes.push(facts.routine === 'until_better' && medicine.days ? 'course' : 'routine');
  if (!medicine.asNeeded) {
    if (facts.timesPerDay !== null && facts.timesPerDay !== paper.length) tally.clashes.push('count');
    if (facts.hoursApart !== null && !evenlyApart(paper, facts.hoursApart)) tally.clashes.push('count');
    if (facts.totalPerDay !== null && medicine.amount !== null && facts.totalPerDay !== paper.length * medicine.amount) tally.clashes.push('count');
  }
  // A paper that prints a last day instead of a number of days cannot be checked against "for 5 days" here.
  if (facts.forDays !== null && facts.forDays !== medicine.days) {
    if (medicine.days === null && medicine.lastDay !== null) tally.doubt = true;
    else tally.clashes.push('course');
  }
  if (facts.food && medicine.food && facts.food !== medicine.food) tally.clashes.push('food');
  if (medicine.amount !== null && facts.amounts.some((amount) => amount !== medicine.amount)) tally.clashes.push('amount');
  // "Two 20 milligram tablets" names the strength. "40 milligrams" alone may be the whole dose, but
  // beside a count of tablets ("two of the 40s") it is the strength, and then it has to match.
  const strength = Number.parseFloat(medicine.strength ?? '');
  for (const mg of Number.isFinite(strength) ? facts.milligrams : []) {
    if (mg === strength) continue;
    if (mg === strength * (medicine.amount ?? NaN) && facts.amounts.length === 0) continue;
    tally.clashes.push('amount');
  }
  for (const time of facts.notTimes) if (paper.some((minutes) => meansTime(time, minutes, medicine.timesFrom === 'suggested'))) tally.clashes.push('time');
}

/** "Every 12 hours" fits 9 AM and 9 PM, not 8 AM and 2 PM. */
function evenlyApart(paper: number[], hours: number): boolean {
  if (paper.length === 1) return hours === 24;
  const sorted = [...paper].sort((a, b) => a - b);
  return sorted.every((minutes, i) => (sorted[(i + 1) % sorted.length]! - minutes + 1440) % 1440 === hours * 60);
}

/** Whether a heard time is the same as one on the paper. */
function meansTime(time: HeardTime, paper: number, anyInPart: boolean): boolean {
  if (time.hour === null) return time.moment !== null && momentFits(time.moment, paper) === 'yes';
  return readings(time).some((minutes) => (anyInPart ? partOfDay(minutes) === partOfDay(paper) : minutes === paper));
}

function relation(time: HeardTime, paper: number, anyInPart: boolean): 'same' | 'near' | 'other' {
  if (meansTime(time, paper, anyInPart)) return 'same';
  return time.hour === null && time.moment !== null && momentFits(time.moment, paper) === 'near' ? 'near' : 'other';
}

/** Leaves out limits ("before 8") and both sides of an "or" ("8 or 9"). */
function certainTimes(times: HeardTime[]): HeardTime[] {
  return times.filter((time, i) => !time.or && !time.loose && !times[i + 1]?.or);
}

/**
 * The times they said, plus the ones their words imply: "every 12 hours from 9 in the morning" is
 * also 9 at night, and "twice a day at 9" is 9 and 9.
 */
function impliedTimes(facts: HeardFacts): HeardTime[] {
  const times = certainTimes(facts.times);
  const clocks = times.filter((time) => time.hour !== null);
  if (clocks.length !== 1) return times;
  const [only] = clocks as [HeardTime];
  const apart = facts.hoursApart;
  if (apart !== null && apart >= 4 && 24 % apart === 0) {
    const steps = Array.from({ length: 24 / apart - 1 }, (_, i) => (i + 1) * apart);
    return [...times, ...steps.map((hours) => shifted(only, hours))];
  }
  if (facts.timesPerDay === 2 && times.length === 1 && isBare(only)) return [only, only];
  return times;
}

function shifted(time: HeardTime, hours: number): HeardTime {
  if (isBare(time)) return { ...time, hour: ((time.hour! + hours - 1) % 12) + 1 };
  const [minutes] = readings(time);
  if (minutes === undefined) return time;
  const moved = (minutes + hours * 60) % 1440;
  return { hour: Math.floor(moved / 60), minute: moved % 60, moment: null, loose: false, or: false };
}

/**
 * Pairs heard times with the paper's. Each paper time takes at most one clock time and one moment,
 * so "8 and 8" is one dose too many while "at nine, morning and night" is two doses described twice.
 */
function matchTimes(tally: Tally, heard: HeardTime[], paper: number[], anyInPart: boolean): boolean[] {
  const covered = paper.map(() => false);
  if (heard.length > 8) {
    tally.doubt = true;
    return covered;
  }
  const slots = paper.map(() => ({ clock: -1, moment: -1 }));
  let best = slots.map((s) => ({ ...s }));
  let bestCount = -1;
  const search = (i: number, count: number) => {
    if (i === heard.length) {
      if (count > bestCount) {
        bestCount = count;
        best = slots.map((s) => ({ ...s }));
      }
      return;
    }
    const slot = heard[i]!.hour === null ? 'moment' : 'clock';
    for (let p = 0; p < paper.length; p++) {
      if (slots[p]![slot] !== -1 || relation(heard[i]!, paper[p]!, anyInPart) !== 'same') continue;
      slots[p]![slot] = i;
      search(i + 1, count + 1);
      slots[p]![slot] = -1;
    }
    search(i + 1, count);
  };
  search(0, 0);

  const used = new Set(best.flatMap((s) => [s.clock, s.moment]));
  best.forEach((s, p) => (covered[p] = s.clock !== -1 || s.moment !== -1));
  heard.forEach((time, i) => {
    if (used.has(i)) {
      if (isBare(time)) tally.halfOpen = true;
      return;
    }
    if (time.hour !== null && readings(time).length === 0) {
      tally.doubt = true;
      return;
    }
    const relations = paper.map((minutes, p) => ({ p, rel: relation(time, minutes, anyInPart) }));
    // The same moment said twice may be a second dose or the same one again; we cannot tell.
    if (time.hour === null && relations.some(({ rel }) => rel === 'same')) {
      tally.doubt = true;
      return;
    }
    const near = relations.filter(({ rel }) => rel === 'near');
    // "Breakfast and lunch" for 8 and 2: lunch may be 2 o'clock in some homes, so it neither counts nor clashes.
    // Beside an answer that already gave 2 o'clock, though, it may be a third dose.
    if (near.length > 0) {
      if (near.some(({ p }) => covered[p])) tally.doubt = true;
      return;
    }
    const sameHalf = readings(time).some((minutes) => paper.some((p) => partOfDay(p) === partOfDay(minutes)));
    tally.clashes.push(time.hour !== null && sameHalf ? 'hour' : 'time');
  });
  return covered;
}

function checkWhen(tally: Tally, medicine: MedicineItem, facts: HeardFacts, finder: NameFinder) {
  checkNamed(tally, medicine, facts, finder);
  const paper = medicine.times.map(minutesOf);
  checkSchedule(tally, medicine, facts, paper);
  if (facts.times.some((time) => time.or || time.loose || time.moment === 'other')) tally.doubt = true;

  if (medicine.asNeeded) {
    if (facts.routine === 'as_needed') tally.got.push('as_needed');
    else tally.missing.push('as_needed');
    if (facts.times.length > 0 || facts.timesPerDay !== null) tally.clashes.push('routine');
    return;
  }
  if (paper.length === 0 || paper.some((minutes) => !Number.isFinite(minutes))) {
    tally.doubt = true;
    return;
  }

  const covered = matchTimes(tally, impliedTimes(facts), paper, medicine.timesFrom === 'suggested');
  paper.forEach((minutes, p) => (covered[p] ? tally.got : tally.missing).push(clockOf(minutes)));
  // "Twice a day" is part of the answer even without the hours.
  const howOften = facts.timesPerDay === paper.length || (facts.hoursApart !== null && evenlyApart(paper, facts.hoursApart));
  const total = facts.totalPerDay !== null && facts.totalPerDay === paper.length * (medicine.amount ?? NaN);
  if (!covered.some(Boolean) && (howOften || total)) tally.got.push('count');
}

function checkAmount(tally: Tally, medicine: MedicineItem, facts: HeardFacts, finder: NameFinder) {
  checkNamed(tally, medicine, facts, finder);
  const paper = medicine.times.map(minutesOf);
  checkSchedule(tally, medicine, facts, paper);
  if (medicine.amount === null) {
    tally.doubt = true;
    return;
  }
  // The times are not what was asked, but a time that is not on the paper is still wrong: "two at night".
  if (!medicine.asNeeded && paper.length > 0) matchTimes(tally, certainTimes(facts.times), paper, medicine.timesFrom === 'suggested');
  if (facts.amounts.length > 0 && facts.amounts.every((amount) => amount === medicine.amount)) tally.got.push('amount');
  else tally.missing.push('amount');
}

/* ------------------------------------------------ the medicine to stop */

function checkStop(tally: Tally, asked: StopItem, facts: HeardFacts, finder: NameFinder) {
  if (facts.everyMedicine === 'all') tally.clashes.push('all_medicines');
  if (facts.everyMedicine === 'none') tally.clashes.push('no_medicine');
  for (const heard of facts.medicines) {
    if (heard.stance === 'not' || heard.stance === 'aside') continue;
    const meaning = finder.in(heard.said);
    if (!meaning) continue;
    if (heard.stance === 'keep') {
      // Still taking it is the very thing the paper warns about. Keeping a medicine on the paper is fine;
      // one the paper does not mention ("now I take Aleve") may be just as bad, and we cannot tell.
      if (meaning.is === 'elsewhere' || meaning.is === 'described') tally.doubt = true;
      else if (meaning.items.some((item) => item.kind === 'stop' && item.status === 'confirmed')) tally.clashes.push('takes_stopped');
      continue;
    }
    if (meaning.is === 'elsewhere') tally.clashes.push('other_medicine');
    else if (meaning.is === 'described') {
      // "The pain pills" points the right way but does not name it.
      if (meaning.items.some((item) => item.id === asked.id)) tally.got.push('purpose');
      else tally.doubt = true;
    } else {
      for (const item of meaning.items) {
        if (item.status !== 'confirmed') tally.clashes.push('ask_medicine');
        else if (item.id === asked.id) tally.got.push(item.id);
        else if (item.kind === 'medicine') tally.clashes.push('keep_medicine');
        else tally.got.push(item.id);
      }
    }
  }
  if (!tally.got.includes(asked.id)) tally.missing.push(asked.id);
}

/* ------------------------------------------------ what to do about a warning sign */

function checkWarning(tally: Tally, warning: WarningItem, facts: HeardFacts) {
  const wanted: Action = warning.action;
  const said = facts.actions.filter((action) => !action.not);
  if (facts.actions.some((action) => action.not && action.do === wanted)) tally.clashes.push('waiting');
  if (said.some((action, i) => action.or && i > 0 && said.some((other) => other.do !== action.do))) tally.doubt = true;

  // Waiting until the next visit is still waiting.
  const first = said.find((action) => !action.later || action.do === 'wait');
  if (!first) {
    // Only "if it gets worse" or "tomorrow": the paper says to act now.
    if (said.length > 0) tally.doubt = true;
    tally.missing.push('help');
    return;
  }
  const emergency = wanted === 'call_911';
  switch (first.do) {
    case 'call_911':
      if (emergency) tally.got.push('help');
      else tally.clashes.push('emergency');
      break;
    case 'go_to_hospital':
      // Getting to the hospital is the right idea for a 911 sign, but an ambulance is the answer.
      if (emergency) tally.got.push('hospital');
      else tally.clashes.push('emergency');
      break;
    case 'call_clinic':
      if (emergency) tally.clashes.push('clinic');
      else tally.got.push('help');
      break;
    case 'go_to_clinic':
      if (emergency) tally.clashes.push('clinic');
      else tally.got.push('clinic_visit');
      break;
    case 'call_family':
      tally.clashes.push('family');
      break;
    case 'wait':
      tally.clashes.push('waiting');
      break;
    case 'self_care':
      tally.clashes.push('self_care');
      break;
    case 'call_someone':
      tally.doubt = true;
      break;
  }
  if (!tally.got.includes('help')) tally.missing.push('help');
}

/* ------------------------------------------------ the next visit */

function checkVisit(tally: Tally, visit: FollowupItem, facts: HeardFacts) {
  if (visit.date === null && visit.time === null) {
    tally.doubt = true;
    return;
  }
  if (visit.date !== null) {
    const [year, month, day] = visit.date.split('-').map(Number) as [number, number, number];
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    let dated = false;
    for (const date of facts.dates) {
      // "Thursday or Friday", "next week": either could be meant, or it depends on what today is.
      if (date.or || date.relative) tally.doubt = true;
      if (date.or) continue;
      const parts: [number | null, number][] = [
        [date.weekday, weekday],
        [date.day, day],
        [date.month, month],
        [date.year, year],
      ];
      for (const [said, paper] of parts) {
        if (said === null) continue;
        if (said === paper) dated = true;
        else tally.clashes.push('date');
      }
    }
    (dated ? tally.got : tally.missing).push('date');
  }
  if (visit.time !== null) {
    const paper = minutesOf(visit.time);
    let timed = false;
    for (const time of facts.times) {
      if (time.or || time.loose) {
        tally.doubt = true;
        continue;
      }
      if (time.hour === null) {
        // "Thursday morning" is the right part of the day but not the hour.
        if (time.moment === null || momentFits(time.moment, paper) === 'no') tally.clashes.push('visit_time');
        continue;
      }
      const options = readings(time);
      if (options.length === 0) tally.doubt = true;
      else if (options.includes(paper)) {
        timed = true;
        if (isBare(time)) tally.halfOpen = true;
      } else tally.clashes.push('visit_time');
    }
    (timed ? tally.got : tally.missing).push('time');
  }
}
