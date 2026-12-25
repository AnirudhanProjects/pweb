/**
 * The words people use, in English and French, and what each phrase tells us. It turns plain words
 * (see plain.ts) into a list of events: a clock time, a moment of the day, a medicine, a "no", a
 * self-correction. listen.ts then reads the events in order. Nothing here decides whether an answer
 * is right.
 */
import { elisions } from './plain.ts';
import type { QuestionKind } from '../types.ts';
import type { Action, HeardFacts, Moment } from './facts.ts';
import type { NameFinder } from './names.ts';

/** Who a person would turn to for a warning sign, before we know whether they call or go. */
export type Who = '911' | 'emergency' | 'hospital' | 'clinic' | 'family' | 'someone';

type Routine = NonNullable<HeardFacts['routine']>;

export interface DatePiece {
  weekday: number | null;
  day: number | null;
  month: number | null;
  year: number | null;
  relative: boolean;
}

export type Event =
  | { is: 'clock'; hour: number; minute: number; moment: Moment | null }
  | { is: 'moment'; moment: Moment }
  | { is: 'count'; n: number }
  | { is: 'apart'; hours: number }
  | { is: 'total'; n: number }
  | { is: 'amount'; n: number }
  | { is: 'mg'; n: number }
  | { is: 'days'; n: number }
  | { is: 'food'; food: 'with' | 'without' }
  | { is: 'routine'; routine: Routine }
  | { is: 'every'; which: 'all' | 'none' }
  | { is: 'medicine'; said: string }
  | { is: 'cue'; cue: 'take' | 'stop' | 'with' }
  | { is: 'takes_it' } // "I still take it": about the medicine named before
  | { is: 'call' } // a verb of calling or telling, waiting for whom
  | { is: 'go' } // a verb of going or being taken somewhere
  | { is: 'who'; who: Who }
  | { is: 'action'; do: Action }
  | { is: 'date'; date: DatePiece }
  | { is: 'not' }
  | { is: 'fix' } // a self-correction: what follows replaces what came before
  | { is: 'or' }
  | { is: 'loose' } // between, from, before: what follows is a limit, not a time
  | { is: 'later' } // only later, or only if it gets worse
  | { is: 'if' }
  | { is: 'past' } // used to: what follows is how it was, not how it is
  | { is: 'reason' } // because: the rest of the sentence explains and is not an answer
  | { is: 'lost' }
  | { is: 'unsure' }
  | { is: 'other' } // a verb that ends a "not": in "I don't eat breakfast" the "not" is not about the pill
  | { is: 'skip' }
  | { is: 'unknown' } // a word no rule explains and that is not known to be harmless
  | { is: 'break'; strength: 'and' | 'comma' | 'but' | 'end' };

const kinds = {
  when: ['medicine_when'],
  amount: ['medicine_amount'],
  doses: ['medicine_when', 'medicine_amount'],
  clocks: ['medicine_when', 'followup_when'],
  timed: ['medicine_when', 'medicine_amount', 'followup_when'],
  medicines: ['medicine_when', 'medicine_amount', 'stop_which'],
  stop: ['stop_which'],
  warning: ['warning_action'],
  visit: ['followup_when'],
  all: ['medicine_when', 'medicine_amount', 'stop_which', 'warning_action', 'followup_when'],
} as const satisfies Record<string, readonly QuestionKind[]>;

interface Rule {
  re: RegExp;
  kinds: readonly QuestionKind[];
  make: (m: RegExpExecArray) => Event[];
}

/** Rules match at the start of a word and must end at the end of one. */
function rule(on: readonly QuestionKind[], pattern: RegExp | string, make: (m: RegExpExecArray) => Event | Event[]): Rule {
  const source = typeof pattern === 'string' ? pattern : pattern.source;
  return {
    re: new RegExp(`(?:${elisions(source)})(?= |$)`, 'y'),
    kinds: on,
    make: (m) => {
      const made = make(m);
      return Array.isArray(made) ? made : [made];
    },
  };
}

/** A rule whose phrase is a signal with nothing more to say: "or", "because", "I don't know". */
const marker = (is: 'fix' | 'or' | 'loose' | 'later' | 'if' | 'past' | 'reason' | 'lost' | 'unsure' | 'other' | 'skip' | 'not') => () => ({ is }) as Event;

/* ------------------------------------------------ numbers */

const NUM = String.raw`\d+(?:\.\d+)?|one|une|un`;
const HALF = String.raw`half(?: of)?(?: a| an| one)?|1/2|(?:un )?demie?|(?:une )?moitie(?: de)?`;

function count(word: string | undefined): number {
  if (word === undefined) return NaN;
  if (/^\d/.test(word)) return Number(word);
  if (/^(one|une|un|a single|single|un seul|une seule)$/.test(word)) return 1;
  if (/^(a couple|a couple of|couple of|both|les deux|une couple|une couple de)$/.test(word)) return 2;
  if (/^(one and a half|1 and a half|1 et demie?)$/.test(word)) return 1.5;
  if (new RegExp(`^(?:${HALF})$`).test(word)) return 0.5;
  if (/^(none|neither|not any|zero|nothing|aucune?)$/.test(word)) return 0;
  return NaN;
}

/* ------------------------------------------------ clock times */

const AT = String.raw`(?:at|around|about|by|right at|at about|at around|a|vers|autour de|aux alentours de|a environ|environ a)`;
const H = String.raw`([01]?\d|2[0-4])`;
const MIN = String.raw`([0-5]\d)`;
const SUFFIX = String.raw`(?: (am|pm|oclock|hrs|hours|heures?|h|pile))?`;

function clock(hour: number, minute: number, suffix: string | undefined): Event {
  return { is: 'clock', hour, minute, moment: suffix === 'am' ? 'am' : suffix === 'pm' ? 'pm' : null };
}

/** "Quarter to two" is 1:45. The hour before 1 is 12. */
function before(hour: number, minutes: number): Event {
  return { is: 'clock', hour: hour === 1 ? 12 : hour === 0 ? 23 : hour - 1, minute: 60 - minutes, moment: null };
}

const clockRules: Rule[] = [
  rule(kinds.timed, `(?:${AT} )?${H}:${MIN}${SUFFIX}`, (m) => clock(Number(m[1]), Number(m[2]), m[3])),
  rule(kinds.clocks, `(?:${AT} )?${H} ${MIN}${SUFFIX}`, (m) => clock(Number(m[1]), Number(m[2]), m[3])),
  // "8 heures et demie", "8 heures et quart", "8 h 15".
  rule(kinds.timed, `(?:${AT} )?${H} (?:(?:heures?|h) )?et (demie?|quart)`, (m) => clock(Number(m[1]), m[2] === 'quart' ? 15 : 30, undefined)),
  rule(kinds.timed, `(?:${AT} )?${H} (?:heures?|h) ${MIN}`, (m) => clock(Number(m[1]), Number(m[2]), undefined)),
  rule(kinds.timed, `(?:${AT} )?${H} and a half${SUFFIX}`, (m) => clock(Number(m[1]), 30, m[2])),
  rule(kinds.timed, String.raw`(?:${AT} )?${H} (?:heures? )?moins (le quart|quart|[0-5]\d)`, (m) => before(Number(m[1]), /quart/.test(m[2]!) ? 15 : Number(m[2]))),
  rule(kinds.timed, `(?:${AT} )?(?:a )?(half|quarter) (?:past|after) ${H}${SUFFIX}`, (m) => clock(Number(m[2]), m[1] === 'half' ? 30 : 15, m[3])),
  rule(kinds.timed, `(?:${AT} )?(?:a )?quarter (?:to|of|till|before) ${H}`, (m) => before(Number(m[1]), 15)),
  rule(kinds.timed, `(?:at|around|about|a|vers) (?:one|une)${SUFFIX}`, (m) => clock(1, 0, m[1])),
  rule(kinds.clocks, `(?:${AT} )?${H}${SUFFIX}`, (m) => clock(Number(m[1]), 0, m[2])),
  // When the question is how many, a bare "two" is a count of pills; it is a time only with "at" or "am".
  rule(kinds.amount, `${AT} ${H}${SUFFIX}`, (m) => clock(Number(m[1]), 0, m[2])),
  rule(kinds.amount, `${H} (am|pm|oclock|heures?|pile)`, (m) => clock(Number(m[1]), 0, m[2])),
];

/* ------------------------------------------------ moments of the day */

const moment = (m: Moment, food?: 'with') => (): Event[] => (food ? [{ is: 'moment', moment: m }, { is: 'food', food }] : [{ is: 'moment', moment: m }]);

const PREP = String.raw`(?:in|during|every|each|this|of|on|at|by|in the|during the|on the|at the)`;
const FR_PREP = String.raw`(?:le|la|les|du|de|au|en|dans|chaque|tous les|toutes les|pendant|durant|en debut de|en fin de|dans le|dans la)`;
const BREAKFAST_FOOD = String.raw`breakfast|oatmeal|toast|cereal|coffee|eggs`;
// Canadian French: "dejeuner" is breakfast, "diner" the noon meal, "souper" the evening one.
const BREAKFAST_FR = String.raw`petit dejeuner|dejeuner|cafe|gruau`;
const MY_FR = String.raw`(?:le |mon |ma |la )?`;

const momentRules: Rule[] = [
  rule(
    kinds.timed,
    String.raw`(?:when|as soon as|after|right after|once) i (?:wake|get) up|first thing(?: in the morning)?|upon waking|(?:au|a mon) (?:reveil|lever)|(?:en )?(?:me levant|me reveillant)|(?:des|aussitot) que je (?:me )?(?:leve|reveille)|quand je (?:me )?(?:leve|reveille)|wake up|get up`,
    moment('waking'),
  ),
  rule(kinds.timed, String.raw`(?:with|at|after|over|during) (?:my |the |a |your )?(?:${BREAKFAST_FOOD})(?: ?time)?|(?:avec|a|au|apres|pendant|en prenant) ${MY_FR}(?:${BREAKFAST_FR})`, moment('breakfast', 'with')),
  rule(kinds.timed, String.raw`before (?:my |the |i (?:eat|have) )?breakfast|avant ${MY_FR}(?:${BREAKFAST_FR})|avant de dejeuner|sans dejeuner|without (?:my )?breakfast`, () => [
    { is: 'moment', moment: 'breakfast' },
    { is: 'food', food: 'without' },
  ]),
  rule(kinds.timed, String.raw`(?:my |the )?breakfast(?: ?time)?|${MY_FR}(?:petit dejeuner|dejeuner)|dejeune`, moment('breakfast')),
  rule(kinds.timed, String.raw`late (?:in the )?morning|mid ?morning|(?:en )?(?:milieu|fin) de (?:la )?matinee`, moment('late_morning')),
  rule(kinds.timed, String.raw`(?:${PREP} )?(?:the )?mornings?|early (?:in the )?morning|(?:${FR_PREP} )?(?:la )?(?:matins?|matinee)`, moment('morning')),
  rule(kinds.timed, String.raw`(?:at )?(?:noon|midday|12 noon)|(?:a |vers )?midi`, moment('noon')),
  rule(kinds.timed, String.raw`(?:with|over) (?:my |the )?lunch(?: ?time)?|(?:avec|pendant|en prenant) ${MY_FR}diner`, moment('lunch', 'with')),
  rule(kinds.timed, String.raw`after (?:my |the )?lunch(?: ?time)?|apres ${MY_FR}diner|apres avoir dine`, moment('after_lunch', 'with')),
  rule(kinds.timed, String.raw`(?:at |for )?(?:my |the )?lunch(?: ?time)?|(?:au |a l heure du )diner|${MY_FR}diner`, moment('lunch')),
  rule(kinds.timed, String.raw`late (?:in the )?afternoon|(?:en )?fin (?:d apres midi|de l apres midi|de apres midi|de le apres midi|de journee)`, moment('late_afternoon')),
  rule(kinds.timed, String.raw`(?:${PREP} )?(?:the )?afternoons?`, moment('afternoon')),
  rule(kinds.timed, String.raw`(?:(?:${FR_PREP}|l|le|de le|dans l) )?apres midi`, moment('afternoon')),
  rule(kinds.timed, String.raw`(?:with|at|over|during) (?:my |the )?(?:dinner|supper)(?: ?time)?|(?:avec|pendant|en prenant|au) ${MY_FR}souper`, moment('dinner', 'with')),
  rule(kinds.timed, String.raw`after (?:my |the )?(?:dinner|supper)|apres ${MY_FR}souper|apres avoir soupe`, moment('after_dinner', 'with')),
  rule(kinds.timed, String.raw`(?:before )?(?:my |the )?(?:dinner|supper)(?: ?time)?|(?:avant )?${MY_FR}souper`, moment('dinner')),
  rule(kinds.timed, String.raw`(?:${PREP} )?(?:the )?evenings?|(?:${FR_PREP} )?(?:soirs?|soiree)`, moment('evening')),
  rule(
    kinds.timed,
    String.raw`(?:at|before|by|right before|just before) bed ?time|bed ?time|before (?:i go to )?(?:bed|sleep|sleeping)|before i (?:sleep|go to sleep|lie down for the night)|(?:when|before) i go to (?:bed|sleep)|go to bed|(?:au|a mon|avant le) coucher|(?:en me|avant de me|quand je me|quand je vais me) (?:couchant|coucher|couche)|avant de (?:dormir|aller (?:au lit|me coucher))`,
    moment('bedtime'),
  ),
  rule(kinds.timed, String.raw`(?:at )?midnight|(?:a )?minuit|12 at night`, moment('midnight')),
  rule(kinds.timed, String.raw`(?:(?:au )?(?:beau )?milieu de la nuit)|(?:in the )?middle of the night|(?:the )?(?:wee|small) hours|aux petites heures`, moment('small_hours')),
  rule(kinds.timed, String.raw`(?:${PREP} )?(?:the )?nights?|(?:at )?night ?time|tonight|(?:${FR_PREP} )?(?:la )?nuits?`, moment('night')),
  rule(kinds.timed, String.raw`with (?:my |a |each |every )?meals?|at meal ?times?|(?:avec|aux) (?:mes |les |chaque )?repas|en mangeant|quand je mange|apres (?:avoir mange|les repas)|after (?:i )?eat(?:ing)?|when i eat`, moment('mealtime', 'with')),
  rule(kinds.when, String.raw`(?:some ?time|sometime) later|later(?: on)?|(?:un peu )?plus tard|une autre heure|another time|whenever i remember|quand j y pense|quand je y pense|quand je m en souviens|when i remember`, moment('other')),
];

/* ------------------------------------------------ how often, how much, how long */

const PILL = String.raw`pills?|tablets?|tabs?|capsules?|caps|pilules?|comprimes?|cachets?|gelules?|of them|of those|d entre eux|de ces comprimes`;
const DAY = String.raw`(?:a|per|each|every|in a|par|chaque|dans la|dans une|a la) (day|jour|journee|week|semaine|month|mois)`;

function often(n: number, unit: string | undefined): Event {
  return unit && !/^(day|jour|journee)$/.test(unit) ? { is: 'routine', routine: 'not_daily' } : { is: 'count', n };
}

const doseRules: Rule[] = [
  // "Une petite pilule, pas plus": only the one.
  rule(kinds.doses, `(${NUM}) (?:petite )?(?:${PILL}) pas plus(?! (?:que|de))`, (m) => ({ is: 'amount', n: count(m[1]) })),
  rule(kinds.doses, `(${NUM}|2|3|4) (?:times?|x|fois) ${DAY}`, (m) => often(count(m[1]), m[2])),
  rule(kinds.doses, `(${NUM}) (?:times?|x|fois)(?: (?:daily|quotidiennement))?`, (m) => ({ is: 'count', n: count(m[1]) })),
  rule(kinds.doses, `(?:une|1) (?:seule )?fois ${DAY}`, (m) => often(1, m[1])),
  rule(kinds.doses, String.raw`une seule fois|(?:just|only) once|(?:juste|seulement) une fois`, () => ({ is: 'count', n: 1 })),
  rule(kinds.doses, `twice(?: ${DAY})?(?: daily)?`, (m) => often(2, m[1])),
  rule(kinds.doses, String.raw`once (?:a|per|each|every) (day|week|month)|once daily`, (m) => often(1, m[1])),
  rule(kinds.doses, String.raw`(?:every|each|toutes les|aux|chaque) (\d+) (?:hours?|heures?|hrs)`, (m) => ({ is: 'apart', hours: Number(m[1]) })),
  rule(kinds.doses, `(${NUM}) (?:(?:${PILL}) )?(?:a|in a|per|each|par|chaque|dans la) (?:day|jour|journee)`, (m) => ({ is: 'total', n: count(m[1]) })),

  rule(
    kinds.doses,
    `(?:just |only |juste |seulement )?(${NUM}|a single|une couple de|une couple|a couple of|a couple|couple of|un seul|une seule|${HALF}|one and a half|1 and a half|1 et demie?) (?:${PILL})(?: et demie?)?`,
    (m) => ({ is: 'amount', n: / et demie?$/.test(m[0]) && m[1] !== undefined && !/demi/.test(m[1]) ? count(m[1]) + 0.5 : count(m[1]) }),
  ),
  rule(kinds.doses, String.raw`(?:les )?(\d|both) (?:ensemble|together|at once|at a time|at the same time|en meme temps|a la fois|d un coup)|both of them|les 2 ensemble`, (m) => ({ is: 'amount', n: m[1] ? count(m[1]) : 2 })),
  // When the question is how many, a number or "half" on its own is the answer.
  rule(kinds.amount, `(?:just |only |juste |seulement )?(${NUM})(?: seule?| solo| single)?`, (m) => ({ is: 'amount', n: count(m[1]) })),
  rule(kinds.amount, `a single|a couple|une couple|les deux|both|${HALF}|one and a half|1 and a half|1 et demie?|une seule|un seul`, (m) => ({ is: 'amount', n: count(m[0]) })),
  rule(kinds.amount, String.raw`none|aucune?|neither|not any|zero`, (m) => ({ is: 'amount', n: count(m[0]) })),

  rule(kinds.doses, String.raw`(\d+(?:\.\d+)?) ?(?:mg|mgs|milligrams?|milligrammes?)`, (m) => ({ is: 'mg', n: Number(m[1]) })),
  rule(kinds.doses, String.raw`(?:for|pour|pendant|durant|x) (?:the next |les prochains )?(${NUM}) (?:days?|jours?)|(\d+) (?:days?|jours?)`, (m) => ({ is: 'days', n: count(m[1] ?? m[2]) })),
  rule(kinds.doses, String.raw`(?:for|pour|pendant|durant) (?:a|one|1|une) (?:week|semaine)`, () => ({ is: 'days', n: 7 })),

  rule(kinds.doses, String.raw`with (?:some )?food|with (?:a |some )?(?:meal|something to eat|something in my stomach)|avec (?:de la |un peu de )?(?:nourriture|bouffe)|avec un repas|avec quelque chose a manger|en mangeant`, () => ({ is: 'food', food: 'with' })),
  rule(kinds.doses, String.raw`on an? empty stomach|on empty stomach|without (?:food|eating|eating anything)|before (?:i )?eat(?:ing)?(?: anything)?|avant de manger|a jeun|sans manger|sans nourriture|(?:le )?ventre vide|(?:l )?estomac vide`, () => ({ is: 'food', food: 'without' })),

  rule(
    kinds.doses,
    String.raw`only (?:when|if)|(?:just |only )?(?:when|whenever|if) (?:i (?:need|feel|have|get|hurt|am in pain)|my (?:legs|feet|ankles|knees|back|head)|it hurts)|as needed|as many as i need|as much as i need|au besoin|si necessaire|(?:seulement |juste )?(?:quand|si) (?:j en ai besoin|je en ai besoin|j ai mal|je ai mal|ca fait mal|j enfle|je enfle)`,
    () => ({ is: 'routine', routine: 'as_needed' }),
  ),
  rule(
    kinds.doses,
    String.raw`every other (?:day|week)|every (?:2|second|few) (?:days?|weeks?)|tous les 2 (?:jours|semaines)|un jour sur 2|1 jour sur 2|weekly|hebdomadaire\w*|chaque semaine|toutes les semaines|every week`,
    () => ({ is: 'routine', routine: 'not_daily' }),
  ),
  rule(
    kinds.doses,
    String.raw`(?:i )?(?:do not|no longer|never) take (?:it|them|that one|those|any)(?: anymore| any more)?(?= (?:,|\.|\?)|$)|(?:i )?stopped (?:taking )?(?:it|them)|je (?:ne |n )?(?:le |la |les |en )?(?:pas|no longer) (?:prends|prend)(?= (?:,|\.|\?)|$)|(?:je )?(?:ai arrete|l ai arrete|le ai arrete|la ai arrete)(?: de (?:le|la|les) prendre)?`,
    () => ({ is: 'routine', routine: 'not_taking' }),
  ),
  rule(kinds.doses, String.raw`all day(?: long)?|toute la journee|any ?time|whenever(?! i need)|n importe quand|ne importe quand|a n importe quelle heure|a ne importe quelle heure|quand je veux`, () => ({ is: 'routine', routine: 'any_time' })),
  rule(
    kinds.doses,
    String.raw`(?:until|till) (?:i (?:feel|am|get) (?:better|good|well|ok)|it is gone|i am well)|jusqu a ce que (?:je )?(?:me sente|aille|sois) (?:mieux|bien|gueri)|jusque a ce que je (?:me sente|aille|sois) (?:mieux|bien|gueri)|quand je (?:me sens|vais|irai) (?:mieux|bien)`,
    () => ({ is: 'routine', routine: 'until_better' }),
  ),
];

/* ------------------------------------------------ which medicine */

const medicineRules: Rule[] = [
  rule(
    kinds.medicines,
    String.raw`i (?:still |also |do |only |sometimes )?(?:take|use|keep taking|am taking|am still taking)(?: it| them| that one| those)|je (?:le |la |les |en )(?:prends|utilise|prends encore|prends toujours|continue)`,
    () => ({ is: 'takes_it' }),
  ),
  rule(kinds.stop, String.raw`all of them|all (?:the |my |of my |of the )?(?:pills|medicines|meds|medications)|all|(?:tous|toutes)(?: (?:les |mes )?(?:pilules|medicaments|comprimes))?|everything|tout`, () => ({ is: 'every', which: 'all' })),
  rule(kinds.stop, String.raw`none(?: of them)?|aucune?|nothing|rien|neither`, () => ({ is: 'every', which: 'none' })),
  rule(
    kinds.medicines,
    String.raw`stop(?:pe|pes|pez|per|ped|ping|s)?|quit|no more|no longer|avoid|get rid of|throw (?:it )?(?:away|out)|arret\w*|cess\w*|evit\w*|jet\w*|anymore|any more|cut out|have to stop|ne plus prendre|plus prendre`,
    () => ({ is: 'cue', cue: 'stop' }),
  ),
  rule(
    kinds.medicines,
    String.raw`(?:still |also )?(?:take|taking|takes|took|use|using)|prends|prend|prenez|prendre|continu\w*|keep(?: taking| on taking| using)?|encore|toujours|still|utilise|garde`,
    () => ({ is: 'cue', cue: 'take' }),
  ),
  rule(kinds.medicines, String.raw`with (?:my|the|his|her)|along with|together with|avec (?:mon|ma|mes|le|la|les|son|sa)|en meme temps que`, () => ({ is: 'cue', cue: 'with' })),
];

/* ------------------------------------------------ what to do about a warning sign */

const CALL = String.raw`(?:i would |i will |i |would |id )?(?:call(?:ing|ed)?|dial|phone|ring|text|contact|tell|get a hold of|appel\w*|compos\w*|telephon\w*|avis\w*|contacter|(?:le |la |leur |lui )?dire|je (?:le |la |lui )?dis)`;

const warningRules: Rule[] = [
  rule(kinds.warning, String.raw`skip\w*(?: my| the)?(?: water)?(?: pills?| medicines?| dose)?|(?:j )?arret\w* (?:de prendre )?(?:le |la |les |mon |ma )?(?:pilule|medicament|comprime)`, () => ({ is: 'action', do: 'self_care' })),
  rule(kinds.warning, String.raw`911|9 one one|9 1 1|9 11|9 one 1|9 1 one|9 un un|900 11`, () => ({ is: 'who', who: '911' })),
  rule(kinds.warning, String.raw`(?:(?:get|send for|need|demande|fais venir) )?(?:an |une |l |la |the )?(?:ambulance|paramedics|ambulanciers|paramedics)`, () => ({ is: 'who', who: '911' })),
  rule(kinds.warning, String.raw`(?:the )?emergency (?:number|services|line)|(?:le )?numero d urgence|(?:le )?numero de urgence|les services d urgence`, () => ({ is: 'who', who: '911' })),
  rule(kinds.warning, String.raw`(?:a |aux |a l |a le |l |le )?urgences?|emergency`, () => ({ is: 'who', who: 'emergency' })),
  rule(kinds.warning, String.raw`(?:the |l |le |a l |a le )?(?:hopital|hospital|emergency room|er|e r|salle d urgence|salle de urgence)`, () => ({ is: 'who', who: 'hospital' })),
  rule(
    kinds.warning,
    String.raw`(?:the |my |to the |to my |mon |ma |la |le |a la |au |a mon |a ma )?(?:heart |lung )?(?:clinic|clinique(?: du coeur| des poumons| de cardiologie)?|doctor|doc|nurse|medecin|docteur|docteure|infirmiere|infirmier|cardiologist|cardiologue|office|cabinet)|(?:the |le |au )?(?:number|numero)(?: (?:on|in|sur|de) (?:the |my |la |ma )?(?:paper|feuille|papier|sheet|refrigerator|fridge|frigo))?`,
    () => ({ is: 'who', who: 'clinic' }),
  ),
  rule(
    kinds.warning,
    String.raw`(?:my |to my |mon |ma |mes |a mon |a ma )(?:daughter|son|wife|husband|family|kids|children|sister|brother|neighbor|grandson|granddaughter|fille|fils|femme|mari|conjoint|conjointe|famille|enfants|soeur|frere|voisin|voisine|petit fils|petite fille)`,
    () => ({ is: 'who', who: 'family' }),
  ),
  rule(kinds.warning, String.raw`(?:some|any)(?:body|one)|quelqu un|quelque un|get help|ask for help|(?:demander|demande|chercher|cherche) de l aide|de l aide|help`, () => ({ is: 'who', who: 'someone' })),
  rule(kinds.warning, CALL, () => ({ is: 'call' })),
  rule(
    kinds.warning,
    String.raw`(?:i would |i will |i |would )?(?:go|going|went|get|head|run|drive|rush)(?: straight| right)?(?: over)? to|take me to|(?:je )?(?:vais|irais|irai|cours)(?: tout de suite| directement)?(?: a| au)?|aller(?: a| au)?|(?:qu on |que on )?(?:m amene|me amene|m emmene|me emmene)(?: a| au)?|me rendre(?: a| au)?`,
    () => ({ is: 'go' }),
  ),
  rule(
    kinds.warning,
    String.raw`wait(?: and see| a bit| a little| a while| it out| for it to pass)?|waiting|see if|sit still|do nothing|nothing|(?:j )?attend\w*(?: un peu| que ca passe)?|patient\w*|voir si|rien|watch it|keep an eye on it|hold off|ride it out`,
    () => ({ is: 'action', do: 'wait' }),
  ),
  rule(
    kinds.warning,
    String.raw`lie down|lay down|rest|sit down|relax|put my feet up|elevate|drink (?:some |more |less |a )?(?:water|fluids|glass of water)|drink less|eat less|eat something|cut back|(?:i would |i will |i )?take(?: an?| another| some| my| one| the| a couple of| 2)?|get under the covers|sleep it off|(?:je )?(?:m allonge|me allonge|me repose|me couche|me assois|m assois)|(?:m |me )(?:allonger|reposer|coucher|asseoir)|(?:boire|manger) moins|(?:je )?(?:bois|mange) moins|(?:je )?prends(?: un| une| des| mon| ma| 1| 2)?|prendre(?: un| une| des| mon| ma)?|(?:je )?(?:leve|sureleve) les pieds`,
    () => ({ is: 'action', do: 'self_care' }),
  ),
  rule(
    kinds.warning,
    String.raw`if it (?:gets|get|is getting|got) worse|if (?:it )?(?:does not|do not|did not) (?:go away|stop|get better|pass|settle(?: down)?|improve)|if it (?:does not|do not)|if it (?:is )?still (?:there|bad|hurts)|if it (?:continues|keeps going)|if not|tomorrow|later(?: on)?|the next day|next (?:time|week|month)|(?:after|in) a (?:while|bit|few (?:minutes|hours|days))|si (?:ca|cela) (?:empire|continue|persiste|dure)|si (?:ca|cela) (?:ne )?(?:pas passe|passe pas|s arrete pas|se arrete pas)|sinon|demain|plus tard|(?:apres|dans) (?:un moment|quelques (?:minutes|heures|jours))|quand je (?:le|la) (?:vois|verrai)|la semaine prochaine|au (?:prochain )?rendez vous|jusqu au (?:prochain )?rendez vous|when i see (?:him|her|them|the doctor|my doctor)|in a few days|at my (?:next )?(?:visit|appointment)|until my next (?:visit|appointment)`,
    marker('later'),
  ),
  rule(kinds.warning, String.raw`if|si`, marker('if')),
  rule(kinds.warning, String.raw`right away|immediately|right now|at once|tout de suite|immediatement|sur le champ|au plus vite|vite|rapidement|quick(?:ly)?`, marker('skip')),
];

/* ------------------------------------------------ the next visit */

const WEEKDAYS = ['sunday|dimanche', 'monday|lundi', 'tuesday|mardi', 'wednesday|mercredi', 'thursday|jeudi', 'friday|vendredi', 'saturday|samedi'];
const MONTHS = ['january|janvier', 'february|fevrier', 'march|mars', 'april|avril', 'may|mai', 'june|juin', 'july|juillet', 'august|aout', 'september|septembre', 'october|octobre', 'november|novembre', 'december|decembre'];
const WEEKDAY = `(${WEEKDAYS.join('|')})`;
const MONTH = `(${MONTHS.join('|')})`;
const DAY_NUMBER = String.raw`([0-3]?\d)(?:th)?`;

const nothingYet: DatePiece = { weekday: null, day: null, month: null, year: null, relative: false };
const datePiece = (piece: Partial<DatePiece>): Event => ({ is: 'date', date: { ...nothingYet, ...piece } });
const weekdayOf = (word: string) => WEEKDAYS.findIndex((names) => names.split('|').includes(word));
const monthOf = (word: string) => MONTHS.findIndex((names) => names.split('|').includes(word)) + 1;
const year = (word: string | undefined) => (word ? (word.length === 2 ? 2000 + Number(word) : Number(word)) : null);

function slashed(first: number, second: number, third: string | undefined, lang: 'en' | 'fr'): Event {
  const [month, day] = lang === 'en' ? [first, second] : [second, first];
  return datePiece({ month, day, year: year(third) });
}

function visitRules(lang: 'en' | 'fr'): Rule[] {
  return [
    rule(
      kinds.visit,
      String.raw`next week|la semaine (?:prochaine|qui vient)|(?:in|within) (?:a|one|1|2|two) weeks?|dans (?:une|1|2) semaines?|(?:d ici|de ici) (?:une|1|2) semaines?|in (?:a few|\d+) days|dans (?:quelques|\d+) jours|tomorrow|demain|soon|bientot|today|aujourdhui|this week|cette semaine|the day after tomorrow|apres demain`,
      () => datePiece({ relative: true }),
    ),
    rule(kinds.visit, String.raw`next|this coming|coming|prochaine?`, () => datePiece({ relative: true })),
    rule(kinds.visit, String.raw`qui vient|de la semaine prochaine|of next week`, () => datePiece({ relative: true })),
    rule(kinds.visit, WEEKDAY, (m) => datePiece({ weekday: weekdayOf(m[1]!) })),
    rule(kinds.visit, String.raw`${MONTH}(?: the)? ${DAY_NUMBER}(?: ,)?(?: (20\d\d))?`, (m) => datePiece({ month: monthOf(m[1]!), day: Number(m[2]), year: year(m[3]) })),
    rule(kinds.visit, String.raw`(?:the |le |on the )?${DAY_NUMBER} (?:(?:of|de) )?${MONTH}(?: (?:of )?(20\d\d))?`, (m) =>
      datePiece({ day: Number(m[1]), month: monthOf(m[2]!), year: year(m[3]) }),
    ),
    rule(kinds.visit, String.raw`(\d{1,2})/(\d{1,2})(?:/(\d{2}|\d{4}))?`, (m) => slashed(Number(m[1]), Number(m[2]), m[3], lang)),
    rule(kinds.visit, String.raw`(?:on )?(?:the )?([0-3]?\d)th|le ([0-3]?\d)(?! (?:am|pm|heures?|h |et ))`, (m) => datePiece({ day: Number(m[1] ?? m[2]) })),
    rule(kinds.visit, `(?<=(?:${WEEKDAYS.join('|')}) )(?:the )?${DAY_NUMBER}(?! ?(?:am|pm|oclock|y |:))`, (m) => datePiece({ day: Number(m[1]) })),
    rule(kinds.visit, `(?:in |en |de )?${MONTH}`, (m) => datePiece({ month: monthOf(m[1]!) })),
    rule(kinds.visit, String.raw`20\d\d`, (m) => datePiece({ year: Number(m[0]) })),
    // "With Dr. Okafor": who the visit is with, not when.
    rule(kinds.visit, String.raw`(?:with|avec) (?:the |le |la |mon |ma )?(?:dr|dre|docteur|docteure|doctor)(?: [a-z]+)?`, marker('skip')),
  ];
}

/* ------------------------------------------------ words that change what the rest means */

/**
 * Words that can turn a right answer into a wrong one ("8 and 2, except on weekends") when no phrase
 * we know explains them. Each one left over makes the answer unclear rather than right. They match
 * only on their own: "when I wake up" and "no more Advil" are phrases we read, and take the word.
 */
const CAUTION_DOSES = String.raw`except|unless|sauf|excepte|a moins que|moins|only|seulement|instead|plutot|a la place|switch\w*|chang\w*|remplac\w*|double|extra|more|plus|less|up to|jusqu|jusque|at least|au moins|at most|au plus|or more|ou plus|miss|missed|oubli\w*|first|d abord|de abord|if|si|later|weekends?|fins? de semaine|weeks?|semaines?|months?|mois|hours?|heures?|minutes?|until|till|before|after|avant|apres`;
const CONDITION = String.raw`not|no|feel|feels|need|remember|tired|hurts?|swell\w*|out|bad|worse|better|sick|can|goes down|gone|pas|peux|besoin|sens|pense|mal|sors|fatiguee?|mieux|pire|baisse|passe`;
const WEEKDAY_WORDS = String.raw`(?:on )?(?:sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?)|(?:le )?(?:dimanches?|lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?)`;

const cautionRules: Rule[] = [
  rule(kinds.medicines, CAUTION_DOSES, marker('unsure')),
  rule(kinds.medicines, WEEKDAY_WORDS, marker('unsure')),
  rule(kinds.medicines, String.raw`\d+`, marker('unsure')),
  // "When I'm not too tired" is a condition. "Quand je regarde la tele" only says when.
  rule(kinds.medicines, String.raw`(?:when|whenever|quand|lorsque)(?=[^,.?]* (?:${CONDITION})(?: |$))`, marker('unsure')),
  rule(kinds.warning, String.raw`first|d abord|de abord|before|avant|after|apres|when|quand|until|next|prochaine?|weeks?|semaines?|minutes?|hours?|heures?|while|moment|later|only|seulement`, marker('unsure')),
];

/* ------------------------------------------------ how the sentence hangs together */

/** Phrases that say nothing about the answer, read first so that their words mean nothing else: "good morning" is no time. */
const fillerRules: Rule[] = [
  rule(kinds.all, String.raw`good (?:morning|afternoon|evening|night)|goodnight|bonjour|bonsoir|bonne (?:nuit|journee|soiree)`, marker('skip')),
  rule(kinds.all, String.raw`(?:will not|do not|never|would not) forget|so i do not forget|pour ne pas (?:l )?oublier|pour pas (?:l )?oublier`, marker('skip')),
  rule(kinds.all, String.raw`(?:the |la |le |l )?(?:first|second|premiere?|deuxieme|seconde?|other|autre)(?: one| dose| pill| dose| pilule| comprime)|la premiere|si dieu veut|god willing|(?:up )?(?:till|until) all hours`, marker('skip')),
  // "Celle du coeur", "celle-là" only point. "Celle que non" stays a doubt.
  rule(kinds.all, String.raw`(?:celles?|celui|ceux)(?: (?:la|ci)|(?= (?:du|de|des|d|pour) ))`, marker('skip')),
  rule(kinds.all, String.raw`every ?day|everyday|tous les jours|chaque jour|daily|quotidiennement|par jour|each time|every time|at a time|a chaque fois|chaque fois|c est tout|ce est tout|same as always|comme toujours|comme d habitude|comme de habitude`, marker('skip')),
];

const shapeRules: Rule[] = [
  rule(
    kinds.all,
    String.raw`(?:i )?(?:do not|did not|really do not|honestly do not) (?:know|remember|recall)|(?:i )?(?:am )?not (?:sure|certain)|no (?:idea|clue)|(?:i )?(?:forgot|forget)|can not (?:remember|recall|think|tell|say)|could not (?:tell|say|remember)|(?:can|could|would) you (?:repeat|say)|repeat(?: that| it| please)?|say (?:that|it) again|(?:come again|pardon|sorry|excuse me|huh|what)(?= \?)|what did you say|what was (?:it|that)|when was (?:it|that)|which (?:one )?was (?:it|that)|how many was (?:it|that)|how many (?:were|are) (?:they|there)|what (?:should|do|would) i do|(?:i would )?have to (?:look|check)|beats me|who knows`,
    marker('lost'),
  ),
  rule(
    kinds.all,
    String.raw`(?:je )?(?:ne )?(?:le )?sais (?:vraiment )?pas|sais plus|(?:je )?(?:ne )?(?:me )?(?:souviens|rappelle) (?:pas|plus)|(?:j )?ai oublie|je ai oublie|(?:je )?(?:n |ne )?ai pas compris|pas compris|(?:je )?(?:ne )?suis pas (?:sure?|certaine?)|pas (?:sure?|certaine?)|(?:pouvez|peux|pourriez|pourrais) (?:vous |tu )?repeter|repetez|repete|(?:comment|quoi|pardon|hein)(?= \?)|qu est ce que (?:vous avez dit|je fais|je dois faire)|que est ce que (?:vous avez dit|je fais|je dois faire)|(?:je )?(?:ne )?(?:saurais|pourrais) pas (?:vous |te )?(?:le )?dire|(?:ca|cela) (?:m |me )echappe|(?:c etait|ce etait) (?:quand|lequel|combien)|aucune idee|qui sait`,
    marker('lost'),
  ),
  rule(
    kinds.all,
    String.raw`sometimes|maybe|perhaps|probably|i guess|i suppose|more or less|or so|depends|it depends|one or the other|or something|parfois|des fois|quelquefois|peut etre|probablement|je pense|je suppose|je crois|a peu pres|plus ou moins|(?:ca|cela) depend|l un ou l autre|le un ou le autre|quelque chose comme ca|ou quelque chose|il me semble`,
    marker('unsure'),
  ),

  // A "no" on its own, or followed by "wait" or "sorry", takes back what was just said.
  rule(
    kinds.all,
    String.raw`(?:no|non)(?= (?:,|\.|\?)|$)|(?:no|non) (?:wait|sorry|attends|attendez|pardon|plutot|en fait|i mean)|(?:wait|pardon|desole|desolee|sorry|attends|attendez)(?= (?:,|\.))|i mean|actually|en fait|or rather|scratch that|je veux dire|ou plutot|(?:je )?(?:me )?(?:suis )?trompee?|je corrige|let me correct(?: that| myself)?|correction|no no|non non`,
    marker('fix'),
  ),
  // "The clock says 8 and 2, so 8 in the morning and 2 in the afternoon" restates the times.
  rule(kinds.timed, String.raw`so(?= (?:\d|at|in the|its))|donc(?= (?:\d|a \d|le|c est))`, marker('fix')),
  rule(kinds.all, String.raw`because|cause|cuz|since|parce que|puisque|comme ca|pour que|pour pas|pour ne pas|so (?:that|i|my|they|we|you|he|she)`, marker('reason')),
  rule(kinds.all, String.raw`used to|avant (?:je |j )|(?:je |j )?(?:le |la |les )?(?:prenais|avais l habitude)|je (?:le |la )?prenais|in the past|it used to be|autrefois|avant(?= (?:,|c etait))`, marker('past')),
  rule(kinds.all, String.raw`or|ou(?: bien)?|either|soit`, marker('or')),
  rule(kinds.timed, String.raw`between|from|entre|a partir de|depuis|before|until|till|jusqu a|jusque a|jusqu au|avant|no later than|au plus tard|by the latest|after|apres`, marker('loose')),
  rule(
    kinds.all,
    String.raw`not|no longer|no|never|ni|do not|does not|did not|would not|should not|will not|can not|must not|is not|are not|was not|skip|skipping|i do not take the one|non|pas|jamais|aucunement|(?:je )?saute`,
    marker('not'),
  ),
  rule(kinds.all, String.raw`eat|eating|ate|eats|running|run|sleep|sleeping|drink|drinking|wake|feel|feeling|mange|manger|dors|dormir|bois|marche`, marker('other')),
];

const breakRules: Rule[] = [
  rule(kinds.all, ',', () => ({ is: 'break', strength: 'comma' })),
  rule(kinds.all, String.raw`\.|\?|!`, () => ({ is: 'break', strength: 'end' })),
  rule(kinds.all, String.raw`and(?: then)?|et(?: puis| ensuite| apres(?= (?:ma|mon) ))?|then|puis|pis|ensuite|also|aussi|plus|another|autre`, () => ({ is: 'break', strength: 'and' })),
  rule(kinds.all, String.raw`but|mais|now|maintenant|however|though|cependant|pourtant|nowadays|de nos jours`, () => ({ is: 'break', strength: 'but' })),
];

/**
 * Words that never change what an answer means: "I think it's the water pill, honey". Any other word
 * that no rule explains could be the one that makes the answer wrong ("8 and 2, except Sundays"),
 * so it keeps the answer from being graded right. The model can still turn such words into facts.
 */
const harmless = new RegExp(
  `^(?:${[
    // English
    'i|me|my|mine|myself|you|your|it|its|they|them|their|we|us|our|he|she|him|her|his|the|a|an|this|that|these|those|there|here',
    'is|am|are|was|were|be|been|being|will|would|should|could|can|do|does|did|have|has|had|got|gonna|need|needs|must|supposed|going',
    'to|of|for|at|in|on|with|by|as|well|oh|ok|okay|yes|yeah|yep|sure|right|alright|um|so|just|really|pretty|exactly|again|always',
    'think|thought|believe|know|knew|say|says|said|told|tells|wrote|written|reads|paper|sheet|instructions|card|clock',
    'dear|honey|sweetie|sweetheart|hon|darling|maam|sir|please|thanks|thank|like|too|what|which|lord|gosh|goodness|god|let|see',
    'pill|pills|tablet|tablets|capsule|capsules|medicine|medicines|medication|medications|meds|one|ones|dose|doses|time|water|glass|full',
    'take|taking|took|takes|give|gives|gave|doctor|nurse|dr|siyes|seknow|once|same|thing|starting|beginning|around|years|anyway|down',
    'son|daughter|wife|husband|kids|grandson|granddaughter|neighbor|friend',
    // How a pill looks says nothing about when or how many.
    'little|small|big|large|tiny|white|blue|pink|yellow|orange|round|oval|petite?s?|grosse?|grande?|blanc\\w*|bleue?s?|roses?|jaunes?|ronde?s?',
    'car|given',
    // French
    'je|j|tu|il|elle|on|nous|vous|ils|elles|le|la|les|l|un|une|des|de|d|du|au|aux|a|en|y|avec|que|qu|qui|me|m|mon|ma|mes|se|s|te|ton|ta|tes|son|sa|ses|ce|c|cet|cette|ces|ca|cela|est|sont|etait|ai|as|avons|avez|ont|suis|sommes|etes|fais|fait|faut|ne|n',
    'bon|bonne|ben|alors|voila|oui|ouais|bien|sur|d accord|accord|merci|madame|monsieur|cher|chere|infirmiere|infirmier|medecin|docteur|feuille|papier|fiche|dit|disait|pense|crois',
    'pilule|pilules|comprime|comprimes|cachet|cachets|gelule|gelules|medicament|medicaments|remede|remedes',
    'ecoute|ecoutez|excusez|belle|beau|laquelle|lequel|deja|pour|peu|donne|donnes|donnait|auto|voiture|char',
    'fils|fille|femme|mari|voisin|voisine|ami|amie',
    'juste|toujours|encore|vraiment|exactement|correct|justement|dois|doit|devrais|peux|peut|vais|meme|chose|commencant|note|ecrit|marque|eau|verre|plein',
  ].join('|')})$`,
);

/** Saying the warning sign back is no reason for doubt: "if I have chest pain, I call 911". */
const signWords = new RegExp(
  `^(?:${[
    'chest|pain|pains|hurts|hurt|breathe|breath|breathing|air|lips|blue|fever|temperature|weight|pounds|gain|gained|put on',
    'swell|swells|swelling|swollen|feet|legs|ankles|cough|coughing|mucus|phlegm|happens|resting|catch|heart|lung|lungs',
    'poitrine|douleur|mal|respirer|respire|air|souffle|levres|bleues|bleuatres|fievre|temperature|poids|livres|pris|prends|enfle|enflent|enfles|enflees|pieds|jambes|chevilles',
    'toux|tousse|glaires|passe|repos|coeur|poumon|poumons',
  ].join('|')})$`,
);

function isHarmless(word: string, kind: QuestionKind): boolean {
  return harmless.test(word) || (kind === 'warning_action' && signWords.test(word));
}

/**
 * Reads plain words into events. At each word the longest phrase wins; on a tie the earlier rule.
 * A medicine name wins only when it is longer than any phrase, so "with my breakfast" is a moment
 * and "with my metoprolol" is a medicine.
 */
const rulesFor = {
  en: [...fillerRules, ...visitRules('en'), ...clockRules, ...momentRules, ...doseRules, ...medicineRules, ...warningRules, ...shapeRules, ...cautionRules, ...breakRules],
  fr: [...fillerRules, ...visitRules('fr'), ...clockRules, ...momentRules, ...doseRules, ...medicineRules, ...warningRules, ...shapeRules, ...cautionRules, ...breakRules],
};

export function lex(words: string, kind: QuestionKind, finder: NameFinder, lang: 'en' | 'fr'): Event[] {
  const rules = rulesFor[lang].filter((r) => r.kinds.includes(kind));
  const findsMedicines = (kinds.medicines as readonly QuestionKind[]).includes(kind);
  const events: Event[] = [];
  let at = 0;
  while (at < words.length) {
    let best: { length: number; events: Event[] } | null = null;
    for (const r of rules) {
      r.re.lastIndex = at;
      const m = r.re.exec(words);
      if (m && m[0].length > 0 && m[0].length > (best?.length ?? 0)) best = { length: m[0].length, events: r.make(m) };
    }
    const named = findsMedicines ? finder.at(words.slice(at)) : null;
    if (named && named.length > (best?.length ?? 0)) best = { length: named.length, events: [{ is: 'medicine', said: words.slice(at, at + named.length) }] };
    if (best) events.push(...best.events.filter((e) => !(e.is === 'amount' || e.is === 'count' || e.is === 'total' || e.is === 'days') || Number.isFinite(e.n)));
    else if (!isHarmless(words.slice(at).split(' ', 1)[0]!, kind)) events.push({ is: 'unknown' });
    const next = words.indexOf(' ', at + (best?.length ?? 1));
    at = next === -1 ? words.length : next + 1;
  }
  return events;
}
