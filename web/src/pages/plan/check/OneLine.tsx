import { useState } from 'react';
import { formatTime, joinList } from '../../../../../shared/format.ts';
import type { PlanItem } from '../../../../../shared/types.ts';
import { defineStrings, useLang, useStrings } from '../../../lib/lang.tsx';
import { Button, Notice } from '../../../ui/controls.tsx';
import { useActiveItem } from '../../../ui/Desk.tsx';
import type { IconName } from '../../../ui/Icon.tsx';
import { usePlan } from '../context.ts';
import { EditLine } from './EditLine.tsx';
import { useArrivalFocus } from './focus.ts';
import { LineCard } from './LineCard.tsx';
import { problemText } from './problems.ts';
import { useRun } from './useRun.ts';
import { gapsOf, viewOf, type SingleItem } from './walk.ts';

const strings = defineStrings(
  {
    match: 'Does this match your paper?',
    suggested: (time: string) => `Your paper gives no clock time for this. Shall we use ${time}?`,
    suggestedWhy: 'Choose another time if that one does not suit you, or ask your nurse.',
    gapBoth: 'Your paper does not make clear how much to take, or when',
    gapAmount: 'Your paper does not make clear how much to take',
    gapTimes: 'Your paper does not make clear when to take this',
    gapWhy: 'Look at your paper. If you can read it there, fill it in. If you cannot, we will put it on your list to ask the nurse.',
    compare: 'Please compare this line with your paper',
    compareWhy: 'A second reader saw different words or numbers here. Look closely at each part, then save it.',
    unreadable: 'Part of this line could not be read',
    unreadableWhy: 'Something on the photo covers part of it. Fill in what your paper says, or ask your nurse.',
    removed: 'You said this line is not on your paper',
    confirmed: 'You said this matches your paper',
    asked: 'You will ask your nurse about this line',
    askedWhy: 'It will not be used as an instruction. It goes on your list to ask before you leave.',
    english: 'Part of this line has no French words yet, so it is shown in English.',

    yes: 'Yes, that matches',
    useTime: (time: string) => `Yes, use ${time}`,
    fix: 'Fix this line',
    otherTime: 'Choose another time',
    fillIn: 'Fill it in',
    fillCovered: 'Fill in what it says',
    compareEach: 'Compare each part',
    notSure: 'I can’t read this either, or I’m not sure',
    cannotTell: 'I can’t tell either',
    notOnPaper: 'This line is not on my paper',
    putBack: 'Put it back',
    undo: 'Undo my answer',
    next: 'Go on',
    back: 'Back',
    part: (n: number, of: number) => `Part ${n} of ${of}`,
  },
  {
    match: 'Cela concorde-t-il avec votre feuille\u00a0?',
    suggested: (time: string) => `Votre feuille ne donne pas d’heure pour ceci. On prend ${time}\u00a0?`,
    suggestedWhy: 'Choisissez une autre heure si celle-ci ne vous convient pas, ou demandez à votre infirmière.',
    gapBoth: 'Votre feuille ne dit pas clairement combien prendre ni quand',
    gapAmount: 'Votre feuille ne dit pas clairement combien prendre',
    gapTimes: 'Votre feuille ne dit pas clairement quand le prendre',
    gapWhy: 'Regardez votre feuille. Si vous pouvez le lire, écrivez-le. Sinon, nous le mettrons sur votre liste pour l’infirmière.',
    compare: 'Comparez cette ligne avec votre feuille',
    compareWhy: 'Un deuxième lecteur a vu d’autres mots ou nombres ici. Regardez bien chaque partie, puis enregistrez.',
    unreadable: 'Une partie de cette ligne n’a pas pu être lue',
    unreadableWhy: 'Quelque chose sur la photo en cache une partie. Écrivez ce que dit votre feuille, ou demandez à votre infirmière.',
    removed: 'Vous avez dit que cette ligne n’est pas sur votre feuille',
    confirmed: 'Vous avez dit que cela concorde avec votre feuille',
    asked: 'Vous demanderez à votre infirmière au sujet de cette ligne',
    askedWhy: 'Elle ne servira pas de consigne. Elle va sur votre liste à demander avant de partir.',
    english: 'Une partie de cette ligne n’a pas encore de mots en français\u00a0: elle est montrée en anglais.',

    yes: 'Oui, ça concorde',
    useTime: (time: string) => `Oui, prendre ${time}`,
    fix: 'Corriger cette ligne',
    otherTime: 'Choisir une autre heure',
    fillIn: 'L’écrire',
    fillCovered: 'Écrire ce qui est dit',
    compareEach: 'Comparer chaque partie',
    notSure: 'Je ne peux pas la lire non plus, ou je ne suis pas sûr',
    cannotTell: 'Je ne sais pas non plus',
    notOnPaper: 'Cette ligne n’est pas sur ma feuille',
    putBack: 'La remettre',
    undo: 'Annuler ma réponse',
    next: 'Continuer',
    back: 'Retour',
    part: (n: number, of: number) => `Partie ${n} sur ${of}`,
  },
);

type Action = { name: string; text: string; icon: IconName; status?: PlanItem['status']; edit?: true; next?: true };

export interface Place {
  index: number;
  total: number;
  /** The person moved here from another line, rather than opening the page here. */
  moved: boolean;
  onNext(): void;
  onBack: (() => void) | null;
}

/** One medicine, or one medicine to stop, set large next to its spot on the paper. */
export function OneLine({ item, place }: { item: SingleItem; place: Place }) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const { plan, api, act } = usePlan();
  const [editing, setEditing] = useState(false);
  const { busy, failure, run } = useRun();
  const view = viewOf(item);
  const settled = item.status === 'confirmed' ? 'confirmed' : item.status === 'ask' ? 'asked' : null;
  const heading = useArrivalFocus(`${item.id}:${settled ?? view}:${editing}`, place.moved);
  useActiveItem(item.id);

  if (editing) return <EditLine item={item} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />;

  const times = item.kind === 'medicine' ? joinList(item.times.map((time) => formatTime(time, lang)), lang) : '';
  const yes: Action = { name: 'yes', text: t.yes, icon: 'check', status: 'confirmed', next: true };
  const fix: Action = { name: 'fix', text: t.fix, icon: 'pencil', edit: true };
  const notSure: Action = { name: 'ask', text: t.notSure, icon: 'help', status: 'ask', next: true };
  const notOnPaper: Action = { name: 'remove', text: t.notOnPaper, icon: 'close', status: 'removed', next: true };
  const next: Action = { name: 'next', text: t.next, icon: 'arrowRight', next: true };
  const undo: Action = { name: 'undo', text: t.undo, icon: 'repeat', status: 'unconfirmed' };

  let title: string;
  let why: string | null = null;
  let actions: Action[];
  if (settled === 'confirmed') {
    title = t.confirmed;
    actions = [next, fix, undo];
  } else if (settled === 'asked') {
    title = t.asked;
    why = t.askedWhy;
    actions = [next, fix, undo];
  } else if (view === 'removed') {
    title = t.removed;
    actions = [next, { name: 'back', text: t.putBack, icon: 'repeat', status: 'unconfirmed' }];
  } else if (view === 'suggested') {
    title = t.suggested(times);
    why = t.suggestedWhy;
    actions = [{ ...yes, text: t.useTime(times) }, { ...fix, text: t.otherTime }, notSure, notOnPaper];
  } else if (view === 'gap' && item.kind === 'medicine') {
    const gaps = gapsOf(item);
    title = gaps.amount && gaps.times ? t.gapBoth : gaps.amount ? t.gapAmount : t.gapTimes;
    why = t.gapWhy;
    actions = [{ ...fix, text: t.fillIn }, { ...notSure, text: t.cannotTell }, notOnPaper];
  } else if (view === 'compare') {
    title = t.compare;
    why = t.compareWhy;
    actions = [{ ...fix, text: t.compareEach }, { ...notSure, text: t.cannotTell }, notOnPaper];
  } else if (view === 'unreadable') {
    title = t.unreadable;
    why = t.unreadableWhy;
    actions = [{ ...fix, text: t.fillCovered }, notSure, notOnPaper];
  } else {
    title = t.match;
    actions = [yes, fix, notSure, notOnPaper];
  }

  const press = async (action: Action) => {
    if (action.edit) {
      setEditing(true);
      return;
    }
    const status = action.status;
    const done = status ? await run(action.name, () => act(() => api.updateItem(item.id, { status }))) : true;
    if (done && action.next) place.onNext();
  };

  const [main, ...rest] = actions;
  return (
    <section className="check" aria-labelledby="check-title">
      <h1 id="check-title" ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {why && <p>{why}</p>}
      <LineCard item={item} clinic={plan.clinic} evidence />
      {lang === 'fr' && item.flag === 'not_translated' && <Notice>{t.english}</Notice>}
      {failure && <Notice tone="problem">{problemText(failure, lang)}</Notice>}
      <div className="check-buttons">
        {main && (
          <Button look="primary" icon={main.icon} busy={busy === main.name} disabled={busy !== null && busy !== main.name} onClick={() => void press(main)}>
            {main.text}
          </Button>
        )}
        {rest.map((action, i) => (
          <Button
            key={action.name}
            look={i === 0 ? 'secondary' : 'quiet'}
            icon={action.icon}
            busy={busy === action.name}
            disabled={busy !== null && busy !== action.name}
            onClick={() => void press(action)}
          >
            {action.text}
          </Button>
        ))}
      </div>
      <StepFoot place={place} />
    </section>
  );
}

/** Where the person is in the check, and the way back to the line before. */
export function StepFoot({ place }: { place: Place }) {
  const t = useStrings(strings);
  return (
    <div className="check-foot">
      {place.onBack && (
        <Button look="quiet" icon="arrowLeft" onClick={place.onBack}>
          {t.back}
        </Button>
      )}
      <p className="numerals">{t.part(place.index + 1, place.total)}</p>
    </div>
  );
}
