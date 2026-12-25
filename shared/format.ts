/** Times, amounts and dates written the way people say them, in both languages. */
import type { DoseUnit, Lang, Localized, MedicineItem, PlanItem } from './types.ts';

export type DayPart = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
}

export function dayPart(hhmm: string): DayPart {
  const m = minutesOf(hhmm);
  if (m >= 4 * 60 && m < 12 * 60) return 'morning';
  if (m === 12 * 60) return 'noon';
  if (m > 12 * 60 && m < 17 * 60) return 'afternoon';
  if (m >= 17 * 60 && m < 20 * 60 + 30) return 'evening';
  return 'night';
}

/** For the screen and the card: "2:00 PM", "2:00 p. m." */
export function formatTime(hhmm: string, lang: Lang): string {
  const m = minutesOf(hhmm);
  const h = Math.floor(m / 60);
  const minutes = String(m % 60).padStart(2, '0');
  const suffix = lang === 'en' ? (h < 12 ? 'AM' : 'PM') : h < 12 ? 'a. m.' : 'p. m.';
  return `${h % 12 === 0 ? 12 : h % 12}:${minutes} ${suffix}`;
}

/** For the voice: "2 in the afternoon", "las 2 de la tarde". */
export function sayTime(hhmm: string, lang: Lang): string {
  const m = minutesOf(hhmm);
  const h = Math.floor(m / 60);
  const hour = h % 12 === 0 ? 12 : h % 12;
  const minute = m % 60;
  const clock = minute === 0 ? `${hour}` : `${hour}:${String(minute).padStart(2, '0')}`;
  const part = dayPart(hhmm);
  if (lang === 'en') {
    if (part === 'noon') return 'noon';
    if (m === 0) return 'midnight';
    const when = { morning: 'in the morning', afternoon: 'in the afternoon', evening: 'in the evening', night: 'at night' }[part];
    return h < 4 ? `${clock} in the morning` : `${clock} ${when}`;
  }
  if (part === 'noon') return 'el mediodía';
  if (m === 0) return 'la medianoche';
  const article = hour === 1 ? 'la' : 'las';
  // In Spanish the evening is still "la tarde" until it gets dark, then "la noche".
  const when = h < 4 ? 'de la madrugada' : part === 'morning' ? 'de la mañana' : m < 19 * 60 ? 'de la tarde' : 'de la noche';
  return `${article} ${clock} ${when}`;
}

/** "at 2 in the afternoon", "a las 2 de la tarde", "al mediodía". */
export function sayAtTime(hhmm: string, lang: Lang): string {
  const said = sayTime(hhmm, lang);
  if (lang === 'en') return `at ${said}`;
  return said.startsWith('el ') ? `al ${said.slice(3)}` : `a ${said}`;
}

const units: Record<DoseUnit, Record<Lang, [one: string, many: string, half: string]>> = {
  tablet: { en: ['tablet', 'tablets', 'half a tablet'], es: ['tableta', 'tabletas', 'media tableta'] },
  capsule: { en: ['capsule', 'capsules', 'half a capsule'], es: ['cápsula', 'cápsulas', 'media cápsula'] },
  ml: { en: ['mL', 'mL', '0.5 mL'], es: ['ml', 'ml', '0.5 ml'] },
  puff: { en: ['puff', 'puffs', 'half a puff'], es: ['inhalación', 'inhalaciones', 'media inhalación'] },
  drop: { en: ['drop', 'drops', 'half a drop'], es: ['gota', 'gotas', 'media gota'] },
  unit: { en: ['unit', 'units', 'half a unit'], es: ['unidad', 'unidades', 'media unidad'] },
  patch: { en: ['patch', 'patches', 'half a patch'], es: ['parche', 'parches', 'medio parche'] },
  dose: { en: ['dose', 'doses', 'half a dose'], es: ['dosis', 'dosis', 'media dosis'] },
};

export function unitName(unit: DoseUnit, count: number, lang: Lang): string {
  const [one, many] = units[unit][lang];
  return count === 1 ? one : many;
}

/** "1 tablet", "half a tablet", "1 and a half tablets", "2 tabletas". Null when the amount is unknown. */
export function formatDose(amount: number | null, unit: DoseUnit, lang: Lang): string | null {
  if (amount === null) return null;
  const [one, many, half] = units[unit][lang];
  if (amount === 0.5) return half;
  const whole = Math.floor(amount);
  if (amount - whole === 0.5 && unit !== 'ml') {
    if (lang === 'en') return `${whole} and a half ${many}`;
    const masculine = unit === 'patch';
    return `${whole} ${whole === 1 ? one : many} y ${masculine ? 'medio' : 'media'}`;
  }
  return `${amount} ${amount === 1 ? one : many}`;
}

/** "Thursday, January 14", "jueves 14 de enero". Takes a plain calendar date, so no time zone is involved. */
export function formatDate(date: string, lang: Lang): string {
  const d = new Date(`${date}T12:00:00Z`);
  const options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' };
  const text = d.toLocaleDateString(lang === 'en' ? 'en-US' : 'es-US', options);
  return lang === 'es' ? text.replace(',', '') : text;
}

/** How long to keep taking it: "for 5 days", "until Wednesday, January 13". Null when the paper gives no end. */
export function formatCourse(item: Pick<MedicineItem, 'days' | 'lastDay'>, lang: Lang): string | null {
  if (item.lastDay) return lang === 'en' ? `until ${formatDate(item.lastDay, lang)}` : `hasta el ${formatDate(item.lastDay, lang)}`;
  if (!item.days) return null;
  if (lang === 'en') return `for ${item.days} ${item.days === 1 ? 'day' : 'days'}`;
  return `durante ${item.days} ${item.days === 1 ? 'día' : 'días'}`;
}

/** The clock time and calendar date of an instant in a time zone. */
export function clockIn(iso: string, timezone: string): { time: string; date: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { time: `${get('hour')}:${get('minute')}`, date: `${get('year')}-${get('month')}-${get('day')}` };
}

/** "a, b and c", "a, b y c" (and "e" before an i sound). */
export function joinList(parts: string[], lang: Lang): string {
  if (parts.length < 2) return parts[0] ?? '';
  const last = parts.at(-1)!;
  const and = lang === 'en' ? 'and' : /^h?i(?!e)/i.test(last) ? 'e' : 'y';
  return `${parts.slice(0, -1).join(', ')} ${and} ${last}`;
}

/** The text to show, and whether it is really in that language. */
export function localize(text: Localized, lang: Lang): { text: string; translated: boolean } {
  if (lang === 'en') return { text: text.en, translated: true };
  return text.es === null ? { text: text.en, translated: false } : { text: text.es, translated: true };
}

/** What people call it: "water pill" when the paper says so, otherwise the printed name. */
export function medicineNickname(item: MedicineItem, lang: Lang): string {
  return item.purpose ? localize(item.purpose, lang).text : item.name;
}

/** "Furosemide 40 mg" */
export function medicineFullName(item: MedicineItem): string {
  return item.strength ? `${item.name} ${item.strength}` : item.name;
}

export function isKind<K extends PlanItem['kind']>(kind: K) {
  return (item: PlanItem): item is Extract<PlanItem, { kind: K }> => item.kind === kind;
}
