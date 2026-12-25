/**
 * Spanish for the plain phrases going-home papers use. A model never translates: what the voice says in
 * Spanish has to come from words a person wrote and checked. A sentence that is not here keeps `es: null`,
 * and the screen shows the English and says so.
 */
import type { Localized } from '../../shared/types.ts';
import { sentences } from './text.ts';

type Rule = [RegExp, (m: RegExpExecArray) => string];

const plural = (n: string, one: string, many: string) => (n === '1' ? one : many);

/** What a pill is for. Objects take their article, as in "pastilla para el corazón". */
const FOR: Record<string, string> = {
  water: 'el agua',
  heart: 'el corazón',
  cholesterol: 'el colesterol',
  'blood pressure': 'la presión',
  pressure: 'la presión',
  pain: 'el dolor',
  sugar: 'el azúcar',
  diabetes: 'la diabetes',
  stomach: 'el estómago',
  thyroid: 'la tiroides',
  sleep: 'dormir',
  nerves: 'los nervios',
  anxiety: 'la ansiedad',
  lungs: 'los pulmones',
  breathing: 'respirar',
  infection: 'la infección',
  swelling: 'la hinchazón',
  gout: 'la gota',
  nausea: 'las náuseas',
  allergies: 'las alergias',
};

const THING: Record<string, string> = {
  pill: 'pastilla',
  pills: 'pastillas',
  tablet: 'pastilla',
  medicine: 'medicina',
  shot: 'inyección',
  inhaler: 'inhalador',
  'eye drops': 'gotas para los ojos',
  antibiotic: 'antibiótico',
  steroid: 'esteroide',
  'blood thinner': 'anticoagulante',
  'water pill': 'pastilla para el agua',
  diuretic: 'diurético',
  'pain reliever': 'analgésico',
  vitamin: 'vitamina',
};

const forWhat = Object.keys(FOR).join('|');
const things = Object.keys(THING)
  .toSorted((a, b) => b.length - a.length)
  .join('|');

const PURPOSES: Rule[] = [
  [new RegExp(`^(${forWhat}) (pills?|tablet|medicine|shot|inhaler)$`, 'i'), (m) => `${THING[m[2]!.toLowerCase()]} para ${FOR[m[1]!.toLowerCase()]}`],
  [new RegExp(`^(${things}) for (?:your |the )?(${forWhat})$`, 'i'), (m) => `${THING[m[1]!.toLowerCase()]} para ${FOR[m[2]!.toLowerCase()]}`],
  [new RegExp(`^(${things})$`, 'i'), (m) => THING[m[1]!.toLowerCase()]!],
];

/** Medicine names that are spelled differently in Spanish. Anything else stays as printed. */
const SPANISH_NAMES: Record<string, string> = {
  prednisone: 'prednisona',
  aspirin: 'aspirina',
  ibuprofen: 'ibuprofeno',
  naproxen: 'naproxeno',
  acetaminophen: 'acetaminofén',
  warfarin: 'warfarina',
  furosemide: 'furosemida',
  metformin: 'metformina',
  insulin: 'insulina',
  digoxin: 'digoxina',
};

const medicine = (name: string) => SPANISH_NAMES[name.toLowerCase()] ?? name;

const SENTENCES: Rule[] = [
  // With one medicine
  [/^Do not take it at bedtime\.?$/i, () => 'No la tome a la hora de dormir.'],
  [/^Do not take it (?:at night|in the evening)\.?$/i, () => 'No la tome de noche.'],
  [/^Drink a full glass of water with it\.?$/i, () => 'Tómela con un vaso lleno de agua.'],
  [/^Do not lie down for (\d+) minutes after(?: taking it)?\.?$/i, (m) => `No se acueste durante ${m[1]} minutos después de tomarla.`],
  [/^Do not drink alcohol(?: with it)?\.?$/i, () => 'No tome alcohol.'],
  [/^Do not crush or chew it\.?$/i, () => 'No la triture ni la mastique.'],
  [/^Swallow it whole\.?$/i, () => 'Tráguela entera.'],
  [/^It (?:may|can) make you dizzy\.?$/i, () => 'Puede causarle mareos.'],
  [/^It (?:may|can) make you sleepy\.?$/i, () => 'Puede darle sueño.'],
  [/^Stand up slowly\.?$/i, () => 'Levántese despacio.'],
  [/^Finish all of it,? even if you feel better\.?$/i, () => 'Tómela toda, aunque se sienta mejor.'],
  [/^Do not stop taking it on your own\.?$/i, () => 'No deje de tomarla por su cuenta.'],
  [/^Stay out of the sun\.?$/i, () => 'Evite el sol.'],
  // Why to stop one
  [/^It can make your body hold (?:fluid|water)\.?$/i, () => 'Puede hacer que su cuerpo retenga líquido.'],
  [/^It can hurt your stomach with (\w+)\.?$/i, (m) => `Puede dañarle el estómago si la toma con ${medicine(m[1]!)}.`],
  [/^It can hurt your stomach\.?$/i, () => 'Puede dañarle el estómago.'],
  [/^It can hurt your kidneys\.?$/i, () => 'Puede dañarle los riñones.'],
  [/^It can raise your blood pressure\.?$/i, () => 'Puede subirle la presión.'],
  [/^It can cause bleeding\.?$/i, () => 'Puede causar sangrado.'],
  [/^You do not need it any ?more\.?$/i, () => 'Ya no la necesita.'],
  [/^It does the same thing as (\w+)\.?$/i, (m) => `Hace lo mismo que ${medicine(m[1]!)}.`],
  // Every day
  [/^Weigh yourself every morning before breakfast\.?$/i, () => 'Pésese cada mañana antes del desayuno.'],
  [/^Weigh yourself every morning\.?$/i, () => 'Pésese cada mañana.'],
  [/^Write it down\.?$/i, () => 'Anótelo.'],
  [/^Drink (\d+) glass(?:es)? of water(?: a day)?\.?$/i, (m) => `Tome ${m[1]} ${plural(m[1]!, 'vaso', 'vasos')} de agua.`],
  [/^Drink no more than (\d+) cups of fluid a day\.?$/i, (m) => `No tome más de ${m[1]} tazas de líquido al día.`],
  [/^Eat less salt\.?$/i, () => 'Coma menos sal.'],
  [/^Walk for (\d+) minutes\.?$/i, (m) => `Camine durante ${m[1]} minutos.`],
  [/^Check your blood pressure\.?$/i, () => 'Tómese la presión.'],
  [/^Use your inhaler as you were shown\.?$/i, () => 'Use su inhalador como le enseñaron.'],
  // Warning signs, written to follow "Call if"
  [
    /^You gain (\d+) pounds? or more in (\d+) days?,? or (\d+) pounds? in (\d+) weeks?\.?$/i,
    (m) =>
      `Sube ${m[1]} ${plural(m[1]!, 'libra', 'libras')} o más en ${m[2]} ${plural(m[2]!, 'día', 'días')}, o ${m[3]} ${plural(m[3]!, 'libra', 'libras')} en ${m[4]} ${plural(m[4]!, 'semana', 'semanas')}.`,
  ],
  [/^Your feet or legs swell more than usual\.?$/i, () => 'Se le hinchan los pies o las piernas más de lo normal.'],
  [/^You have chest pain\.?$/i, () => 'Tiene dolor en el pecho.'],
  [/^You cannot catch your breath while resting\.?$/i, () => 'Le falta el aire aunque esté en reposo.'],
  [/^You cannot catch your breath\.?$/i, () => 'Le falta el aire.'],
  [/^You have a fever (?:above|over|of more than) (\d+(?:\.\d+)?) ?(?:°\s?)?F\.?$/i, (m) => `Tiene fiebre de más de ${m[1]} °F.`],
  [/^You cough up more mucus than before\.?$/i, () => 'Tose y saca más flema que antes.'],
  [/^Your lips turn blue\.?$/i, () => 'Se le ponen los labios azules.'],
  [/^Your lips or fingers turn blue\.?$/i, () => 'Se le ponen los labios o los dedos azules.'],
  [/^You faint\.?$/i, () => 'Se desmaya.'],
  [/^You feel dizzy\.?$/i, () => 'Tiene mareos.'],
  [/^You cough up blood\.?$/i, () => 'Tose sangre.'],
  [/^You have a rash\.?$/i, () => 'Le sale un sarpullido.'],
  [/^Your heart beats very fast\.?$/i, () => 'El corazón le late muy rápido.'],
  [/^You are confused\.?$/i, () => 'Se siente confundido o confundida.'],
];

function translate(rules: Rule[], text: string): string | null {
  for (const [pattern, write] of rules) {
    const m = pattern.exec(text.trim());
    if (m) return write(m);
  }
  return null;
}

/** "water pill" in both languages. */
export const purpose = (en: string): Localized => ({ en, es: translate(PURPOSES, en) });

/** A sentence or a few, in both languages. Spanish only when every sentence is known. */
export function localize(en: string): Localized {
  const parts = sentences(en).map((s) => translate(SENTENCES, s));
  return { en, es: parts.length > 0 && parts.every((p) => p !== null) ? parts.join(' ') : null };
}
