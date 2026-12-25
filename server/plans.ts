/**
 * Everything that can happen to a plan, from the first photo to deleting it. app.ts only carries
 * requests in and answers out.
 *
 * Two habits run through all of it. Outside services are called before or after a change to a plan,
 * never during one, because a change holds the plan's lock. And whatever they answer is checked
 * against the plan as it is by then, not as it was when they were asked.
 */
import { isDeepStrictEqual } from 'node:util';
import { buildClosing, buildIntro, grade, gradeFacts, pickQuestions, reply } from '../shared/teachback/index.ts';
import type { Graded } from '../shared/teachback/index.ts';
import type { Attempt, BottleResult, Lang, Line, PersonView, PlanItem, PlanView, ReadError, ReadingStage } from '../shared/types.ts';
import type { Deps } from './app.ts';
import { checkBottle } from './bottle.ts';
import {
  askRemoval,
  cardRef,
  changePlan,
  erasePlan,
  findPlan,
  hashToken,
  insertPlan,
  newId,
  newToken,
  stepsOf,
  type PlanRecord,
  type Removal,
  type StoredCard,
  type StoredLine,
  type StoredQuestion,
} from './db/plans.ts';
import type { Queries } from './db/index.ts';
import { addedByHand, blocked, saveEdits } from './edits.ts';
import { audioType, HttpProblem, notFound } from './limits.ts';
import { BadPicture, checkPicture } from './media/index.ts';
import { ReadFailure } from './ports.ts';
import { addSteps, cardOptions, firstSteps, within, type Reminders } from './steps.ts';
import { faceOf, personView, planView, settled } from './views.ts';

const SECOND = 1000;
const DAY = 24 * 60 * 60 * SECOND;

/** Long, because the built-in reader needs a minute or more on Render's smallest machine. */
const READ_LIMIT_MS = 5 * 60 * SECOND;
const LABEL_LIMIT_MS = 90 * SECOND;
const OUTSIDE_LIMIT_MS = 20 * SECOND;
/** Someone is waiting for the answer to what they just said. */
const INTERPRET_LIMIT_MS = 10 * SECOND;
const REMOVE_LIMIT_MS = 5 * SECOND;

/** The same words again this soon are one answer sent twice, not a second try. */
const SAME_TAP_MS = 3 * SECOND;

const STAGES: ReadingStage[] = ['photo', 'words', 'matching', 'done'];

const conflict = (code: string, message: string) => new HttpProblem(409, code, message);

export interface NewAnswer {
  questionId: string;
  heard: string;
  via: Attempt['via'];
}

/* ------------------------------------------------------------------ the conversation */

/** Every line gets an id of its own, so sound made for a line can never be played for another, or in the wrong language. */
const linesIn = (lang: Lang, lines: Line[]): StoredLine[] => lines.map((line) => ({ ...line, id: newId(), lang }));

/** On to the next question, or to the closing words when none is left. */
function moveOn(plan: PlanRecord): void {
  const talk = plan.teachback!;
  talk.current = talk.questions.find((q) => q.outcome === 'pending')?.id ?? null;
  if (talk.current) return;
  talk.closing = linesIn(plan.lang, buildClosing(talk.questions, settled(plan.items), plan.lang));
  plan.status = 'ready';
}

function startTalk(plan: PlanRecord): void {
  const items = settled(plan.items);
  plan.status = 'teaching';
  plan.teachback = {
    intro: linesIn(plan.lang, buildIntro(items, { firstName: plan.firstName }, plan.lang)),
    questions: pickQuestions(items, plan.lang).map((q) => ({
      ...q,
      prompt: linesIn(plan.lang, [q.prompt])[0]!,
      attempts: [],
      outcome: 'pending',
    })),
    current: null,
    closing: null,
  };
  moveOn(plan);
}

/** After a language change. What was already said stays as it was said. */
function retellIn(plan: PlanRecord): void {
  const talk = plan.teachback;
  if (!talk) return;
  const items = settled(plan.items);
  const asked = pickQuestions(items, plan.lang);
  talk.intro = linesIn(plan.lang, buildIntro(items, { firstName: plan.firstName }, plan.lang));
  for (const question of talk.questions) {
    const same = asked.find((q) => q.kind === question.kind && q.itemId === question.itemId);
    if (same && question.outcome === 'pending') question.prompt = linesIn(plan.lang, [same.prompt])[0]!;
  }
  if (talk.closing) talk.closing = linesIn(plan.lang, buildClosing(talk.questions, items, plan.lang));
}

/* ------------------------------------------------------------------ the rest */

const NOTHING_READ: BottleResult = {
  verdict: 'unreadable',
  labelName: null,
  labelStrength: null,
  itemId: null,
  strengthMismatch: false,
  nextDueAt: null,
};

/** Only a first name is kept, whatever the reader copied. */
const firstNameOf = (name: string | null): string | null => name?.trim().split(/\s+/)[0]?.slice(0, 40) || null;

function whyFailed(error: unknown): ReadError {
  if (error instanceof ReadFailure) return error.code;
  return error instanceof BadPicture ? 'not_a_paper' : 'reader_unavailable';
}

export type Plans = ReturnType<typeof createPlans>;

export function createPlans(deps: Deps, reminders: Reminders) {
  const { db, reader, media, voice, wallet, interpret, publicUrl, retentionDays, now, report } = deps;

  /* ---------------------------------------------------------------- shared */

  const view = async (plan: PlanRecord): Promise<PlanView> => planView(plan, await stepsOf(db, plan.id), publicUrl, now());

  const person = async (plan: PlanRecord, role: PersonView['role']): Promise<PersonView> =>
    personView(plan, await stepsOf(db, plan.id), role, publicUrl, now());

  async function find(id: string): Promise<PlanRecord> {
    const plan = await findPlan(db, id, now());
    if (!plan) throw notFound();
    return plan;
  }

  async function change(id: string, edit: (plan: PlanRecord, tx: Queries) => void | false | Promise<void | false>): Promise<PlanRecord> {
    const plan = await changePlan(db, id, now(), edit);
    if (!plan) throw notFound();
    return plan;
  }

  /** Work that goes on after the answer was sent. Kept track of so that stopping can wait for it. */
  const unfinished = new Set<Promise<void>>();
  function inBackground(where: string, work: Promise<unknown>): void {
    const done: Promise<void> = work
      .then(
        () => {},
        (error: unknown) => report(where, error),
      )
      .finally(() => unfinished.delete(done));
    unfinished.add(done);
  }

  /* ---------------------------------------------------------------- deleting elsewhere */

  function removeElsewhere({ kind, ref }: Removal): Promise<void> {
    if (kind === 'photo') return media.remove(ref);
    const [provider, serial] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
    if (provider === wallet.name) return wallet.revoke(serial);
    if (provider === 'preview') return Promise.resolve();
    return Promise.reject(new Error('This card was made with a WalletWallet key, which is needed to delete it'));
  }

  /** A service that is down only delays this: the request to delete stays in the database for the next pass. */
  async function carryOut(removal: Removal): Promise<void> {
    try {
      await within(REMOVE_LIMIT_MS, removeElsewhere(removal));
      await db.query('delete from removals where kind = $1 and ref = $2', [removal.kind, removal.ref]);
    } catch (error) {
      report(`deleting a ${removal.kind} at an outside service`, error);
    }
  }

  async function discard(removal: Removal): Promise<void> {
    await askRemoval(db, removal);
    await carryOut(removal);
  }

  /* ---------------------------------------------------------------- reading */

  /** Which attempt is reading which plan on this server right now. */
  const reading = new Map<string, string>();

  /** True while an answer from this attempt is still wanted, even after another server gave up on it at start. */
  const awaits = (plan: PlanRecord, readId: string): boolean =>
    plan.readId === readId && (plan.status === 'reading' || plan.readError === 'reader_unavailable');

  function fail(id: string, readId: string, code: ReadError): Promise<PlanRecord | null> {
    return changePlan(db, id, now(), (plan) => {
      if (plan.readId !== readId || plan.status !== 'reading') return false;
      plan.status = 'failed';
      plan.stage = null;
      plan.readError = code;
    });
  }

  async function read(id: string, readId: string, bytes: Uint8Array): Promise<void> {
    reading.set(readId, id);
    try {
      const stored = await media.storePaper(id, bytes);
      const kept = await changePlan(db, id, now(), (plan) => {
        if (!awaits(plan, readId)) return false;
        plan.photo = stored.photo;
        plan.photoRef = stored.ref;
      });
      if (kept?.photoRef !== stored.ref) return await discard({ kind: 'photo', ref: stored.ref });

      const reached = (stage: ReadingStage) => {
        if (stage === 'done') return;
        const step = changePlan(db, id, now(), (plan) => {
          if (plan.readId !== readId || plan.status !== 'reading' || STAGES.indexOf(stage) <= STAGES.indexOf(plan.stage ?? 'photo')) return false;
          plan.stage = stage;
        });
        inBackground('noting how far reading is', step);
      };
      const result = await within(READ_LIMIT_MS, reader.readPaper(stored.clean, reached));
      await changePlan(db, id, now(), (plan) => {
        if (!awaits(plan, readId)) return false;
        plan.status = 'checking';
        plan.stage = 'done';
        plan.readError = null;
        plan.firstName = firstNameOf(result.firstName);
        plan.clinic = result.clinic;
        plan.items = result.items;
        plan.leftovers = result.leftovers;
        plan.crossChecked = result.crossChecked;
        plan.sample = result.sample;
      });
    } catch (error) {
      const code = whyFailed(error);
      const failed = await fail(id, readId, code);
      // Nobody needs to hear about a plan that was deleted while it was being read.
      if (code === 'reader_unavailable' && failed) report('reading a photo', error);
    } finally {
      reading.delete(readId);
    }
  }

  /* ---------------------------------------------------------------- the card */

  /** Two taps on "make my card" wait for the same card. */
  const making = new Map<string, Promise<PlanRecord>>();

  async function createCard(plan: PlanRecord): Promise<PlanRecord> {
    const at = now();
    const card: StoredCard = {
      provider: wallet.name,
      serial: '',
      installUrl: null,
      patientToken: newToken(),
      caregiverToken: newToken(),
      installs: 0,
      notification: null,
      lastPush: null,
    };
    let made;
    try {
      made = await within(OUTSIDE_LIMIT_MS, wallet.create(faceOf(plan, card, firstSteps(plan, at), publicUrl, at), cardOptions(plan)));
    } catch (error) {
      report('making a card', error);
      throw new HttpProblem(502, 'wallet_unavailable', 'The card could not be made just now. Your plan is safe. Please try again in a minute.');
    }
    const { serial, installUrl } = made;
    const saved = await changePlan(db, plan.id, now(), async (latest, tx) => {
      if (latest.card) return false;
      latest.card = { ...card, serial, installUrl };
      await addSteps(latest, tx, at);
    });
    // Another server was faster, or the plan was deleted while the card was being made.
    if (saved?.card?.serial !== serial) await discard({ kind: 'card', ref: cardRef({ provider: wallet.name, serial }) });
    if (!saved) throw notFound();
    if (saved.lang !== plan.lang) inBackground('updating a card', reminders.refresh(plan.id));
    return saved;
  }

  /** When the wallet was last asked how many phones have a card. */
  const counted = new Map<string, number>();

  /** Someone looking at the code to scan wants to see it arrive. After that, once a minute is plenty. */
  function countInstalls({ id, card }: PlanRecord): void {
    // The preview counts its install when the patient page first opens.
    if (card?.provider !== wallet.name || card.provider === 'preview') return;
    const at = now().getTime();
    if (at - (counted.get(id) ?? 0) < (card.installs === 0 ? 4 * SECOND : 60 * SECOND)) return;
    if (counted.size > 1000) counted.clear();
    counted.set(id, at);
    const work = async () => {
      const installs = await within(OUTSIDE_LIMIT_MS, wallet.installs(card.serial));
      if (installs === card.installs) return;
      await changePlan(db, id, now(), (plan) => {
        if (!plan.card) return false;
        plan.card.installs = installs;
      });
    };
    inBackground('counting the phones with a card', work());
  }

  /* ---------------------------------------------------------------- answers */

  /** Code decides. A model may only turn words the code could not follow into plain facts, and the same code decides on those. */
  async function judge(question: StoredQuestion, heard: string, items: PlanItem[], lang: Lang): Promise<Graded> {
    const graded = grade(question, heard, items, lang);
    if (graded.verdict !== 'unclear' || !interpret) return graded;
    try {
      const facts = await within(INTERPRET_LIMIT_MS, interpret(question.kind, heard, lang));
      return facts ? gradeFacts(question, facts, items, lang) : graded;
    } catch (error) {
      report('understanding an answer', error);
      return graded;
    }
  }

  const stillChecking = (plan: PlanRecord) => {
    if (plan.status !== 'checking') throw conflict('not_checking', 'The lines on this paper are not being checked right now.');
  };

  return {
    view,
    person,

    async create(lang: Lang, timezone: string): Promise<{ plan: PlanView; ownerToken: string }> {
      const ownerToken = newToken();
      const plan: PlanRecord = {
        id: newId(),
        version: 1,
        ownerHash: hashToken(ownerToken),
        snapToken: newToken(),
        status: 'waiting',
        stage: null,
        readError: null,
        readId: null,
        reader: reader.name,
        crossChecked: false,
        sample: false,
        lang,
        timezone,
        firstName: null,
        clinic: { name: null, phone: null },
        photo: null,
        photoRef: null,
        items: [],
        leftovers: [],
        teachback: null,
        card: null,
        stepsFrom: null,
        stepsUntil: null,
        expiresAt: new Date(now().getTime() + retentionDays * DAY).toISOString(),
      };
      await insertPlan(db, plan);
      return { plan: await view(plan), ownerToken };
    },

    /** What the device that made the plan sees. Looking is also when it is worth asking whether a phone has the card yet. */
    async look(plan: PlanRecord, after: number | null): Promise<PlanView | null> {
      countInstalls(plan);
      return plan.version === after ? null : view(plan);
    },

    /** Takes a photo while the plan has none that could be read, and starts reading it. */
    async attachPhoto(id: string, bytes: Uint8Array): Promise<PlanRecord> {
      await checkPicture(bytes);
      const readId = newId();
      let replaced: Removal | null = null;
      const plan = await change(id, async (plan, tx) => {
        if (plan.status === 'reading') throw conflict('already_reading', 'A photo is being read right now.');
        if (plan.status !== 'waiting' && plan.status !== 'failed') throw conflict('already_read', 'The photo for this plan has already been read.');
        if (plan.photoRef) await askRemoval(tx, (replaced = { kind: 'photo', ref: plan.photoRef }));
        Object.assign(plan, {
          status: 'reading',
          stage: 'photo',
          readError: null,
          readId,
          reader: reader.name,
          sample: false,
          photo: null,
          photoRef: null,
        } satisfies Partial<PlanRecord>);
      });
      if (replaced) inBackground('deleting a replaced photo', carryOut(replaced));
      inBackground('reading a photo', read(id, readId, bytes));
      return plan;
    },

    photo: (plan: PlanRecord) => (plan.photoRef ? media.load(plan.photoRef) : Promise.resolve(null)),

    async setLang(before: PlanRecord, lang: Lang): Promise<PlanView> {
      if (before.lang === lang) return view(before);
      const plan = await change(before.id, (plan) => {
        plan.lang = lang;
        retellIn(plan);
      });
      if (plan.card) inBackground('updating a card', reminders.refresh(plan.id));
      return view(plan);
    },

    /* -------------------------------------------------------------- checking */

    async updateItem(id: string, itemId: string, { edits, status }: { edits?: Record<string, unknown>; status?: PlanItem['status'] }) {
      const plan = await change(id, (plan) => {
        stillChecking(plan);
        const place = plan.items.findIndex((item) => item.id === itemId);
        const item = plan.items[place];
        if (!item) throw notFound();
        const next = edits ? saveEdits(item, edits, plan.lang) : { ...item };
        if (status === 'confirmed' && blocked(next)) throw conflict('needs_edit', 'Part of this line is missing or unclear. Fill it in first.');
        if (status) next.status = status;
        if (isDeepStrictEqual(next, item)) return false;
        plan.items[place] = next;
      });
      return view(plan);
    },

    /** All of them or none, so a screen that says "7 lines checked" is never half right. */
    async confirmItems(id: string, ids: string[]): Promise<PlanView> {
      const plan = await change(id, (plan) => {
        stillChecking(plan);
        const chosen = ids.map((itemId) => plan.items.find((item) => item.id === itemId));
        if (chosen.some((item) => !item)) throw notFound();
        if (chosen.some((item) => blocked(item!))) throw conflict('needs_edit', 'Part of one of these lines is missing or unclear. Fill it in first.');
        const open = chosen.filter((item) => item!.status !== 'confirmed');
        if (open.length === 0) return false;
        for (const item of open) item!.status = 'confirmed';
      });
      return view(plan);
    },

    async addItem(id: string, from: { leftoverId: string } | { text: string }): Promise<PlanView> {
      const plan = await change(id, (plan) => {
        stillChecking(plan);
        if ('text' in from) {
          plan.items.push(addedByHand(newId(), plan.lang, { text: from.text, sourceText: '', box: null }));
          return;
        }
        const place = plan.leftovers.findIndex((leftover) => leftover.id === from.leftoverId);
        if (place < 0) throw notFound();
        const [{ text, box }] = plan.leftovers.splice(place, 1) as [PlanRecord['leftovers'][number]];
        plan.items.push(addedByHand(newId(), plan.lang, { text, sourceText: text, box }));
      });
      return view(plan);
    },

    async checkDone(id: string): Promise<PlanView> {
      const plan = await change(id, (plan) => {
        if (plan.status === 'teaching' || plan.status === 'ready') return false;
        stillChecking(plan);
        if (plan.items.some((item) => item.status === 'unconfirmed')) throw conflict('not_checked', 'Some lines still need checking.');
        if (!plan.items.some((item) => item.status === 'confirmed')) throw conflict('nothing_confirmed', 'At least one line has to match your paper.');
        startTalk(plan);
      });
      return view(plan);
    },

    /* -------------------------------------------------------------- talking */

    async answer(id: string, { questionId, heard, via }: NewAnswer): Promise<PlanView> {
      const before = await find(id);
      const question = before.teachback?.questions.find((q) => q.id === questionId);
      if (!question) throw notFound();
      const last = question.attempts.at(-1);
      const repeated = last?.heard === heard && last.via === via && now().getTime() - Date.parse(last.at) < SAME_TAP_MS;
      if (question.outcome !== 'pending' || repeated) return view(before);
      if (before.teachback?.current !== questionId) throw conflict('not_current', 'Another question comes first.');

      const graded = await judge(question, heard, settled(before.items), before.lang);
      const plan = await change(id, (plan) => {
        const talk = plan.teachback!;
        const asked = talk.questions.find((q) => q.id === questionId)!;
        // While this one was being graded, a second tap was recorded or the talk was ended.
        if (asked.outcome !== 'pending' || asked.attempts.length !== question.attempts.length) return false;
        const said = reply(asked, graded, asked.attempts.length + 1, settled(plan.items), plan.lang);
        asked.attempts.push({ heard, via, verdict: graded.verdict, reply: linesIn(plan.lang, said.lines), at: now().toISOString() });
        asked.outcome = said.outcome;
        if (said.next) moveOn(plan);
      });
      return view(plan);
    },

    async finishEarly(id: string): Promise<PlanView> {
      const plan = await change(id, (plan) => {
        if (plan.status === 'ready') return false;
        if (plan.status !== 'teaching') throw conflict('not_talking', 'There are no questions to finish yet.');
        for (const question of plan.teachback!.questions) if (question.outcome === 'pending') question.outcome = 'needs_help';
        moveOn(plan);
      });
      return view(plan);
    },

    /** Null when the browser should say the line itself. Only lines of this plan have an id, so nothing else can be spoken. */
    async speak(plan: PlanRecord, lineId: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
      const talk = plan.teachback;
      const lines = talk ? [...talk.intro, ...talk.questions.flatMap((q) => [q.prompt, ...q.attempts.flatMap((a) => a.reply)]), ...(talk.closing ?? [])] : [];
      const line = lines.find(({ id }) => id === lineId);
      if (!line) throw notFound();
      try {
        return await within(OUTSIDE_LIMIT_MS, voice.speak(line.text, line.lang));
      } catch (error) {
        report('speaking a line', error);
        return null;
      }
    },

    /** Null when the browser should listen itself. */
    async listen(plan: PlanRecord, audio: Uint8Array): Promise<string | null> {
      if (plan.status !== 'teaching') throw conflict('not_talking', 'There is no question to answer right now.');
      const mime = audioType(audio);
      if (!mime) throw new HttpProblem(415, 'not_a_recording', 'That recording could not be opened. Please try again, or type your answer.');
      const hints = settled(plan.items).flatMap((item) => (item.kind === 'medicine' ? [item.name] : item.kind === 'stop' ? [item.name, ...item.aliases] : []));
      try {
        return await within(OUTSIDE_LIMIT_MS, voice.listen(audio, mime, plan.lang, hints));
      } catch (error) {
        report('listening to an answer', error);
        return null;
      }
    },

    /* -------------------------------------------------------------- carrying */

    async makeCard(plan: PlanRecord): Promise<PlanView> {
      if (plan.card) return view(plan);
      if (plan.status !== 'ready') throw conflict('not_ready', 'The card comes after the questions.');
      let card = making.get(plan.id);
      if (!card) making.set(plan.id, (card = createCard(plan).finally(() => making.delete(plan.id))));
      return view(await card);
    },

    async remind(plan: PlanRecord): Promise<PlanView> {
      if (!plan.card) throw conflict('no_card', 'Make the card first.');
      if (!(await reminders.remind(plan.id))) throw conflict('nothing_left', 'There is no reminder left to send.');
      return view(await find(plan.id));
    },

    /** The preview card opens the patient page, so its first visit is the moment the card has arrived. */
    async openedCard(plan: PlanRecord): Promise<PlanRecord> {
      if (plan.card?.provider !== 'preview' || plan.card.installs > 0) return plan;
      return change(plan.id, ({ card }) => {
        if (!card || card.installs > 0) return false;
        card.installs = 1;
      });
    },

    async markStep(id: string, stepId: string, done: boolean): Promise<PersonView> {
      const at = now().toISOString();
      const plan = await change(id, async (_plan, tx) => {
        const [step] = await tx.query<{ state: string }>('select state from steps where id = $1 and plan_id = $2', [stepId, id]);
        if (!step) throw notFound();
        if ((step.state === 'done') === done) return false;
        await tx.query(
          done
            ? `update steps set state = 'done', done_at = $2 where id = $1`
            : // Back to waiting only if its time is still to come. Otherwise it would buzz late.
              `update steps set state = case when sent_at is null and due_at > $2 then 'upcoming' else 'sent' end, done_at = null where id = $1`,
          [stepId, at],
        );
      });
      inBackground('updating a card', reminders.refresh(id));
      return person(plan, 'patient');
    },

    async bottle(plan: PlanRecord, bytes: Uint8Array): Promise<BottleResult> {
      if (plan.status !== 'teaching' && plan.status !== 'ready') throw conflict('not_checked', 'Check the lines on your paper first.');
      try {
        const label = await within(LABEL_LIMIT_MS, media.clean(bytes).then((image) => reader.readLabel(image)));
        return checkBottle(label, settled(plan.items), await stepsOf(db, plan.id));
      } catch (error) {
        if (error instanceof BadPicture) throw error;
        if (error instanceof ReadFailure && error.code !== 'reader_unavailable') return NOTHING_READ;
        report('reading a label', error);
        throw new HttpProblem(503, 'reader_unavailable', 'The label could not be read just now. Please try again, or ask your pharmacist.');
      }
    },

    /* -------------------------------------------------------------- deleting */

    async erase(id: string): Promise<void> {
      await Promise.all((await erasePlan(db, id)).map(carryOut));
    },

    /** Deletes what has expired, and tries again wherever a service was down. */
    async tidy(): Promise<void> {
      const expired = await db.query<{ id: string }>('select id from plans where expires_at <= $1', [now().toISOString()]);
      for (const { id } of expired) await erasePlan(db, id);
      const removals = await db.query<Removal>('select kind, ref from removals order by asked_at limit 200');
      for (const removal of removals) await carryOut(removal);
    },

    /** A restart ends whatever was being read. Those plans ask for another photo instead of waiting for ever. */
    async recover(): Promise<void> {
      const stuck = await db.query<{ id: string; read_id: string }>(`select id, doc->>'readId' as read_id from plans where status = 'reading'`);
      for (const { id, read_id } of stuck) await fail(id, read_id, 'reader_unavailable');
    },

    /** Gives photos being read a chance to finish, then says honestly that the rest did not. */
    async stop(graceMs: number): Promise<void> {
      const deadline = Date.now() + graceMs;
      while (unfinished.size > 0 && Date.now() < deadline) {
        await Promise.race([...unfinished, new Promise((resolve) => setTimeout(resolve, 200))]);
      }
      for (const [readId, id] of reading) await fail(id, readId, 'reader_unavailable');
    },
  };
}
