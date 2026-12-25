/**
 * Turns a transcript into plain words the listening rules can match: lower case, no accents,
 * digits for number words, one space between words, punctuation as words of its own.
 * Transcripts come from different speech services, so "8", "8:00", "eight" and "ocho" all end up alike.
 */
import type { Lang, QuestionKind } from '../types.ts';

const numberWords: Record<string, number> = {
  zero: 0, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  cero: 0, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12,
  trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veintiuno: 21, veintiuna: 21, veintiun: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, novecientos: 900,
};

const tens: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
};

/** Dates only. "First", "second" and "third" stay words: people also say "first thing" and "the second one". */
const ordinals: Record<string, number> = {
  fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13,
  fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30,
};

const ones: Record<string, number> = { one: 1, uno: 1, una: 1, un: 1, first: 1, second: 2, third: 3 };

const hesitations = new Set(['um', 'uh', 'uhm', 'umm', 'uhh', 'hmm', 'hm', 'mm', 'mmm', 'erm', 'eh', 'em', 'ehm', 'ah', 'oh']);

const weekdays = /^(lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/;

function spellOut(s: string): string {
  return (
    s
      .replace(/[’‘`´ʼ]/g, "'")
      // Only the accent tells "sé" (I know) from "se", and "sí" (yes) from "si" (if).
      .replace(/(?<!\p{L})sé(?!\p{L})/gu, 'seknow')
      .replace(/(?<!\p{L})sí(?!\p{L})/gu, 'siyes')
      .replace(/½/g, ' 1/2 ')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\bo'? ?clock\b/g, 'oclock')
      .replace(/\b(dr|dra|mr|mrs|ms)\./g, '$1 ')
      .replace(/(\d) ?([ap])\.? ?m\b\.?/g, '$1 $2m ')
      .replace(/\b([ap])\. ?m\b\.?/g, '$1m ')
      .replace(/\b(can'?t|cannot)\b/g, 'can not')
      .replace(/\bwon'?t\b/g, 'will not')
      .replace(/\bain'?t\b/g, 'is not')
      .replace(/\b(do|does|did|is|was|are|were|would|should|could|have|has|had|must|need)n'?t\b/g, '$1 not')
      .replace(/\bi'?m\b/g, 'i am')
      .replace(/'ll\b/g, ' will')
      .replace(/'ve\b/g, ' have')
      .replace(/'d\b/g, ' would')
      .replace(/'re\b/g, ' are')
      .replace(/\b(it|that|there|here|he|she|what|when|which|who|how|time)'s\b/g, '$1 is')
      .replace(/'s\b/g, '')
      .replace(/\blet's\b/g, 'let us')
      .replace(/\bdunno\b/g, 'do not know')
      .replace(/\bgonna\b/g, 'going to')
      .replace(/\bgotta\b/g, 'have to')
      .replace(/\b(uh[ -]huh|mhm|mm[ -]hmm)\b/g, 'yes')
  );
}

function separate(s: string, kind: QuestionKind): string {
  return (
    s
      .replace(/\b9 ?- ?1 ?- ?1\b|\b9 ?- ?11\b/g, '911')
      .replace(/\b(\d{1,2}) ?[-–] ?(\d{1,2})\b/g, kind === 'followup_when' ? '$1/$2' : '$1 to $2')
      .replace(/\b(\d{1,2}) ?h ?(\d{2})\b/g, '$1:$2')
      .replace(/\b(\d{1,2})\.([0-5]\d)\b(?! ?(?:mg|ml|mcg|g)\b)/g, '$1:$2')
      .replace(/(\d)(st|nd|rd|th)\b/g, '$1th')
      .replace(/(\d)([a-su-z])/g, '$1 $2')
      .replace(/…|\.{2,}| [-–—] |[–—;()[\]]/g, ' , ')
      .replace(/:(?!\d\d)/g, ' , ')
      .replace(/,(?!\d)|(?<!\d),/g, ' , ')
      .replace(/(\d),(\d)/g, '$1 , $2')
      .replace(/\.(?!\d)|(?<!\d)\.|!/g, ' . ')
      .replace(/\?/g, ' ? ')
      .replace(/[&+]/g, ' and ')
      .replace(/@/g, ' at ')
      .replace(/[^a-z0-9:./?, ]/g, ' ')
  );
}

/** "once" is one time in English and eleven in Spanish. The words around it settle it when someone mixes languages. */
function onceIsEleven(before: string | undefined, after: string | undefined, lang: Lang): boolean {
  if (before === 'las' || before === '9' || before === '900') return true;
  if (lang === 'en') return false;
  return !/^(a|per|each|every|daily|in|at)$/.test(after ?? '') || after === 'a' || before === 'a';
}

function withDigits(words: string[], lang: Lang): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const next = words[i + 1];
    if (word === 'once') {
      const english = next === 'a' && /^(day|week|month)$/.test(words[i + 2] ?? '');
      out.push(!english && onceIsEleven(out.at(-1), next, lang) ? '11' : 'once');
    } else if (word in tens) {
      const spanishAnd = next === 'y' && /^(treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|veinte)$/.test(word);
      const unitWord = spanishAnd ? words[i + 2] : next;
      const unit = unitWord === undefined ? undefined : (numberWords[unitWord] ?? ones[unitWord] ?? (/^[1-9]$/.test(unitWord) ? Number(unitWord) : undefined));
      const ordinal = unitWord === undefined ? undefined : ordinals[unitWord];
      const isOrdinal = (ordinal !== undefined && ordinal < 10) || /^(first|second|third)$/.test(unitWord ?? '');
      const add = ordinal !== undefined && ordinal < 10 ? ordinal : unit !== undefined && unit > 0 && unit < 10 ? unit : 0;
      out.push(`${tens[word]! + add}${add > 0 && isOrdinal ? 'th' : ''}`);
      if (add > 0) i += spanishAnd ? 2 : 1;
    } else if (word in numberWords) {
      out.push(String(numberWords[word]));
    } else if (word in ordinals) {
      out.push(`${ordinals[word]}th`);
    } else if (/^[ap]$/.test(word) && next === 'm' && /^\d/.test(out.at(-1) ?? '')) {
      out.push(`${word}m`);
      i++;
    } else {
      out.push(word);
    }
  }
  return out;
}

/** Words that sound like a number, only where nothing but a number fits. */
function mendSoundAlikes(s: string, kind: QuestionKind): string {
  if (kind === 'medicine_when' || kind === 'followup_when') {
    return s
      .replace(/(^| )(at |and )?ate(?= (am|oclock|in the morning|at night|and)\b)/g, '$1$2 8')
      .replace(/ at ate\b/g, ' at 8')
      .replace(/ (at|and) (?:to|too)(?= (?:in the|pm|am|oclock|,|\.)|$)/g, ' $1 2')
      .replace(/ at for(?= (?:in the|pm|am|oclock))/g, ' at 4');
  }
  if (kind === 'medicine_amount') {
    return s.replace(/(^| )(?:to|too)(?= (?:pills?|tablets?|capsules?|each|at a time|of them|together)\b)/g, '$12').replace(/^(?:to|too)$/, '2');
  }
  return s;
}

/** Longer than any answer someone would say. Nothing past it is read, and grading treats a cut answer as unclear. */
export const longestAnswer = 1000;

export function plainWords(heard: string, lang: Lang, kind: QuestionKind): string {
  const spelled = separate(spellOut(` ${heard.slice(0, longestAnswer).toLowerCase()} `), kind);
  const words = withDigits(spelled.split(' ').filter(Boolean), lang);
  const kept: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const next = words[i + 1] ?? '';
    // "ten oh five" is a time; any other "oh" is a hesitation.
    if (word === 'oh' && /^\d+$/.test(kept.at(-1) ?? '') && /^\d$/.test(next)) {
      kept.push(`0${next}`);
      i++;
      continue;
    }
    if (hesitations.has(word)) continue;
    // "Este..." is how many people pause in Spanish. "Este jueves" is not a pause.
    if (word === 'este' && !weekdays.test(next)) continue;
    // Repeated words are stammers, except "no no" (a correction) and numbers.
    if (word === kept.at(-1) && /^[a-z]+$/.test(word) && word !== 'no' && !(word in ones)) continue;
    kept.push(word);
  }
  return mendSoundAlikes(kept.join(' ').replace(/(?:, )+(?=,)/g, ''), kind);
}
