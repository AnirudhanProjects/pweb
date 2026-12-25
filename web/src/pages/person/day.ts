/** Which step matters now, and what each day holds. It is told the time, so any hour can be tried out. */
import { clockIn } from '../../../../shared/format.ts';
import type { PersonView, PlanItem, Step } from '../../../../shared/types.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Past this, a medicine is never shown as something to take. The app tells nobody to take a late dose or to skip one. */
const LATE_MINUTES = 60;
/** A step from last night can still be marked in the small hours. After that the new day comes first. */
const CARRY_OVER_MINUTES = 6 * 60;

export interface Moment {
  step: Step;
  items: PlanItem[];
  /** Calendar date and clock time where the patient is. */
  date: string;
  time: string;
  /** Whole minutes since it was due. Negative while it is still ahead. */
  past: number;
  /** `open`: its time has come or its reminder went out, and nobody has marked it. */
  phase: 'done' | 'open' | 'ahead';
}

export interface Day {
  yesterday: string;
  today: string;
  tomorrow: string;
  /** In order of time. Steps from before yesterday are left out. */
  moments: Moment[];
}

const daysFrom = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);

export function readDay({ steps, items, timezone }: Pick<PersonView, 'steps' | 'items' | 'timezone'>, now: number): Day {
  const today = clockIn(new Date(now).toISOString(), timezone).date;
  const minute = Math.floor(now / MINUTE);

  const moments = steps
    .filter((step) => Date.parse(step.dueAt) > now - 2 * DAY)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
    .flatMap((step): Moment[] => {
      const due = items.filter((item) => item.status === 'confirmed' && step.itemIds.includes(item.id));
      if (due.length === 0) return [];
      const past = minute - Math.floor(Date.parse(step.dueAt) / MINUTE);
      const phase = step.state === 'done' ? 'done' : step.state === 'sent' || past >= 0 ? 'open' : 'ahead';
      return [{ step, items: due, ...clockIn(step.dueAt, timezone), past, phase }];
    });

  return { yesterday: daysFrom(today, -1), today, tomorrow: daysFrom(today, 1), moments };
}

/**
 * The one step to show first: the newest one waiting to be marked, otherwise the next one ahead.
 *
 * `held` is a step that was marked a moment ago. It stays in front until something newer is due, so a
 * second tap on the same spot can never mark the step after it.
 */
export function frontOf({ moments, today }: Day, held: string | null = null): Moment | null {
  const open = moments.findLast((m) => m.phase === 'open' && (m.date >= today || m.past < CARRY_OVER_MINUTES));
  const marked = moments.find((m) => m.phase === 'done' && m.step.id === held);
  if (marked && !(open && open.step.dueAt > marked.step.dueAt)) return marked;
  return open ?? moments.find((m) => m.phase === 'ahead') ?? null;
}

/** A medicine whose time is well past. Only a nurse or pharmacist can say what to do about it. */
export function isLate({ phase, past, items }: Moment): boolean {
  return phase === 'open' && past > LATE_MINUTES && items.some((item) => item.kind === 'medicine');
}
