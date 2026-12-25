import { useState } from 'react';
import { defineStrings, useStrings } from '../../../lib/lang.tsx';
import { Button, Notice } from '../../../ui/controls.tsx';
import { usePlan } from '../context.ts';
import { AskNurse } from './AskNurse.tsx';
import { thingsToAsk } from './asks.ts';

const strings = defineStrings(
  {
    all: 'Your answers match your paper',
    some: (known: number, total: number) => `${known} of your ${total} answers match your paper`,
    none: 'Let’s ask your nurse to go over this with you',
    ready: 'Your plan is ready',
    next: 'Now carry it with you. Your phone will show the next step and buzz when it is time.',
    make: 'Put it on my phone',
    failed: 'The card was not made. Check your connection, then press the button again.',
  },
  {
    all: 'Sus respuestas coinciden con su papel',
    some: (known: number, total: number) => `${known} de sus ${total} respuestas coinciden con su papel`,
    none: 'Pidamos a su enfermera que repase esto con usted',
    ready: 'Su plan está listo',
    next: 'Ahora llévelo con usted. Su teléfono mostrará el próximo paso y vibrará cuando sea la hora.',
    make: 'Ponerlo en mi teléfono',
    failed: 'La tarjeta no se hizo. Revise su conexión y presione el botón otra vez.',
  },
);

/** How it went, what to ask before leaving, and the way onto the phone. */
export function BeforeCard({ photoUrl }: { photoUrl: string | null }) {
  const t = useStrings(strings);
  const { plan, api, act } = usePlan();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const questions = plan.teachback?.questions ?? [];
  const known = questions.filter((q) => q.outcome === 'first_try' || q.outcome === 'after_review').length;
  const went = questions.length === 0 ? t.ready : known === questions.length ? t.all : known === 0 ? t.none : t.some(known, questions.length);

  const make = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await act(() => api.makeCard());
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <>
      <h1 tabIndex={-1}>{plan.firstName ? `${went}, ${plan.firstName}.` : `${went}.`}</h1>
      {thingsToAsk(plan).length > 0 && <AskNurse photoUrl={photoUrl} />}
      <p>{t.next}</p>
      {failed && <Notice tone="problem">{t.failed}</Notice>}
      <div className="carry-main">
        <Button look="primary" icon="phone" wide busy={busy} onClick={() => void make()}>
          {t.make}
        </Button>
      </div>
    </>
  );
}
