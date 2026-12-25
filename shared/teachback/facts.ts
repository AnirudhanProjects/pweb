/**
 * What a person said, as plain facts, and what grading made of them.
 *
 * Facts say nothing about being right. They can come from our own listening code or from a model,
 * and the same code in grade.ts decides either way.
 */
import type { Verdict } from '../types.ts';

/** Moments of the day people name instead of a clock time. */
export const moments = [
  'waking',
  'breakfast',
  'morning',
  'late_morning',
  'noon',
  'lunch',
  'after_lunch',
  'afternoon',
  'late_afternoon',
  'tarde', // Spanish "la tarde" runs from noon until dark, later than an English afternoon
  'dinner',
  'after_dinner',
  'evening',
  'night',
  'bedtime',
  'midnight',
  'small_hours',
  'am',
  'pm',
  'mealtime', // a meal, without saying which
  'other', // a moment we cannot place: "when my show comes on"
] as const;
export type Moment = (typeof moments)[number];

export interface HeardTime {
  /** The hour exactly as said, 0 to 23. Null when they only named a moment. */
  hour: number | null;
  minute: number;
  moment: Moment | null;
  /** A limit or a range ("before 8", "between 8 and 2") and not a time. */
  loose: boolean;
  /** Another possibility for the one before it: the 9 in "8 or 9". */
  or: boolean;
}

export interface HeardMedicine {
  /** The words used, for example "advil" or "the water pill". */
  said: string;
  /**
   * answer: named with no verb
   * stop:   they stop, avoid or no longer take it
   * keep:   they take it or keep taking it
   * not:    they say it is not this one
   * aside:  only mentioned along the way, "with my metoprolol"
   */
  stance: 'answer' | 'stop' | 'keep' | 'not' | 'aside';
}

export const actions = [
  'call_911',
  'call_clinic',
  'go_to_hospital',
  'go_to_clinic',
  'call_family',
  'call_someone', // a call or help, without saying who
  'wait',
  'self_care', // rest, water, another pill
] as const;
export type Action = (typeof actions)[number];

export interface HeardAction {
  do: Action;
  /** "I would not call 911." */
  not: boolean;
  /** Only later or only if it gets worse. */
  later: boolean;
  /** Another possibility for the one before it. */
  or: boolean;
}

export interface HeardDate {
  /** 0 is Sunday. */
  weekday: number | null;
  day: number | null;
  /** 1 is January. */
  month: number | null;
  year: number | null;
  /** "next Thursday", "in a week": depends on what today is. */
  relative: boolean;
  or: boolean;
}

export interface HeardFacts {
  /** They do not know, do not remember, or want to hear it again. */
  lost: boolean;
  /** Something could be taken two ways. Never graded as right. */
  unsure: boolean;
  /** Times they gave, in order, after any self-correction. */
  times: HeardTime[];
  /** Times they ruled out: "not at bedtime". */
  notTimes: HeardTime[];
  /** "twice a day" is 2. */
  timesPerDay: number | null;
  /** "every 12 hours" is 12. */
  hoursApart: number | null;
  /** Tablets, capsules and so on each time. More than one when they said different amounts. */
  amounts: number[];
  /** "two a day" is 2: a total, not how often. */
  totalPerDay: number | null;
  /** "40 milligrams" is 40. */
  milligrams: number[];
  /** "for 5 days" is 5. */
  forDays: number | null;
  food: 'with' | 'without' | null;
  /** Something other than a fixed time every day. */
  routine: 'as_needed' | 'not_daily' | 'not_taking' | 'any_time' | 'until_better' | null;
  medicines: HeardMedicine[];
  /** "all of them", "none of them". */
  everyMedicine: 'all' | 'none' | null;
  actions: HeardAction[];
  dates: HeardDate[];
}

export function noFacts(): HeardFacts {
  return {
    lost: false,
    unsure: false,
    times: [],
    notTimes: [],
    timesPerDay: null,
    hoursApart: null,
    amounts: [],
    totalPerDay: null,
    milligrams: [],
    forDays: null,
    food: null,
    routine: null,
    medicines: [],
    everyMedicine: null,
    actions: [],
    dates: [],
  };
}

/** Why an answer did not fit the paper. The reply uses it to pick its words, never to scold. */
export type Clash =
  | 'time' // a time that is not on the paper
  | 'hour' // the right part of the day, another hour
  | 'count' // another number of times a day
  | 'amount'
  | 'course' // another number of days
  | 'food'
  | 'routine' // only when needed, not every day, not at all
  | 'takes_stopped' // they still take a medicine the paper says to stop
  | 'keep_medicine' // they would stop a medicine the paper says to take
  | 'ask_medicine' // they named a medicine whose line is not clear
  | 'other_medicine' // they named something that is not on the paper
  | 'all_medicines'
  | 'no_medicine'
  | 'emergency' // 911 or the hospital, for a sign the paper sends to the clinic
  | 'clinic' // the clinic, for a sign the paper sends to 911
  | 'family'
  | 'waiting'
  | 'self_care'
  | 'date'
  | 'visit_time';

export interface Graded {
  verdict: Verdict;
  /**
   * Parts of the paper's answer they gave: clock times ("14:00"), item ids, "amount", "help" (the
   * action the paper gives), "date", "time". Also part credit that is not the whole answer: "count"
   * (how often, without the hours), "purpose" ("the pain pills" for the medicine to stop),
   * "hospital" (for a 911 sign), "clinic_visit" (going instead of calling), "as_needed".
   */
  got: string[];
  /** Parts they left out, in the same words. */
  missing: string[];
  clashes: Clash[];
  /** They gave an hour that is on the paper but not whether it is morning or night. */
  halfOpen: boolean;
}
