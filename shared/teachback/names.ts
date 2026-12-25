/**
 * Which medicine a person means. People say brand names, half a name, a name the microphone
 * mangled, or what the pill is for. This only recognises; nothing in here is ever spoken.
 */
import { elisions } from './plain.ts';
import type { MedicineItem, PlanItem, StopItem } from '../types.ts';

export type NamedItem = MedicineItem | StopItem;

/** Names for the same medicine, so that "Lasix" is understood as the furosemide on the paper. */
const sameMedicine = [
  ['furosemide', 'lasix'],
  ['bumetanide', 'bumex'],
  ['torsemide', 'demadex'],
  ['spironolactone', 'aldactone'],
  ['hydrochlorothiazide', 'hctz'],
  ['metoprolol', 'toprol', 'lopressor'],
  ['carvedilol', 'coreg'],
  ['atenolol', 'tenormin'],
  ['atorvastatin', 'lipitor'],
  ['rosuvastatin', 'crestor'],
  ['simvastatin', 'zocor'],
  ['lisinopril', 'zestril', 'prinivil'],
  ['losartan', 'cozaar'],
  ['valsartan', 'diovan'],
  ['amlodipine', 'norvasc'],
  ['prednisone', 'deltasone'],
  ['doxycycline', 'vibramycin'],
  ['amoxicillin', 'amoxil'],
  ['azithromycin', 'zithromax'],
  ['ibuprofen', 'advil', 'motrin', 'nurofen'],
  ['naproxen', 'aleve', 'naprosyn', 'anaprox'],
  ['acetaminophen', 'tylenol', 'paracetamol'],
  ['aspirin', 'aspirina', 'ecotrin'],
  ['celecoxib', 'celebrex'],
  ['meloxicam', 'mobic'],
  ['diclofenac', 'voltaren'],
  ['warfarin', 'coumadin'],
  ['apixaban', 'eliquis'],
  ['rivaroxaban', 'xarelto'],
  ['clopidogrel', 'plavix'],
  ['metformin', 'glucophage'],
  ['omeprazole', 'prilosec'],
  ['pantoprazole', 'protonix'],
  ['famotidine', 'pepcid'],
  ['levothyroxine', 'synthroid'],
  ['gabapentin', 'neurontin'],
  ['sertraline', 'zoloft'],
  ['albuterol', 'ventolin', 'proair'],
  ['tiotropium', 'spiriva'],
  ['digoxin', 'lanoxin'],
  ['diphenhydramine', 'benadryl'],
  ['insulin'],
];

const conceptWords = {
  water: 'water|fluids?|diuretic|pee|urine|eau|liquides?|diuretique|uriner',
  heart: 'heart|cardiac|coeur|cardiaque',
  pressure: '(?:high )?blood pressure|pressure|bp|(?:haute )?pression|tension(?: arterielle)?|hypertension',
  cholesterol: 'cholesterol|statin|statine',
  pain: 'pain|knees?|back|headaches?|arthritis|anti inflammatory|douleurs?|genoux?|dos|maux de tete|arthrite|anti inflammatoire',
  antibiotic: 'antibiotic|infection|antibiotique',
  steroid: 'steroid|cortisone|steroide',
  lungs: 'lungs?|breathing|poumons?|respiration|respirer',
  swelling: 'swelling|inflammation|enflure|gonflement',
  sugar: 'sugar|diabetes|sucre|diabete',
  thinner: 'blood thinner|thinner|clots?|anticoagulant|caillots',
  stomach: 'stomach|heartburn|acid|estomac|acidite|brulures d estomac',
  sleep: 'sleep(?:ing)?|dormir|sommeil',
  nerves: 'anxiety|nerves|nerfs|anxiete',
  thyroid: 'thyroid|thyroide',
};
type Concept = keyof typeof conceptWords;

/** What people commonly call these, whatever the paper says. Metoprolol may be the "heart pill" on paper and the "blood pressure pill" at home. */
const commonlyFor: Record<string, Concept[]> = {
  furosemide: ['water', 'swelling'],
  metoprolol: ['heart', 'pressure'],
  carvedilol: ['heart', 'pressure'],
  lisinopril: ['pressure', 'heart'],
  losartan: ['pressure'],
  amlodipine: ['pressure'],
  atorvastatin: ['cholesterol'],
  rosuvastatin: ['cholesterol'],
  simvastatin: ['cholesterol'],
  prednisone: ['steroid', 'swelling', 'lungs'],
  doxycycline: ['antibiotic', 'lungs'],
  amoxicillin: ['antibiotic'],
  azithromycin: ['antibiotic', 'lungs'],
  warfarin: ['thinner'],
  apixaban: ['thinner'],
  metformin: ['sugar'],
  levothyroxine: ['thyroid'],
  ibuprofen: ['pain'],
  naproxen: ['pain'],
};

/** Nouns that name a medicine by themselves, without "pill" next to them. */
const standalone =
  'diuretic|diuretique|statin|statine|antibiotic|antibiotique|steroid|steroide|cortisone|blood thinner|anticoagulant|anti inflammatory|anti inflammatoire';
const anyConcept = Object.values(conceptWords).join('|');
const pill = 'pills?|ones?|tablets?|capsules?|medicines?|medications?|meds?|drugs?|stuff';
const pilule = 'pilules?|comprimes?|cachets?|gelules?|medicaments?|remedes?|celui|celle';

const describedRules = [
  `(?:the |my |that |those |your )?(${anyConcept}) (?:${pill})`,
  `(?:the |my |that |those )?(?:${pill}) (?:i take )?(?:that is )?for (?:the |my |your )?(${anyConcept})`,
  `(?:la |le |les |mon |ma |mes |une |un )?(?:${pilule}) (?:que je prends )?(?:de la|de l|d|de|du|des|pour la|pour le|pour les|pour l|pour mon|pour ma|pour|contre la|contre le|contre les) (${anyConcept})`,
  `(?:the |my |le |la |l |mon |ma |les )?(${standalone})`,
  `(?:the |my |les |mes )?(pain ?killers?|anti douleurs?|analgesiques?)`,
].map((source) => new RegExp(`(?:${elisions(source)})(?= |$)`, 'y'));

function conceptOf(words: string): Concept | null {
  if (/killer|anti douleur|analgesique/.test(words)) return 'pain';
  for (const [concept, pattern] of Object.entries(conceptWords)) if (new RegExp(`^(?:${pattern})$`).test(words)) return concept as Concept;
  return null;
}

const unaccented = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const lettersOf = (s: string) => unaccented(s).replace(/[^a-z]/g, '');

/** Spelled the way it sounds in either language, so "ibuprophen", "ibuprofène" and "ibuprofen" meet. */
function sound(word: string): string {
  return word
    .replace(/^eye/, 'i')
    .replace(/ph/g, 'f')
    .replace(/qu|ck|q/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/y|ee|ea|ie/g, 'i')
    .replace(/oo|ou/g, 'u')
    .replace(/h/g, '')
    .replace(/(.)\1+/g, '$1')
    .replace(/[aeo]$/, '');
}

/** Edits to turn one word into the other, counting two swapped letters as one. */
function edits(a: string, b: string): number {
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let best = Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      row.push(best);
    }
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}

/** Words on labels that are not the name itself. */
const labelWords =
  /^(succinate|tartrate|sodium|calcium|hydrochloride|hcl|hyclate|monohydrate|maleate|besylate|er|xr|xl|sr|la|cr|dr|ec|extended|delayed|release|tablets?|capsules?|oral)$/;

interface Known {
  form: string;
  sounds: string;
  /** Slips allowed: one in a short name like Advil, two in a longer one like ibuprofen. */
  slips: number;
  item: NamedItem | null;
  /** False for a brand name the paper does not print. */
  printed: boolean;
  /** The first of its names, so two brands of one medicine count as one. */
  name: string;
}

function formsOf(printedName: string): string[] {
  const words = printedName.split(/\s+/).map(lettersOf).filter((w) => w && !labelWords.test(w));
  const whole = words.join('');
  // "Metoprolol" is enough for "Metoprolol succinate", but "insulin" does not say which insulin.
  return words.length > 1 && words[0]!.length >= 6 && !/^(insulin|vitamin)$/.test(words[0]!) ? [whole, words[0]!] : [whole];
}

function knownNames(items: PlanItem[]): Known[] {
  const known = new Map<string, Known>();
  const add = (form: string, item: NamedItem | null, printed: boolean, name: string) => {
    if (form && !known.has(form)) known.set(form, { form, sounds: sound(form), slips: Math.floor(form.length * 0.26), item, printed, name });
  };
  const named = items.filter((item): item is NamedItem => item.kind === 'medicine' || item.kind === 'stop');
  const printedForms = (item: NamedItem) => [item.name, ...(item.kind === 'stop' ? item.aliases : [])].flatMap(formsOf);
  for (const item of named) for (const form of printedForms(item)) add(form, item, true, form);
  for (const item of named) {
    const printed = printedForms(item);
    for (const group of sameMedicine) if (group.some((name) => printed.includes(name))) for (const form of group) add(form, item, false, form);
  }
  for (const group of sameMedicine) for (const form of group) add(form, null, false, group[0]!);
  return [...known.values()];
}

export type Meaning =
  /** One item on the paper by name, or every medicine that fits a description. */
  | { is: 'on_paper'; items: NamedItem[]; printed: boolean }
  /** A medicine we know that this paper does not mention. */
  | { is: 'elsewhere'; name: string }
  /** What it is for and no name: "the pain pill". `items` are those to stop that people use for it. */
  | { is: 'described'; items: NamedItem[] };

export interface NameFinder {
  /** Reads a medicine at the start of `text`. `length` is how much of the text it takes. */
  at(text: string): { length: number; meaning: Meaning } | null;
  /** The medicine a phrase is about, wherever in the phrase it is named. */
  in(phrase: string): Meaning | null;
}

const smallWords = /^(and|or|the|et|ou|le|la|les|avec|with|no|not|non|pas|de|to|my|mon|ma|is|it|est|que)$/;

export function nameFinder(items: PlanItem[]): NameFinder {
  const known = knownNames(items);

  function byName(said: string): Meaning | null {
    if (said.length < 4) return null;
    const sounds = sound(said);
    let best: { score: number; known: Known } | null = null;
    for (const k of known) {
      if (Math.abs(k.form.length - said.length) > k.slips + 2) continue;
      const slips = k.form === said ? 0 : Math.min(edits(said, k.form), edits(sounds, k.sounds));
      const score = slips / k.form.length;
      if (slips <= k.slips && (best === null || score < best.score)) best = { score, known: k };
    }
    if (!best) return null;
    const { item, printed, name } = best.known;
    return item ? { is: 'on_paper', items: [item], printed } : { is: 'elsewhere', name };
  }

  function usedFor(kind: NamedItem['kind'], concept: Concept): NamedItem[] {
    return items.filter(
      (item): item is NamedItem =>
        item.kind === kind && formsOf(item.name).some((form) => sameMedicine.some((group) => group.includes(form) && commonlyFor[group[0]!]?.includes(concept))),
    );
  }

  function byDescription(concept: Concept): Meaning {
    const pattern = new RegExp(`\\b(?:${conceptWords[concept]})\\b`);
    const printed = items.filter(
      (item): item is MedicineItem => item.kind === 'medicine' && pattern.test(unaccented(`${item.purpose?.en ?? ''} ${item.purpose?.fr ?? ''}`)),
    );
    if (printed.length > 0) return { is: 'on_paper', items: printed, printed: true };
    const usual = usedFor('medicine', concept);
    return usual.length > 0 ? { is: 'on_paper', items: usual, printed: false } : { is: 'described', items: usedFor('stop', concept) };
  }

  function at(text: string): { length: number; meaning: Meaning } | null {
    let described: { length: number; concept: Concept } | null = null;
    for (const rule of describedRules) {
      rule.lastIndex = 0;
      const match = rule.exec(text);
      const concept = match && conceptOf(match[1]!);
      if (match && concept && match[0].length > (described?.length ?? 0)) described = { length: match[0].length, concept };
    }
    if (described) return { length: described.length, meaning: byDescription(described.concept) };

    // The microphone may split a name in two or three: "ibu profen", "a leave", "i be profen".
    const words = text.split(' ', 3);
    for (let count = 1; count <= words.length; count++) {
      const word = words[count - 1]!;
      if (!/^[a-z]+$/.test(word) || (count > 1 && smallWords.test(word))) break;
      const meaning = byName(words.slice(0, count).join(''));
      if (meaning) return { length: words.slice(0, count).join(' ').length, meaning };
    }
    return null;
  }

  return {
    at,
    in(phrase) {
      const words = unaccented(phrase).replace(/[^a-z ]/g, ' ').split(' ').filter(Boolean);
      for (let i = 0; i < words.length; i++) {
        const found = at(words.slice(i).join(' '));
        if (found) return found.meaning;
      }
      return null;
    },
  };
}
