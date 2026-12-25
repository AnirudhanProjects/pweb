/** What each person is allowed to see of a plan, and what the card says about it. */
import { buildFace } from '../shared/card.ts';
import type { CardFace, Line, PersonView, PlanItem, PlanView, Step, TeachbackView } from '../shared/types.ts';
import type { PlanRecord, StoredCard, StoredLine, StoredTeachback } from './db/plans.ts';

/**
 * Lines a person has dealt with: confirmed ones, and ones to ask the nurse about. The card, the voice
 * and the caregiver page get both, and each says plainly which is which. Nothing else ever reaches them.
 */
export const settled = (items: PlanItem[]): PlanItem[] => items.filter((item) => item.status === 'confirmed' || item.status === 'ask');

const patientUrl = (publicUrl: string, card: StoredCard) => `${publicUrl}/card/${card.patientToken}`;
const caregiverUrl = (publicUrl: string, card: StoredCard) => `${publicUrl}/care/${card.caregiverToken}`;

/** `notification` is the lock-screen text: the one already on the phone for a silent change, or a new one for a buzz. */
export function faceOf(plan: PlanRecord, card: StoredCard, steps: Step[], publicUrl: string, now: Date, notification = card.notification): CardFace {
  return buildFace({
    items: settled(plan.items),
    steps,
    now: now.toISOString(),
    timezone: plan.timezone,
    lang: plan.lang,
    firstName: plan.firstName,
    clinic: plan.clinic,
    caregiverUrl: caregiverUrl(publicUrl, card),
    patientUrl: patientUrl(publicUrl, card),
    notification,
    sample: plan.sample,
  });
}

const line = ({ id, text, itemId }: StoredLine): Line => ({ id, text, itemId });

const teachbackView = (t: StoredTeachback): TeachbackView => ({
  intro: t.intro.map(line),
  questions: t.questions.map((q) => ({
    id: q.id,
    kind: q.kind,
    itemId: q.itemId,
    prompt: line(q.prompt),
    attempts: q.attempts.map(({ heard, via, verdict, reply }) => ({ heard, via, verdict, reply: reply.map(line) })),
    outcome: q.outcome,
  })),
  current: t.current,
  closing: t.closing && t.closing.map(line),
});

/** For the device that made the plan. */
export function planView(plan: PlanRecord, steps: Step[], publicUrl: string, now: Date): PlanView {
  const { card } = plan;
  return {
    id: plan.id,
    status: plan.status,
    stage: plan.stage,
    readError: plan.readError,
    lang: plan.lang,
    timezone: plan.timezone,
    firstName: plan.firstName,
    clinic: plan.clinic,
    photo: plan.photo,
    reader: plan.reader,
    crossChecked: plan.crossChecked,
    sample: plan.sample,
    items: plan.items,
    leftovers: plan.leftovers,
    teachback: plan.teachback && teachbackView(plan.teachback),
    card: card && {
      provider: card.provider,
      installUrl: card.installUrl ?? patientUrl(publicUrl, card),
      patientUrl: patientUrl(publicUrl, card),
      caregiverUrl: caregiverUrl(publicUrl, card),
      installs: card.installs,
      face: faceOf(plan, card, steps, publicUrl, now),
      lastPush: card.lastPush,
    },
    steps,
    // A photo that could not be read has to be taken again, often with the same phone.
    snapUrl: plan.status === 'waiting' || plan.status === 'failed' ? `${publicUrl}/snap/${plan.snapToken}` : null,
    expiresAt: plan.expiresAt,
    version: plan.version,
  };
}

/** For the patient's phone and the caregiver. Never the photo, so nothing that points at it either. */
export function personView(plan: PlanRecord, steps: Step[], role: PersonView['role'], publicUrl: string, now: Date): PersonView {
  return {
    role,
    lang: plan.lang,
    timezone: plan.timezone,
    firstName: plan.firstName,
    clinic: plan.clinic,
    items: settled(plan.items).map(({ marks: _marks, ...item }) => ({ ...item, box: null })),
    steps,
    understanding: (plan.teachback?.questions ?? []).map(({ id, kind, itemId, outcome }) => ({ questionId: id, kind, itemId, outcome })),
    face: plan.card && faceOf(plan, plan.card, steps, publicUrl, now),
    lastPush: plan.card?.lastPush ?? null,
    version: plan.version,
  };
}
