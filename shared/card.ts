/**
 * What the wallet card says. Pure: the server sends the result to the phone and the web app draws
 * the same result on screen, so the two can never disagree.
 *
 * A card sits on the phone exactly as it was last sent, sometimes for hours. So it names the day and
 * the time, and never says "now", "today" or "tomorrow", which would become wrong by themselves.
 */
import { clockIn, formatCourse, formatDate, formatDose, formatTime, isKind, joinList, localize, medicineFullName } from './format.ts';
import type { CardFace, CardField, Clinic, FollowupItem, Lang, Localized, MedicineItem, PlanItem, Step } from './types.ts';

export interface FaceInput {
  items: PlanItem[];
  steps: Step[];
  /** ISO instant the card is being written at. */
  now: string;
  timezone: string;
  lang: Lang;
  firstName: string | null;
  clinic: Clinic;
  caregiverUrl: string;
  patientUrl: string;
  /** The phone buzzes when this differs from the text it already has, so a silent change repeats the old one. */
  notification: string | null;
  /**
   * The paper prints that it is a sample and not a real patient. Only then may the card name medicines,
   * amounts, clinics, signs or the person: wallet services do not allow a real person's health details on a card.
   */
  sample: boolean;
}

/** The most the wallet service accepts. Anything longer is refused and the phone keeps its old card. */
export const cardLimits = { label: 64, value: 256, frontFields: 10, backFields: 10, barcode: 1024, notification: 256 } as const;

/** Printed under the code on the front. One card, two readers: the patient and whoever scans it. */
export const codeCaption = 'Family / Famille';

/**
 * What a phone shows without cutting it off, in characters, which is far less than the service accepts.
 * iOS never wraps, and gives every field of the row under the main text the same width.
 */
const PRIMARY = 24;
const ROW = 36;
const ROW_FIELDS = 3;
const FRONT_LABEL = 44;
/** Labels are printed smaller than values. */
const LABEL_SIZE = 0.57;

/** After this a reminder is never sent any more. See docs/CONTRACT.md. */
const TOO_LATE = 20 * 60_000;
const HALF_A_DAY = 12 * 60 * 60_000;

const words = {
  en: {
    at: (time: string) => `at ${time}`,
    onDay: (day: string, at: string) => `${day} ${at}`,
    take: 'take',
    use: 'use',
    food: { with: 'with food', without: 'without food' },
    medicines: (n: number) => (n === 1 ? '1 medicine' : `${n} medicines`),
    things: (n: number) => (n === 1 ? '1 thing to do' : `${n} things to do`),
    then: (when: string) => `Then ${when}`,
    howMuch: 'How much',
    onPaper: 'On your paper',
    more: (n: number) => `And ${n} more`,
    seeDetails: 'See details',
    inEnglish: '(in English)',
    plan: 'Your plan',
    planDone: 'Finished',
    noSetTimes: 'No set times',
    fromPapers: 'From your hospital papers',
    dailyMedicines: 'Your daily medicines',
    allFinished: 'All finished',
    finished: 'Finished',
    when: 'When',
    askTaking: 'Ask your nurse before taking',
    askAbout: 'Ask your nurse about',
    ask: 'Ask your nurse',
    beforeTaking: (name: string) => `Before taking ${name}`,
    about: (words: string) => `About ${words}`,
    unclear: 'This line was not clear on your paper.',
    yourMedicines: 'Your medicines',
    asNeeded: 'Only when you need it',
    also: 'Also on your paper',
    noClock: 'Your paper gives no clock time.',
    stop: 'Stop taking',
    doNotTake: (name: string) => `Do not take ${name}`,
    clinic: 'the clinic',
    callIf: (whom: string) => `Call ${whom} if`,
    call911If: 'Call 911 if',
    questions: (whom: string) => `Questions? Call ${whom}`,
    noPhone: 'Your paper gives no phone number. Ask the hospital for it.',
    nextVisit: 'Next visit',
    noDate: 'Your paper gives no date.',
    noTime: 'Your paper gives no time.',
    phone: (number: string) => `Phone: ${number}.`,
    page: 'Your page: mark steps done, check a bottle',
    moreOnPage: (n: number) => `And ${n} more on your page. The link is below.`,
    continued: (label: string) => `${label} (more)`,
    nextStep: 'Next step',
    noStep: 'No step coming up',
    openPage: 'What to do: open your page',
    whatToDo: 'Your page says what to do at each time.',
  },
  fr: {
    at: (time: string) => `à ${time}`,
    onDay: (day: string, at: string) => `${day} ${at}`,
    take: 'prenez',
    use: 'utilisez',
    food: { with: 'avec nourriture', without: 'sans nourriture' },
    medicines: (n: number) => (n === 1 ? '1 médicament' : `${n} médicaments`),
    things: (n: number) => (n === 1 ? '1 chose à faire' : `${n} choses à faire`),
    then: (when: string) => `Ensuite, ${when}`,
    howMuch: 'Combien',
    onPaper: 'Sur votre feuille',
    more: (n: number) => `Et ${n} de plus`,
    seeDetails: 'Voir les détails',
    inEnglish: '(en anglais)',
    plan: 'Votre plan',
    planDone: 'Terminé',
    noSetTimes: 'Sans heure fixe',
    fromPapers: 'De vos papiers d’hôpital',
    dailyMedicines: 'Vos médicaments du jour',
    allFinished: 'Tous terminés',
    finished: 'Terminés',
    when: 'Quand',
    askTaking: 'Demandez à l’infirmière avant de prendre',
    askAbout: 'Demandez à votre infirmière au sujet de',
    ask: 'Demandez à votre infirmière',
    beforeTaking: (name: string) => `Avant de prendre ${name}`,
    about: (words: string) => `Au sujet de ${words}`,
    unclear: 'Cette ligne n’était pas claire sur votre feuille.',
    yourMedicines: 'Vos médicaments',
    asNeeded: 'Seulement au besoin',
    also: 'Aussi sur votre feuille',
    noClock: 'Votre feuille ne donne pas d’heure.',
    stop: 'Arrêtez de prendre',
    doNotTake: (name: string) => `Ne prenez pas ${name}`,
    clinic: 'la clinique',
    callIf: (whom: string) => `Appelez ${whom} si`,
    call911If: 'Appelez le 911 si',
    questions: (whom: string) => `Des questions ? Appelez ${whom}`,
    noPhone: 'Votre feuille ne donne pas de numéro de téléphone. Demandez-le à l’hôpital.',
    nextVisit: 'Prochain rendez-vous',
    noDate: 'Votre feuille ne donne pas la date.',
    noTime: 'Votre feuille ne donne pas l’heure.',
    phone: (number: string) => `Téléphone\u00a0: ${number}.`,
    page: 'Votre page\u00a0: cochez, vérifiez un flacon',
    moreOnPage: (n: number) => `Et ${n} de plus sur votre page. Le lien est plus bas.`,
    continued: (label: string) => `${label} (suite)`,
    nextStep: 'Prochaine étape',
    noStep: 'Aucune étape à venir',
    openPage: 'À faire\u00a0: ouvrez votre page',
    whatToDo: 'Votre page dit quoi faire à chaque heure.',
  },
} satisfies Record<Lang, unknown>;

/** What every line below needs to know. */
interface Context {
  t: (typeof words)[Lang];
  lang: Lang;
  timezone: string;
  /** Calendar date on the patient's clock when the card is written. */
  today: string;
  firstName: string | null;
  clinic: Clinic;
  /** Confirmed items, in the order of the paper. Only these may be given as something to do. */
  items: PlanItem[];
  /** Items the person was not sure about. Only for the "ask your nurse" lines on the back. */
  unclear: PlanItem[];
  /** In time order, each with at least one confirmed item. */
  steps: Step[];
  /** The step on the front. */
  current: Step | undefined;
}

export function buildFace(input: FaceInput): CardFace {
  const { lang, timezone } = input;
  const items = input.items.filter((item) => item.status === 'confirmed');
  const steps = input.steps
    .filter((step) => items.some((item) => step.itemIds.includes(item.id)))
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  const c: Context = {
    t: words[lang],
    lang,
    timezone,
    today: clockIn(input.now, timezone).date,
    firstName: input.firstName,
    clinic: input.clinic,
    items,
    unclear: input.items.filter((item) => item.status === 'ask'),
    steps,
    current: currentStep(steps, Date.parse(input.now)),
  };
  if (!input.sample) return privateFace(c, input);
  return {
    ...(c.current ? stepFront(c, c.current) : quietFront(c)),
    back: backOf(c, input.patientUrl),
    barcode: input.caregiverUrl,
    notification: input.notification,
  };
}

/**
 * A real person's card: a day, a time and the link to their own page, which says the rest. Nothing on
 * it names a medicine, an amount, a clinic, a sign or the person, on the front or the back.
 */
function privateFace(c: Context, input: FaceInput): CardFace {
  const { t } = c;
  const when = c.current && clockIn(c.current.dueAt, c.timezone);
  const page: CardField = { label: t.page, value: input.patientUrl };
  return {
    header: when ? { label: capital(weekday(when.date, c.lang)), value: formatTime(when.time, c.lang) } : { label: t.plan, value: t.seeDetails },
    primary: when ? { label: t.nextStep, value: capital(whenIs(c, when.date, when.time, '')) } : { label: t.nextStep, value: t.noStep },
    secondary: [{ label: t.openPage, value: t.seeDetails }],
    back: [{ label: t.nextStep, value: t.whatToDo }, page],
    barcode: input.caregiverUrl,
    notification: input.notification,
  };
}

/**
 * The words on a locked phone, where anyone can read them: a day, a time and nothing about health.
 * The day also makes each one new. A phone stays silent when the same text comes twice, and with one
 * step a day it always would.
 */
export function lockScreenText(step: Step, timezone: string, lang: Lang): string {
  const { date, time } = clockIn(step.dueAt, timezone);
  const day = weekday(date, lang);
  return lang === 'en' ? `Time for your ${day} ${formatTime(time, lang)} step.` : `C’est l’heure de votre étape de ${day} ${words.fr.at(formatTime(time, lang))}.`;
}

/**
 * The step the card is about. After a buzz it is the step the phone buzzed for: a card that had
 * already moved on would put the evening pill in someone's hand at 2 PM. The card moves on when that
 * step is marked done, or when the next one is nearer.
 */
function currentStep(steps: Step[], now: number): Step | undefined {
  const next = steps.find((s) => s.state === 'upcoming' && Date.parse(s.dueAt) >= now - TOO_LATE);
  const last = steps.findLast((s) => s.state !== 'upcoming');
  // No `sentAt` means its time passed without a reminder. Showing it now would suggest a late dose.
  if (last?.state !== 'sent' || !last.sentAt) return next;
  const since = now - Math.max(Date.parse(last.dueAt), Date.parse(last.sentAt));
  const until = next ? Date.parse(next.dueAt) - now : HALF_A_DAY;
  return since <= until ? last : next;
}

/* ---------------------------------------------------------------- front */

type Front = Pick<CardFace, 'header' | 'primary' | 'secondary'>;

/** One field and the ways to word it, the fullest first. */
interface Wording {
  labels: string[];
  values: string[];
}

function stepFront(c: Context, step: Step): Front {
  const { date, time } = clockIn(step.dueAt, c.timezone);
  const due = itemsOf(c, step);
  const clock = whenIs(c, date, time, c.today);
  const { primary, rows } = due.length === 1 ? alone(c, due[0]!, clock) : together(c, due, clock);
  const then = whatFollows(c, step, date);
  return {
    header: { label: capital(weekday(date, c.lang)), value: formatTime(time, c.lang) },
    primary,
    secondary: fitRow(rows.flatMap((row) => [[...row, ...then], row])),
  };
}

/** One thing to do at this time: its name and amount are the biggest words on the card. */
function alone(c: Context, item: PlanItem, clock: string): { primary: CardField; rows: Wording[][] } {
  const { t } = c;
  const names = namesOf(c, item);
  const fits = (text: string) => text.length <= PRIMARY;

  if (item.kind !== 'medicine') {
    const { text, translated } = localize(frontText(item), c.lang);
    const value = names.find(fits) ?? t.things(1);
    return {
      primary: { label: addressed(c, translated ? clock : `${clock} ${t.inEnglish}`), value },
      rows: value === plain(text) ? [[]] : [[seeDetails(c)]],
    };
  }

  const dose = formatDose(item.amount, item.unit, c.lang);
  const withDose = names.filter((name) => dose && !name.endsWith('…')).map((name) => `${name}, ${dose}`).find(fits);
  const value = withDose ?? names.find(fits) ?? t.medicines(1);
  const purpose = purposeOf(item, c.lang);
  // The bottle carries the printed name and the strength, so the front does too.
  const paper: Wording = {
    labels: [...(purpose && !value.startsWith(capital(purpose)) ? [capital(purpose)] : []), t.onPaper],
    values: briefer(item.name).map((name) => (item.strength ? `${name} ${item.strength}` : name)),
  };
  const howMany: Wording = { labels: [t.howMuch], values: dose ? [dose] : [] };
  return {
    primary: { label: addressed(c, [verb(c, [item]), item.food && t.food[item.food], clock].filter(Boolean).join(' ')), value },
    rows: dose && !withDose ? [[howMany, paper], [howMany]] : [[paper], [seeDetails(c)]],
  };
}

/** Several things at once: how many in big, and which ones under it. */
function together(c: Context, due: PlanItem[], clock: string): { primary: CardField; rows: Wording[][] } {
  const { t } = c;
  const medicines = due.filter(isKind('medicine'));
  const shown = due.length > ROW_FIELDS ? due.slice(0, ROW_FIELDS - 1) : due;
  const row: Wording[] = shown.map((item) =>
    item.kind === 'medicine'
      ? { labels: [capital(howMuch(c, item)) || t.onPaper], values: namesOf(c, item) }
      : { labels: [localize(frontText(item), c.lang).translated ? t.onPaper : t.inEnglish], values: [...namesOf(c, item), t.seeDetails] },
  );
  if (due.length > shown.length) row.push({ labels: [t.more(due.length - shown.length)], values: [t.seeDetails] });
  return {
    primary: { label: addressed(c, medicines.length === due.length ? `${verb(c, medicines)} ${clock}` : clock), value: count(c, due) },
    rows: [row, [seeDetails(c)]],
  };
}

function whatFollows(c: Context, step: Step, date: string): Wording[] {
  const after = c.steps.find((s) => s.state !== 'done' && Date.parse(s.dueAt) > Date.parse(step.dueAt));
  if (!after) return [];
  const at = clockIn(after.dueAt, c.timezone);
  const when = whenIs(c, at.date, at.time, date);
  const items = itemsOf(c, after);
  return [{ labels: [c.t.then(when), capital(when)], values: [...(items.length === 1 ? namesOf(c, items[0]!) : []), count(c, items), c.t.seeDetails] }];
}

/** Nothing is due at a clock time, or everything that was is over. The next visit is then what comes next. */
function quietFront(c: Context): Front {
  const { t } = c;
  const daily = c.items.filter((item) => timesOf(item).length > 0);
  const over = daily.length > 0 && daily.every((item) => isOver(c, item));
  const finished = { label: t.dailyMedicines, value: t.allFinished };
  const plan = { label: t.plan, value: daily.length === 0 ? t.noSetTimes : t.seeDetails };

  const visit = comingVisits(c).find((v) => v.date !== null);
  if (visit?.date) {
    const who = briefer(visit.who).filter((name) => name && name.length <= PRIMARY);
    const short = shortDate(visit.date, c.lang);
    const when = [capital(visitTime(c, visit)), [short, visitClock(c, visit)].filter(Boolean).join(' ')];
    if (over) {
      return {
        header: { label: t.nextVisit, value: short },
        primary: finished,
        secondary: fitRow([[{ labels: [...who.map((name) => `${t.nextVisit}: ${name}`), t.nextVisit], values: when }]]),
      };
    }
    return { header: plan, primary: { label: t.nextVisit, value: who[0] ?? short }, secondary: fitRow([[{ labels: [t.when], values: when }]]) };
  }

  if (over) {
    const labels = [t.questions(clinicName(c)), t.questions(t.clinic)];
    return {
      header: { label: t.plan, value: t.planDone },
      primary: finished,
      secondary: c.clinic.phone ? fitRow([[{ labels, values: [c.clinic.phone] }]]) : [],
    };
  }
  const asNeeded = c.items.filter(isKind('medicine')).filter((m) => m.asNeeded);
  return {
    header: plan,
    primary: { label: t.fromPapers, value: t.seeDetails },
    secondary: fitRow([asNeeded.length === 0 ? [] : [{ labels: [t.asNeeded], values: [...(asNeeded.length === 1 ? namesOf(c, asNeeded[0]!) : []), t.medicines(asNeeded.length)] }]]),
  };
}

const seeDetails = (c: Context): Wording => ({ labels: [c.t.onPaper], values: [c.t.seeDetails] });

/** The first row in which every field has a wording that fits its share. */
function fitRow(rows: Wording[][]): CardField[] {
  for (const row of rows) {
    const share = ROW / row.length;
    const fields = row.flatMap(({ labels, values }) => {
      const label = labels.find((text) => text.length * LABEL_SIZE <= share);
      const value = values.find((text) => text.length <= share);
      return label && value ? [{ label, value }] : [];
    });
    if (row.length <= ROW_FIELDS && fields.length === row.length) return fields;
  }
  return [];
}

/* ---------------------------------------------------------------- back */

interface Section {
  label: string;
  lines: string[];
}

function backOf(c: Context, patientUrl: string): CardField[] {
  const { t } = c;
  const medicines = c.items.filter(isKind('medicine')).filter((m) => !isOver(c, m));
  const daily = medicines.filter((m) => !m.asNeeded && m.times.length > 0);
  const cares = c.items.filter(isKind('care'));
  const timedCares = cares.filter((care) => care.times.length > 0);
  const signs = (action: 'call_clinic' | 'call_911') =>
    c.items.filter(isKind('warning')).filter((w) => w.action === action).map((w) => sentence(say(c, w.sign)));
  const whom = clinicName(c);

  // First on the back, because the lists below are not complete until these are answered.
  const toTake = c.unclear.flatMap((item) => (item.kind === 'medicine' ? medicineFullName(item) : item.kind === 'stop' ? withAliases(item) : []));
  const toAsk = c.unclear.filter((item) => item.kind !== 'medicine' && item.kind !== 'stop').map((item) => paperWords(c, item));
  const askTaking: Section = { label: t.askTaking, lines: toTake.map((name) => `${sentence(name)} ${t.unclear}`) };
  const askAbout: Section = { label: t.askAbout, lines: toAsk.map((printed) => `${sentence(printed)} ${t.unclear}`) };

  const asNeeded: Section = { label: t.asNeeded, lines: medicines.filter((m) => m.asNeeded).map((m) => medicineLine(c, m)) };
  const also: Section = {
    label: t.also,
    lines: [
      ...medicines.filter((m) => !m.asNeeded && m.times.length === 0).map((m) => `${medicineLine(c, m)} ${t.noClock}`),
      ...cares.filter((care) => care.times.length === 0).map((care) => sentence(say(c, care.text))),
    ],
  };
  const over = c.items.filter(isKind('medicine')).filter((m) => isOver(c, m)).map((m) => sentence(`${bothNames(c, m)}, ${formatCourse(m, c.lang)}`));
  const finished: Section = { label: t.finished, lines: over };
  const stop: Section = {
    label: t.stop,
    lines: c.items.filter(isKind('stop')).map((item) =>
      [sentence(t.doNotTake(withAliases(item))), item.reason && sentence(say(c, item.reason))].filter(Boolean).join(' '),
    ),
  };
  const callClinic: Section = { label: t.callIf(whom), lines: signs('call_clinic') };
  const phone: Section = { label: t.questions(whom), lines: [c.clinic.phone ?? t.noPhone] };
  const call911: Section = { label: t.call911If, lines: signs('call_911') };
  const visits: Section = { label: t.nextVisit, lines: comingVisits(c).map((visit) => visitLine(c, visit)) };
  const page: Section = { label: t.page, lines: [patientUrl] };

  const spelled = (times: string[]) => joinList(times.map((time) => t.at(formatTime(time, c.lang))), c.lang);
  const byTime = [...new Set([...daily, ...timedCares].flatMap(timesOf))].sort().map((time) => ({
    label: capital(spelled([time])),
    lines: [
      ...daily.filter((m) => m.times.includes(time)).map((m) => medicineLine(c, m)),
      ...timedCares.filter((care) => care.times.includes(time)).map((care) => sentence(say(c, care.text))),
    ],
  }));

  // Ten fields is all a card has. When these need more, the phone number moves in with the signs to
  // call about, and then the medicines are told once each instead of once per time.
  const callWithPhone: Section = { ...callClinic, lines: [...callClinic.lines, `${capital(c.clinic.name ?? t.clinic)}: ${c.clinic.phone}`] };
  const calls = callClinic.lines.length > 0 && c.clinic.phone ? [callWithPhone] : [callClinic, phone];
  const dueNow = (m: MedicineItem) => Number(c.current?.itemIds.includes(m.id) ?? false);
  const byMedicine: Section = {
    label: t.yourMedicines,
    lines: [...daily].sort((a, b) => dueNow(b) - dueNow(a)).map((m) => medicineLine(c, m, spelled(m.times))),
  };
  const ask: Section = {
    label: t.ask,
    lines: [...toTake.map(t.beforeTaking), ...toAsk.map(t.about)].map((line) => `${sentence(line)} ${t.unclear}`),
  };
  const everythingElse: Section = {
    label: t.also,
    lines: [
      ...timedCares.map((care) => `${capital(spelled(care.times))}: ${sentence(say(c, care.text))}`),
      ...also.lines,
      ...over.map((line) => `${t.finished}: ${line}`),
    ],
  };

  const tightest = [ask, byMedicine, asNeeded, everythingElse, stop, ...calls, call911, visits, page];
  for (const sections of [
    [askTaking, askAbout, ...byTime, asNeeded, also, finished, stop, callClinic, phone, call911, visits, page],
    [askTaking, askAbout, ...byTime, asNeeded, also, finished, stop, ...calls, call911, visits, page],
    tightest,
  ]) {
    const fields = sections.flatMap((section) => paginate(c, section));
    if (fields.length <= cardLimits.backFields) return fields;
  }
  return squeeze(c, tightest, [everythingElse, visits, asNeeded, byMedicine, ask, ...calls, stop, call911]);
}

/** Leaves out whole lines until the card fits, starting with what matters least, and says how many are missing. */
function squeeze(c: Context, sections: Section[], leastNeededFirst: Section[]): CardField[] {
  const fields = new Map(sections.map((section) => [section, paginate(c, section)]));
  const total = () => [...fields.values()].reduce((sum, pages) => sum + pages.length, 0);
  for (const section of leastNeededFirst) {
    let kept = section.lines.length;
    while (total() > cardLimits.backFields && (fields.get(section)?.length ?? 0) > 1) {
      kept -= 1;
      const missing = section.lines.length - kept;
      fields.set(section, paginate(c, { ...section, lines: [...section.lines.slice(0, kept), c.t.moreOnPage(missing)] }));
    }
  }
  return [...fields.values()].flat();
}

/** A section as card fields. Text that does not fit one field goes on in the next; none of it is cut. */
function paginate(c: Context, { label, lines }: Section): CardField[] {
  const pages: string[] = [];
  for (const line of lines.flatMap((text) => pieces(text, cardLimits.value))) {
    const last = pages.at(-1);
    if (last !== undefined && last.length + 2 + line.length <= cardLimits.value) pages[pages.length - 1] = `${last}\n\n${line}`;
    else pages.push(line);
  }
  return pages.map((value, i) => ({ label: i === 0 ? label : c.t.continued(label), value }));
}

function pieces(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const head = text.slice(0, max + 1);
  const lastOf = (pattern: RegExp) => [...head.matchAll(pattern)].at(-1)?.index;
  // A sentence ends before a capital, which "a. m." never is. Failing that, at a word, but not right
  // after a number: "3" in one field and "pounds" in the next says nothing.
  const sentenceEnd = lastOf(/(?<=[.!?])(?<!\bDra?\.) (?=[A-ZÀÂÇÉÈÊÎÔÙÛ«“])/g);
  const end = sentenceEnd ?? lastOf(/(?<!\d) /g) ?? max;
  return [text.slice(0, end).trimEnd(), ...pieces(text.slice(end).trimStart(), max)];
}

function medicineLine(c: Context, item: MedicineItem, times?: string): string {
  const name = bothNames(c, item);
  const how = [[howMuch(c, item), times].filter(Boolean).join(' '), formatCourse(item, c.lang)].filter(Boolean).join(', ');
  return [sentence(how ? `${name}: ${how}` : name), ...item.notes.map((note) => sentence(say(c, note)))].join(' ');
}

/** "Water pill (Furosemide 40 mg)" */
function bothNames(c: Context, item: MedicineItem): string {
  const purpose = purposeOf(item, c.lang);
  return purpose ? `${capital(purpose)} (${medicineFullName(item)})` : medicineFullName(item);
}

/** Visits still ahead, the nearest first and the ones without a date last. */
function comingVisits(c: Context): FollowupItem[] {
  return c.items
    .filter(isKind('followup'))
    .filter((visit) => visit.date === null || visit.date >= c.today)
    .sort((a, b) => (a.date ?? '~').localeCompare(b.date ?? '~'));
}

const visitClock = (c: Context, visit: FollowupItem) => visit.time && c.t.at(formatTime(visit.time, c.lang));

/** "Thursday, January 14 at 10:30 AM" */
function visitTime(c: Context, visit: FollowupItem): string {
  return [visit.date && formatDate(visit.date, c.lang), visitClock(c, visit)].filter(Boolean).join(' ');
}

function visitLine(c: Context, visit: FollowupItem): string {
  const { t } = c;
  const when = visitTime(c, visit);
  return [
    when && sentence(capital(when)),
    sentence(whoAndWhere(visit)),
    visit.date === null ? t.noDate : visit.time === null ? t.noTime : null,
    visit.phone && visit.phone !== c.clinic.phone ? t.phone(visit.phone) : null,
  ].filter(Boolean).join(' ');
}

const whoAndWhere = (visit: FollowupItem) => (visit.place && !visit.who.includes(visit.place) ? `${visit.who}, ${visit.place}` : visit.who);

/** The line as printed, so the nurse can find it. A visit goes without its date and time: those are what may be wrong. */
function paperWords(c: Context, item: PlanItem): string {
  if (item.kind === 'followup') return whoAndWhere(item);
  const printed = item.sourceText.replace(/\s+/g, ' ').trim();
  return `“${printed || say(c, frontText(item))}”`;
}

/** "the Heart Clinic", or "the clinic" when the name is missing or too long for a label. */
function clinicName(c: Context): string {
  const { name } = c.clinic;
  if (!name || name.length > FRONT_LABEL) return c.t.clinic;
  return c.lang === 'en' && !/^(?:the|dr\.?|your) /i.test(name) ? `the ${name}` : name;
}

/* ---------------------------------------------------------------- wording */

/**
 * What the paper says it is for, such as "water pill". Null when the paper does not say, or says it only
 * in English to a French reader: the printed name is the same in both languages and on the bottle.
 */
function purposeOf(item: MedicineItem, lang: Lang): string | null {
  if (!item.purpose) return null;
  const { text, translated } = localize(item.purpose, lang);
  return translated ? text : null;
}

/**
 * What to call an item, the friendliest first. A name is left out when it could also mean another
 * medicine on the paper: many people have two blood pressure pills, or two strengths of one.
 */
function namesOf(c: Context, item: PlanItem): string[] {
  if (item.kind !== 'medicine') {
    const text = plain(localize(frontText(item), c.lang).text);
    return briefer(text).filter((short) => short === text || short.includes(' '));
  }
  const others = [...c.items, ...c.unclear].filter(isKind('medicine')).filter((other) => other.id !== item.id);
  const purpose = purposeOf(item, c.lang);
  const shared = others.some((other) => purposeOf(other, c.lang)?.toLowerCase() === purpose?.toLowerCase());
  const taken = (name: string) => others.some((other) => other.name.toLowerCase().startsWith(name.replace('…', '').toLowerCase()));
  return [...(purpose && !shared ? [capital(purpose)] : []), ...briefer(item.name).filter((name) => !taken(name)), medicineFullName(item)];
}

function verb(c: Context, medicines: MedicineItem[]): string {
  return medicines.some((m) => ['tablet', 'capsule', 'ml', 'dose'].includes(m.unit)) ? c.t.take : c.t.use;
}

/** "2 medicines", or "3 things to do" when something other than a medicine is due as well. */
function count(c: Context, due: PlanItem[]): string {
  return due.every((item) => item.kind === 'medicine') ? c.t.medicines(due.length) : c.t.things(due.length);
}

/** "1 tablet with food" */
function howMuch(c: Context, item: MedicineItem): string {
  return [formatDose(item.amount, item.unit, c.lang), item.food && c.t.food[item.food]].filter(Boolean).join(' ');
}

function frontText(item: PlanItem): Localized {
  if (item.kind === 'care') return item.text;
  if (item.kind === 'warning') return item.sign;
  const name = item.kind === 'followup' ? item.who : item.name;
  return { en: name, fr: name };
}

// French "ne" and "n'" always come with "pas", "jamais" or "plus", which are listed. No \b beside an accent: it fails there.
const decisive = /\d|(?<![\p{L}])(?:not|no|never|only|unless|until|except|without|avoid|stop|less|more|most|least|ne|pas|jamais|plus|seulement|sauf|jusqu|excepté|sans|évitez|arrêtez|cessez|moins|maximum|minimum)(?![\p{L}])|n['’]t\b|(?<![\p{L}])n['’]/iu;
const dangling = /(?:\s+(?:a|an|and|as|at|before|by|each|every|for|from|in|of|on|or|the|to|with|your|à|au|aux|avant|avec|chaque|de|des|du|après|en|la|le|les|ou|pour|par|que|votre|vos|toutes|tous|un|une|et))+$/iu;

/**
 * Cuts at a word and marks the cut with "…". Null when the text holds a number, a "not" or another word
 * that turns an instruction around: losing one is worse than sending the reader to the full text.
 */
function shorten(text: string, max: number): string | null {
  if (text.length <= max) return text;
  if (decisive.test(text)) return null;
  const room = text.slice(0, max);
  const end = Math.max(room.lastIndexOf(' '), room.lastIndexOf('/'), room.lastIndexOf('-'), 0);
  const kept = room.slice(0, end).replace(dangling, '').replace(/[\s.,;:/-]+$/, '');
  return kept ? `${kept}…` : null;
}

/** The whole text, then as much of it as fits when it shares the row with one or two others. */
const briefer = (text: string) => [text, shorten(text, ROW / 2), shorten(text, ROW / 3)].filter((short) => short !== null);

function withAliases(item: { name: string; aliases: string[] }): string {
  return item.aliases.length > 0 ? `${item.name} (${item.aliases.join(', ')})` : item.name;
}

/** In the reader's language, or in English and marked as such. */
function say(c: Context, text: Localized): string {
  const said = localize(text, c.lang);
  return said.translated ? said.text : `${said.text} ${c.t.inEnglish}`;
}

/** "Rosa, take at 2:00 PM", or without the name when there is none or it leaves no room. */
function addressed(c: Context, label: string): string {
  const named = c.firstName ? `${c.firstName}, ${label}` : '';
  return named && named.length <= FRONT_LABEL ? named : capital(label);
}

/** "at 2:00 PM" on the day already named, "Saturday at 8:00 AM" on any other. */
function whenIs(c: Context, date: string, time: string, namedDay: string): string {
  const at = c.t.at(formatTime(time, c.lang));
  return date === namedDay ? at : c.t.onDay(weekday(date, c.lang), at);
}

/* ---------------------------------------------------------------- the plan */

const itemsOf = (c: Context, step: Step) => c.items.filter((item) => step.itemIds.includes(item.id));

const timesOf = (item: PlanItem) => (item.kind === 'medicine' || item.kind === 'care' ? item.times : []);

/**
 * Whether the days the paper gives for this medicine have passed. Only from what the paper and the steps
 * show, and never while its last dose is still on the front.
 */
function isOver(c: Context, item: PlanItem): boolean {
  if (item.kind !== 'medicine' || item.asNeeded || item.times.length === 0) return false;
  const steps = c.steps.filter((step) => step.itemIds.includes(item.id));
  if (steps.some((step) => step === c.current || step.state === 'upcoming')) return false;
  return (item.lastDay !== null && c.today >= item.lastDay) || (item.days !== null && steps.length >= item.days * item.times.length);
}

function weekday(date: string, lang: Lang): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-CA', { weekday: 'long', timeZone: 'UTC' });
}

/** "Jan 14", "14 ene" */
function shortDate(date: string, lang: Lang): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** With a period, unless it has one already, also before "(in English)" or a closing quote. */
const sentence = (text: string) => (/[.!?]”?(?: \([^)]*\))?$/.test(text) ? text : `${text}.`);
const plain = (text: string) => text.replace(/\.$/, '');
