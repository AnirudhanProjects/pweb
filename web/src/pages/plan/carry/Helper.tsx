import { useState } from 'react';
import { defineStrings, useStrings } from '../../../lib/lang.tsx';
import { Button } from '../../../ui/controls.tsx';

const strings = defineStrings(
  {
    title: 'Someone who helps you',
    what: 'They see the plan, what you understood and what you have done. They never see the photo of your paper.',
    how: 'They can scan the code on the card, or you can send them the link.',
    share: 'Send them the link',
    copy: 'Copy the link',
    copied: 'Link copied',
    byHand: 'The link could not be copied. Here it is:',
    message: 'My plan from the hospital',
  },
  {
    title: 'Quelqu’un qui vous aide',
    what: 'Cette personne voit le plan, ce que vous avez compris et ce que vous avez fait. Elle ne voit jamais la photo de votre feuille.',
    how: 'Elle peut balayer le code de la carte, ou vous pouvez lui envoyer le lien.',
    share: 'Lui envoyer le lien',
    copy: 'Copier le lien',
    copied: 'Lien copié',
    byHand: 'Le lien n’a pas pu être copié. Le voici\u00a0:',
    message: 'Mon plan d’hôpital',
  },
);

/** The read-only page for a daughter, a neighbour or a nurse. */
export function Helper({ url }: { url: string }) {
  const t = useStrings(strings);
  const [copy, setCopy] = useState<'copied' | 'refused' | null>(null);
  const canShare = typeof navigator.share === 'function';

  const share = async () => {
    try {
      await navigator.share({ title: 'CarryCare', text: t.message, url });
    } catch {
      // Closed without sending. Nothing was lost, and the button is still there.
    }
  };

  const toClipboard = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopy('copied');
    } catch {
      setCopy('refused');
    }
  };

  return (
    <section>
      <h2>{t.title}</h2>
      <p>{t.what}</p>
      <p>{t.how}</p>
      <div className="carry-buttons">
        {canShare && (
          <Button icon="person" onClick={() => void share()}>
            {t.share}
          </Button>
        )}
        <Button look={canShare ? 'quiet' : 'secondary'} icon={copy === 'copied' ? 'check' : 'copy'} onClick={() => void toClipboard()}>
          {copy === 'copied' ? t.copied : t.copy}
        </Button>
      </div>
      <p role="status">
        {copy === 'refused' && (
          <>
            {t.byHand} <a href={url}>{url}</a>
          </>
        )}
      </p>
    </section>
  );
}
