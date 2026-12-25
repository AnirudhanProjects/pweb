import type { Db } from './index.ts';

/** Any fixed number: whoever holds it is the only one creating tables. */
const SETUP_LOCK = 718_281_828;

const TABLES = [
  // Everything about a plan lives in `doc`. The other columns are only what SQL has to search on.
  // Links are found by the hash of their token, so the time a lookup takes says nothing about the token.
  `create table if not exists plans (
    id text primary key,
    version integer not null,
    status text not null,
    owner_hash text not null,
    snap_hash text not null unique,
    card_hash text unique,
    care_hash text unique,
    steps_until timestamptz,
    expires_at timestamptz not null,
    doc jsonb not null
  )`,
  `create index if not exists plans_expires_at on plans (expires_at)`,
  `create index if not exists plans_steps_until on plans (steps_until) where steps_until is not null`,

  // Rows of their own rather than part of `doc`, so that one UPDATE can claim a reminder.
  `create table if not exists steps (
    id text primary key,
    plan_id text not null references plans (id) on delete cascade,
    due_at timestamptz not null,
    item_ids jsonb not null,
    state text not null default 'upcoming',
    sent_at timestamptz,
    done_at timestamptz,
    unique (plan_id, due_at)
  )`,
  `create index if not exists steps_upcoming on steps (due_at) where state = 'upcoming'`,

  // Photos are kept here, not on disk, when there is no Cloudinary: Render's disk is wiped on every restart.
  `create table if not exists photos (
    id text primary key,
    plan_id text not null references plans (id) on delete cascade,
    bytes bytea not null
  )`,

  // Things at outside services that still have to be deleted. Kept until the service confirms.
  `create table if not exists removals (
    kind text not null,
    ref text not null,
    asked_at timestamptz not null default now(),
    primary key (kind, ref)
  )`,
];

/** Safe to run on every start, and by two servers starting together ("if not exists" alone is not). */
export async function createTables(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock($1)', [SETUP_LOCK]);
    for (const statement of TABLES) await tx.query(statement);
  });
}
