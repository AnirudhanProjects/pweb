/**
 * Where a heard time lands on the clock. People say "8", "8 at night", "after lunch" or "before bed";
 * the paper says "14:00". Everything here works in minutes since midnight.
 */
import type { HeardTime, Moment } from './facts.ts';

/** From and to, in minutes since midnight. `to` is not included. */
type Span = readonly [number, number];

const at = (hours: number) => Math.round(hours * 60);
const span = (from: number, to: number): Span[] => (from <= to ? [[at(from), at(to)]] : [[at(from), at(24)], [0, at(to)]]);

/**
 * `fits` is what nearly everyone means by the moment. `near` is how far it stretches for some
 * people: "dinner" can be 9 PM in one house and 6 PM in another, so it is near 9 PM but does not
 * prove it. A moment that does not even come near a time is a different time.
 */
const windows: Record<Moment, { fits: Span[]; near: Span[] }> = {
  waking: { fits: span(4.5, 10), near: span(4, 11) },
  breakfast: { fits: span(6, 10.5), near: span(5, 11) },
  // "2 in the morning" is the small hours, though nobody means them by "in the morning" alone.
  morning: { fits: span(4, 12), near: span(0, 12) },
  late_morning: { fits: span(9.5, 12), near: span(9, 12.5) },
  noon: { fits: span(11.5, 13), near: span(11, 13.5) },
  lunch: { fits: span(11.5, 13.5), near: span(11, 14.5) },
  after_lunch: { fits: span(12.5, 16), near: span(12, 16.5) },
  afternoon: { fits: span(12, 18), near: span(12, 18.5) },
  late_afternoon: { fits: span(15, 19), near: span(14.5, 19.5) },
  tarde: { fits: span(12, 20), near: span(12, 20.5) },
  dinner: { fits: span(17, 20.5), near: span(16, 21.5) },
  after_dinner: { fits: span(18.5, 23), near: span(18, 23.5) },
  evening: { fits: span(17, 22.5), near: span(16.5, 23) },
  night: { fits: span(19, 4), near: span(18, 5) },
  bedtime: { fits: span(20, 2), near: span(19, 3) },
  midnight: { fits: span(23.5, 0.5), near: span(23, 1) },
  small_hours: { fits: span(0.5, 5), near: span(0, 5.5) },
  am: { fits: span(0, 12), near: span(0, 12) },
  pm: { fits: span(12, 24), near: span(12, 24) },
  // "With a meal" could be any of three. It never proves a time, and never rules one out.
  mealtime: { fits: [], near: [...span(6, 10.5), ...span(11.5, 14.5), ...span(17, 21.5)] },
  other: { fits: [], near: span(0, 24) },
};

const within = (spans: Span[], minutes: number) => spans.some(([from, to]) => minutes >= from && minutes < to);

export function momentFits(moment: Moment, minutes: number): 'yes' | 'near' | 'no' {
  const { fits, near } = windows[moment];
  return within(fits, minutes) ? 'yes' : within(near, minutes) ? 'near' : 'no';
}

/** Whether two moments can be the same time: "in the morning, right when I get up". */
export function overlaps(a: Moment, b: Moment): boolean {
  for (let minutes = 0; minutes < 1440; minutes += 15) if (momentFits(a, minutes) === 'yes' && momentFits(b, minutes) === 'yes') return true;
  return false;
}

/** "08:00" is 480. */
export function minutesOf(clock: string): number {
  const [hours, minutes] = clock.split(':').map(Number);
  return at(hours ?? NaN) + (minutes ?? NaN);
}

export function clockOf(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** An hour from 1 to 12 with nothing to say whether it is morning or night. */
export function isBare(time: HeardTime): boolean {
  return time.hour !== null && time.hour >= 1 && time.hour <= 12 && (time.moment === null || time.moment === 'mealtime' || time.moment === 'other');
}

/**
 * The clock times a person may mean. "8" is 8 AM or 8 PM. "9 at night" is 9 PM, and "2 at night" is 2 AM.
 * Empty when the time cannot be read, such as "25 o'clock" or "8 at noon".
 */
export function readings(time: HeardTime): number[] {
  const { hour, minute, moment } = time;
  if (hour === null || !Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 24 || minute < 0 || minute > 59) return [];
  if (hour === 24) return [minute];
  if (hour === 0 || hour > 12) return [at(hour) + minute];
  const both = [at(hour % 12) + minute, at((hour % 12) + 12) + minute];
  if (isBare(time)) return both;
  return both.filter((minutes) => momentFits(moment!, minutes) !== 'no');
}

/** The broad part of the day. A paper that says only "every morning" means any time in it. */
export function partOfDay(minutes: number): 'morning' | 'afternoon' | 'evening' | 'night' {
  if (minutes >= at(4) && minutes < at(12)) return 'morning';
  if (minutes >= at(12) && minutes < at(17)) return 'afternoon';
  if (minutes >= at(17) && minutes < at(21)) return 'evening';
  return 'night';
}
