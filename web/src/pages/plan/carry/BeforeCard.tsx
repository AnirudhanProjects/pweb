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
    all: 'Vos réponses concordent avec votre feuille',
    some: (known: number, total: number) => `${known} de vos ${total} réponses concordent avec votre feuille`,
    none: 'Demandons à votre infirmière de revoir ceci avec vous',
    ready: 'Votre plan est prêt',
    next: 'Emportez-le maintenant. Votre téléphone montrera la prochaine étape et vibrera quand ce sera l’heure.',
    make: 'Le mettre sur mon téléphone',
    failed: 'La carte n’a pas été créée. Vérifiez votre connexion et appuyez de nouveau.',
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
