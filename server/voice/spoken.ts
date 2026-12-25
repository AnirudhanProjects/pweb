/**
 * How a line should sound. The words on the screen keep "911", "555-0142", "40 mg" and "1 día"; a voice left
 * to work those out alone may say "nine hundred eleven", "em gee" or "uno día". Nothing here changes what a
 * line means.
 *
 * Pure, and shared with the browser's own voice in web/src/voice. No lookbehind: iPhones from before
 * iOS 16.4 cannot load a page that uses it.
 */
import type { Lang } from '../../shared/types.ts';

const digitNames: Record<Lang, string[]> = {
  en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'],
  fr: ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'],
};

type Unit = 'mcg' | 'mg' | 'g' | 'ml';

const unitNames: Record<Lang, Record<Unit, [one: string, many: string]>> = {
  en: {
    mcg: ['microgram', 'micrograms'],
    mg: ['milligram', 'milligrams'],
    g: ['gram', 'grams'],
    ml: ['milliliter', 'milliliters'],
  },
  fr: {
    mcg: ['microgramme', 'microgrammes'],
    mg: ['milligramme', 'milligrammes'],
    g: ['gramme', 'grammes'],
    ml: ['millilitre', 'millilitres'],
  },
};

const NUMBER = String.raw`\d+(?:[.,]\d+)*`;
const UNIT = String.raw`mcg|µg|μg|mg|ml|g`;
/** "40 mg", and the liquid strengths "250 mg/5 mL" and "5 mg/mL". */
const STRENGTH = new RegExp(String.raw`(^|[^\d.,])(${NUMBER})\s?(${UNIT})(?:\s?/\s?(?:(${NUMBER})\s?)?(${UNIT}))?(?![\p{L}\d])`, 'giu');
const PHONE = new RegExp(String.raw`(^|[^\d-])((?:\+?1[ .-])?(?:\(\d{3}\) ?|\d{3}[ .-])?\d{3}[.-]\d{4})(?![\d-]|\s?(?:${UNIT})\b)`, 'giu');
/** "800-1200" has the shape of a phone number and is far more likely an amount. */
const ROUND_RANGE = /^\d\d0[.-][1-9]\d\d0$/;
const EMERGENCY = /(^|[^\d.,-])911(?![.,-]?\d)/g;

const MONTHS_EN = 'January|February|March|April|May|June|July|August|September|October|November|December';
/** "one" agrees with what it counts: "une capsule", "une fois". */
const COUNTED_UNE = /(^|[^\d.,:/-])1 (?=(?:capsule|pilule|inhalation|goutte|unité|dose|fois|heure|semaine|livre|cuillère)s?(?![\p{L}]))/giu;

function unitName(count: string, printed: string, lang: Lang): string {
  const unit = printed.toLowerCase();
  const [one, many] = unitNames[lang][unit === 'mg' || unit === 'ml' || unit === 'g' ? unit : 'mcg'];
  return count === '1' ? one : many;
}

function digitByDigit(printed: string, lang: Lang): string {
  const groups = printed.match(/\d+/g) ?? [];
  return groups.map((group) => [...group].map((d) => digitNames[lang][Number(d)]).join(' ')).join(', ');
}

function ordinal(day: number): string {
  const teen = day % 100 >= 11 && day % 100 <= 13;
  return `${day}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][day % 10] ?? 'th')}`;
}

function english(text: string): string {
  return text
    .replace(/\bDra?\.(?=\s)/g, 'Doctor')
    .replace(new RegExp(String.raw`\b(${MONTHS_EN}) (\d{1,2})(?!\d|:)`, 'g'), (_, month: string, day: string) => `${month} ${ordinal(Number(day))}`);
}

function french(text: string): string {
  return (
    text
      .replace(/\bDre\.?(?=\s)/g, 'docteure')
      .replace(/\bDr\.?(?=\s)/g, 'docteur')
      // "14 h 30" as printed on the screen.
      .replace(/(\d{1,2}) h (?:00(?!\d)|(\d\d))/g, (_, hour: string, minute: string | undefined) => `${hour} heures${minute ? ` ${minute}` : ''}`)
      .replace(COUNTED_UNE, '$1une ')
  );
}

export function spoken(text: string, lang: Lang): string {
  const per = lang === 'en' ? 'per' : 'par';
  const plain = text
    .replace(PHONE, (all, before: string, number: string) => (ROUND_RANGE.test(number) ? all : before + digitByDigit(number, lang)))
    .replace(EMERGENCY, (_, before: string) => before + digitByDigit('911', lang))
    .replace(STRENGTH, (_, before: string, count: string, unit: string, perCount: string | undefined, perUnit: string | undefined) => {
      const strength = `${before}${count} ${unitName(count, unit, lang)}`;
      if (!perUnit) return strength;
      return `${strength} ${per} ${perCount ? `${perCount} ` : ''}${unitName(perCount ?? '1', perUnit, lang)}`;
    });
  return (lang === 'en' ? english(plain) : french(plain)).replace(/\s+/g, ' ').trim();
}
