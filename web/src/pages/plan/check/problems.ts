/** What went wrong with an action, in words a person can act on, in the language on screen. */
import type { Lang } from '../../../../../shared/types.ts';
import type { ApiFailure } from '../../../lib/api.ts';
import { defineStrings } from '../../../lib/lang.tsx';

const strings = defineStrings(
  {
    offline: 'No connection right now. Nothing was lost. Try again in a moment.',
    slow_down: 'That was a lot in a short time. Wait a few minutes, then try again.',
    needs_edit: 'Part of this line is missing or unclear. Fix that part first.',
    not_checked: 'Some lines still need checking.',
    nothing_confirmed: 'At least one line has to match your paper before we go on.',
    not_current: 'Another question comes first. This page will catch up in a moment.',
    checkThe: (part: string) => `Please check the ${part}.`,
    onlyPrinted: 'Only what is printed on the paper can be corrected.',
    unknown: 'That did not work. Try again in a moment.',
  },
  {
    offline: 'Pas de connexion en ce moment. Rien n’est perdu. Réessayez dans un moment.',
    slow_down: 'C’était beaucoup en peu de temps. Attendez quelques minutes et réessayez.',
    needs_edit: 'Une partie de cette ligne manque ou n’est pas claire. Corrigez-la d’abord.',
    not_checked: 'Il reste des lignes à vérifier.',
    nothing_confirmed: 'Au moins une ligne doit concorder avec votre feuille pour continuer.',
    not_current: 'Il y a une autre question avant. La page se mettra à jour dans un moment.',
    checkThe: (part: string) => `Vérifiez\u00a0: ${part}.`,
    onlyPrinted: 'On ne peut corriger que ce qui est imprimé sur la feuille.',
    unknown: 'Cela n’a pas fonctionné. Réessayez dans un moment.',
  },
);

/** The server names the part it refused in English, for example "Please check the last day." */
const PARTS: Record<string, string> = {
  name: 'le nom',
  strength: 'la force',
  amount: 'la quantité',
  unit: 'l’unité',
  times: 'les heures',
  days: 'le nombre de jours',
  'last day': 'le dernier jour',
  food: 'la nourriture',
  '"only when needed"': '« seulement au besoin »',
  words: 'les mots',
  reason: 'la raison',
  action: 'quoi faire',
  date: 'la date',
  time: 'l’heure',
  place: 'le lieu',
  phone: 'le téléphone',
};

export function problemText(failure: ApiFailure, lang: Lang): string {
  const t = strings[lang];
  if (failure.code === 'bad_edit') {
    const part = /^Please check the (.+)\.$/.exec(failure.message)?.[1];
    if (!part) return t.onlyPrinted;
    return lang === 'en' ? failure.message : t.checkThe(PARTS[part] ?? 'ce que vous avez écrit');
  }
  if (failure.status === 429) return t.slow_down;
  const known = ['offline', 'needs_edit', 'not_checked', 'nothing_confirmed', 'not_current'] as const;
  const code = known.find((one) => one === failure.code);
  return code ? t[code] : t.unknown;
}
