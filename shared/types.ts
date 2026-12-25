/**
 * CarryCare shared contract. The server, the web app and the tests all import from here.
 *
 * The rule behind every type: the reader copies, the person confirms, ordinary code decides.
 * Nothing a model produced is spoken, scheduled or put on a card until a person confirmed it.
 */

export type Lang = 'en' | 'fr';

/** Text in both languages. `fr: null` means it has not been translated: show the English and say so. */
export interface Localized {
  en: string;
  fr: string | null;
}

/** A region of the cleaned photo, as fractions (0 to 1) of its width and height, origin top left. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One printed line, tight around its words. Photos are rarely square to the page, so a line can slope. */
export interface Mark extends Box {
  /** How much lower the right end is than the left, as a fraction of the photo's height. Negative when it rises. `y` is the top of the left end and `h` the height of the text. */
  drop: number;
}

export type ItemKind = 'medicine' | 'stop' | 'warning' | 'followup' | 'care';

/**
 * Why a person has to look at an item again.
 * Everything except `not_translated` blocks confirming until the person edits or removes the item.
 */
export type FlagReason =
  | 'unreadable' // part of the line could not be read
  | 'readers_disagree' // the second reader did not find these words or numbers on the paper
  | 'missing_time' // the paper gives no clear time of day
  | 'missing_amount' // the paper gives no clear amount
  | 'not_translated'; // only the English is available

/**
 * unconfirmed: nobody has checked it yet
 * confirmed:   a person says it matches the paper. Only these are taught, scheduled or put on the card as something to do.
 * ask:         the person cannot read it or is not sure. It stays visible as "ask your nurse", and is never given as an instruction.
 * removed:     the person says it is not on the paper
 */
export type ItemStatus = 'unconfirmed' | 'confirmed' | 'ask' | 'removed';

interface ItemBase {
  id: string;
  /** Exact words copied from the paper. Empty only when a person typed the item in by hand. */
  sourceText: string;
  /** Where those words are on the cleaned photo. Null when typed by hand or not locatable. */
  box: Box | null;
  /** One mark per printed line of this item, in reading order, for drawing highlighter strokes. `box` covers them all. */
  marks?: Mark[];
  status: ItemStatus;
  flag: FlagReason | null;
  /** True once a person changed what the reader produced. */
  edited: boolean;
}

export type DoseUnit = 'tablet' | 'capsule' | 'ml' | 'puff' | 'drop' | 'unit' | 'patch' | 'dose';

export interface MedicineItem extends ItemBase {
  kind: 'medicine';
  /** As printed, for example "Furosemide". */
  name: string;
  /** As printed, for example "40 mg". */
  strength: string | null;
  /** Short plain name of what it is, for example "water pill". */
  purpose: Localized | null;
  /** How many units each time. 0.5 is half. */
  amount: number | null;
  unit: DoseUnit;
  /** Clock times, "HH:MM" 24 hour, ascending, no duplicates. Empty when `asNeeded`. */
  times: string[];
  /** `paper`: the clock times are printed. `suggested`: the paper says "every morning" and we proposed 08:00. */
  timesFrom: 'paper' | 'suggested';
  asNeeded: boolean;
  /** How many days to take it, when the paper says so ("for 5 days"). Reminders stop after that many days of doses. */
  days: number | null;
  /** The last day to take it, "YYYY-MM-DD", when the paper prints a date. */
  lastDay: string | null;
  food: 'with' | 'without' | null;
  /** Extra cautions printed with this medicine, for example "Do not take it at bedtime." */
  notes: Localized[];
  change: 'new' | 'changed' | 'same' | null;
}

export interface StopItem extends ItemBase {
  kind: 'stop';
  name: string;
  /** Brand or other names printed next to it, for example ["Advil", "Motrin"]. */
  aliases: string[];
  reason: Localized | null;
}

export interface WarningItem extends ItemBase {
  kind: 'warning';
  /** Written so it can follow "Call if": "You have chest pain." */
  sign: Localized;
  action: 'call_911' | 'call_clinic';
}

export interface FollowupItem extends ItemBase {
  kind: 'followup';
  who: string;
  /** "YYYY-MM-DD" */
  date: string | null;
  /** "HH:MM" */
  time: string | null;
  place: string | null;
  phone: string | null;
}

export interface CareItem extends ItemBase {
  kind: 'care';
  text: Localized;
  /** Optional reminder times, "HH:MM". */
  times: string[];
}

export type PlanItem = MedicineItem | StopItem | WarningItem | FollowupItem | CareItem;

/** A line on the paper the reader did not use. The person is asked whether it matters. */
export interface Leftover {
  id: string;
  text: string;
  box: Box | null;
}

/** The cleaned photo. All boxes refer to this image. */
export interface Photo {
  width: number;
  height: number;
  source:
    | {
        kind: 'cloudinary';
        cloudName: string;
        publicId: string;
        version: number;
        /** Transformation that turns the original into the cleaned photo, e.g. "e_improve/e_sharpen:60/c_limit,h_2100,w_1600". */
        cleanup: string;
      }
    | { kind: 'local'; url: string };
}

export type PlanStatus =
  | 'waiting' // created, no photo yet
  | 'reading' // the photo is being read
  | 'checking' // a person is confirming items
  | 'teaching' // teach-back in progress
  | 'ready' // teach-back finished, the card can be made
  | 'failed'; // the photo could not be read; a new photo can be attached

export type ReadingStage = 'photo' | 'words' | 'matching' | 'done';
export type ReadError = 'not_a_paper' | 'too_blurry' | 'reader_unavailable';

export interface Clinic {
  name: string | null;
  phone: string | null;
}

/* ------------------------------------------------------------------ teach-back */

/** One thing the voice says. Every line is built by code from confirmed items. */
export interface Line {
  id: string;
  text: string;
  /** The item this line is about, so the screen can show the matching spot on the paper. */
  itemId: string | null;
}

export type QuestionKind = 'medicine_when' | 'medicine_amount' | 'stop_which' | 'warning_action' | 'followup_when';

/**
 * right:   everything the question asks for, and nothing that contradicts the paper
 * partly:  part of it, nothing contradictory
 * wrong:   something contradicts the paper
 * unclear: could not tell. Never counted as right.
 * help:    the person said they do not know
 */
export type Verdict = 'right' | 'partly' | 'wrong' | 'unclear' | 'help';

export type Outcome = 'pending' | 'first_try' | 'after_review' | 'needs_help';

export interface Attempt {
  heard: string;
  via: 'voice' | 'text' | 'button';
  verdict: Verdict;
  /** What the voice said back. */
  reply: Line[];
}

export interface QuestionView {
  id: string;
  kind: QuestionKind;
  itemId: string;
  prompt: Line;
  attempts: Attempt[];
  outcome: Outcome;
}

export interface TeachbackView {
  /** The spoken explanation, in order. */
  intro: Line[];
  questions: QuestionView[];
  /** Id of the question being asked, or null once finished. */
  current: string | null;
  /** Set once finished. */
  closing: Line[] | null;
}

/* ------------------------------------------------------------------ card and steps */

/** One moment in the day. Everything due at the same clock time is one step and one buzz. */
export interface Step {
  id: string;
  /** ISO instant. */
  dueAt: string;
  itemIds: string[];
  /** `sent`: its time has come. */
  state: 'upcoming' | 'sent' | 'done';
  /** Null on a `sent` step means its time passed while the server was asleep, so no reminder went out. Late ones never buzz. */
  sentAt: string | null;
  doneAt: string | null;
}

export interface CardField {
  label: string;
  value: string;
}

/**
 * What the wallet card shows right now, in the patient's language. For anyone but a made-up sample patient
 * it holds a day, a time and a link, and nothing about health.
 */
export interface CardFace {
  /** Top right, visible even when the card is stacked. */
  header: CardField;
  primary: CardField;
  secondary: CardField[];
  back: CardField[];
  /** What the code on the card opens: the caregiver page. */
  barcode: string;
  /** Lock-screen text. Must never name a medicine or a condition. */
  notification: string | null;
}

export interface CardState {
  provider: 'walletwallet' | 'preview';
  /** What the "add to phone" code opens. */
  installUrl: string;
  /** The patient's own page: mark steps done, check a bottle. */
  patientUrl: string;
  /** The caregiver's read-only page. */
  caregiverUrl: string;
  installs: number;
  face: CardFace;
  lastPush: { at: string; text: string; ok: boolean; devices: number | null } | null;
}

/* ------------------------------------------------------------------ bottle check */

export interface BottleResult {
  /** `ask`: on the paper, but that line was not clear. `not_on_paper` never means "safe". */
  verdict: 'take' | 'stop' | 'ask' | 'not_on_paper' | 'unreadable';
  /** The medicine name read from the label. */
  labelName: string | null;
  labelStrength: string | null;
  itemId: string | null;
  /** The label and the paper give different strengths. */
  strengthMismatch: boolean;
  /** ISO instant of the next step that includes this medicine. */
  nextDueAt: string | null;
}

/* ------------------------------------------------------------------ API views */

/** What the device that made the plan sees. */
export interface PlanView {
  id: string;
  status: PlanStatus;
  stage: ReadingStage | null;
  readError: ReadError | null;
  lang: Lang;
  timezone: string;
  firstName: string | null;
  clinic: Clinic;
  photo: Photo | null;
  reader: 'claude' | 'offline';
  /** True when a second, independent reader checked the words and numbers. */
  crossChecked: boolean;
  /**
   * True when the paper itself prints that it is a sample and not a real patient. Only then may the wallet
   * card name medicines: the wallet services do not allow a real person's health details on an ordinary card.
   */
  sample: boolean;
  items: PlanItem[];
  leftovers: Leftover[];
  teachback: TeachbackView | null;
  card: CardState | null;
  steps: Step[];
  /** Link a phone opens to take the photo for this plan. Null once a photo is attached. */
  snapUrl: string | null;
  expiresAt: string;
  /** Goes up by one on every change. */
  version: number;
}

/** What the patient's phone and a caregiver see. Items that are `confirmed` or `ask`, nothing else. Never the photo. */
export interface PersonView {
  role: 'patient' | 'caregiver';
  lang: Lang;
  timezone: string;
  firstName: string | null;
  clinic: Clinic;
  items: PlanItem[];
  steps: Step[];
  understanding: { questionId: string; kind: QuestionKind; itemId: string; outcome: Outcome }[];
  face: CardFace | null;
  lastPush: CardState['lastPush'];
  version: number;
}

export interface CreatedPlan {
  plan: PlanView;
  /** Shown once. The device keeps it and sends it as `Authorization: Bearer`. */
  ownerToken: string;
}

export interface AppStatus {
  reader: 'claude' | 'offline';
  media: 'cloudinary' | 'local';
  voice: 'elevenlabs' | 'browser';
  wallet: 'walletwallet' | 'preview';
  database: 'postgres' | 'embedded';
  samples: { id: string; title: Localized }[];
  /** Results of `npm run eval`, or null when it has not been run. */
  evaluation: EvalSummary | null;
}

export interface EvalSummary {
  ranAt: string;
  /** Spoken answers graded against a set written without seeing the grader. */
  answers: {
    total: number;
    correct: number;
    /** Wrong answers accepted as right. The dangerous number. */
    falseAccepts: number;
    /** Right answers not accepted. */
    falseRejects: number;
    askedAgain: number;
  };
  /** Misreadings planted in a reader's output, and how many the second reader flagged. */
  misreads: { planted: number; caught: number; falseAlarms: number; cleanItems: number };
}

export interface ApiError {
  error: string;
  message: string;
}
