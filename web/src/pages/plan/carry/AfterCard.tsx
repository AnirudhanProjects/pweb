import { useState } from 'react';
import { clockIn, formatTime } from '../../../../../shared/format.ts';
import type { CardState } from '../../../../../shared/types.ts';
import { BottleCheck } from '../../../card/BottleCheck.tsx';
import { sayWhen, useMinute } from '../../../card/clock.ts';
import { defineStrings, useStrings } from '../../../lib/lang.tsx';
import { Button, ButtonLink, Notice } from '../../../ui/controls.tsx';
import { Qr } from '../../../ui/Qr.tsx';
import { usePlan } from '../context.ts';
import { AskNurse } from './AskNurse.tsx';
import { thingsToAsk } from './asks.ts';
import { Coming } from './Coming.tsx';
import { Helper } from './Helper.tsx';

const strings = defineStrings(
  {
    ready: 'Your card is ready',
    onPhone: 'The card is on your phone',
    scanAdd: 'Point your phone’s camera at this code. Tap the link that appears to add the card.',
    scanOpen: 'Point your phone’s camera at this code. Tap the link that appears to open the card.',
    code: 'Code that opens your card on a phone',
    here: 'Open it on this screen',
    open: 'Open my card',
    add: 'Add the card to this phone',
    preview: 'The phone here is a picture of what yours will show. No wallet account is connected, so the code opens the same card as a web page.',
    send: 'Send the next reminder now',
    nextIs: (when: string) => `The next one is ${when}.`,
    noneLeft: 'There are no more reminders to send.',
    sent: (time: string) => `Sent at ${time}.`,
    private: 'It never names your medicine, because anyone can see a locked phone.',
    noPhone: 'No phone has the card yet. Scan the code first, then send it again.',
    notThrough: 'The last reminder did not go through to the phone. Send the next one to try again.',
    failed: 'The reminder was not sent. Check your connection, then press the button again.',
  },
  {
    ready: 'Votre carte est prête',
    onPhone: 'La carte est sur votre téléphone',
    scanAdd: 'Visez ce code avec la caméra de votre téléphone. Touchez le lien qui apparaît pour ajouter la carte.',
    scanOpen: 'Visez ce code avec la caméra de votre téléphone. Touchez le lien qui apparaît pour ouvrir la carte.',
    code: 'Code qui ouvre votre carte sur un téléphone',
    here: 'L’ouvrir sur cet écran',
    open: 'Ouvrir ma carte',
    add: 'Ajouter la carte à ce téléphone',
    preview: 'Le téléphone ici est un dessin de ce que le vôtre affichera. Aucun compte de portefeuille n’est connecté, alors le code ouvre la même carte en page web.',
    send: 'Envoyer le prochain rappel',
    nextIs: (when: string) => `Le prochain est ${when}.`,
    noneLeft: 'Il ne reste aucun rappel à envoyer.',
    sent: (time: string) => `Envoyé à ${time}.`,
    private: 'Il ne nomme jamais votre médicament, car n’importe qui peut voir un téléphone verrouillé.',
    noPhone: 'Aucun téléphone n’a encore la carte. Balayez d’abord le code, puis envoyez-le de nouveau.',
    notThrough: 'Le dernier rappel n’est pas arrivé sur le téléphone. Envoyez le prochain pour réessayer.',
    failed: 'Le rappel n’a pas été envoyé. Vérifiez votre connexion et appuyez de nouveau.',
  },
);

/** Everything a person does with the card, in the order they will need it. */
export function AfterCard({ card, photoUrl }: { card: CardState; photoUrl: string | null }) {
  const t = useStrings(strings);
  const { plan, api, act } = usePlan();
  const now = useMinute();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const preview = card.provider === 'preview';
  const title = card.installs > 0 ? t.onPhone : t.ready;
  const next = plan.steps.find((step) => step.state === 'upcoming');
  const { lastPush } = card;

  const send = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await act(() => api.remind());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 tabIndex={-1}>{plan.firstName ? `${title}, ${plan.firstName}.` : `${title}.`}</h1>

      <section className="carry-scan">
        <Qr text={card.installUrl} label={t.code} />
        <div>
          <p>{preview ? t.scanOpen : t.scanAdd}</p>
          <p>
            <a href={card.installUrl} target="_blank" rel="noreferrer">
              {t.here}
            </a>
          </p>
          {preview && <p className="carry-note">{t.preview}</p>}
        </div>
        <ButtonLink className="carry-open" look="primary" icon="card" wide href={card.installUrl}>
          {preview ? t.open : t.add}
        </ButtonLink>
      </section>

      <section className="carry-send">
        <Button look="primary" icon="bell" wide busy={busy} disabled={!next} onClick={() => void send()}>
          {t.send}
        </Button>
        <p role="status">
          {lastPush?.ok && t.sent(formatTime(clockIn(lastPush.at, plan.timezone).time, plan.lang))} {next ? t.nextIs(sayWhen(next.dueAt, now, plan.timezone, plan.lang)) : t.noneLeft}
        </p>
        <p className="carry-note">{t.private}</p>
        {failed && <Notice tone="problem">{t.failed}</Notice>}
        {lastPush && !lastPush.ok && <Notice tone="problem">{t.notThrough}</Notice>}
        {lastPush?.ok && !preview && card.installs === 0 && <Notice>{t.noPhone}</Notice>}
      </section>

      {thingsToAsk(plan).length > 0 && <AskNurse photoUrl={photoUrl} />}
      <Helper url={card.caregiverUrl} />
      <BottleCheck check={api.checkBottle} items={plan.items} timezone={plan.timezone} />
      <Coming />
    </>
  );
}
