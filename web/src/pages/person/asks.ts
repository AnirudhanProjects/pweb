/** What a nurse should still go over: answers that did not land, and lines nobody could read. */
import { localize, medicineNickname } from '../../../../shared/format.ts';
import type { Lang, Outcome, PersonView, PlanItem, QuestionKind } from '../../../../shared/types.ts';
import { defineStrings } from '../../lib/lang.tsx';

const strings = defineStrings(
  {
    when: (medicine: string) => `When to take ${medicine}`,
    amount: (medicine: string) => `How much ${medicine} to take each time`,
    stop: 'Which medicine to stop taking',
    warning: (sign: string) => `What to do if ${sign}`,
    visit: 'When the next visit is',
    line: 'This line was not clear on the paper',
    the: (nickname: string) => `the ${nickname}`,
    first_try: 'Said it back right the first time',
    after_review: 'Got it after hearing it again',
    needs_help: 'Still unsure. Go over this together.',
    pending: 'Not asked',
  },
  {
    when: (medicine: string) => `A qué horas tomar ${medicine}`,
    amount: (medicine: string) => `Cuánto tomar cada vez de ${medicine}`,
    stop: 'Qué medicina debe dejar de tomar',
    warning: (sign: string) => `Qué hacer si ${sign}`,
    visit: 'Cuándo es la próxima cita',
    line: 'Esta línea no estaba clara en el papel',
    the: (nickname: string) => `su ${nickname}`,
    first_try: 'Lo dijo bien la primera vez',
    after_review: 'Lo entendió al escucharlo otra vez',
    needs_help: 'Todavía no está seguro. Repásenlo juntos.',
    pending: 'No se preguntó',
  },
);

/** "You have chest pain." becomes the end of "What to do if you have chest pain". */
const insideSentence = (words: string) => words.charAt(0).toLowerCase() + words.slice(1).replace(/\.$/, '');

/** The question that was asked, in words a helper can repeat. */
export function questionWords(kind: QuestionKind, item: PlanItem | undefined, lang: Lang): string {
  const t = strings[lang];
  const nickname = item?.kind === 'medicine' ? medicineNickname(item, lang) : '';
  const medicine = item?.kind === 'medicine' && nickname !== item.name ? t.the(nickname) : nickname;
  if (kind === 'medicine_when') return t.when(medicine);
  if (kind === 'medicine_amount') return t.amount(medicine);
  if (kind === 'stop_which') return t.stop;
  if (kind === 'warning_action' && item?.kind === 'warning') return t.warning(insideSentence(localize(item.sign, lang).text));
  return t.visit;
}

export const outcomeWords = (outcome: Outcome, lang: Lang): string => strings[lang][outcome];

export interface Ask {
  key: string;
  /** What to ask about. */
  words: string;
  item: PlanItem | null;
  /** A line the person could not read, rather than an answer that did not land. */
  unclear: boolean;
}

export function asksOf(view: Pick<PersonView, 'items' | 'understanding'>, lang: Lang): Ask[] {
  const t = strings[lang];
  const asks: Ask[] = view.understanding
    .filter((q) => q.outcome === 'needs_help')
    .map((q) => {
      const item = view.items.find((one) => one.id === q.itemId) ?? null;
      return { key: q.questionId, words: questionWords(q.kind, item ?? undefined, lang), item, unclear: false };
    });
  for (const item of view.items) if (item.status === 'ask') asks.push({ key: item.id, words: t.line, item, unclear: true });
  return asks;
}
