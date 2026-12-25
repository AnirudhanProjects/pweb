/** The sample paper on the start page, and what the app makes of four of its lines. */
import { formatDate, formatTime, joinList, localize, medicineNickname } from '../../../../shared/format.ts';
import type { FollowupItem, Lang, Mark, MedicineItem, Photo, PlanItem, StopItem, WarningItem } from '../../../../shared/types.ts';
import type { IconName } from '../../ui/Icon.tsx';
import heart from '../../../../demo/photos/heart.jpg';

export const samplePhoto: Photo = { width: 1575, height: 2100, source: { kind: 'local', url: heart } };

const mark = (x: number, y: number, w: number, h: number, drop: number): Mark => ({ x, y, w, h, drop });

function line<T extends PlanItem>(item: Omit<T, 'box' | 'status' | 'flag' | 'edited'>): T {
  return { ...item, box: null, status: 'unconfirmed', flag: null, edited: false } as T;
}

/** In the order they are printed, so the paper only ever moves one way. */
export const sampleItems: PlanItem[] = [
  line<MedicineItem>({
    id: 'water-pill',
    kind: 'medicine',
    sourceText: 'Furosemide 40 mg (water pill). Take 1 tablet by mouth 2 times a day, at 8:00 AM and 2:00 PM. Do not take it at bedtime.',
    marks: [mark(0.1117, 0.2867, 0.2749, 0.0126, -0.0058), mark(0.1111, 0.3068, 0.534, 0.0104, -0.011), mark(0.1124, 0.3281, 0.2108, 0.0102, -0.0043)],
    name: 'Furosemide',
    strength: '40 mg',
    purpose: { en: 'water pill', fr: 'pilule pour l’eau' },
    amount: 1,
    unit: 'tablet',
    times: ['08:00', '14:00'],
    timesFrom: 'paper',
    asNeeded: false,
    days: null,
    lastDay: null,
    food: null,
    notes: [{ en: 'Do not take it at bedtime.', fr: 'Ne le prenez pas au coucher.' }],
    change: 'changed',
  }),
  line<StopItem>({
    id: 'stop',
    kind: 'stop',
    sourceText: 'Ibuprofen (Advil, Motrin). It can make your body hold fluid.',
    marks: [mark(0.1124, 0.5047, 0.499, 0.0128, -0.009)],
    name: 'Ibuprofen',
    aliases: ['Advil', 'Motrin'],
    reason: { en: 'It can make your body hold fluid.', fr: 'Il peut faire que votre corps retienne du liquide.' },
  }),
  line<WarningItem>({
    id: 'danger',
    kind: 'warning',
    sourceText: 'Call 911 if you have chest pain.',
    marks: [mark(0.1111, 0.7233, 0.1816, 0.0108, -0.0033)],
    sign: { en: 'You have chest pain.', fr: 'Vous avez une douleur à la poitrine.' },
    action: 'call_911',
  }),
  line<FollowupItem>({
    id: 'visit',
    kind: 'followup',
    sourceText: 'Dr. Okafor, Heart Clinic. Thursday, January 14, 2027 at 10:30 AM.',
    marks: [mark(0.1105, 0.8126, 0.5822, 0.0124, -0.009)],
    who: 'Dr. Okafor',
    date: '2027-01-14',
    time: '10:30',
    place: 'Heart Clinic',
    phone: null,
  }),
];

export interface Plain {
  icon: IconName;
  /** Stop and danger are written with the red pen. */
  red: boolean;
  main: string;
  more: string | null;
}

/** "You have chest pain." to "you have chest pain", so it can follow "if". */
const clause = (text: string) => text.charAt(0).toLowerCase() + text.slice(1).replace(/\.$/, '');

/** The plain sentence for one line of the paper. */
export function plainly(item: PlanItem, lang: Lang): Plain {
  const en = lang === 'en';
  switch (item.kind) {
    case 'medicine': {
      const times = joinList(item.times.map((time) => formatTime(time, lang)), lang);
      const name = medicineNickname(item, lang);
      return {
        icon: 'pill',
        red: false,
        main: en ? `Your ${name}: ${times}.` : `Votre ${name}\u00a0: ${times}`,
        more: item.notes[0] ? localize(item.notes[0], lang).text : null,
      };
    }
    case 'stop': {
      const names = joinList(item.aliases, lang);
      return {
        icon: 'stop',
        red: true,
        main: en ? `Stop taking ${item.name}.` : `Arrêtez de prendre ${item.name}.`,
        more: en ? `It is also sold as ${names}.` : `Aussi vendu sous le nom ${names}.`,
      };
    }
    case 'warning': {
      const sign = clause(localize(item.sign, lang).text);
      return { icon: 'phoneCall', red: true, main: en ? `Call 911 if ${sign}.` : `Appelez le 911 si ${sign}.`, more: null };
    }
    case 'followup': {
      const date = item.date ? formatDate(item.date, lang) : '';
      const time = item.time ? formatTime(item.time, lang) : '';
      return {
        icon: 'calendar',
        red: false,
        main: en ? `Your next visit: ${date} at ${time}.` : `Votre prochain rendez-vous\u00a0: ${date} à ${time}.`,
        more: [item.who, item.place].filter(Boolean).join(', '),
      };
    }
    case 'care':
      return { icon: 'paper', red: false, main: localize(item.text, lang).text, more: null };
  }
}
