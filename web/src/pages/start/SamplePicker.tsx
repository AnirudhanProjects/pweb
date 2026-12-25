import { useId } from 'react';
import { localize } from '../../../../shared/format.ts';
import type { AppStatus } from '../../../../shared/types.ts';
import { useLang } from '../../lib/lang.tsx';
import { useStatus } from '../../lib/live.ts';
import type { Attempt } from './attempt.ts';
import { AttemptNotice } from './AttemptNotice.tsx';
import './samples.css';

const pictures = import.meta.glob<string>('../../../../demo/photos/*.jpg', { eager: true, query: '?url', import: 'default' });

/** Shown until the server has said which samples it has, so nobody without papers waits for a slow answer. */
const EXPECTED: AppStatus['samples'] = [
  { id: 'heart', title: { en: 'Heart failure papers', fr: 'Feuilles pour l’insuffisance cardiaque' } },
  { id: 'stained', title: { en: 'Lung papers with a coffee stain', fr: 'Feuilles pour les poumons, avec une tache de café' } },
];

/** Papers for someone who has none with them. One tap starts reading. */
export function SamplePicker({ title, attempt }: { title: string; attempt: Attempt }) {
  const { lang } = useLang();
  const heading = useId();
  const samples = useStatus()?.samples ?? EXPECTED;
  const { trying, failed, start } = attempt;
  const failedHere = failed?.choice?.kind === 'sample';
  if (samples.length === 0) return null;

  return (
    <section className="samples" aria-labelledby={heading}>
      <h2 id={heading}>{title}</h2>
      {failedHere && <AttemptNotice attempt={attempt} />}
      <ul>
        {samples.map(({ id, title: name }) => {
          const picture = pictures[`../../../../demo/photos/${id}.jpg`];
          const busy = trying?.kind === 'sample' && trying.id === id;
          return (
            <li key={id}>
              <button type="button" className="sample" disabled={trying !== null} data-busy={busy || undefined} aria-busy={busy || undefined} onClick={() => start({ kind: 'sample', id })}>
                {picture && <img src={picture} alt="" />}
                <span>{localize(name, lang).text}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
