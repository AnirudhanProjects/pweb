/**
 * The words people use, in English and Spanish, and what each phrase tells us. It turns plain words
 * (see plain.ts) into a list of events: a clock time, a moment of the day, a medicine, a "no", a
 * self-correction. listen.ts then reads the events in order. Nothing here decides whether an answer
 * is right.
 */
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
    re: new RegExp(`(?:${source})(?= |$)`, 'y'),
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

const NUM = String.raw`\d+(?:\.\d+)?|one|una|uno|un`;
const HALF = String.raw`half(?: of)?(?: a| an| one)?|1/2|media|medio`;

function count(word: string | undefined): number {
  if (word === undefined) return NaN;
  if (/^\d/.test(word)) return Number(word);
  if (/^(one|una|uno|un|a single|single|una sola)$/.test(word)) return 1;
  if (/^(a couple|a couple of|couple of|un par|un par de|both|ambas|ambos)$/.test(word)) return 2;
  if (/^(one and a half|1 and a half|una y media|1 y media)$/.test(word)) return 1.5;
  if (new RegExp(`^(?:${HALF})$`).test(word)) return 0.5;
  if (/^(none|ninguna|ninguno|neither|not any|zero|nothing)$/.test(word)) return 0;
  return NaN;
}

/* ------------------------------------------------ clock times */

const AT = String.raw`(?:at|around|about|by|right at|at about|at around|a las|a la|alas|como a las|como a la|como las|tipo|sobre las|a eso de las)`;
const H = String.raw`([01]?\d|2[0-4])`;
const MIN = String.raw`([0-5]\d)`;
const SUFFIX = String.raw`(?: (am|pm|oclock|horas|hrs|hours|en punto))?`;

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
  // "Ocho y dos" is two times, so only minutes that people say after "y" count: "y cuarto", "y media", "y 15".
  rule(kinds.timed, `(?:${AT} )?${H} y (media|cuarto|[1-5][05])${SUFFIX}`, (m) =>
    clock(Number(m[1]), m[2] === 'media' ? 30 : m[2] === 'cuarto' ? 15 : Number(m[2]), m[3]),
  ),
  rule(kinds.timed, `(?:${AT} )?${H} and a half${SUFFIX}`, (m) => clock(Number(m[1]), 30, m[2])),
  rule(kinds.timed, String.raw`(?:${AT} )?${H} menos (cuarto|[0-5]\d)`, (m) => before(Number(m[1]), m[2] === 'cuarto' ? 15 : Number(m[2]))),
  rule(kinds.timed, `(?:${AT} )?(?:a )?(half|quarter) (?:past|after) ${H}${SUFFIX}`, (m) => clock(Number(m[2]), m[1] === 'half' ? 30 : 15, m[3])),
  rule(kinds.timed, `(?:${AT} )?(?:a )?quarter (?:to|of|till|before) ${H}`, (m) => before(Number(m[1]), 15)),
  rule(kinds.timed, `(?:${AT} )?(?:un |a )?cuarto para (?:las |la )?${H}`, (m) => before(Number(m[1]), 15)),
  rule(kinds.timed, `(?:${AT} )?${MIN} (?:minutos )?para (?:las |la )?${H}`, (m) => before(Number(m[2]), Number(m[1]))),
  rule(kinds.timed, `(?:at|a la|around|about|como a la) (?:one|una)${SUFFIX}`, (m) => clock(1, 0, m[1])),
  rule(kinds.clocks, `(?:${AT} )?${H}${SUFFIX}`, (m) => clock(Number(m[1]), 0, m[2])),
  // When the question is how many, a bare "two" is a count of pills; it is a time only with "at" or "am".
  rule(kinds.amount, `${AT} ${H}${SUFFIX}`, (m) => clock(Number(m[1]), 0, m[2])),
  rule(kinds.amount, `${H} (am|pm|oclock|horas|en punto)`, (m) => clock(Number(m[1]), 0, m[2])),
];

/* ------------------------------------------------ moments of the day */

const moment = (m: Moment, food?: 'with') => (): Event[] => (food ? [{ is: 'moment', moment: m }, { is: 'food', food }] : [{ is: 'moment', moment: m }]);

const PREP = String.raw`(?:in|during|every|each|this|of|on|at|by|in the|during the|on the|at the)`;
const ES_PREP = String.raw`(?:en|por|de|todas|todos|cada|en las|por las|a la|de las|durante la|toda la)`;
const BREAKFAST_FOOD = String.raw`breakfast|oatmeal|toast|cereal|coffee|eggs`;

const momentRules: Rule[] = [
  rule(
    kinds.timed,
    String.raw`(?:when|as soon as|after|right after|once) i (?:wake|get) up|first thing(?: in the morning)?|upon waking|(?:al|nada mas|nomas|en cuanto|apenas|recien|cuando) (?:me )?(?:levantarme|levanto|despertarme|despierto)|al despertar|wake up|get up`,
    moment('waking'),
  ),
  rule(kinds.timed, String.raw`(?:with|at|after|over|during) (?:my |the |a |your )?(?:${BREAKFAST_FOOD})(?: ?time)?|(?:con|en|despues del?|durante|a la hora del?|al) (?:el |mi |su )?(?:desayuno|desayunar|cafecito|cafe|pan|cafe con leche)`, moment('breakfast', 'with')),
  rule(kinds.timed, String.raw`before (?:my |the |i (?:eat|have) )?breakfast|antes del? (?:el )?desayuno|antes de desayunar|sin desayunar|without (?:my )?breakfast`, () => [
    { is: 'moment', moment: 'breakfast' },
    { is: 'food', food: 'without' },
  ]),
  rule(kinds.timed, String.raw`(?:my |the )?breakfast(?: ?time)?|(?:el )?desayuno|desayunar`, moment('breakfast')),
  rule(kinds.timed, String.raw`late (?:in the )?morning|mid ?morning|(?:a )?media manana`, moment('late_morning')),
  rule(kinds.timed, String.raw`(?:${PREP} )?(?:the )?mornings?|early (?:in the )?morning|(?:${ES_PREP} )(?:la |las )?mananas?|temprano`, moment('morning')),
  // In a question about a visit, "manana" alone is "tomorrow".
  rule(kinds.doses, String.raw`mananas?`, moment('morning')),
  rule(kinds.timed, String.raw`(?:at )?(?:noon|midday|12 noon)|(?:al |a )?mediodia|a las 12 del dia`, moment('noon')),
  rule(kinds.timed, String.raw`(?:with|over) (?:my |the )?lunch(?: ?time)?|(?:con|durante) (?:el |mi )?almuerzo|(?:con|durante) (?:la |mi )comida`, moment('lunch', 'with')),
  rule(kinds.timed, String.raw`after (?:my |the )?lunch(?: ?time)?|(?:despues|luego) (?:del?|de la) (?:almuerzo|comida)|despues de almorzar`, moment('after_lunch', 'with')),
  rule(kinds.timed, String.raw`(?:at |for )?(?:my |the )?lunch(?: ?time)?|(?:en |a la hora de |a la hora del )?(?:el |la )?(?:almuerzo|comida)|almorzar`, moment('lunch')),
  rule(kinds.timed, String.raw`late (?:in the )?afternoon|(?:al )?atardecer|al caer la tarde`, moment('late_afternoon')),
  rule(kinds.timed, String.raw`(?:${PREP} )?(?:the )?afternoons?`, moment('afternoon')),
  rule(kinds.timed, String.raw`(?:${ES_PREP} )?(?:la |las )?tardes?`, moment('tarde')),
  rule(kinds.timed, String.raw`(?:with|at|over|during) (?:my |the )?(?:dinner|supper)(?: ?time)?|(?:con|durante|a la hora de) (?:la |mi )?cena`, moment('dinner', 'with')),
  rule(kinds.timed, String.raw`after (?:my |the )?(?:dinner|supper)|despues de (?:la )?cena|despues de cenar`, moment('after_dinner', 'with')),
  rule(kinds.timed, String.raw`(?:before )?(?:my |the )?(?:dinner|supper)(?: ?time)?|(?:en |antes de )?(?:la )?cena|cenar`, moment('dinner')),
  rule(kinds.timed, String.raw`(?:${PREP} )?(?:the )?evenings?`, moment('evening')),
  rule(
    kinds.timed,
    String.raw`(?:at|before|by|right before|just before) bed ?time|bed ?time|before (?:i go to )?(?:bed|sleep|sleeping)|before i (?:sleep|go to sleep|lie down for the night)|(?:when|before) i go to (?:bed|sleep)|go to bed|(?:a la hora de|antes de|al|para) (?:ir(?:me)? a )?(?:dormir(?:me)?|acostarme|la cama)|cuando me (?:voy a )?(?:dormir|acostar|acuesto)|cuando me voy a la cama`,
    moment('bedtime'),
  ),
  rule(kinds.timed, String.raw`(?:at )?midnight|(?:a )?(?:la )?medianoche|12 at night`, moment('midnight')),
  rule(kinds.timed, String.raw`(?:de |en )?la madrugada|madrugada|(?:in the )?middle of the night|(?:the )?(?:wee|small) hours`, moment('small_hours')),
  rule(kinds.timed, String.raw`(?:${PREP} )?(?:the )?nights?|(?:at )?night ?time|tonight|(?:${ES_PREP} )?(?:la |las )?noches?`, moment('night')),
  rule(kinds.timed, String.raw`with (?:my |a |each |every )?meals?|at meal ?times?|(?:con|en) (?:las |cada )?comidas|cuando (?:me siento a )?(?:como|comer)|a la hora de comer|despues de comer|after (?:i )?eat(?:ing)?|when i eat`, moment('mealtime', 'with')),
  rule(kinds.when, String.raw`(?:some ?time|sometime) later|later(?: on)?|(?:un poco )?mas tarde|otra hora|another time|whenever i remember|cuando me acuerdo|when i remember`, moment('other')),
];

/* ------------------------------------------------ how often, how much, how long */

const PILL = String.raw`pills?|pillitas?|tablets?|tabs?|capsules?|caps|pastill\w*|pildoras?|tabletas?|capsulas?|comprimidos?|of them|of those|de ellas|de ellos`;
const DAY = String.raw`(?:a|per|each|every|al|por|cada|in a|a la|en el) (day|dia|week|semana|month|mes)`;

function often(n: number, unit: string | undefined): Event {
  return unit && !/^(day|dia)$/.test(unit) ? { is: 'routine', routine: 'not_daily' } : { is: 'count', n };
}

const doseRules: Rule[] = [
  rule(kinds.doses, `(${NUM}|2|3|4) (?:times?|x|veces) ${DAY}`, (m) => often(count(m[1]), m[2])),
  rule(kinds.doses, `(${NUM}) (?:times?|x|veces)(?: (?:daily|diarias?|diarios?))?`, (m) => ({ is: 'count', n: count(m[1]) })),
  rule(kinds.doses, `(?:una|1) (?:sola )?vez ${DAY}`, (m) => often(1, m[1])),
  rule(kinds.doses, String.raw`una sola vez|(?:just|only) once|solo una vez`, () => ({ is: 'count', n: 1 })),
  rule(kinds.doses, `twice(?: ${DAY})?(?: daily)?`, (m) => often(2, m[1])),
  rule(kinds.doses, String.raw`once (?:a|per|each|every) (day|week|month)|once daily`, (m) => often(1, m[1])),
  rule(kinds.doses, String.raw`(?:en )?(?:los )?(\d) tiempos(?: de comida)?`, (m) => ({ is: 'count', n: Number(m[1]) })),
  rule(kinds.doses, String.raw`(?:every|each|cada) (\d+) (?:hours?|horas|hrs)`, (m) => ({ is: 'apart', hours: Number(m[1]) })),
  rule(kinds.doses, `(${NUM}) (?:(?:${PILL}) )?(?:a|in a|per|each|al|por|en el) (?:day|dia)`, (m) => ({ is: 'total', n: count(m[1]) })),

  rule(
    kinds.doses,
    `(?:just |only |solo |nomas |nada mas )?(${NUM}|a single|a couple of|a couple|couple of|un par de|una sola|${HALF}|one and a half|1 and a half|una y media|1 y media) (?:${PILL})`,
    (m) => ({ is: 'amount', n: count(m[1]) }),
  ),
  rule(kinds.doses, String.raw`(?:las |los )?(\d|both) (?:juntas|juntos|together|at once|at a time|at the same time)|both of them|ambas`, (m) => ({ is: 'amount', n: m[1] ? count(m[1]) : 2 })),
  // When the question is how many, a number or "half" on its own is the answer.
  rule(kinds.amount, `(?:just |only |solo |nomas |nada mas )?(${NUM})(?: sola| solo| single)?`, (m) => ({ is: 'amount', n: count(m[1]) })),
  rule(kinds.amount, `a single|a couple|un par|both|${HALF}|one and a half|1 and a half|una y media|1 y media|una sola`, (m) => ({ is: 'amount', n: count(m[0]) })),
  rule(kinds.amount, String.raw`none|ninguna|ninguno|neither|not any|zero`, (m) => ({ is: 'amount', n: count(m[0]) })),

  rule(kinds.doses, String.raw`(\d+(?:\.\d+)?) ?(?:mg|mgs|milligrams?|miligramos?)`, (m) => ({ is: 'mg', n: Number(m[1]) })),
  rule(kinds.doses, String.raw`(?:for|por|durante|x) (?:the next |los proximos )?(${NUM}) (?:days?|dias)|(\d+) (?:days?|dias)`, (m) => ({ is: 'days', n: count(m[1] ?? m[2]) })),
  rule(kinds.doses, String.raw`(?:for|por|durante) (?:a|one|1|una) (?:week|semana)`, () => ({ is: 'days', n: 7 })),

  rule(kinds.doses, String.raw`with (?:some )?food|with (?:a |some )?(?:meal|something to eat|something in my stomach)|con (?:comida|alimentos?|algo de comer|algo en el estomago)|comiendo`, () => ({ is: 'food', food: 'with' })),
  rule(kinds.doses, String.raw`on an? empty stomach|on empty stomach|without (?:food|eating|eating anything)|before (?:i )?eat(?:ing)?(?: anything)?|antes de comer|en ayunas|sin comer|sin (?:comida|alimentos?)|con el estomago vacio`, () => ({ is: 'food', food: 'without' })),

  rule(
    kinds.doses,
    String.raw`only (?:when|if)|(?:just |only )?(?:when|whenever|if) (?:i (?:need|feel|have|get|hurt|am in pain)|my (?:legs|feet|ankles|knees|back|head)|it hurts)|as needed|as many as i need|as much as i need|(?:solo|nomas|nada mas) (?:cuando|si)|cuando (?:me duele|la necesito|lo necesito|me hincho|me siento mal)|si me duele|cuando de plano`,
    () => ({ is: 'routine', routine: 'as_needed' }),
  ),
  rule(
    kinds.doses,
    String.raw`every other (?:day|week)|every (?:2|second|few) (?:days?|weeks?)|cada (?:2|otra) semanas?|un dia (?:si|siyes) y (?:un dia|otro) no|cada (?:tercer|otro|2) dias?|weekly|semanal\w*|cada semana|every week`,
    () => ({ is: 'routine', routine: 'not_daily' }),
  ),
  rule(
    kinds.doses,
    String.raw`(?:i )?(?:do not|no longer|never) take (?:it|them|that one|those|any)(?: anymore| any more)?(?= (?:,|\.|\?)|$)|(?:i )?stopped (?:taking )?(?:it|them)|ya no (?:me )?(?:la|lo|las|los) (?:tomo|uso|estoy tomando)|ya no (?:la|lo) tomo|no (?:me )?(?:la|lo) tomo(?= (?:,|\.|\?)|$)`,
    () => ({ is: 'routine', routine: 'not_taking' }),
  ),
  rule(kinds.doses, String.raw`all day(?: long)?|todo el dia|any ?time|whenever(?! i need)|a cualquier hora|cuando sea|cuando quiera`, () => ({ is: 'routine', routine: 'any_time' })),
  rule(
    kinds.doses,
    String.raw`(?:until|till) (?:i (?:feel|am|get) (?:better|good|well|ok)|it is gone|i am well)|hasta que me (?:sienta|ponga) (?:mejor|bien)|hasta sentirme mejor|(?:cuando|en cuanto) (?:ya )?me sienta (?:bien|mejor)`,
    () => ({ is: 'routine', routine: 'until_better' }),
  ),
];

/* ------------------------------------------------ which medicine */

const medicineRules: Rule[] = [
  rule(
    kinds.medicines,
    String.raw`i (?:still |also |do |only |sometimes )?(?:take|use|keep taking|am taking|am still taking)(?: it| them| that one| those)|(?:aun |todavia |pero )?(?:me )?(?:lo|la|los|las) (?:tomo|uso|sigo tomando|estoy tomando)|(?:sigo|todavia) tomandol[ao]s?`,
    () => ({ is: 'takes_it' }),
  ),
  rule(kinds.stop, String.raw`all of them|all (?:the |my |of my |of the )?(?:pills|medicines|meds|medications)|all|todas(?: ellas| las pastillas| las medicinas)?|todos|everything|todo`, () => ({ is: 'every', which: 'all' })),
  rule(kinds.stop, String.raw`none(?: of them)?|ninguna|ninguno|nothing|nada|neither`, () => ({ is: 'every', which: 'none' })),
  rule(
    kinds.medicines,
    String.raw`stop(?:ped|ping|s)?|quit|no more|no longer|avoid|get rid of|throw (?:it )?(?:away|out)|dej\w*|ya no|nada de|suspend\w*|anymore|any more|cut out|have to stop|me (?:la|lo) quitaron|quitar|no mas`,
    () => ({ is: 'cue', cue: 'stop' }),
  ),
  rule(
    kinds.medicines,
    String.raw`(?:still |also )?(?:take|taking|takes|took|use|using)|(?:me )?(?:la |lo )?(?:tomo|tomar|tomando)|sigo(?: tomando| con)?|seguir(?: tomando| con)?|continu\w*|keep(?: taking| on taking| using)?|todavia(?: me (?:la|lo) tomo| (?:la|lo) tomo| tomo)?|still|aun (?:la |lo )?tomo|uso`,
    () => ({ is: 'cue', cue: 'take' }),
  ),
  rule(kinds.medicines, String.raw`with (?:my|the|his|her)|along with|together with|con (?:mi|mis|el|la|los|las|su)|junto con`, () => ({ is: 'cue', cue: 'with' })),
];

/* ------------------------------------------------ what to do about a warning sign */

const CALL = String.raw`(?:i would |i will |i |would |id )?(?:call(?:ing|ed)?|dial|phone|ring|text|contact|tell|get a hold of|llam\w*|marc\w*|(?:le |les )?habl\w*|avis\w*|(?:se lo |le )?digo|decirle|contactar)`;

const warningRules: Rule[] = [
  rule(kinds.warning, String.raw`skip\w*(?: my| the)?(?: water)?(?: pills?| medicines?| dose)?|(?:dejo|dejar|deje) de tomar(?: la| el| mi)?(?: pastilla| medicina)?`, () => ({ is: 'action', do: 'self_care' })),
  rule(kinds.warning, String.raw`911|9 one one|9 1 1|9 11|9 uno uno|9 1 one|9 one 1`, () => ({ is: 'who', who: '911' })),
  rule(kinds.warning, String.raw`(?:(?:pido|pedir|pide|get|send for|need) )?(?:an |una |la |the )?(?:ambulance|ambulancia|paramedics|paramedicos)`, () => ({ is: 'who', who: '911' })),
  rule(kinds.warning, String.raw`(?:the )?emergency (?:number|services|line)|(?:el )?numero de emergencias`, () => ({ is: 'who', who: '911' })),
  rule(kinds.warning, String.raw`(?:a |al |la )?(?:emergencias|urgencias)|emergency`, () => ({ is: 'who', who: 'emergency' })),
  rule(kinds.warning, String.raw`(?:the |la |el )?(?:hospital|emergency room|er|e r|sala de emergencias|sala de urgencias)`, () => ({ is: 'who', who: 'hospital' })),
  rule(
    kinds.warning,
    String.raw`(?:the |my |mi |el |la |a la |al |a mi |to the |to my )?(?:heart |lung )?(?:clinic|clinica(?: del corazon| del pulmon)?|doctor|doctora|doc|medico|medica|nurse|enfermera|cardiologist|cardiologo|office|consultorio)|(?:the |el |al )?(?:number|numero)(?: (?:on|in|del|de|que viene) (?:the |my |el |ahi en el )?(?:paper|papel|sheet|hoja|refrigerator|fridge))?`,
    () => ({ is: 'who', who: 'clinic' }),
  ),
  rule(
    kinds.warning,
    String.raw`(?:my |mi |a mi |to my )(?:daughter|son|wife|husband|family|kids|children|sister|brother|neighbor|grandson|granddaughter|hija|hijo|esposo|esposa|familia|hijos|hermana|hermano|vecina|vecino|nieta|nieto|marido|mujer)`,
    () => ({ is: 'who', who: 'family' }),
  ),
  rule(kinds.warning, String.raw`(?:some|any)(?:body|one)|alguien|get help|ask for help|(?:pedir|pido|busco|buscar) ayuda|help`, () => ({ is: 'who', who: 'someone' })),
  rule(kinds.warning, CALL, () => ({ is: 'call' })),
  rule(
    kinds.warning,
    String.raw`(?:i would |i will |i |would )?(?:go|going|went|get|head|run|drive|rush)(?: straight| right)?(?: over)? to|take me to|(?:me )?(?:voy|vamos|ir|irme|ire)(?: a| al)?|(?:que )?me (?:lleven|llevan|llevaran)|llevarme|lleven(?:me)?`,
    () => ({ is: 'go' }),
  ),
  rule(
    kinds.warning,
    String.raw`wait(?: and see| a bit| a little| a while| it out| for it to pass)?|waiting|see if|sit still|do nothing|nothing|(?:me )?esper\w*|aguant\w*|a ver si|ver si|nada|watch it|keep an eye on it|hold off|ride it out`,
    () => ({ is: 'action', do: 'wait' }),
  ),
  rule(
    kinds.warning,
    String.raw`lie down|lay down|rest|sit down|relax|put my feet up|elevate|drink (?:some |more |less |a )?(?:water|fluids|glass of water)|drink less|eat less|eat something|cut back|(?:i would |i will |i )?take(?: an?| another| some| my| one| the| a couple of| 2)?|get under the covers|sleep it off|(?:me )?(?:acuesto|recuesto)|acostarme|recostarme|descans\w*|repos\w*|(?:tomo|tomar|beber|bebo) menos|(?:como|comer) menos|(?:me )?tomo(?: una| un| otra| mas| unas| unos)?|tomar(?:me)?|me pongo|ponerme|(?:subo|alzo|levanto) los pies`,
    () => ({ is: 'action', do: 'self_care' }),
  ),
  rule(
    kinds.warning,
    String.raw`if it (?:gets|get|is getting|got) worse|if (?:it )?(?:does not|do not|did not) (?:go away|stop|get better|pass|settle(?: down)?|improve)|if it (?:does not|do not)|if it (?:is )?still (?:there|bad|hurts)|if it (?:continues|keeps going)|if not|tomorrow|later(?: on)?|the next day|next (?:time|week|month)|(?:after|in) a (?:while|bit|few (?:minutes|hours|days))|(?:un )?rato despues|despues de un rato|when i see (?:him|her|them|the doctor|my doctor)|cuando (?:lo|la|los) vea|la (?:proxima )?semana(?: que viene| proxima)?|en unos dias|in a few days|si no(?: se me)?(?: (?:quita|pasa|mejoro|mejora|baja))?|si sigue|si empeora|manana|mas tarde|en la cita|at my (?:next )?(?:visit|appointment)|until my next (?:visit|appointment)|hasta (?:mi|la) (?:proxima )?cita`,
    marker('later'),
  ),
  rule(kinds.warning, String.raw`if|si`, marker('if')),
  rule(kinds.warning, String.raw`right away|immediately|right now|at once|luego luego|de inmediato|enseguida|corriendo|rapido|quick(?:ly)?|ya mismo`, marker('skip')),
];

/* ------------------------------------------------ the next visit */

const WEEKDAYS = ['sunday|domingo', 'monday|lunes', 'tuesday|martes', 'wednesday|miercoles', 'thursday|jueves', 'friday|viernes', 'saturday|sabado'];
const MONTHS = ['january|enero', 'february|febrero', 'march|marzo', 'april|abril', 'may|mayo', 'june|junio', 'july|julio', 'august|agosto', 'september|septiembre|setiembre', 'october|octubre', 'november|noviembre', 'december|diciembre'];
const WEEKDAY = `(${WEEKDAYS.join('|')})`;
const MONTH = `(${MONTHS.join('|')})`;
const DAY_NUMBER = String.raw`([0-3]?\d)(?:th)?`;

const nothingYet: DatePiece = { weekday: null, day: null, month: null, year: null, relative: false };
const datePiece = (piece: Partial<DatePiece>): Event => ({ is: 'date', date: { ...nothingYet, ...piece } });
const weekdayOf = (word: string) => WEEKDAYS.findIndex((names) => names.split('|').includes(word));
const monthOf = (word: string) => MONTHS.findIndex((names) => names.split('|').includes(word)) + 1;
const year = (word: string | undefined) => (word ? (word.length === 2 ? 2000 + Number(word) : Number(word)) : null);

function slashed(first: number, second: number, third: string | undefined, lang: 'en' | 'es'): Event {
  const [month, day] = lang === 'en' ? [first, second] : [second, first];
  return datePiece({ month, day, year: year(third) });
}

function visitRules(lang: 'en' | 'es'): Rule[] {
  return [
    rule(
      kinds.visit,
      String.raw`next week|la (?:proxima )?semana(?: que viene| proxima)?|(?:in|within) (?:a|one|1|2|two) weeks?|en (?:una|1|2) semanas?|(?:como )?a la semana|in (?:a few|\d+) days|en (?:unos|\d+) dias|tomorrow|manana|soon|pronto|today|hoy|this week|esta semana|the day after tomorrow|pasado manana`,
      () => datePiece({ relative: true }),
    ),
    rule(kinds.visit, String.raw`next|this coming|coming|el proximo|proximo|la proxima|proxima`, () => datePiece({ relative: true })),
    rule(kinds.visit, String.raw`que viene|de la semana que viene|of next week`, () => datePiece({ relative: true })),
    rule(kinds.visit, WEEKDAY, (m) => datePiece({ weekday: weekdayOf(m[1]!) })),
    rule(kinds.visit, String.raw`${MONTH}(?: the)? ${DAY_NUMBER}(?: ,)?(?: (20\d\d))?`, (m) => datePiece({ month: monthOf(m[1]!), day: Number(m[2]), year: year(m[3]) })),
    rule(kinds.visit, String.raw`(?:the |el |on the )?${DAY_NUMBER} (?:of|de) ${MONTH}(?: (?:of|de|del) (20\d\d))?`, (m) =>
      datePiece({ day: Number(m[1]), month: monthOf(m[2]!), year: year(m[3]) }),
    ),
    rule(kinds.visit, String.raw`(\d{1,2})/(\d{1,2})(?:/(\d{2}|\d{4}))?`, (m) => slashed(Number(m[1]), Number(m[2]), m[3], lang)),
    rule(kinds.visit, String.raw`(?:on )?(?:the |el )?([0-3]?\d)th|el ([0-3]?\d)(?! (?:am|pm|y |de la|horas))`, (m) => datePiece({ day: Number(m[1] ?? m[2]) })),
    rule(kinds.visit, `(?<=(?:${WEEKDAYS.join('|')}) )(?:the )?${DAY_NUMBER}(?! ?(?:am|pm|oclock|y |:))`, (m) => datePiece({ day: Number(m[1]) })),
    rule(kinds.visit, `(?:in |en |de )?${MONTH}`, (m) => datePiece({ month: monthOf(m[1]!) })),
    rule(kinds.visit, String.raw`20\d\d`, (m) => datePiece({ year: Number(m[0]) })),
    // "With Dr. Okafor": who the visit is with, not when.
    rule(kinds.visit, String.raw`(?:with|con) (?:the |el |la |mi )?(?:dr|dra|doctor|doctora)(?: [a-z]+)?`, marker('skip')),
  ];
}

/* ------------------------------------------------ words that change what the rest means */

/**
 * Words that can turn a right answer into a wrong one ("8 and 2, except on weekends") when no phrase
 * we know explains them. Each one left over makes the answer unclear rather than right. They match
 * only on their own: "when I wake up" and "no more Advil" are phrases we read, and take the word.
 */
const CAUTION_DOSES = String.raw`except|excepto|unless|salvo|a menos que|menos|only|solo|solamente|instead|en vez|en lugar|switch\w*|cambi\w*|double|doble|extra|more|mas|less|up to|at least|at most|or more|o mas|miss|missed|first|primero|if|si|later|weekends?|fines? de semana|weeks?|semanas?|months?|mes|meses|hours?|horas?|minutes?|minutos?|until|till|hasta|before|after|antes`;
const CONDITION = String.raw`not|no|feel|feels|need|remember|tired|hurts?|swell\w*|out|bad|worse|better|sick|can|goes down|gone|puedo|necesito|siento|acuerdo|duele|salgo|cansad\w*|mal|mejor|peor|baja|quita`;
const WEEKDAY_WORDS = String.raw`(?:on )?(?:sundays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|domingos?|lunes|martes|miercoles|jueves|viernes|sabados?)`;

const cautionRules: Rule[] = [
  rule(kinds.medicines, CAUTION_DOSES, marker('unsure')),
  rule(kinds.medicines, WEEKDAY_WORDS, marker('unsure')),
  rule(kinds.medicines, String.raw`\d+`, marker('unsure')),
  // "When I'm not too tired" is a condition. "Cuando ya estoy viendo la novela" only says when.
  rule(kinds.medicines, String.raw`(?:when|whenever|cuando)(?=[^,.?]* (?:${CONDITION})(?: |$))`, marker('unsure')),
  rule(kinds.warning, String.raw`first|primero|before|antes|after|despues|when|cuando|until|hasta|next|proxim\w*|weeks?|semanas?|minutes?|minutos?|hours?|horas?|while|rato|later|only|solo`, marker('unsure')),
];

/* ------------------------------------------------ how the sentence hangs together */

/** Phrases that say nothing about the answer, read first so that their words mean nothing else: "good morning" is no time. */
const fillerRules: Rule[] = [
  rule(kinds.all, String.raw`good (?:morning|afternoon|evening|night)|goodnight|buen(?:os|as)? (?:dias|tardes|noches|dia)`, marker('skip')),
  rule(kinds.all, String.raw`(?:will not|do not|never|would not) forget|so i do not forget|para no olvidar\w*|para que no se me olvide`, marker('skip')),
  rule(kinds.all, String.raw`(?:the |la |el )?(?:first|second|primera|primer|segunda|segundo|other|otra)(?: one| dose| pill| dosis| pastilla)|(?:la )?primera|primero dios|si dios quiere|god willing|(?:up )?(?:till|until) all hours`, marker('skip')),
  rule(kinds.all, String.raw`every ?day|everyday|todos los dias|cada dia|daily|a diario|diario|each time|every time|at a time|cada vez|nada mas|nomas|same as always|como siempre|de siempre`, marker('skip')),
];

const shapeRules: Rule[] = [
  rule(
    kinds.all,
    String.raw`(?:i )?(?:do not|did not|really do not|honestly do not) (?:know|remember|recall)|(?:i )?(?:am )?not (?:sure|certain)|no (?:idea|clue)|(?:i )?(?:forgot|forget)|can not (?:remember|recall|think|tell|say)|could not (?:tell|say|remember)|(?:can|could|would) you (?:repeat|say)|repeat(?: that| it| please)?|say (?:that|it) again|(?:come again|pardon|sorry|excuse me|huh|what)(?= \?)|what did you say|what was (?:it|that)|when was (?:it|that)|which (?:one )?was (?:it|that)|how many was (?:it|that)|how many (?:were|are) (?:they|there)|what (?:should|do|would) i do|(?:i would )?have to (?:look|check)|beats me|who knows`,
    marker('lost'),
  ),
  rule(
    kinds.all,
    String.raw`no (?:lo |le )?seknow|no se(?! (?:me|le|lo|la|te|les|nos|puede|debe|tiene|va|hace|quita|pasa|baja|acuerda))|(?:la verdad )?no me acuerdo|no (?:lo )?recuerdo|se me (?:olvido|fue|va|olvida)|olvide|no entendi|no (?:le )?entiendo|no estoy segur[oa]|(?:me lo )?(?:puede|podria|puedes|podrias) repetir|repitame|repite(?:melo)?|repetir|mande(?= \?)|perdon(?= \?)|como dijo|que dijo|que hago|que debo hacer|que tengo que hacer|(?:cuando|cual|cuantas|cuantos) (?:era|es|eran|son)(?= \?)|ni idea|quien sabe`,
    marker('lost'),
  ),
  rule(
    kinds.all,
    String.raw`sometimes|a veces|maybe|perhaps|tal vez|talvez|a lo mejor|quizas?|probably|probablemente|i guess|i suppose|supongo|more or less|mas o menos|or so|depends|it depends|depende|one or the other|una u otra|o algo asi|or something|me parece|creo que si`,
    marker('unsure'),
  ),

  // A "no" on its own, or followed by "wait" or "sorry", takes back what was just said.
  rule(
    kinds.all,
    String.raw`no(?= (?:,|\.|\?)|$)|no (?:wait|sorry|perdon|digo|espera|espere|i mean|mejor dicho)|(?:wait|perdon|perdone|disculpe|sorry)(?= (?:,|\.))|i mean|perdon|digo(?= ,| a las| el| la| en| \d)|actually|o sea|mejor dicho|or rather|scratch that|quiero decir|me equivoque|let me correct(?: that| myself)?|correction|no no`,
    marker('fix'),
  ),
  // "The clock says 8 and 2, so 8 in the morning and 2 in the afternoon" restates the times.
  rule(kinds.timed, String.raw`so(?= (?:\d|at|in the|a las|en la|its))`, marker('fix')),
  rule(kinds.all, String.raw`because|cause|cuz|since|porque|por que|ya que|para que|para no|so (?:that|i|my|they|we|you|he|she)`, marker('reason')),
  rule(kinds.all, String.raw`used to|solia|antes (?:me )?(?:la |lo )?(?:tomaba|tome)|tomaba|me (?:la|lo) tomaba|in the past|it used to be|antes(?= ,| en| por| a las)`, marker('past')),
  rule(kinds.all, String.raw`or|o|either`, marker('or')),
  rule(kinds.timed, String.raw`between|from|entre|desde|before|until|till|hasta|no later than|by the latest|after`, marker('loose')),
  rule(
    kinds.all,
    String.raw`not|no|never|nunca|ni|do not|does not|did not|would not|should not|will not|can not|must not|is not|are not|was not|skip|skipping|(?:me )?salto|i do not take the one`,
    marker('not'),
  ),
  rule(kinds.all, String.raw`eat|eating|ate|eats|running|run|sleep|sleeping|drink|drinking|wake|feel|feeling|come|comer|duermo|camino`, marker('other')),
];

const breakRules: Rule[] = [
  rule(kinds.all, ',', () => ({ is: 'break', strength: 'comma' })),
  rule(kinds.all, String.raw`\.|\?|!`, () => ({ is: 'break', strength: 'end' })),
  rule(kinds.all, String.raw`and(?: then)?|y(?: luego(?! de))?|then|luego(?! de)|despues(?! de)|also|plus|tambien|another|otra`, () => ({ is: 'break', strength: 'and' })),
  rule(kinds.all, String.raw`but|pero|now|ahora|however|though|aunque|nowadays|hoy en dia`, () => ({ is: 'break', strength: 'but' })),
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
    'son|daughter|wife|husband|kids|grandson|granddaughter|neighbor|friend|hijo|hija|hijos|esposo|esposa|marido|nieto|nieta|vecina|vecino|amiga|amigo',
    // How a pill looks says nothing about when or how many.
    'little|small|big|large|tiny|white|blue|pink|yellow|orange|round|oval|chiquit\\w*|pequen\\w*|grande|blanc\\w*|azul\\w*|rosad\\w*|amarill\\w*|redond\\w*',
    'car|carro|coche|auto|daba|dio|dieron|given',
    // Spanish
    'yo|la|el|los|las|lo|le|les|un|una|uno|unos|unas|de|del|al|a|en|con|que|me|mi|mis|se|te|su|sus|es|son|era|eran|esta|estan|eso|esa|ese|esas|esos|esto|ya',
    'bueno|buena|pues|mire|mira|oiga|oye|fijese|mija|mijo|amor|carino|senora|senor|senorita|doctora|enfermera|papel|hoja|dice|dijo|decia|creo|pienso',
    'pastilla|pastillas|pastillita|pastillitas|tableta|tabletas|capsula|capsulas|medicina|medicinas|medicamento|medicamentos|remedio|remedios',
    'hay|hago|toca|tocan|asi|claro|exacto|verdad|ay|ah|eh|hijole|ojala|dios|tomo|tomar|toma|tomando|agua|vaso|lleno|tengo|tiene|tienen|debo',
    'puedo|puede|mismo|misma|cosa|empezando|apunte|apunto|anote|anotado|apuntado',
  ].join('|')})$`,
);

/** Saying the warning sign back is no reason for doubt: "if I have chest pain, I call 911". */
const signWords = new RegExp(
  `^(?:${[
    'chest|pain|pains|hurts|hurt|breathe|breath|breathing|air|lips|blue|fever|temperature|weight|pounds|gain|gained|put on',
    'swell|swells|swelling|swollen|feet|legs|ankles|cough|coughing|mucus|phlegm|happens|resting|catch|heart|lung|lungs',
    'pecho|dolor|duele|respirar|respiro|aire|falta|labios|azules|morados|fiebre|calentura|peso|libras|subo|sube|hinchan|hinchados|pies|piernas',
    'tos|toso|flema|pasa|reposo|corazon|pulmon',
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
  es: [...fillerRules, ...visitRules('es'), ...clockRules, ...momentRules, ...doseRules, ...medicineRules, ...warningRules, ...shapeRules, ...cautionRules, ...breakRules],
};

export function lex(words: string, kind: QuestionKind, finder: NameFinder, lang: 'en' | 'es'): Event[] {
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
