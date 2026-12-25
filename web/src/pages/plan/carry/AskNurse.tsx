import { localize, medicineFullName, medicineNickname } from '../../../../../shared/format.ts';
import type { Lang } from '../../../../../shared/types.ts';
import { defineStrings, useLang, useStrings } from '../../../lib/lang.tsx';
import { PaperStrip } from '../../../paper/PaperStrip.tsx';
import { usePlan } from '../context.ts';
import { thingsToAsk, type Ask } from './asks.ts';

const strings = defineStrings(
  {
    title: 'Ask your nurse before you leave',
    how: 'Read these out loud, or show this screen.',
    when: (medicine: string) => `When to take ${medicine}`,
    amount: (medicine: string) => `How much of ${medicine} to take each time`,
    take: (medicine: string) => `How to take ${medicine}`,
    stop: 'Which medicine to stop taking',
    stopOne: (medicine: string) => `If you should stop taking ${medicine}`,
    warning: (sign: string) => `What to do if ${sign}`,
    visit: 'When your next visit is',
    line: (words: string) => `What this line means: ${words}`,
    hardToRead: 'That line was hard to read.',
    noTime: 'Your paper gives no clear time.',
    noAmount: 'Your paper gives no clear amount.',
    notSure: 'You were not sure about this line.',
    your: (nickname: string, name: string) => `your ${nickname} (${name})`,
  },
  {
    title: 'Demandez à votre infirmière avant de partir',
    how: 'Lisez ceci à voix haute ou montrez cet écran.',
    when: (medicine: string) => `À quelles heures prendre ${medicine}`,
    amount: (medicine: string) => `Quelle quantité prendre chaque fois\u00a0: ${medicine}`,
    take: (medicine: string) => `Comment prendre ${medicine}`,
    stop: 'Quel médicament arrêter',
    stopOne: (medicine: string) => `S’il faut arrêter ${medicine}`,
    warning: (sign: string) => `Quoi faire si\u00a0: ${sign}`,
    visit: 'Quand est votre prochain rendez-vous',
    line: (words: string) => `Ce que veut dire cette ligne\u00a0: ${words}`,
    hardToRead: 'Cette ligne était difficile à lire.',
    noTime: 'Votre feuille ne donne pas d’heure claire.',
    noAmount: 'Votre feuille ne donne pas de quantité claire.',
    notSure: 'Vous n’étiez pas sûr de cette ligne.',
    your: (nickname: string, name: string) => `votre ${nickname} (${name})`,
  },
);

/** "You have chest pain." becomes the end of "What to do if you have chest pain". */
function insideSentence(words: string): string {
  return words.charAt(0).toLowerCase() + words.slice(1).replace(/\.$/, '');
}

function wording({ item, kind }: Ask, t: (typeof strings)[Lang], lang: Lang): { ask: string; why: string | null } {
  if (item.kind === 'medicine') {
    const name = medicineFullName(item);
    const nickname = medicineNickname(item, lang);
    const medicine = nickname === item.name ? name : t.your(nickname, name);
    if (kind === 'medicine_amount') return { ask: t.amount(medicine), why: null };
    if (kind) return { ask: t.when(medicine), why: null };
    if (item.flag === 'missing_time') return { ask: t.when(medicine), why: t.noTime };
    if (item.flag === 'missing_amount') return { ask: t.amount(medicine), why: t.noAmount };
    return { ask: t.take(medicine), why: item.flag === null ? t.notSure : t.hardToRead };
  }
  const why = kind ? null : item.flag === null || item.flag === 'not_translated' ? t.notSure : t.hardToRead;
  if (item.kind === 'stop') return { ask: kind ? t.stop : t.stopOne(item.name), why };
  if (item.kind === 'warning') return { ask: t.warning(insideSentence(localize(item.sign, lang).text)), why };
  if (item.kind === 'followup') return { ask: t.visit, why };
  return { ask: t.line(localize(item.text, lang).text), why };
}

/** Each thing in words that can be read out, with the spot on the paper it is about. */
export function AskNurse({ photoUrl }: { photoUrl: string | null }) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const { plan } = usePlan();

  return (
    <section className="carry-ask" id="ask" aria-labelledby="ask-title">
      <h2 id="ask-title">{t.title}</h2>
      <p>{t.how}</p>
      <ul>
        {thingsToAsk(plan).map((one) => {
          const { ask, why } = wording(one, t, lang);
          return (
            <li key={`${one.item.id}:${one.kind}`}>
              <p>
                <strong>{ask}</strong> {why}
              </p>
              {plan.photo && <PaperStrip photo={plan.photo} url={photoUrl} item={one.item} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
