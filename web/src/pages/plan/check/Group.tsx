import { useState } from 'react';
import type { PlanItem } from '../../../../../shared/types.ts';
import { defineStrings, useLang, useStrings } from '../../../lib/lang.tsx';
import { Button, Notice } from '../../../ui/controls.tsx';
import { useActiveItem } from '../../../ui/Desk.tsx';
import { Icon } from '../../../ui/Icon.tsx';
import { usePlan } from '../context.ts';
import { EditLine } from './EditLine.tsx';
import { useArrivalFocus } from './focus.ts';
import { LineCard } from './LineCard.tsx';
import { StepFoot, type Place } from './OneLine.tsx';
import { problemText } from './problems.ts';
import { useRun } from './useRun.ts';
import { isBlocked, type GroupedItem } from './walk.ts';

const strings = defineStrings(
  {
    signs: 'Do these warning signs match your paper?',
    everyday: 'Do these match your paper?',
    how: 'Read each one against your paper. If one is different, tell us which.',
    all: 'Yes, these match my paper',
    others: 'Yes, the others match',
    next: 'Go on',
    different: 'Something is different',
    fix: 'Fix this line',
    notSure: 'I can’t read this either, or I’m not sure',
    notOnPaper: 'This line is not on my paper',
    undo: 'Undo my answer',
    confirmed: 'Matches your paper',
    asked: 'You will ask your nurse about this',
    removed: 'Not on your paper',
    unreadable: 'Part of this line could not be read. Fill it in, or ask your nurse.',
    readers_disagree: 'A second reader saw different words here. Compare it with your paper and save it.',
    missing_time: 'Your paper does not make clear when. Fill it in, or ask your nurse.',
    missing_amount: 'Your paper does not make clear how much. Fill it in, or ask your nurse.',
    english: 'Shown in English: no French words yet.',
  },
  {
    signs: 'Ces signes d’alerte concordent-ils avec votre feuille\u00a0?',
    everyday: 'Cela concorde-t-il avec votre feuille\u00a0?',
    how: 'Comparez chacune à votre feuille. Si l’une diffère, dites-nous laquelle.',
    all: 'Oui, ça concorde avec ma feuille',
    others: 'Oui, les autres concordent',
    next: 'Continuer',
    different: 'Quelque chose diffère',
    fix: 'Corriger cette ligne',
    notSure: 'Je ne peux pas la lire non plus, ou je ne suis pas sûr',
    notOnPaper: 'Cette ligne n’est pas sur ma feuille',
    undo: 'Annuler ma réponse',
    confirmed: 'Concorde avec votre feuille',
    asked: 'Vous en parlerez à votre infirmière',
    removed: 'N’est pas sur votre feuille',
    unreadable: 'Une partie de cette ligne n’a pas pu être lue. Écrivez-la, ou demandez à votre infirmière.',
    readers_disagree: 'Un deuxième lecteur a vu d’autres mots ici. Comparez avec votre feuille et enregistrez.',
    missing_time: 'Votre feuille ne dit pas clairement quand. Écrivez-le, ou demandez à votre infirmière.',
    missing_amount: 'Votre feuille ne dit pas clairement combien. Écrivez-le, ou demandez à votre infirmière.',
    english: 'En anglais\u00a0: pas encore de mots en français.',
  },
);

/** Warning signs, or daily care and the next visit: quicker to compare together, still one line at a time on the paper. */
export function Group({ name, items, place }: { name: 'signs' | 'everyday'; items: GroupedItem[]; place: Place }) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const { plan, api, act } = usePlan();
  const { busy, failure, run } = useRun();
  const [open, setOpen] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const [editing, setEditing] = useState<GroupedItem | null>(null);
  const heading = useArrivalFocus(`${name}:${editing?.id ?? ''}`, place.moved);

  const waiting = items.filter((item) => item.status === 'unconfirmed');
  const ready = waiting.filter((item) => !isBlocked(item));
  const shown = items.find((item) => item.id === (editing?.id ?? pointed ?? open)) ?? waiting[0] ?? items[0] ?? null;
  useActiveItem(shown?.id ?? null);

  if (editing) {
    const done = () => {
      setEditing(null);
      setOpen(null);
    };
    return <EditLine item={editing} onDone={done} onCancel={done} />;
  }

  const set = (item: PlanItem, status: PlanItem['status']) => run(`${item.id}:${status}`, () => act(() => api.updateItem(item.id, { status })));
  const confirmAll = async () => {
    if (await run('all', () => act(() => api.confirmItems(ready.map((item) => item.id))))) {
      if (ready.length === waiting.length) place.onNext();
    }
  };

  return (
    <section className="check" aria-labelledby="check-title">
      <h1 id="check-title" ref={heading} tabIndex={-1}>
        {t[name]}
      </h1>
      <p>{t.how}</p>
      <ul className="check-group">
        {items.map((item) => {
          const blocked = item.status === 'unconfirmed' && isBlocked(item);
          const expanded = blocked || open === item.id;
          return (
            <li
              key={item.id}
              data-state={item.status}
              data-shown={item.id === shown?.id || undefined}
              onMouseEnter={() => setPointed(item.id)}
              onMouseLeave={() => setPointed(null)}
              onFocus={() => setPointed(item.id)}
            >
              <LineCard item={item} clinic={plan.clinic} compact evidence />
              {lang === 'fr' && item.flag === 'not_translated' && <p className="check-quiet">{t.english}</p>}
              {item.status !== 'unconfirmed' ? (
                <div className="check-settled">
                  <p>
                    <Icon name={item.status === 'confirmed' ? 'check' : item.status === 'ask' ? 'help' : 'close'} />
                    {item.status === 'confirmed' ? t.confirmed : item.status === 'ask' ? t.asked : t.removed}
                  </p>
                  <Button look="quiet" icon="repeat" busy={busy === `${item.id}:unconfirmed`} disabled={busy !== null} onClick={() => void set(item, 'unconfirmed')}>
                    {t.undo}
                  </Button>
                </div>
              ) : (
                <>
                  {blocked && item.flag && item.flag !== 'not_translated' && (
                    <p className="check-red">
                      <Icon name="warning" />
                      {t[item.flag]}
                    </p>
                  )}
                  {!blocked && (
                    <Button look="quiet" icon="pencil" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : item.id)}>
                      {t.different}
                    </Button>
                  )}
                  {expanded && (
                    <div className="check-buttons">
                      <Button icon="pencil" disabled={busy !== null} onClick={() => setEditing(item)}>
                        {t.fix}
                      </Button>
                      <Button look="quiet" icon="help" busy={busy === `${item.id}:ask`} disabled={busy !== null} onClick={() => void set(item, 'ask')}>
                        {t.notSure}
                      </Button>
                      <Button look="quiet" icon="close" busy={busy === `${item.id}:removed`} disabled={busy !== null} onClick={() => void set(item, 'removed')}>
                        {t.notOnPaper}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {failure && <Notice tone="problem">{problemText(failure, lang)}</Notice>}
      <div className="check-buttons">
        {waiting.length === 0 ? (
          <Button look="primary" icon="arrowRight" onClick={place.onNext}>
            {t.next}
          </Button>
        ) : (
          ready.length > 0 && (
            <Button look="primary" icon="check" busy={busy === 'all'} disabled={busy !== null && busy !== 'all'} onClick={() => void confirmAll()}>
              {ready.length === waiting.length ? t.all : t.others}
            </Button>
          )
        )}
      </div>
      <StepFoot place={place} />
    </section>
  );
}
