import { useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { defineStrings, useStrings } from '../../lib/lang.tsx';
import { session } from '../../lib/session.ts';
import { Button, Notice } from '../../ui/controls.tsx';
import { usePlan } from './context.ts';
import './delete.css';

const strings = defineStrings(
  {
    open: 'Delete everything',
    title: 'Delete this plan for good?',
    what: 'This deletes the photo, the instructions and your answers. The links you shared stop working. The card on your phone is emptied and switched off, and you can then remove it from your wallet. This cannot be undone.',
    keep: 'Keep it',
    delete: 'Delete everything',
    failed: 'It was not deleted. Check your connection and try again.',
  },
  {
    open: 'Borrar todo',
    title: '¿Borrar este plan para siempre?',
    what: 'Se borran la foto, las instrucciones y sus respuestas. Los enlaces que compartió dejan de funcionar. La tarjeta de su teléfono queda vacía y desactivada, y ya la puede quitar de su billetera. Esto no se puede deshacer.',
    keep: 'Conservarlo',
    delete: 'Borrar todo',
    failed: 'No se borró. Revise su conexión e inténtelo otra vez.',
  },
);

export function DeletePlan() {
  const t = useStrings(strings);
  const { plan, api } = usePlan();
  const [, go] = useLocation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const remove = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await api.delete();
      session.forget(plan.id);
      go('/');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="delete-open" onClick={() => dialog.current?.showModal()}>
        {t.open}
      </button>
      <dialog ref={dialog} className="delete" aria-labelledby="delete-title">
        <h2 id="delete-title">{t.title}</h2>
        <p>{t.what}</p>
        {failed && <Notice tone="problem">{t.failed}</Notice>}
        <div>
          <Button look="primary" onClick={() => dialog.current?.close()} disabled={busy}>
            {t.keep}
          </Button>
          <Button look="stop" icon="trash" busy={busy} onClick={() => void remove()}>
            {t.delete}
          </Button>
        </div>
      </dialog>
    </>
  );
}
