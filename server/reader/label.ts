/** Reads the name and strength off a medicine bottle's label. What the bottle means is decided in server/bottle.ts. */
import { nameFinder } from '../../shared/teachback/names.ts';
import type { LabelReading } from '../ports.ts';
import { UNREAD, type TextLine } from './ocr.ts';
import { STRENGTH } from './paper.ts';
import { isUnclear, plain, textOf, titleCase } from './text.ts';

/** Words on a label that are never the medicine's name. */
const NOT_A_NAME =
  /^(?:rx|pharmacy|take|tablets?|capsules?|caps?|by|mouth|refills?|qty|quantity|filled|dr|doctor|patient|directions?|caution|warning|drug|facts|active|ingredients?|purpose|each|oral|use|only|keep|reach|children|store|mg|mcg|ml|extended|release)$/i;

const strengthText = (m: RegExpExecArray) => `${m[1]} ${m[2]!.toLowerCase()}`;

/** The medicine named on a label, as printed, with the line it is on. */
function nameOn(lines: TextLine[]): { name: string; line: number } | null {
  const finder = nameFinder([]);
  const words = lines.flatMap((line, index) =>
    line.words.filter((w) => !isUnclear(w)).flatMap((w) => {
      const p = plain(w.text);
      return /^[a-z]+$/.test(p) ? [{ printed: w.text.replace(/[^A-Za-z-]/g, ''), plain: p, line: index }] : [];
    }),
  );
  for (let i = 0; i < words.length; i++) {
    if (words[i]!.plain.length < 3 || NOT_A_NAME.test(words[i]!.plain)) continue;
    // A name is printed on one line, so a word from the line above cannot be part of it.
    const rest = words.slice(i).filter((w) => w.line === words[i]!.line);
    const found = finder.at(rest.map((w) => w.plain).join(' '));
    if (found?.meaning.is !== 'elsewhere') continue;
    // `length` counts letters and spaces, as one name may be split across words.
    let taken = 0;
    let used = -1;
    while (taken < rest.length && used + 1 + rest[taken]!.plain.length <= found.length) used += 1 + rest[taken++]!.plain.length;
    if (taken > 0) return { name: titleCase(rest.slice(0, taken).map((w) => w.printed).join(' ')), line: rest[0]!.line };
  }
  // A medicine we do not know: labels print the name just before the strength, on its line or the one above.
  const at = lines.findIndex((line) => STRENGTH.test(textOf(line)));
  if (at < 0) return null;
  const before = textOf(lines[at]!).slice(0, STRENGTH.exec(textOf(lines[at]!))!.index);
  for (const candidate of [before, at > 0 ? textOf(lines[at - 1]!) : '']) {
    const name = nameWords(candidate);
    if (name) return { name, line: before === candidate ? at : at - 1 };
  }
  return null;
}

/** The words of a line that could be a name, when every word on it could be. */
function nameWords(text: string): string | null {
  const words = text.split(/\s+/).filter(Boolean);
  const fits = words.length > 0 && words.length <= 3 && words.every((w) => /^[A-Za-z][A-Za-z-]{2,}$/.test(w) && !NOT_A_NAME.test(w));
  return fits ? titleCase(words.join(' ')) : null;
}

export function parseLabel(lines: TextLine[]): LabelReading {
  const text = lines
    .map((line) =>
      line.words
        .filter((w) => w.text !== UNREAD)
        .map((w) => w.text)
        .join(' '),
    )
    .join('\n');
  const named = nameOn(lines);
  // The strength printed next to the name, rather than one in the small print.
  const order = named ? [named.line, named.line + 1, ...lines.keys()] : [...lines.keys()];
  let strength: string | null = null;
  for (const index of order) {
    const line = lines[index];
    const m = line && !line.words.some((w) => /\d/.test(w.text) && isUnclear(w)) ? STRENGTH.exec(textOf(line)) : null;
    if (m) {
      strength = strengthText(m);
      break;
    }
  }
  return { text, name: named?.name ?? null, strength };
}

/** A strength in the form `parseLabel` gives, from whatever another reader copied. */
export function tidyStrength(printed: string | null): string | null {
  const m = printed ? STRENGTH.exec(printed) : null;
  return m ? strengthText(m) : null;
}
