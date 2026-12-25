/** A plan as it is stored, and the only ways to find one and change one. */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type {
  Attempt,
  CardState,
  Clinic,
  Lang,
  Leftover,
  Line,
  Photo,
  PlanItem,
  PlanStatus,
  QuestionView,
  ReadError,
  ReadingStage,
  Step,
  TeachbackView,
} from '../../shared/types.ts';
import type { Reader, Wallet } from '../ports.ts';
import type { Db, Queries } from './index.ts';

/** A line and the language it was written in, so one said before a language change is still read aloud correctly. */
export interface StoredLine extends Line {
  lang: Lang;
}

export interface StoredAttempt extends Attempt {
  reply: StoredLine[];
  at: string;
}

export interface StoredQuestion extends QuestionView {
  prompt: StoredLine;
  attempts: StoredAttempt[];
}

export interface StoredTeachback extends TeachbackView {
  intro: StoredLine[];
  questions: StoredQuestion[];
  closing: StoredLine[] | null;
}

export interface StoredCard {
  provider: Wallet['name'];
  serial: string;
  /** Null for the preview card, which opens the patient page. */
  installUrl: string | null;
  patientToken: string;
  caregiverToken: string;
  installs: number;
  /** The lock-screen text now on the phone. */
  notification: string | null;
  lastPush: CardState['lastPush'];
}

export interface PlanRecord {
  id: string;
  version: number;
  ownerHash: string;
  snapToken: string;
  status: PlanStatus;
  stage: ReadingStage | null;
  readError: ReadError | null;
  /** Names the current attempt at reading, so a slow earlier attempt cannot overwrite a newer one. */
  readId: string | null;
  reader: Reader['name'];
  crossChecked: boolean;
  /** The paper prints that it is a sample, not a real patient. Only then may the card name medicines. */
  sample: boolean;
  lang: Lang;
  timezone: string;
  firstName: string | null;
  clinic: Clinic;
  photo: Photo | null;
  photoRef: string | null;
  items: PlanItem[];
  leftovers: Leftover[];
  teachback: StoredTeachback | null;
  card: StoredCard | null;
  /** When the first steps were made, which is where "for 5 days" is counted from. Null until there is a card. */
  stepsFrom: string | null;
  /** Steps exist up to this instant. */
  stepsUntil: string | null;
  expiresAt: string;
}

/* ------------------------------------------------------------------ secrets */

export const newId = (): string => randomBytes(9).toString('base64url');
export const newToken = (): string => randomBytes(32).toString('base64url');
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

const sameHash = (a: string, b: string): boolean => timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));

/* ------------------------------------------------------------------ finding */

interface PlanRow {
  id: string;
  version: number;
  doc: Omit<PlanRecord, 'id' | 'version'>;
}

const toRecord = (row: PlanRow): PlanRecord => ({ ...row.doc, id: row.id, version: row.version });

/** Expired plans count as gone from the moment they expire, even before the cleanup pass reaches them. */
async function findRow(q: Queries, column: 'id' | 'snap_hash' | 'card_hash' | 'care_hash', value: string, now: Date): Promise<PlanRecord | null> {
  const [row] = await q.query<PlanRow>(`select id, version, doc from plans where ${column} = $1 and expires_at > $2`, [value, now.toISOString()]);
  return row ? toRecord(row) : null;
}

export const findPlan = (q: Queries, id: string, now: Date) => findRow(q, 'id', id, now);

export async function findByOwner(q: Queries, id: string, token: string, now: Date): Promise<PlanRecord | null> {
  const plan = await findRow(q, 'id', id, now);
  return plan && sameHash(plan.ownerHash, hashToken(token)) ? plan : null;
}

export const findByLink = (q: Queries, kind: 'snap' | 'card' | 'care', token: string, now: Date) =>
  findRow(q, `${kind}_hash`, hashToken(token), now);

/* ------------------------------------------------------------------ changing */

const columns = (plan: PlanRecord): unknown[] => {
  const { id, version, ...doc } = plan;
  return [
    id,
    version,
    plan.status,
    plan.ownerHash,
    hashToken(plan.snapToken),
    plan.card && hashToken(plan.card.patientToken),
    plan.card && hashToken(plan.card.caregiverToken),
    plan.stepsUntil,
    plan.expiresAt,
    JSON.stringify(doc),
  ];
};

export async function insertPlan(q: Queries, plan: PlanRecord): Promise<void> {
  await q.query(
    `insert into plans (id, version, status, owner_hash, snap_hash, card_hash, care_hash, steps_until, expires_at, doc)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
    columns(plan),
  );
}

/**
 * The only way a plan changes. Its row stays locked from reading it to writing it back, so a photo
 * that finishes reading while someone taps, or two quick taps, cannot overwrite each other.
 *
 * `edit` changes the plan it is given, and returns false to leave everything as it was. It must not
 * wait for anything outside the database, because everyone else is waiting for the lock.
 * Gives back the plan as it now is, or null when it is gone.
 */
export async function changePlan(
  db: Db,
  id: string,
  now: Date,
  edit: (plan: PlanRecord, tx: Queries) => void | false | Promise<void | false>,
): Promise<PlanRecord | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx.query<PlanRow>('select id, version, doc from plans where id = $1 and expires_at > $2 for update', [id, now.toISOString()]);
    if (!row) return null;
    const plan = toRecord(row);
    if ((await edit(plan, tx)) === false) return toRecord(row);
    plan.version = row.version + 1;
    await tx.query(
      `update plans set version = $2, status = $3, owner_hash = $4, snap_hash = $5, card_hash = $6, care_hash = $7,
         steps_until = $8, expires_at = $9, doc = $10::jsonb where id = $1`,
      columns(plan),
    );
    return plan;
  });
}

/* ------------------------------------------------------------------ steps */

export interface StepRow {
  id: string;
  plan_id: string;
  due_at: Date;
  item_ids: string[];
  state: Step['state'];
  sent_at: Date | null;
  done_at: Date | null;
}

export const STEP_COLUMNS = 'id, plan_id, due_at, item_ids, state, sent_at, done_at';

export const toStep = (row: StepRow): Step => ({
  id: row.id,
  dueAt: row.due_at.toISOString(),
  itemIds: row.item_ids,
  state: row.state,
  sentAt: row.sent_at?.toISOString() ?? null,
  doneAt: row.done_at?.toISOString() ?? null,
});

export async function stepsOf(q: Queries, planId: string): Promise<Step[]> {
  return (await q.query<StepRow>(`select ${STEP_COLUMNS} from steps where plan_id = $1 order by due_at`, [planId])).map(toStep);
}

/* ------------------------------------------------------------------ deleting */

/** Something at an outside service that still has to be deleted there. */
export interface Removal {
  kind: 'photo' | 'card';
  ref: string;
}

/** Written in the same transaction that forgets the thing, so a crash in between cannot leave it behind. */
export async function askRemoval(tx: Queries, { kind, ref }: Removal): Promise<void> {
  await tx.query('insert into removals (kind, ref) values ($1, $2) on conflict do nothing', [kind, ref]);
}

export const cardRef = ({ provider, serial }: Pick<StoredCard, 'provider' | 'serial'>): string => `${provider}:${serial}`;

/** Deletes the plan and everything stored with it, and gives back what is still to be deleted elsewhere. */
export async function erasePlan(db: Db, id: string): Promise<Removal[]> {
  return db.transaction(async (tx) => {
    const [row] = await tx.query<Pick<PlanRow, 'doc'>>('delete from plans where id = $1 returning doc', [id]);
    const removals: Removal[] = [];
    if (row?.doc.photoRef) removals.push({ kind: 'photo', ref: row.doc.photoRef });
    if (row?.doc.card) removals.push({ kind: 'card', ref: cardRef(row.doc.card) });
    for (const removal of removals) await askRemoval(tx, removal);
    return removals;
  });
}
