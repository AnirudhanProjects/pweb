/**
 * Every line the voice says during teach-back, built from confirmed items and nothing else.
 *
 * The voice is a patient nurse: short sentences, plain words, "your paper says". Items marked `ask`
 * are never given as an instruction; they only ever come up as something to ask the nurse about.
 */
import { dayPart, formatCourse, formatDate, formatDose, joinList, minutesOf, sayAtTime, sayTime, unitName } from '../format.ts';
import type { FollowupItem, Lang, Line, Localized, MedicineItem, Outcome, PlanItem, QuestionKind, StopItem, WarningItem } from '../types.ts';
import type { Clash, Graded } from './facts.ts';

type Asked = { kind: QuestionKind; itemId: string };
type Question = { id: string; kind: QuestionKind; itemId: string; prompt: Line };
type Say = (text: string, itemId: string | null) => Line;

const pick = (lang: Lang, en: string, es: string) => (lang === 'en' ? en : es);

/** Ids only need to be unique within one call: the server gives every stored line a fresh one. */
function writer(): Say {
  let count = 0;
  return (text, itemId) => ({ id: `line-${++count}`, text, itemId });
}

const present = (texts: (string | null)[]) => texts.filter((text): text is string => text !== null);

const nurse = (lang: Lang) => pick(lang, 'your nurse', 'su enfermera o enfermero');

/** Text in this language, or null when nobody translated it. Untranslated English is never read out as Spanish. */
function inLang(text: Localized | null, lang: Lang): string | null {
  if (!text) return null;
  return lang === 'en' ? text.en : text.es;
}

/** "You have chest pain." becomes "you have chest pain", to follow "if". */
function afterIf(sign: string): string {
  const bare = sign.trim().replace(/[.!]+$/, '');
  return /^\p{Lu}\p{Ll}/u.test(bare) ? bare[0]!.toLowerCase() + bare.slice(1) : bare;
}

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** "Advil or Motrin", "Advil o Motrin" ("u" before an o sound). */
function orList(parts: string[], lang: Lang): string {
  if (parts.length < 2) return parts[0] ?? '';
  const last = parts.at(-1)!;
  const or = lang === 'en' ? 'or' : /^h?o/i.test(last) ? 'u' : 'o';
  return `${parts.slice(0, -1).join(', ')} ${or} ${last}`;
}

const settled = (items: PlanItem[]) => items.filter((item) => item.status === 'confirmed');
const unclear = (items: PlanItem[]) => items.filter((item) => item.status === 'ask');

function confirmedItem(items: PlanItem[], itemId: string): PlanItem | null {
  return items.find((item) => item.id === itemId && item.status === 'confirmed') ?? null;
}

/* ------------------------------------------------------------------ medicines */

/** "your water pill", but not "your steroid for your lungs" twice over. Null when untranslated. */
function purposeOf(item: MedicineItem, lang: Lang): string | null {
  const purpose = inLang(item.purpose, lang);
  if (!purpose) return null;
  const owned = lang === 'en' ? /\byour\b/i.test(purpose) : /(?<!\p{L})sus?(?!\p{L})/iu.test(purpose);
  return owned ? purpose : `${pick(lang, 'your', 'su')} ${purpose}`;
}

function withPurpose(item: MedicineItem, lang: Lang): string {
  const purpose = purposeOf(item, lang);
  return purpose ? `${item.name}, ${purpose}` : item.name;
}

function howOften(count: number, lang: Lang): string {
  if (count === 1) return pick(lang, 'once a day', 'una vez al día');
  return pick(lang, `${count} times a day`, `${count} veces al día`);
}

/** "at 8 in the morning and at 2 in the afternoon" */
const atTimes = (times: string[], lang: Lang) => joinList(times.map((t) => sayAtTime(t, lang)), lang);
const saidTimes = (times: string[], lang: Lang) => joinList(times.map((t) => sayTime(t, lang)), lang);

/** "Take 1 tablet 2 times a day: at 8 in the morning and at 2 in the afternoon, for 5 days." */
function doseLine(item: MedicineItem, lang: Lang): string {
  const dose = formatDose(item.amount, item.unit, lang);
  const take = dose ? pick(lang, `Take ${dose}`, `Tome ${dose}`) : pick(lang, 'Take it', 'Tómela');
  if (item.asNeeded) return pick(lang, `${take} only when you need it.`, `${take} solo cuando la necesite.`);
  if (item.times.length === 0) return pick(lang, 'Your paper does not give a time for this one.', 'Su hoja no da una hora para esta medicina.');
  const often = howOften(item.times.length, lang);
  const when = item.times.length === 1 ? `${often}, ${atTimes(item.times, lang)}` : `${often}: ${atTimes(item.times, lang)}`;
  const course = formatCourse(item, lang);
  return `${take} ${when}${course ? `, ${course}` : ''}.`;
}

function changeLine(item: MedicineItem, lang: Lang): string | null {
  if (item.change === 'new') return pick(lang, 'Your paper says this one is new.', 'Su hoja dice que esta medicina es nueva.');
  if (item.change === 'changed') return pick(lang, 'Your paper says this one has changed.', 'Su hoja dice que esta medicina cambió.');
  if (item.change === 'same') return pick(lang, 'Your paper says this one stays the same.', 'Su hoja dice que esta medicina sigue igual.');
  return null;
}

function foodLine(item: MedicineItem, lang: Lang): string | null {
  if (item.food === 'with') return pick(lang, 'Take it with food.', 'Tómela con comida.');
  if (item.food === 'without') return pick(lang, 'Take it without food.', 'Tómela sin comida.');
  return null;
}

/** When the paper said "every morning", the clock time is one we proposed and the person accepted. Say so. */
function suggestedLine(item: MedicineItem, lang: Lang): string | null {
  if (item.timesFrom !== 'suggested' || item.asNeeded || item.times.length === 0) return null;
  const times = saidTimes(item.times, lang);
  return pick(
    lang,
    `Your paper does not print a clock time for this one. You confirmed ${times}.`,
    `Su hoja no da una hora exacta para esta medicina. Usted confirmó ${times}.`,
  );
}

function noteLine(note: Localized, lang: Lang): string {
  const text = inLang(note, lang);
  if (text) return pick(lang, `Your paper also says: ${text}`, `Su hoja también dice: ${text}`);
  return `Su hoja tiene otra nota sobre esta medicina que no está traducida. Pídale a ${nurse(lang)} que se la explique.`;
}

/** Notes about when to take it, quoted when someone gives a time that is not on the paper. The paper's own words, never a reason of ours. */
const aboutTiming = (note: Localized) => /\b(bedtime|bed|night|evening|morning|afternoon|noon|sleep|hours?|[ap]\.?m\.?)\b/i.test(note.en);

function medicineLines(item: MedicineItem, lang: Lang, say: Say): Line[] {
  const strength = item.strength ? `, ${item.strength}` : '';
  const purpose = purposeOf(item, lang);
  const named = `${item.name}${strength}${purpose ? `, ${purpose}` : ''}.`;
  const change = changeLine(item, lang);
  return present([
    change ? `${named} ${change}` : named,
    doseLine(item, lang),
    suggestedLine(item, lang),
    foodLine(item, lang),
    ...item.notes.map((note) => noteLine(note, lang)),
  ]).map((text) => say(text, item.id));
}

/* ------------------------------------------------------------------ the rest of the paper */

function alsoCalled(item: StopItem, lang: Lang): string | null {
  if (item.aliases.length === 0) return null;
  return pick(lang, `It is also called ${orList(item.aliases, lang)}.`, `También se llama ${orList(item.aliases, lang)}.`);
}

function stopLines(item: StopItem, lang: Lang, say: Say): Line[] {
  const reason = inLang(item.reason, lang);
  return present([
    pick(lang, `Stop taking ${item.name}.`, `Deje de tomar ${item.name}.`),
    alsoCalled(item, lang),
    reason ? pick(lang, `Your paper says: ${reason}`, `Su hoja dice: ${reason}`) : item.reason ? 'Su hoja da la razón en inglés.' : null,
  ]).map((text) => say(text, item.id));
}

function callWho(action: WarningItem['action'], lang: Lang): string {
  return action === 'call_911' ? pick(lang, 'call 911', 'llame al 911') : pick(lang, 'call your clinic', 'llame a su clínica');
}

function warningText(item: WarningItem, lang: Lang): string {
  const sign = inLang(item.sign, lang);
  if (!sign) return `Su hoja tiene una señal de alarma que no está traducida. Pídale a ${nurse(lang)} que se la explique.`;
  return `${capital(callWho(item.action, lang))} ${pick(lang, 'if', 'si')} ${afterIf(sign)}.`;
}

function visitDay(date: string, lang: Lang): string {
  return lang === 'en' ? formatDate(date, lang) : `el ${formatDate(date, lang)}`;
}

function visitWhen(item: FollowupItem, lang: Lang): string | null {
  if (!item.date) return null;
  const day = visitDay(item.date, lang);
  return item.time ? `${day}, ${sayAtTime(item.time, lang)}` : day;
}

function followupLines(item: FollowupItem, first: boolean, lang: Lang, say: Say): Line[] {
  const when = visitWhen(item, lang);
  const gap = !item.date
    ? pick(lang, 'Your paper does not give the day.', 'Su hoja no da el día.')
    : !item.time
      ? pick(lang, 'Your paper does not give the time.', 'Su hoja no da la hora.')
      : null;
  return present([
    first ? pick(lang, `Your next visit: ${item.who}.`, `Su próxima cita: ${item.who}.`) : pick(lang, `Another visit: ${item.who}.`, `Otra cita: ${item.who}.`),
    when ? pick(lang, `It is on ${when}.`, `Es ${when}.`) : null,
    gap,
    item.place ? pick(lang, `The place: ${item.place}.`, `Lugar: ${item.place}.`) : null,
    item.phone ? pick(lang, `The phone number: ${item.phone}.`, `Teléfono: ${item.phone}.`) : null,
  ]).map((text) => say(text, item.id));
}

function askLine(index: number, lang: Lang): string {
  if (index === 0) {
    return pick(
      lang,
      'Your paper had a line that was not clear. Please ask your nurse about it.',
      `Su hoja tenía una línea que no estaba clara. Por favor, pregúntele a ${nurse(lang)}.`,
    );
  }
  return pick(
    lang,
    'Your paper had another line that was not clear. Please ask your nurse about that one too.',
    'Su hoja tenía otra línea que no estaba clara. Pregunte también por esa.',
  );
}

export function buildIntro(items: PlanItem[], who: { firstName: string | null }, lang: Lang): Line[] {
  const say = writer();
  const sure = settled(items);
  const lines: Line[] = [];
  const hello = who.firstName ? pick(lang, `Hello, ${who.firstName}. `, `Hola, ${who.firstName}. `) : '';
  lines.push(say(`${hello}${pick(lang, "Let's go over your paper, one thing at a time.", 'Vamos a repasar su hoja, una cosa a la vez.')}`, null));

  const medicines = sure.filter((item): item is MedicineItem => item.kind === 'medicine');
  if (medicines.length > 0) lines.push(say(pick(lang, 'First, your medicines.', 'Primero, sus medicinas.'), null));
  for (const item of medicines) lines.push(...medicineLines(item, lang, say));

  const stops = sure.filter((item): item is StopItem => item.kind === 'stop');
  if (stops.length > 0) lines.push(say(pick(lang, 'Now, what to stop taking.', 'Ahora, lo que debe dejar de tomar.'), null));
  for (const item of stops) lines.push(...stopLines(item, lang, say));

  for (const item of sure) {
    if (item.kind !== 'care') continue;
    const text = inLang(item.text, lang);
    const said = text
      ? pick(lang, `Your paper also says: ${text}`, `Su hoja también dice: ${text}`)
      : `Su hoja tiene otra indicación que no está traducida. Pídale a ${nurse(lang)} que se la explique.`;
    lines.push(say(said, item.id));
  }

  const warnings = sure.filter((item): item is WarningItem => item.kind === 'warning');
  if (warnings.length > 0) lines.push(say(pick(lang, 'Now, when to call for help.', 'Ahora, cuándo pedir ayuda.'), null));
  for (const item of warnings) lines.push(say(warningText(item, lang), item.id));

  sure
    .filter((item): item is FollowupItem => item.kind === 'followup')
    .forEach((item, index) => lines.push(...followupLines(item, index === 0, lang, say)));

  unclear(items).forEach((item, index) => lines.push(say(askLine(index, lang), item.id)));

  const ending =
    pickQuestions(items, lang).length > 0
      ? pick(
          lang,
          'Next, a few short questions. I want to be sure I explained it well. Answer in your own words.',
          'Ahora le voy a hacer unas preguntas cortas. Quiero asegurarme de que lo expliqué bien. Conteste con sus propias palabras.',
        )
      : pick(lang, 'That is everything on your paper.', 'Eso es todo lo que dice su hoja.');
  lines.push(say(ending, null));
  return lines;
}

/* ------------------------------------------------------------------ questions */

/** How easily the times of a medicine are misunderstood. The water pill at 2 in the afternoon is the classic. */
function trickiness(item: MedicineItem): number {
  let score = 0;
  if (item.change === 'new' || item.change === 'changed') score += 2;
  if (item.times.length > 1) score += 2;
  const odd =
    item.times.some((t) => minutesOf(t) % 60 !== 0 || dayPart(t) === 'afternoon' || dayPart(t) === 'noon') ||
    item.times.some((t, i) => i > 0 && minutesOf(t) - minutesOf(item.times[i - 1]!) < 8 * 60);
  if (odd) score += 1;
  // A time we proposed is a weaker thing to quiz on than one printed on the paper.
  if (item.timesFrom === 'suggested') score -= 3;
  return score;
}

/** Highest score first; ties keep the order of the paper. */
function best<T>(list: T[], score: (item: T) => number): T | null {
  let top: T | null = null;
  for (const item of list) if (top === null || score(item) > score(top)) top = item;
  return top;
}

function questionText(kind: QuestionKind, item: PlanItem, items: PlanItem[], lang: Lang): string {
  if (kind === 'medicine_when' && item.kind === 'medicine') {
    return pick(lang, `When do you take ${withPurpose(item, lang)}?`, `¿Cuándo toma ${withPurpose(item, lang)}?`);
  }
  if (kind === 'medicine_amount' && item.kind === 'medicine') {
    const units = unitName(item.unit, 2, lang);
    return pick(lang, `How many ${units} of ${item.name} do you take each time?`, `¿Cuántas ${units} de ${item.name} toma cada vez?`);
  }
  if (kind === 'stop_which') return pick(lang, 'Which medicine does your paper say to stop taking?', '¿Qué medicina dice su hoja que deje de tomar?');
  if (kind === 'warning_action' && item.kind === 'warning') {
    const sign = inLang(item.sign, lang);
    if (sign) return pick(lang, `If ${afterIf(sign)}, what should you do?`, `Si ${afterIf(sign)}, ¿qué debe hacer?`);
    return `Su hoja dice, en inglés: «${item.sign.en}» Si le pasa eso, ¿qué debe hacer?`;
  }
  if (kind === 'followup_when' && item.kind === 'followup') {
    const visits = settled(items).filter((i) => i.kind === 'followup').length;
    if (visits > 1) return pick(lang, `When is your visit with ${item.who}?`, `¿Cuándo es su cita con ${item.who}?`);
    return pick(lang, 'When is your next visit?', '¿Cuándo es su próxima cita?');
  }
  return pick(lang, 'What does this line of your paper say?', '¿Qué dice esta línea de su hoja?');
}

export function pickQuestions(items: PlanItem[], lang: Lang): Question[] {
  const sure = settled(items);
  const medicines = sure.filter((item): item is MedicineItem => item.kind === 'medicine');
  const chosen: { kind: QuestionKind; item: PlanItem }[] = [];

  const timed = best(
    medicines.filter((m) => !m.asNeeded && m.times.length > 0),
    trickiness,
  );
  if (timed) chosen.push({ kind: 'medicine_when', item: timed });

  const stop = sure.find((item) => item.kind === 'stop');
  if (stop) chosen.push({ kind: 'stop_which', item: stop });

  // The language does not change the choice, so the same questions survive a switch of language.
  const warnings = sure.filter((item): item is WarningItem => item.kind === 'warning');
  const warning = best(warnings, (w) => (w.action === 'call_911' ? 2 : 0) + (w.sign.es !== null ? 1 : 0));
  if (warning) chosen.push({ kind: 'warning_action', item: warning });

  if (chosen.length < 3) {
    const asked = new Set(chosen.map((c) => c.item.id));
    const dosed = medicines.filter((m) => m.amount !== null);
    const amount = best(dosed, (m) => (asked.has(m.id) ? 0 : 4) + (m.amount !== 1 ? 2 : 0) + trickiness(m) / 10);
    if (amount) chosen.push({ kind: 'medicine_amount', item: amount });
  }
  if (chosen.length < 3) {
    const visit = sure.find((item): item is FollowupItem => item.kind === 'followup' && item.date !== null);
    if (visit) chosen.push({ kind: 'followup_when', item: visit });
  }

  const say = writer();
  return chosen.slice(0, 3).map(({ kind, item }) => ({
    id: `${kind}:${item.id}`,
    kind,
    itemId: item.id,
    prompt: say(questionText(kind, item, items, lang), item.id),
  }));
}

/* ------------------------------------------------------------------ answers */

/** The paper's answer to a question, said plainly. */
function answerText(kind: QuestionKind, item: PlanItem, lang: Lang): string {
  if (kind === 'medicine_when' && item.kind === 'medicine') {
    if (item.timesFrom === 'suggested') {
      const times = saidTimes(item.times, lang);
      return pick(lang, `Your paper does not print a clock time for it. You confirmed ${times}.`, `Su hoja no da una hora exacta. Usted confirmó ${times}.`);
    }
    return pick(lang, `Your paper says to take it ${atTimes(item.times, lang)}.`, `Su hoja dice que la tome ${atTimes(item.times, lang)}.`);
  }
  if (kind === 'medicine_amount' && item.kind === 'medicine') {
    const dose = formatDose(item.amount, item.unit, lang) ?? '';
    return pick(lang, `Your paper says ${dose} each time.`, `Su hoja dice ${dose} cada vez.`);
  }
  if (kind === 'stop_which' && item.kind === 'stop') {
    const also = alsoCalled(item, lang);
    const stop = pick(lang, `Your paper says to stop taking ${item.name}.`, `Su hoja dice que deje de tomar ${item.name}.`);
    return also ? `${stop} ${also}` : stop;
  }
  if (kind === 'warning_action' && item.kind === 'warning') {
    const sign = inLang(item.sign, lang);
    const call = callWho(item.action, lang);
    if (!sign) return `Para esa señal, su hoja dice: ${call}.`;
    return pick(lang, `Your paper says: if ${afterIf(sign)}, ${call}.`, `Su hoja dice: si ${afterIf(sign)}, ${call}.`);
  }
  if (kind === 'followup_when' && item.kind === 'followup') {
    const when = visitWhen(item, lang);
    return when ? pick(lang, `Your paper says ${when}.`, `Su hoja dice: ${when}.`) : pick(lang, 'Your paper does not give the day.', 'Su hoja no da el día.');
  }
  return pick(lang, 'Please look at this line with your nurse.', `Por favor, revise esta línea con ${nurse(lang)}.`);
}

const isClock = (part: string) => /^\d\d:\d\d$/.test(part);

/** What they got and the part the paper adds. Null when the parts are not ones we know how to say. */
function partlyLines(kind: QuestionKind, item: PlanItem, graded: Graded, lang: Lang): string[] | null {
  if (kind === 'medicine_when' && item.kind === 'medicine' && item.timesFrom === 'paper') {
    const got = graded.got.filter(isClock);
    const missing = graded.missing.filter(isClock);
    if (got.length === 0 || missing.length === 0 || got.length + missing.length !== graded.got.length + graded.missing.length) return null;
    const said = saidTimes(got, lang);
    return [
      pick(lang, `You said ${said}, and that is on your paper.`, `Usted dijo ${said}, y eso está en su hoja.`),
      pick(lang, `Your paper also says ${saidTimes(missing, lang)}.`, `Su hoja también dice ${atTimes(missing, lang)}.`),
    ];
  }
  if (kind === 'followup_when' && item.kind === 'followup' && item.date && item.time) {
    if (graded.got.includes('date') && graded.missing.includes('time')) {
      return [pick(lang, 'You have the day.', 'Tiene bien el día.'), pick(lang, `Your paper says it is ${sayAtTime(item.time, lang)}.`, `Su hoja dice que es ${sayAtTime(item.time, lang)}.`)];
    }
    if (graded.got.includes('time') && graded.missing.includes('date')) {
      const day = visitDay(item.date, lang);
      return [pick(lang, 'You have the time.', 'Tiene bien la hora.'), pick(lang, `Your paper says the day is ${day}.`, `Su hoja dice que el día es ${day}.`)];
    }
  }
  return null;
}

/** Words chosen by what did not fit, said before the paper's answer. Only facts from the paper. */
function before(kind: QuestionKind, item: PlanItem, clashes: Clash[], lang: Lang): string[] {
  const has = (clash: Clash) => clashes.includes(clash);
  if (kind === 'medicine_when' && item.kind === 'medicine') {
    return present([
      has('count') && item.times.length > 0 ? pick(lang, `Your paper says ${howOften(item.times.length, lang)}.`, `Su hoja dice ${howOften(item.times.length, lang)}.`) : null,
      has('routine') && !item.asNeeded ? pick(lang, 'Your paper says to take it every day.', 'Su hoja dice que la tome todos los días.') : null,
    ]);
  }
  if (kind === 'stop_which') {
    return present([
      has('takes_stopped') ? pick(lang, 'Your paper says to stop this one, not to keep taking it.', 'Su hoja dice que deje esta medicina, no que la siga tomando.') : null,
      has('keep_medicine') ? pick(lang, 'The medicine you named is one your paper says to keep taking.', 'La medicina que nombró es una que su hoja dice que siga tomando.') : null,
      has('ask_medicine')
        ? pick(lang, 'The medicine you named is on a line that was not clear. Please ask your nurse about it.', `La medicina que nombró está en una línea que no estaba clara. Pregúntele a ${nurse(lang)}.`)
        : null,
      has('other_medicine') ? pick(lang, 'The medicine you named is not on your paper.', 'La medicina que nombró no aparece en su hoja.') : null,
      has('all_medicines') ? pick(lang, 'Your paper does not say to stop all of your medicines.', 'Su hoja no dice que deje todas sus medicinas.') : null,
      has('no_medicine') ? pick(lang, 'Your paper does name a medicine to stop.', 'Su hoja sí nombra una medicina que debe dejar.') : null,
    ]);
  }
  return [];
}

/** Said after the paper's answer: the paper's own words that bear on the mix-up. */
function after(kind: QuestionKind, item: PlanItem, clashes: Clash[], lang: Lang): string[] {
  const has = (clash: Clash) => clashes.includes(clash);
  if (kind === 'medicine_when' && item.kind === 'medicine') {
    const food = foodLine(item, lang);
    const course = formatCourse(item, lang);
    return present([
      ...(has('time') || has('hour') ? item.notes.filter(aboutTiming).map((note) => noteLine(note, lang)) : []),
      has('food') && food ? pick(lang, `Your paper also says: ${food}`, `Su hoja también dice: ${food}`) : null,
      has('course') && course ? pick(lang, `Your paper says to take it ${course}.`, `Su hoja dice que la tome ${course}.`) : null,
    ]);
  }
  if (kind === 'stop_which' && item.kind === 'stop') {
    const reason = inLang(item.reason, lang);
    return reason ? [pick(lang, `Your paper says: ${reason}`, `Su hoja dice: ${reason}`)] : [];
  }
  return [];
}

const onTheList = (lang: Lang) => pick(lang, 'This goes on your list of things to ask your nurse.', `Esto va en su lista de preguntas para ${nurse(lang)}.`);

export function reply(question: Asked, graded: Graded, attemptNumber: number, items: PlanItem[], lang: Lang): { lines: Line[]; outcome: Outcome; next: boolean } {
  const say = writer();
  const lines = (texts: string[]) => texts.map((text) => say(text, question.itemId));
  const item = confirmedItem(items, question.itemId);
  if (!item) {
    return { lines: lines([pick(lang, "Let's leave this one for your nurse.", `Dejemos esta pregunta para ${nurse(lang)}.`), onTheList(lang)]), outcome: 'needs_help', next: true };
  }

  const { kind } = question;
  const answer = answerText(kind, item, lang);
  const asked = questionText(kind, item, items, lang);

  if (graded.verdict === 'right') {
    const first = attemptNumber <= 1;
    const yes = first ? pick(lang, 'Yes, that is right.', 'Sí, así es.') : pick(lang, 'Yes, you have it now.', 'Sí, ahora sí lo tiene.');
    return { lines: lines([yes, answer]), outcome: first ? 'first_try' : 'after_review', next: true };
  }

  // Two misses end the question. An answer we could not make out gets one more try than that, so the third attempt always ends it.
  if (attemptNumber >= 3 || (attemptNumber === 2 && graded.verdict !== 'unclear')) {
    return {
      lines: lines([pick(lang, 'Thank you for going over it with me.', 'Gracias por repasarlo conmigo.'), answer, ...after(kind, item, graded.clashes, lang), onTheList(lang)]),
      outcome: 'needs_help',
      next: true,
    };
  }

  const again = pick(lang, `Now you tell me. ${asked}`, `Ahora dígamelo usted. ${asked}`);
  let texts: string[];
  if (graded.verdict === 'unclear') {
    texts = [pick(lang, 'I did not quite catch that.', 'No le entendí bien.'), pick(lang, `Could you say it again, in other words? ${asked}`, `¿Me lo puede decir otra vez, con otras palabras? ${asked}`)];
  } else if (graded.verdict === 'help') {
    texts = [pick(lang, "That is all right. Let's look at your paper.", 'Está bien. Veamos su hoja.'), answer, again];
  } else if (graded.verdict === 'partly') {
    const part = graded.halfOpen ? null : partlyLines(kind, item, graded, lang);
    const told = part ?? [graded.halfOpen ? pick(lang, 'You have the hour.', 'Tiene bien la hora.') : pick(lang, 'You have part of it.', 'Tiene una parte.'), answer];
    texts = [...told, ...after(kind, item, graded.clashes, lang), pick(lang, `Now, can you say all of it? ${asked}`, `Ahora, ¿me lo puede decir completo? ${asked}`)];
  } else {
    texts = [
      pick(lang, "Thank you. Let's check that with your paper.", 'Gracias. Revisemos eso con su hoja.'),
      ...before(kind, item, graded.clashes, lang),
      answer,
      ...after(kind, item, graded.clashes, lang),
      again,
    ];
  }
  return { lines: lines(texts), outcome: 'pending', next: false };
}

/* ------------------------------------------------------------------ closing */

function topic(kind: QuestionKind, item: PlanItem | null, lang: Lang): string {
  if (kind === 'medicine_when' && item?.kind === 'medicine') return pick(lang, `When to take ${item.name}.`, `Cuándo tomar ${item.name}.`);
  if (kind === 'medicine_amount' && item?.kind === 'medicine') {
    const units = unitName(item.unit, 2, lang);
    return pick(lang, `How many ${units} of ${item.name} to take.`, `Cuántas ${units} de ${item.name} tomar.`);
  }
  if (kind === 'stop_which') return pick(lang, 'Which medicine to stop taking.', 'Qué medicina dejar de tomar.');
  if (kind === 'warning_action' && item?.kind === 'warning') {
    const sign = inLang(item.sign, lang);
    if (sign) return pick(lang, `What to do if ${afterIf(sign)}.`, `Qué hacer si ${afterIf(sign)}.`);
    return 'Qué hacer con una señal de alarma de su hoja.';
  }
  if (kind === 'followup_when') return pick(lang, 'When your next visit is.', 'Cuándo es su próxima cita.');
  return pick(lang, 'A line on your paper.', 'Una línea de su hoja.');
}

export function buildClosing(questions: (Asked & { outcome: Outcome })[], items: PlanItem[], lang: Lang): Line[] {
  const say = writer();
  const lines: Line[] = [say(pick(lang, 'Thank you for going over this with me.', 'Gracias por repasar esto conmigo.'), null)];
  // An unanswered question is one nobody checked, so it belongs with the misses.
  const missed = questions.filter((q) => q.outcome === 'needs_help' || q.outcome === 'pending');
  const unclearItems = unclear(items);

  if (questions.length > 0 && missed.length === 0) lines.push(say(pick(lang, 'You answered every question.', 'Contestó todas las preguntas.'), null));
  if (missed.length > 0 || unclearItems.length > 0) {
    lines.push(say(pick(lang, 'Please ask your nurse about these:', `Por favor, pregúntele a ${nurse(lang)} sobre esto:`), null));
    for (const q of missed) lines.push(say(topic(q.kind, confirmedItem(items, q.itemId), lang), q.itemId));
    for (const item of unclearItems) lines.push(say(pick(lang, 'A line on your paper that was not clear.', 'Una línea de su hoja que no estaba clara.'), item.id));
  }
  const card = pick(
    lang,
    'Next, we will put your plan on a card on your phone. It will show your next step.',
    'Ahora vamos a poner su plan en una tarjeta en su teléfono. Ahí verá su próximo paso.',
  );
  lines.push(say(card, null));
  return lines;
}
