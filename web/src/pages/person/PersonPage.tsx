import { useCallback, useMemo, useState } from 'react';
import { clockIn, formatTime } from '../../../../shared/format.ts';
import type { Lang, PersonView } from '../../../../shared/types.ts';
import { BottleCheck } from '../../card/BottleCheck.tsx';
import { useMinute } from '../../card/clock.ts';
import { api } from '../../lib/api.ts';
import { defineStrings, LangScope, useLang, useStrings } from '../../lib/lang.tsx';
import { useLive } from '../../lib/live.ts';
import { Notice } from '../../ui/controls.tsx';
import { Shell } from '../../ui/Shell.tsx';
import { frontOf, readDay, type Moment } from './day.ts';
import { Asks, Papers, Understanding } from './Papers.tsx';
import { Days, Front } from './Today.tsx';
import './person.css';

const strings = defineStrings(
  {
    loading: 'Opening your plan',
    missing: 'This page is not available',
    missingWhy: 'The link may be old, or the plan was deleted. Ask the person who sent it for a new one.',
    offline: 'No connection right now. What you see may be a little old. This page keeps trying.',
    careTitle: (name: string) => `${name}’s plan from the hospital`,
    careTitlePlain: 'The plan from the hospital',
    careWhy: 'You can see the plan, how well it was said back, and what has been done. You cannot change anything here, and the photo of the paper is never shown.',
    careToday: 'What has been done',
    lastPush: (time: string) => `The last reminder went to the phone at ${time}.`,
    lastPushFailed: 'The last reminder did not reach the phone.',
  },
  {
    loading: 'Ouverture de votre plan',
    missing: 'Cette page n’est pas disponible',
    missingWhy: 'Le lien est peut-être ancien, ou le plan a été supprimé. Demandez-en un nouveau à la personne qui vous l’a envoyé.',
    offline: 'Pas de connexion en ce moment. Ce que vous voyez n’est peut-être pas à jour. La page continue d’essayer.',
    careTitle: (name: string) => `Le plan d’hôpital de ${name}`,
    careTitlePlain: 'Le plan d’hôpital',
    careWhy: 'Ici, vous voyez le plan, comment il a été redit et ce qui a déjà été fait. Rien ne peut être modifié, et la photo de la feuille n’est jamais montrée.',
    careToday: 'Ce qui est déjà fait',
    lastPush: (time: string) => `Le dernier rappel est arrivé sur le téléphone à ${time}.`,
    lastPushFailed: 'Le dernier rappel n’est pas arrivé sur le téléphone.',
  },
);

/** Steps change by the minute, but nothing here is urgent to the second. */
const pace = () => 15_000;

/** The patient's own page (`card`), and the caregiver's read-only page (`care`). Both open from a link, with no sign-in. */
export default function PersonPage({ role, token }: { role: 'card' | 'care'; token: string }) {
  const person = useMemo(() => api.person(role, token), [role, token]);
  const load = useCallback((after: number | undefined, signal: AbortSignal) => person.get(after, signal), [person]);
  const live = useLive<PersonView>(load, pace);
  const { lang: here, setLang: remember } = useLang();
  const [chosen, setChosen] = useState<Lang | null>(null);
  const setLang = useCallback(
    (lang: Lang) => {
      remember(lang);
      setChosen(lang);
    },
    [remember],
  );

  return (
    <LangScope lang={chosen ?? live.data?.lang ?? here} setLang={setLang}>
      <Shell>
        <main className="person" id="main" tabIndex={-1}>
          {live.problem === 'missing' ? (
            <Missing />
          ) : !live.data ? (
            <Loading />
          ) : (
            <>
              {live.problem === 'offline' && <Offline />}
              {live.data.role === 'patient' ? (
                <Patient view={live.data} person={person} act={live.act} />
              ) : (
                <Caregiver view={live.data} />
              )}
            </>
          )}
        </main>
      </Shell>
    </LangScope>
  );
}

function Loading() {
  return <p aria-busy="true">{useStrings(strings).loading}</p>;
}

function Offline() {
  return <Notice tone="problem">{useStrings(strings).offline}</Notice>;
}

function Missing() {
  const t = useStrings(strings);
  return (
    <>
      <h1>{t.missing}</h1>
      <p>{t.missingWhy}</p>
    </>
  );
}

interface PatientProps {
  view: PersonView;
  person: ReturnType<typeof api.person>;
  act(action: () => Promise<PersonView>): Promise<PersonView>;
}

function Patient({ view, person, act }: PatientProps) {
  const now = useMinute();
  const [held, setHeld] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const day = readDay(view, now.getTime());
  const front = frontOf(day, held);

  const mark = async (moment: Moment, done: boolean) => {
    if (busy) return;
    setBusy(moment.step.id);
    setFailed(false);
    try {
      await act(() => person.markStep(moment.step.id, done));
      // Stays in front, so a second tap on the same spot cannot mark the step after it.
      setHeld(moment.step.id);
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Front front={front} now={now} timezone={view.timezone} onMark={(m, done) => void mark(m, done)} busy={busy} failed={failed} />
      <Asks view={view} caregiver={false} />
      <Days day={day} frontId={front?.step.id ?? null} timezone={view.timezone} onMark={(m, done) => void mark(m, done)} busy={busy} />
      <Papers view={view} />
      <section className="person-section">
        <BottleCheck check={person.checkBottle} items={view.items} timezone={view.timezone} />
      </section>
    </>
  );
}

function Caregiver({ view }: { view: PersonView }) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const now = useMinute();
  const day = readDay(view, now.getTime());
  const push = view.lastPush;

  return (
    <>
      <h1>{view.firstName ? t.careTitle(view.firstName) : t.careTitlePlain}</h1>
      <p>{t.careWhy}</p>
      <Asks view={view} caregiver />
      <Understanding view={view} />
      <section className="person-section" aria-labelledby="done-title">
        <h2 id="done-title">{t.careToday}</h2>
        {push && <p>{push.ok ? t.lastPush(formatTime(clockIn(push.at, view.timezone).time, lang)) : t.lastPushFailed}</p>}
      </section>
      <Days day={day} frontId={null} timezone={view.timezone} onMark={null} busy={null} />
      <Papers view={view} />
    </>
  );
}
