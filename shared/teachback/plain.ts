/**
 * Turns a transcript into plain words the listening rules can match: lower case, no accents,
 * digits for number words (English and French), one space between words, punctuation as words of its own.
 * Transcripts come from different speech services, so "8", "8:00", "eight" and "huit" all end up alike.
 */
import type { Lang, QuestionKind } from '../types.ts';

// French compounds ("dix-sept", "vingt et un", "quatre-vingt-dix") are joined in `frenchNumbers`.
const numberWords: Record<string, number> = {
  zero: 0, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12,
  treize: 13, quatorze: 14, quinze: 15, seize: 16,
};

const tens: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const frenchTens: Record<string, number> = { vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };

/** Dates only. "First", "second" and "third" stay words: people also say "first thing" and "the second one". */
const ordinals: Record<string, number> = {
  fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13,
  fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30,
};

const ones: Record<string, number> = { one: 1, un: 1, une: 1, first: 1, second: 2, third: 3 };

const hesitations = new Set(['um', 'uh', 'uhm', 'umm', 'uhh', 'hmm', 'hm', 'mm', 'mmm', 'erm', 'eh', 'em', 'ehm', 'ah', 'oh', 'euh', 'heu', 'ben']);

/**
 * Patterns may spell a French elision the way it is heard, "l aide", and still meet the written-out
 * "le aide" that spellFrench leaves. No lookbehind: older iPhones cannot load it.
 */
export const elisions = (pattern: string) => pattern.replace(/(^|[ (|:>])([ldmnstcj]|qu) (?=[a-z(])/g, '$1(?:$2|$2e) ');

/** "j'prends", "l'après-midi", "qu'un": the elided word is written out. */
function spellFrench(s: string): string {
  return s
    .replace(/\baujourd'hui\b/g, 'aujourdhui')
    .replace(/\bj'/g, 'je ')
    .replace(/\bqu'/g, 'que ')
    .replace(/\b([cdlmnst])'/g, '$1e ')
    .replace(/\bt'sais\b|\bsais pas\b|\bche pas\b/g, 'sais pas');
}

function spellEnglish(s: string): string {
  return (
    s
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

function spellOut(s: string, lang: Lang): string {
  const straight = s.replace(/[’‘`´ʼ]/g, "'").replace(/½/g, ' 1/2 ').replace(/œ/g, 'oe').normalize('NFD').replace(/\p{M}/gu, '');
  return lang === 'fr' ? spellFrench(straight) : spellEnglish(straight);
}

function separate(s: string, kind: QuestionKind): string {
  return (
    s
      .replace(/\b9 ?- ?1 ?- ?1\b|\b9 ?- ?11\b/g, '911')
      .replace(/\b(\d{1,2}) ?[-–] ?(\d{1,2})\b/g, kind === 'followup_when' ? '$1/$2' : '$1 to $2')
      .replace(/\b(\d{1,2}) ?h ?(\d{2})\b/g, '$1:$2')
      .replace(/\b(\d{1,2})\.([0-5]\d)\b(?! ?(?:mg|ml|mcg|g)\b)/g, '$1:$2')
      .replace(/(\d)(st|nd|rd|th)\b/g, '$1th')
      // "le 1er février"
      .replace(/\b1 ?er\b/g, '1')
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

/** "dix-sept" 17, "vingt et un" 21, "soixante-douze" 72, "quatre-vingt-dix-huit" 98, "neuf cent onze" 911. */
function frenchNumbers(words: string[]): string[] {
  const unit = (word: string | undefined, max: number) => {
    const n = word === 'un' || word === 'une' ? 1 : word === undefined ? undefined : numberWords[word];
    return n !== undefined && n >= 1 && n <= max ? n : undefined;
  };
  const out: string[] = [];
  let i = 0;
  /** A number from 1 to 19 starting at `at`, with how many words it took. */
  const small = (at: number): [number, number] | null => {
    const n = unit(words[at], 19);
    if (n === undefined) return null;
    const more = n === 10 ? unit(words[at + 1], 9) : undefined;
    return more !== undefined && more >= 7 ? [10 + more, 2] : [n, 1];
  };
  while (i < words.length) {
    const word = words[i]!;
    if (word === 'quatre' && /^vingts?$/.test(words[i + 1] ?? '')) {
      const rest = small(i + 2);
      out.push(String(80 + (rest?.[0] ?? 0)));
      i += 2 + (rest?.[1] ?? 0);
    } else if (word === 'neuf' && words[i + 1] === 'cent' && words[i + 2] === 'onze') {
      out.push('911');
      i += 3;
    } else if (word in frenchTens) {
      const at = words[i + 1] === 'et' ? i + 2 : i + 1;
      // "soixante-quinze" is 75; the other tens only take 1 to 9.
      const rest = word === 'soixante' ? small(at) : unit(words[at], 9) !== undefined ? ([unit(words[at], 9)!, 1] as [number, number]) : null;
      // "vingt et deux" is not a French number: the "et" joins two things.
      const joined = rest && (at === i + 1 || rest[0] === 1 || rest[0] === 11) ? rest : null;
      out.push(String(frenchTens[word]! + (joined?.[0] ?? 0)));
      i += joined ? at - i + joined[1] : 1;
    } else if (word === 'dix' && (unit(words[i + 1], 9) ?? 0) >= 7) {
      out.push(String(10 + unit(words[i + 1], 9)!));
      i += 2;
    } else {
      out.push(word);
      i++;
    }
  }
  return out;
}

function withDigits(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const next = words[i + 1];
    if (word in tens) {
      const unitWord = next;
      const unit = unitWord === undefined ? undefined : (numberWords[unitWord] ?? ones[unitWord] ?? (/^[1-9]$/.test(unitWord) ? Number(unitWord) : undefined));
      const ordinal = unitWord === undefined ? undefined : ordinals[unitWord];
      const isOrdinal = (ordinal !== undefined && ordinal < 10) || /^(first|second|third)$/.test(unitWord ?? '');
      const add = ordinal !== undefined && ordinal < 10 ? ordinal : unit !== undefined && unit > 0 && unit < 10 ? unit : 0;
      out.push(`${tens[word]! + add}${add > 0 && isOrdinal ? 'th' : ''}`);
      if (add > 0) i += 1;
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

/**
 * French puts "not" after the verb: "je le prends pas", "je ne dois plus le prendre". The rules read
 * a "no" before what it rules out, so "pas" moves in front. "plus" and "jamais" rule out the same way.
 */
function frenchNegation(s: string): string {
  const verbs = 'prends|prend|prenez|arrete|arretez|cesse|continue|continuez|utilise|appelle|appelez';
  return (
    s
      // "je ne dois pas le prendre" is about taking it, not about having to.
      .replace(new RegExp(`(^| )(dois|doit|devez|faut|devrais|vais|veux|peux) (?:pas|plus|jamais) ((?:(?:le|la|les|en) )?)(prendre|arreter|continuer|appeler)(?= |$)`, 'g'), '$1$2 $3pas $4')
      .replace(new RegExp(`(^| )(${verbs}) (?:pas|jamais)(?= |$)`, 'g'), '$1pas $2')
      // With "ne", "plus de" can only be stopping: "je ne prends plus d'Advil".
      .replace(new RegExp(`(^| )(ne(?: (?:le|la|les|en))?) (${verbs}) plus(?! (?:tard|que)(?: |$))(?= |$)`, 'g'), '$1$2 no longer $3')
      // "je n'en prends plus" is stopping; "plus tard" is not.
      .replace(new RegExp(`(^| )(${verbs}) plus(?! (?:tard|de|d|que)(?: |$))(?= |$)`, 'g'), '$1no longer $2')
  );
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
  const spelled = separate(spellOut(` ${heard.slice(0, longestAnswer).toLowerCase()} `, lang), kind);
  const split = spelled.split(' ').filter(Boolean);
  const words = withDigits(lang === 'fr' ? frenchNumbers(split) : split);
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
    // Repeated words are stammers, except "no no" (a correction) and numbers.
    if (word === kept.at(-1) && /^[a-z]+$/.test(word) && word !== 'no' && word !== 'non' && !(word in ones)) continue;
    kept.push(word);
  }
  const joined = kept.join(' ').replace(/(?:, )+(?=,)/g, '');
  return mendSoundAlikes(lang === 'fr' ? frenchNegation(joined) : joined, kind);
}
