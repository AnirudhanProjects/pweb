import { localize } from '../../../shared/format.ts';
import type { Localized } from '../../../shared/types.ts';
import { useLang } from '../lib/lang.tsx';

/** Words from the paper in the language on screen. When they were never translated, shows the English and says so. */
export function Said({ text }: { text: Localized }) {
  const { text: words, translated } = localize(text, useLang().lang);
  if (translated) return words;
  return (
    <>
      <span lang="en">{words}</span> (en anglais)
    </>
  );
}
