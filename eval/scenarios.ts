/**
 * The two sample papers from docs/CONTRACT.md as confirmed items, the way they stand once a
 * person has checked every line. Used to grade the answer sets and by the teach-back tests.
 */
import type { CareItem, FollowupItem, Localized, MedicineItem, PlanItem, StopItem, WarningItem } from '../shared/types.ts';

export type ScenarioName = 'heart' | 'stained';

const confirmed = { box: null, status: 'confirmed', flag: null, edited: false } as const;

const text = (en: string, fr: string): Localized => ({ en, fr });

type MedicineFacts = Pick<MedicineItem, 'id' | 'sourceText' | 'name' | 'strength' | 'purpose' | 'times' | 'change'> & Partial<MedicineItem>;

const medicine = (item: MedicineFacts): MedicineItem => ({
  ...confirmed,
  kind: 'medicine',
  amount: 1,
  unit: 'tablet',
  timesFrom: 'paper',
  asNeeded: false,
  days: null,
  lastDay: null,
  food: null,
  notes: [],
  ...item,
});

const stop = (item: Pick<StopItem, 'id' | 'sourceText' | 'name' | 'aliases' | 'reason'>): StopItem => ({ ...confirmed, kind: 'stop', ...item });

const warning = (id: string, action: WarningItem['action'], sign: Localized): WarningItem => ({
  ...confirmed,
  id,
  sourceText: sign.en,
  kind: 'warning',
  action,
  sign,
});

const care = (id: string, words: Localized): CareItem => ({ ...confirmed, id, sourceText: words.en, kind: 'care', text: words, times: [] });

const visit = (item: Pick<FollowupItem, 'sourceText' | 'who' | 'date' | 'time'>): FollowupItem => ({
  ...confirmed,
  id: 'visit',
  kind: 'followup',
  place: null,
  phone: null,
  ...item,
});

const heart: PlanItem[] = [
  medicine({
    id: 'furosemide',
    sourceText:
      'Furosemide 40 mg (water pill) CHANGED Take 1 tablet by mouth 2 times a day, at 8:00 AM and 2:00 PM. Do not take it at bedtime.',
    name: 'Furosemide',
    strength: '40 mg',
    purpose: text('water pill', 'pilule pour l’eau'),
    times: ['08:00', '14:00'],
    notes: [text('Do not take it at bedtime.', 'Ne le prenez pas au coucher.')],
    change: 'changed',
  }),
  medicine({
    id: 'metoprolol',
    sourceText: 'Metoprolol succinate 25 mg (heart pill) NEW Take 1 tablet by mouth once a day at 8:00 AM. Take with food.',
    name: 'Metoprolol succinate',
    strength: '25 mg',
    purpose: text('heart pill', 'pilule pour le cœur'),
    times: ['08:00'],
    food: 'with',
    change: 'new',
  }),
  medicine({
    id: 'atorvastatin',
    sourceText: 'Atorvastatin 20 mg (cholesterol pill) SAME Take 1 tablet by mouth once a day at 9:00 PM.',
    name: 'Atorvastatin',
    strength: '20 mg',
    purpose: text('cholesterol pill', 'pilule pour le cholestérol'),
    times: ['21:00'],
    change: 'same',
  }),
  stop({
    id: 'ibuprofen',
    sourceText: 'Ibuprofen (Advil, Motrin). It can make your body hold fluid.',
    name: 'Ibuprofen',
    aliases: ['Advil', 'Motrin'],
    reason: text('It can make your body hold fluid.', 'Il peut faire que votre corps retienne du liquide.'),
  }),
  care('weigh', text('Weigh yourself every morning before breakfast. Write it down.', 'Pesez-vous chaque matin avant le déjeuner. Notez-le.')),
  warning(
    'weight',
    'call_clinic',
    text('You gain 3 pounds or more in 1 day, or 5 pounds in 1 week.', 'Vous prenez 3 livres ou plus en 1 jour, ou 5 livres en 1 semaine.'),
  ),
  warning('swelling', 'call_clinic', text('Your feet or legs swell more than usual.', 'Vos pieds ou vos jambes enflent plus que d’habitude.')),
  warning('chest', 'call_911', text('You have chest pain.', 'Vous avez une douleur à la poitrine.')),
  warning('breath', 'call_911', text('You cannot catch your breath while resting.', 'Vous manquez de souffle même au repos.')),
  visit({
    sourceText: 'Dr. Okafor, Heart Clinic. Thursday, January 14, 2027 at 10:30 AM.',
    who: 'Dr. Okafor, Heart Clinic',
    date: '2027-01-14',
    time: '10:30',
  }),
];

const stained: PlanItem[] = [
  medicine({
    id: 'doxycycline',
    sourceText:
      'Doxycycline 100 mg (antibiotic) NEW Take 1 capsule by mouth 2 times a day, at 9:00 AM and 9:00 PM, for 5 days. Take with food. Drink a full glass of water with it. Do not lie down for 30 minutes after.',
    name: 'Doxycycline',
    strength: '100 mg',
    purpose: text('antibiotic', 'antibiotique'),
    unit: 'capsule',
    times: ['09:00', '21:00'],
    days: 5,
    food: 'with',
    notes: [
      text('Drink a full glass of water with it.', 'Prenez-le avec un grand verre d’eau.'),
      text('Do not lie down for 30 minutes after.', 'Ne vous allongez pas pendant 30 minutes après.'),
    ],
    change: 'new',
  }),
  medicine({
    id: 'lisinopril',
    sourceText: 'Lisinopril 10 mg (blood pressure pill) SAME Take 1 tablet by mouth every morning.',
    name: 'Lisinopril',
    strength: '10 mg',
    purpose: text('blood pressure pill', 'pilule pour la pression'),
    times: ['08:00'],
    timesFrom: 'suggested',
    change: 'same',
  }),
  medicine({
    id: 'prednisone',
    sourceText: 'Prednisone 20 mg (steroid for your lungs) NEW Take by mouth once a day at 8:00 AM, for 5 days. Take with food.',
    edited: true,
    name: 'Prednisone',
    strength: '20 mg',
    purpose: text('steroid for your lungs', 'stéroïde pour les poumons'),
    amount: 2,
    times: ['08:00'],
    days: 5,
    food: 'with',
    change: 'new',
  }),
  stop({
    id: 'naproxen',
    sourceText: 'Naproxen (Aleve). It can hurt your stomach with prednisone.',
    name: 'Naproxen',
    aliases: ['Aleve'],
    reason: text('It can hurt your stomach with prednisone.', 'Avec la prednisone, il peut abîmer votre estomac.'),
  }),
  care('water', text('Drink 6 glasses of water.', 'Buvez 6 verres d’eau.')),
  warning('fever', 'call_clinic', text('You have a fever above 101 F.', 'Vous avez une fièvre de plus de 101 F.')),
  warning('mucus', 'call_clinic', text('You cough up more mucus than before.', 'Vous crachez plus de glaires qu’avant.')),
  warning('lips', 'call_911', text('Your lips turn blue.', 'Vos lèvres deviennent bleues.')),
  warning('breath', 'call_911', text('You cannot catch your breath while resting.', 'Vous manquez de souffle même au repos.')),
  visit({
    sourceText: 'Dr. Lindqvist, Lung Clinic. Friday, January 15, 2027 at 2:15 PM.',
    who: 'Dr. Lindqvist, Lung Clinic',
    date: '2027-01-15',
    time: '14:15',
  }),
];

export const scenarios: Record<ScenarioName, PlanItem[]> = { heart, stained };
