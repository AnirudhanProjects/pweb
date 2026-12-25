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
    title: 'Alguien que le ayuda',
    what: 'Ve el plan, lo que usted entendió y lo que ya hizo. Nunca ve la foto de su papel.',
    how: 'Puede escanear el código de la tarjeta, o usted le puede enviar el enlace.',
    share: 'Enviarle el enlace',
    copy: 'Copiar el enlace',
    copied: 'Enlace copiado',
    byHand: 'No se pudo copiar el enlace. Aquí está:',
    message: 'Mi plan del hospital',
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
