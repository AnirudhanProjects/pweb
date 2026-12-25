import { useState } from 'react';
import { Highlighted } from '../../../card/Highlighted.tsx';
import { defineStrings, useLang, useStrings } from '../../../lib/lang.tsx';
import { Button, Field, Notice } from '../../../ui/controls.tsx';
import { useActiveItem } from '../../../ui/Desk.tsx';
import { usePlan } from '../context.ts';
import { useArrivalFocus } from './focus.ts';
import { StepFoot, type Place } from './OneLine.tsx';
import { problemText } from './problems.ts';
import { useRun } from './useRun.ts';

const strings = defineStrings(
  {
    important: 'Is this line important?',
    leftover: 'These words are on your paper, but the reader did not make them part of your plan.',
    add: 'Yes, add it to my plan',
    skip: 'No, skip it',
    title: 'Is anything missing?',
    counts: (confirmed: number) => (confirmed === 1 ? '1 line matches your paper.' : `${confirmed} lines match your paper.`),
    asks: (n: number) => (n === 1 ? '1 goes on your list to ask the nurse.' : `${n} go on your list to ask the nurse.`),
    removed: (n: number) => (n === 1 ? '1 was not on your paper.' : `${n} were not on your paper.`),
    type: 'Type a line from your paper that is not here yet',
    typeHint: 'Write it the way your paper says it.',
    typed: 'Add this line',
    empty: 'Type the words first.',
    readBy: 'How your paper was read',
    claude: 'The words were copied from your photo by Claude, an AI model. It only copies. You decide what matches.',
    offline: 'The words were copied from your photo by a simple text reader on this server. It is a stand-in that works without an account, and it makes more mistakes, so look closely.',
    crossChecked: 'A second reader checked the words and numbers on their own.',
    single: 'No second reader checked the words and numbers this time.',
    done: 'That is everything. Go on',
  },
  {
    important: 'Cette ligne est-elle importante\u00a0?',
    leftover: 'Ces mots sont sur votre feuille, mais le lecteur ne les a pas mis dans votre plan.',
    add: 'Oui, l’ajouter à mon plan',
    skip: 'Non, la passer',
    title: 'Manque-t-il quelque chose\u00a0?',
    counts: (confirmed: number) => (confirmed === 1 ? '1 ligne concorde avec votre feuille.' : `${confirmed} lignes concordent avec votre feuille.`),
    asks: (n: number) => (n === 1 ? '1 va sur votre liste pour l’infirmière.' : `${n} vont sur votre liste pour l’infirmière.`),
    removed: (n: number) => (n === 1 ? '1 n’était pas sur votre feuille.' : `${n} n’étaient pas sur votre feuille.`),
    type: 'Écrivez une ligne de votre feuille qui n’est pas encore ici',
    typeHint: 'Écrivez-la comme sur votre feuille.',
    typed: 'Ajouter cette ligne',
    empty: 'Écrivez d’abord les mots.',
    readBy: 'Comment votre feuille a été lue',
    claude: 'Claude, un modèle d’intelligence artificielle, a copié les mots de votre photo. Il ne fait que copier. C’est vous qui décidez ce qui concorde.',
    offline: 'Un lecteur de texte simple sur ce serveur a copié les mots de votre photo. C’est un remplaçant qui fonctionne sans compte et se trompe davantage\u00a0: regardez bien.',
    crossChecked: 'Un deuxième lecteur a vérifié de son côté les mots et les nombres.',
    single: 'Cette fois, aucun deuxième lecteur n’a vérifié les mots et les nombres.',
    done: 'C’est tout. Continuer',
  },
);

/** The last look: lines the reader did not use, a line the person types in, and the way on to talking. */
export function Finish({ place }: { place: Place }) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const { plan, api, act } = usePlan();
  const { busy, failure, run } = useRun();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const [empty, setEmpty] = useState(false);

  const leftover = plan.leftovers.find((line) => !skipped.includes(line.id)) ?? null;
  const heading = useArrivalFocus(leftover?.id ?? 'last', place.moved);
  useActiveItem(leftover?.id ?? null);

  if (leftover) {
    return (
      <section className="check" aria-labelledby="check-title">
        <h1 id="check-title" ref={heading} tabIndex={-1}>
          {t.important}
        </h1>
        <p>{t.leftover}</p>
        <p className="check-leftover">
          <Highlighted>{leftover.text}</Highlighted>
        </p>
        {failure && <Notice tone="problem">{problemText(failure, lang)}</Notice>}
        <div className="check-buttons">
          <Button look="primary" icon="plus" busy={busy === 'add'} onClick={() => void run('add', () => act(() => api.addItem({ leftoverId: leftover.id })))}>
            {t.add}
          </Button>
          <Button icon="close" disabled={busy !== null} onClick={() => setSkipped((now) => [...now, leftover.id])}>
            {t.skip}
          </Button>
        </div>
        <StepFoot place={place} />
      </section>
    );
  }

  const count = (status: string) => plan.items.filter((item) => item.status === status).length;
  const asks = count('ask');
  const removed = count('removed');

  const add = async () => {
    const text = typed.trim();
    if (!text) {
      setEmpty(true);
      return;
    }
    if (await run('typed', () => act(() => api.addItem({ text })))) setTyped('');
  };

  return (
    <section className="check" aria-labelledby="check-title">
      <h1 id="check-title" ref={heading} tabIndex={-1}>
        {t.title}
      </h1>
      <p>
        {t.counts(count('confirmed'))} {asks > 0 && t.asks(asks)} {removed > 0 && t.removed(removed)}
      </p>

      <form
        className="check-type"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <Field
          label={t.type}
          hint={t.typeHint}
          problem={empty ? t.empty : null}
          value={typed}
          maxLength={600}
          onChange={(event) => {
            setTyped(event.target.value);
            setEmpty(false);
          }}
        />
        <div>
          <Button type="submit" icon="plus" busy={busy === 'typed'} disabled={busy !== null && busy !== 'typed'}>
            {t.typed}
          </Button>
        </div>
      </form>

      <section className="check-reader" aria-labelledby="reader-title">
        <h2 id="reader-title">{t.readBy}</h2>
        <p>{plan.reader === 'claude' ? t.claude : t.offline}</p>
        <p>{plan.crossChecked ? t.crossChecked : t.single}</p>
      </section>

      {failure && <Notice tone="problem">{problemText(failure, lang)}</Notice>}
      <div className="check-buttons">
        <Button look="primary" icon="arrowRight" busy={busy === 'done'} disabled={busy !== null && busy !== 'done'} onClick={() => void run('done', () => act(() => api.checkDone()))}>
          {t.done}
        </Button>
      </div>
      <StepFoot place={place} />
    </section>
  );
}
