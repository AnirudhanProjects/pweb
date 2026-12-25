import { useState } from 'react';
import type { CardFace, CardField, Lang } from '../../../shared/types.ts';
import { defineStrings } from '../lib/lang.tsx';
import { Qr } from '../ui/Qr.tsx';
import { Highlighted } from './Highlighted.tsx';
import './wallet.css';

const strings = defineStrings(
  {
    card: 'The card on the phone',
    code: 'The code on the card. It opens the page for someone who helps you.',
  },
  {
    card: 'La tarjeta en el teléfono',
    code: 'El código de la tarjeta. Abre la página para la persona que le ayuda.',
  },
);

/** The wallet card exactly as the phone gets it: nothing here that is not in `face`. */
export function WalletCard({ face, lang }: { face: CardFace; lang: Lang }) {
  const t = strings[lang];
  return (
    <section className="wallet" aria-label={t.card} lang={lang}>
      <header>
        <p>
          <img src="/favicon.svg" alt="" width="30" height="30" />
          CarryCare
        </p>
        <dl>
          <Field field={face.header} lang={lang} place="header" />
        </dl>
      </header>
      <dl>
        <Field field={face.primary} lang={lang} place="primary" />
        {face.secondary.map((field, i) => (
          <Field key={i} field={field} lang={lang} place="secondary" />
        ))}
      </dl>
      <Qr text={face.barcode} label={t.code} />
    </section>
  );
}

interface FieldProps {
  field: CardField;
  lang: Lang;
  place: 'header' | 'primary' | 'secondary';
}

function Field({ field, lang, place }: FieldProps) {
  const { label, value } = field;
  const [last, setLast] = useState({ value, lang, changes: 0 });
  // The same words in the other language are not news.
  if (last.value !== value || last.lang !== lang) setLast({ value, lang, changes: last.lang === lang ? last.changes + 1 : 0 });
  if (!value) return null;

  return (
    <div data-place={place} data-long={value.length > LONG[place] || undefined}>
      <dt>{label}</dt>
      <dd className="numerals">{last.changes > 0 ? <Highlighted key={last.changes} brief>{value}</Highlighted> : value}</dd>
    </div>
  );
}

/** From this many letters on a value is set smaller, or gets a line of its own, so that it still fits the card. */
const LONG = { header: 12, primary: 40, secondary: 15 };
