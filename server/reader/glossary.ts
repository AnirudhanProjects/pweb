/**
 * French for the plain phrases going-home papers use. A model never translates: what the voice says in
 * French has to come from words a person wrote and checked. A sentence that is not here keeps `fr: null`,
 * and the screen shows the English and says so.
 */
import type { Localized } from '../../shared/types.ts';
import { sentences } from './text.ts';

type Rule = [RegExp, (m: RegExpExecArray) => string];

const plural = (n: string, one: string, many: string) => (n === '1' ? one : many);

/** What a pill is for, with its article, as in "pilule pour le cœur". */
const FOR: Record<string, string> = {
  water: 'l’eau',
  heart: 'le cœur',
  cholesterol: 'le cholestérol',
  'blood pressure': 'la pression',
  pressure: 'la pression',
  pain: 'la douleur',
  sugar: 'le sucre',
  diabetes: 'le diabète',
  stomach: 'l’estomac',
  thyroid: 'la thyroïde',
  sleep: 'dormir',
  nerves: 'les nerfs',
  anxiety: 'l’anxiété',
  lungs: 'les poumons',
  breathing: 'respirer',
  infection: 'l’infection',
  swelling: 'l’enflure',
  gout: 'la goutte',
  nausea: 'les nausées',
  allergies: 'les allergies',
};

const THING: Record<string, string> = {
  pill: 'pilule',
  pills: 'pilules',
  tablet: 'comprimé',
  medicine: 'médicament',
  shot: 'injection',
  inhaler: 'inhalateur',
  'eye drops': 'gouttes pour les yeux',
  antibiotic: 'antibiotique',
  steroid: 'stéroïde',
  'blood thinner': 'anticoagulant',
  'water pill': 'pilule pour l’eau',
  diuretic: 'diurétique',
  'pain reliever': 'analgésique',
  vitamin: 'vitamine',
};

const forWhat = Object.keys(FOR).join('|');
const things = Object.keys(THING)
  .toSorted((a, b) => b.length - a.length)
  .join('|');

const PURPOSES: Rule[] = [
  [new RegExp(`^(${forWhat}) (pills?|tablet|medicine|shot|inhaler)$`, 'i'), (m) => `${THING[m[2]!.toLowerCase()]} pour ${FOR[m[1]!.toLowerCase()]}`],
  [new RegExp(`^(${things}) for (?:your |the )?(${forWhat})$`, 'i'), (m) => `${THING[m[1]!.toLowerCase()]} pour ${FOR[m[2]!.toLowerCase()]}`],
  [new RegExp(`^(${things})$`, 'i'), (m) => THING[m[1]!.toLowerCase()]!],
];

/** Medicine names that are spelled differently in French. Anything else stays as printed. */
const FRENCH_NAMES: Record<string, string> = {
  ibuprofen: 'ibuprofène',
  naproxen: 'naproxène',
  acetaminophen: 'acétaminophène',
  aspirin: 'aspirine',
  warfarin: 'warfarine',
  furosemide: 'furosémide',
  metformin: 'metformine',
  insulin: 'insuline',
  digoxin: 'digoxine',
};

const medicine = (name: string) => FRENCH_NAMES[name.toLowerCase()] ?? name;

const SENTENCES: Rule[] = [
  // With one medicine
  [/^Do not take it at bedtime\.?$/i, () => 'Ne le prenez pas au coucher.'],
  [/^Do not take it (?:at night|in the evening)\.?$/i, () => 'Ne le prenez pas le soir.'],
  [/^Drink a full glass of water with it\.?$/i, () => 'Prenez-le avec un grand verre d’eau.'],
  [/^Do not lie down for (\d+) minutes after(?: taking it)?\.?$/i, (m) => `Ne vous allongez pas pendant ${m[1]} minutes après l’avoir pris.`],
  [/^Do not drink alcohol(?: with it)?\.?$/i, () => 'Ne buvez pas d’alcool.'],
  [/^Do not crush or chew it\.?$/i, () => 'Ne l’écrasez pas et ne le croquez pas.'],
  [/^Swallow it whole\.?$/i, () => 'Avalez-le entier.'],
  [/^It (?:may|can) make you dizzy\.?$/i, () => 'Il peut vous donner des étourdissements.'],
  [/^It (?:may|can) make you sleepy\.?$/i, () => 'Il peut vous donner sommeil.'],
  [/^Stand up slowly\.?$/i, () => 'Levez-vous lentement.'],
  [/^Finish all of it,? even if you feel better\.?$/i, () => 'Prenez-le jusqu’à la fin, même si vous vous sentez mieux.'],
  [/^Do not stop taking it on your own\.?$/i, () => 'N’arrêtez pas de le prendre de vous-même.'],
  [/^Stay out of the sun\.?$/i, () => 'Évitez le soleil.'],
  // Why to stop one
  [/^It can make your body hold (?:fluid|water)\.?$/i, () => 'Il peut faire que votre corps retienne du liquide.'],
  [/^It can hurt your stomach with (\w+)\.?$/i, (m) => `Il peut abîmer votre estomac si vous le prenez avec ce médicament : ${medicine(m[1]!)}.`],
  [/^It can hurt your stomach\.?$/i, () => 'Il peut abîmer votre estomac.'],
  [/^It can hurt your kidneys\.?$/i, () => 'Il peut abîmer vos reins.'],
  [/^It can raise your blood pressure\.?$/i, () => 'Il peut faire monter votre pression.'],
  [/^It can cause bleeding\.?$/i, () => 'Il peut causer des saignements.'],
  [/^You do not need it any ?more\.?$/i, () => 'Vous n’en avez plus besoin.'],
  [/^It does the same thing as (\w+)\.?$/i, (m) => `Il fait la même chose que ce médicament : ${medicine(m[1]!)}.`],
  // Every day
  [/^Weigh yourself every morning before breakfast\.?$/i, () => 'Pesez-vous chaque matin avant le déjeuner.'],
  [/^Weigh yourself every morning\.?$/i, () => 'Pesez-vous chaque matin.'],
  [/^Write it down\.?$/i, () => 'Notez-le.'],
  [/^Drink (\d+) glass(?:es)? of water(?: a day)?\.?$/i, (m) => `Buvez ${m[1]} ${plural(m[1]!, 'verre', 'verres')} d’eau.`],
  [/^Drink no more than (\d+) cups of fluid a day\.?$/i, (m) => `Ne buvez pas plus de ${m[1]} tasses de liquide par jour.`],
  [/^Eat less salt\.?$/i, () => 'Mangez moins de sel.'],
  [/^Walk for (\d+) minutes\.?$/i, (m) => `Marchez pendant ${m[1]} minutes.`],
  [/^Check your blood pressure\.?$/i, () => 'Prenez votre pression.'],
  [/^Use your inhaler as you were shown\.?$/i, () => 'Utilisez votre inhalateur comme on vous l’a montré.'],
  // Warning signs, written to follow "Call if"
  [
    /^You gain (\d+) pounds? or more in (\d+) days?,? or (\d+) pounds? in (\d+) weeks?\.?$/i,
    (m) =>
      `Vous prenez ${m[1]} ${plural(m[1]!, 'livre', 'livres')} ou plus en ${m[2]} ${plural(m[2]!, 'jour', 'jours')}, ou ${m[3]} ${plural(m[3]!, 'livre', 'livres')} en ${m[4]} ${plural(m[4]!, 'semaine', 'semaines')}.`,
  ],
  [/^Your feet or legs swell more than usual\.?$/i, () => 'Vos pieds ou vos jambes enflent plus que d’habitude.'],
  [/^You have chest pain\.?$/i, () => 'Vous avez une douleur à la poitrine.'],
  [/^You cannot catch your breath while resting\.?$/i, () => 'Vous manquez de souffle même au repos.'],
  [/^You cannot catch your breath\.?$/i, () => 'Vous manquez de souffle.'],
  [/^You have a fever (?:above|over|of more than) (\d+(?:\.\d+)?) ?(?:°\s?)?F\.?$/i, (m) => `Vous avez une fièvre de plus de ${m[1]} °F.`],
  [/^You cough up more mucus than before\.?$/i, () => 'Vous crachez plus de glaires qu’avant.'],
  [/^Your lips turn blue\.?$/i, () => 'Vos lèvres deviennent bleues.'],
  [/^Your lips or fingers turn blue\.?$/i, () => 'Vos lèvres ou vos doigts deviennent bleus.'],
  [/^You faint\.?$/i, () => 'Vous perdez connaissance.'],
  [/^You feel dizzy\.?$/i, () => 'Vous avez des étourdissements.'],
  [/^You cough up blood\.?$/i, () => 'Vous crachez du sang.'],
  [/^You have a rash\.?$/i, () => 'Une éruption apparaît sur votre peau.'],
  [/^Your heart beats very fast\.?$/i, () => 'Votre cœur bat très vite.'],
  [/^You are confused\.?$/i, () => 'Vous vous sentez confus ou confuse.'],
];

function translate(rules: Rule[], text: string): string | null {
  for (const [pattern, write] of rules) {
    const m = pattern.exec(text.trim());
    if (m) return write(m);
  }
  return null;
}

/** "water pill" in both languages. */
export const purpose = (en: string): Localized => ({ en, fr: translate(PURPOSES, en) });

/** A sentence or a few, in both languages. French only when every sentence is known. */
export function localize(en: string): Localized {
  const parts = sentences(en).map((s) => translate(SENTENCES, s));
  return { en, fr: parts.length > 0 && parts.every((p) => p !== null) ? parts.join(' ') : null };
}
