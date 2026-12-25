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
    offline: 'No hay conexión en este momento. No se perdió nada. Pruebe otra vez en un momento.',
    slow_down: 'Fue mucho en poco tiempo. Espere unos minutos y pruebe otra vez.',
    needs_edit: 'Falta una parte de esta línea o no está clara. Corrija esa parte primero.',
    not_checked: 'Todavía hay líneas por revisar.',
    nothing_confirmed: 'Al menos una línea tiene que coincidir con su papel para seguir.',
    not_current: 'Hay otra pregunta antes. Esta página se pondrá al día en un momento.',
    checkThe: (part: string) => `Revise ${part}.`,
    onlyPrinted: 'Solo se puede corregir lo que está impreso en el papel.',
    unknown: 'Eso no funcionó. Pruebe otra vez en un momento.',
  },
);

/** The server names the part it refused in English, for example "Please check the last day." */
const PARTS: Record<string, string> = {
  name: 'el nombre',
  strength: 'la dosis',
  amount: 'la cantidad',
  unit: 'la unidad',
  times: 'las horas',
  days: 'los días',
  'last day': 'el último día',
  food: 'la comida',
  '"only when needed"': '“solo cuando la necesite”',
  words: 'las palabras',
  reason: 'el motivo',
  action: 'qué hacer',
  date: 'la fecha',
  time: 'la hora',
  place: 'el lugar',
  phone: 'el teléfono',
};

export function problemText(failure: ApiFailure, lang: Lang): string {
  const t = strings[lang];
  if (failure.code === 'bad_edit') {
    const part = /^Please check the (.+)\.$/.exec(failure.message)?.[1];
    if (!part) return t.onlyPrinted;
    return lang === 'en' ? failure.message : t.checkThe(PARTS[part] ?? 'lo que escribió');
  }
  if (failure.status === 429) return t.slow_down;
  const known = ['offline', 'needs_edit', 'not_checked', 'nothing_confirmed', 'not_current'] as const;
  const code = known.find((one) => one === failure.code);
  return code ? t[code] : t.unknown;
}
