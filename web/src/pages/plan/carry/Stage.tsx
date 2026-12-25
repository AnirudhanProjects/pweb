import { useEffect, useState } from 'react';
import type { CardState, Lang } from '../../../../../shared/types.ts';
import { LockScreen } from '../../../card/LockScreen.tsx';
import { Phone } from '../../../card/Phone.tsx';
import { WalletCard } from '../../../card/WalletCard.tsx';

/** Long enough to read the reminder from across a table before the card comes back. */
const RINGING_MS = 7000;

interface StageProps {
  card: CardState | null;
  lang: Lang;
  timezone: string;
}

/** The phone: quiet until there is a card, then the card, and the lock screen each time a reminder arrives. */
export function Stage({ card, lang, timezone }: StageProps) {
  const push = card?.lastPush?.ok ? card.lastPush : null;
  const [seen, setSeen] = useState(push?.at ?? null);
  const ringing = push !== null && push.at !== seen;

  // While the lock screen is up the card keeps its old words, so that they change in front of the person.
  const [face, setFace] = useState(card?.face ?? null);
  if (!ringing && card && face !== card.face) setFace(card.face);

  const at = push?.at;
  useEffect(() => {
    if (!ringing || !at) return;
    const timer = setTimeout(() => setSeen(at), RINGING_MS);
    return () => clearTimeout(timer);
  }, [ringing, at]);

  return (
    <div className="carry-stage" data-card={face ? '' : undefined}>
      {(ringing || !face) && <LockScreen push={push} lang={lang} timezone={timezone} />}
      {face && (
        <div className="carry-card" hidden={ringing}>
          <Phone>
            <WalletCard face={face} lang={lang} />
          </Phone>
        </div>
      )}
    </div>
  );
}
