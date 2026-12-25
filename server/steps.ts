/** When things are due, and the loop that tells the phone. */
import { lockScreenText } from '../shared/card.ts';
import { clockIn } from '../shared/format.ts';
import type { PlanItem, Step } from '../shared/types.ts';
import type { Deps } from './app.ts';
import type { Queries } from './db/index.ts';
import { changePlan, findPlan, newId, STEP_COLUMNS, stepsOf, toStep, type PlanRecord, type StepRow } from './db/plans.ts';
import type { PushResult } from './ports.ts';
import { faceOf } from './views.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export const STEP_DAYS = 7;
const EVERY_MS = 15_000;
/**
 * Never buzz late. The server can be asleep when a step is due, and a 2:00 PM reminder that arrives
 * at 5:30 PM could make someone take a pill at the wrong time.
 */
export const TOO_LATE_MS = 20 * MINUTE;
const PUSH_LIMIT_MS = 20_000;

/* ------------------------------------------------------------------ clock times to instants */

/** What the clocks in a time zone add to UTC at an instant. */
function offsetAt(at: number, timezone: string): number {
  const { date, time } = clockIn(new Date(at).toISOString(), timezone);
  return Date.parse(`${date}T${time}:00Z`) - Math.floor(at / MINUTE) * MINUTE;
}

/**
 * The moment a wall clock in `timezone` shows `time` on `date`. When the clocks go back and it shows
 * it twice, the first. When they go forward and it never does, as long after the change as it would
 * have been: 2:30 becomes 3:30, which keeps a full day since the dose before.
 */
export function instantAt(date: string, time: string, timezone: string): Date {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const [before, after] = [offsetAt(wall - DAY, timezone), offsetAt(wall + DAY, timezone)];
  const [first, second] = [wall - before, wall - after];
  const onlySecond = offsetAt(first, timezone) !== before && offsetAt(second, timezone) === after;
  return new Date(onlySecond ? second : first);
}

const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** Where the steps made at an instant end: the same clock time a week on, which is not always 168 hours away. */
function weekFrom(at: Date, timezone: string): Date {
  const { date, time } = clockIn(at.toISOString(), timezone);
  return instantAt(addDays(date, STEP_DAYS), time, timezone);
}

/** Only what a person confirmed. Something to ask the nurse about is never scheduled. */
function timesOf(item: PlanItem): string[] {
  if (item.status !== 'confirmed') return [];
  if (item.kind === 'medicine') return item.asNeeded ? [] : item.times;
  return item.kind === 'care' ? item.times : [];
}

/**
 * Every moment something is due after `from` and up to `until`. Things due together are one step.
 *
 * `start` is when the first steps were made. "For 5 days" is counted from there, dose by dose, so
 * someone who comes home in the afternoon still gets all of them, and none after the last.
 */
export function dueBetween(items: PlanItem[], timezone: string, start: Date, from: Date, until: Date): { dueAt: string; itemIds: string[] }[] {
  const dayOf = (at: Date) => clockIn(at.toISOString(), timezone).date;
  const horizon = dayOf(until);
  const due = new Map<string, Set<string>>();
  for (const item of items) {
    const times = timesOf(item);
    const { days, lastDay } = item.kind === 'medicine' ? item : { days: null, lastDay: null };
    let left = days ? days * times.length : Infinity;
    const end = lastDay && lastDay < horizon ? lastDay : horizon;
    for (let date = dayOf(days ? start : from); date <= end && left > 0; date = addDays(date, 1)) {
      for (const time of times) {
        const at = instantAt(date, time, timezone);
        if (at <= start || left === 0) continue;
        left--;
        if (at <= from || at > until) continue;
        const key = at.toISOString();
        due.set(key, (due.get(key) ?? new Set()).add(item.id));
      }
    }
  }
  return [...due].sort(([a], [b]) => a.localeCompare(b)).map(([dueAt, ids]) => ({ dueAt, itemIds: [...ids] }));
}

/** The first week's steps for a card that is written before they are saved. */
export function firstSteps(plan: PlanRecord, at: Date): Step[] {
  const due = dueBetween(plan.items, plan.timezone, at, at, weekFrom(at, plan.timezone));
  return due.map((step) => ({ ...step, id: newId(), state: 'upcoming', sentAt: null, doneAt: null }));
}

/** Makes the steps of the coming week that do not exist yet. Part of a change to the plan. */
export async function addSteps(plan: PlanRecord, tx: Queries, now: Date): Promise<void> {
  const start = new Date((plan.stepsFrom ??= now.toISOString()));
  const made = new Date(plan.stepsUntil ?? now);
  const until = weekFrom(now, plan.timezone);
  const steps = dueBetween(plan.items, plan.timezone, start, made > now ? made : now, until).map((step) => ({ id: newId(), ...step }));
  await tx.query(
    `insert into steps (id, plan_id, due_at, item_ids)
     select s->>'id', $1, (s->>'dueAt')::timestamptz, s->'itemIds' from jsonb_array_elements($2::jsonb) as s
     on conflict (plan_id, due_at) do nothing`,
    [plan.id, JSON.stringify(steps)],
  );
  plan.stepsUntil = until.toISOString();
}

/* ------------------------------------------------------------------ telling the phone */

/**
 * Claims everything due in one statement, so two servers can never send the same step twice. A row
 * the other one is claiming is skipped, not waited for.
 *
 * A step older than $2 is claimed as well, with `sent_at` left empty: its time passed and no
 * reminder went out. Screens can then say exactly that.
 */
const CLAIM_DUE = `
  update steps set state = 'sent', sent_at = case when due_at >= $2 then $1::timestamptz end
  where id in (
    select s.id from steps s join plans p on p.id = s.plan_id
    where s.state = 'upcoming' and s.due_at <= $1 and p.expires_at > $1
    for update of s skip locked
  )
  returning ${STEP_COLUMNS}`;

const CLAIM_NEXT = `
  update steps set state = 'sent', sent_at = $2
  where id = (
    select id from steps where plan_id = $1 and state = 'upcoming' order by due_at limit 1 for update skip locked
  )
  returning ${STEP_COLUMNS}`;

/**
 * "CarryCare" and never the clinic: the phone shows this name above the reminder on a locked screen,
 * and "Heart Clinic" there would tell everyone in the room.
 */
export const cardOptions = (plan: PlanRecord) => ({ organization: 'CarryCare', expiresAt: plan.expiresAt });

export function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('No answer in time'), { name: 'TimeoutError' })), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

export interface Reminders {
  /** One pass: sends what is due and makes the steps of the days ahead. */
  tick(): Promise<void>;
  /** Sends the next upcoming step now. False when there is none left. */
  remind(planId: string): Promise<boolean>;
  /** Rewrites the card without a buzz, after something on it changed. */
  refresh(planId: string): Promise<void>;
  start(): void;
  /** Stops the loop and waits for what is on its way. */
  stop(): Promise<void>;
}

export function createReminders({ db, wallet, publicUrl, now, report }: Pick<Deps, 'db' | 'wallet' | 'publicUrl' | 'now' | 'report'>): Reminders {
  /** Card changes for one plan go one after another, so an older card can never land on top of a newer one. */
  const turns = new Map<string, Promise<void>>();
  const waitingToRefresh = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

  function inTurn(planId: string, work: () => Promise<void>): Promise<void> {
    const turn = (turns.get(planId) ?? Promise.resolve())
      .then(work)
      .catch((error: unknown) => report('updating a card', error))
      .finally(() => {
        if (turns.get(planId) === turn) turns.delete(planId);
      });
    turns.set(planId, turn);
    return turn;
  }

  /** An update replaces the whole card, so it is always rebuilt from what the plan says right now. */
  async function writeCard(planId: string, step: Step | null): Promise<void> {
    const at = now();
    const plan = await findPlan(db, planId, at);
    if (!plan?.card) return;
    const { card } = plan;
    const words = step && lockScreenText(step, plan.timezone, plan.lang);
    const face = faceOf(plan, card, await stepsOf(db, planId), publicUrl, at, words ?? card.notification);
    let result: PushResult = { ok: false, devices: null };
    try {
      result = await within(PUSH_LIMIT_MS, wallet.update(card.serial, face, cardOptions(plan)));
    } catch (error) {
      report('sending a card to the wallet', error);
    }
    if (!words) return;
    await changePlan(db, planId, now(), (latest) => {
      if (!latest.card) return false;
      if (result.ok) latest.card.notification = words;
      latest.card.lastPush = { at: at.toISOString(), text: words, ok: result.ok, devices: result.devices };
    });
  }

  function refresh(planId: string): Promise<void> {
    // One waiting rewrite is enough: it will read whatever changed in the meantime.
    if (waitingToRefresh.has(planId)) return turns.get(planId) ?? Promise.resolve();
    waitingToRefresh.add(planId);
    return inTurn(planId, () => {
      waitingToRefresh.delete(planId);
      return writeCard(planId, null);
    });
  }

  async function deliver(planId: string, claimed: Step[]): Promise<void> {
    const timely = claimed.filter((step) => step.sentAt !== null).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    for (const step of timely) await inTurn(planId, () => writeCard(planId, step));
    if (timely.length > 0) return;
    // Too late for a buzz. One quiet rewrite, however many were missed, moves the card to the right next step.
    await changePlan(db, planId, now(), () => {});
    await refresh(planId);
  }

  async function topUp(at: Date): Promise<void> {
    const short = await db.query<{ id: string; dry: boolean }>(
      `select id, not exists (select 1 from steps where plan_id = plans.id and state = 'upcoming') as dry
       from plans where steps_until < $1 and expires_at > $2`,
      [new Date(at.getTime() + (STEP_DAYS - 1) * DAY).toISOString(), at.toISOString()],
    );
    for (const { id, dry } of short) {
      await changePlan(db, id, at, (plan, tx) => addSteps(plan, tx, at));
      if (dry) await refresh(id);
    }
  }

  async function tick(): Promise<void> {
    const at = now();
    const oldest = new Date(at.getTime() - TOO_LATE_MS);
    const claimed = await db.query<StepRow>(CLAIM_DUE, [at.toISOString(), oldest.toISOString()]);
    // Each plan on its own, so one that fails or is slow holds up nobody else.
    await Promise.all(
      [...Map.groupBy(claimed, (row) => row.plan_id)].map(([planId, rows]) =>
        deliver(planId, rows.map(toStep)).catch((error: unknown) => report('sending a reminder', error)),
      ),
    );
    await topUp(at);
  }

  return {
    tick,
    refresh,

    async remind(planId) {
      const at = now();
      let claimed: Step | null = null;
      await changePlan(db, planId, at, async (_plan, tx) => {
        const [row] = await tx.query<StepRow>(CLAIM_NEXT, [planId, at.toISOString()]);
        if (!row) return false;
        claimed = toStep(row);
      });
      if (!claimed) return false;
      await inTurn(planId, () => writeCard(planId, claimed));
      return true;
    },

    start() {
      const pass = () => {
        running = tick().catch((error: unknown) => report('the reminder loop', error));
      };
      pass();
      timer = setInterval(pass, EVERY_MS);
    },

    async stop() {
      clearInterval(timer);
      await running;
      await Promise.all(turns.values());
    },
  };
}
