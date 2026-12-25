import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Lang, PlanStatus } from '../../../../shared/types.ts';
import { api, ApiFailure } from '../../lib/api.ts';
import { useHeadingFocus } from '../../lib/focus.ts';
import { defineStrings, LangScope, useLang, useStrings } from '../../lib/lang.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { Notice } from '../../ui/controls.tsx';
import { PhotoButton } from '../../ui/PhotoButton.tsx';
import { Shell } from '../../ui/Shell.tsx';
import { useAttempt, type Choice } from '../start/attempt.ts';
import { AttemptNotice } from '../start/AttemptNotice.tsx';
import './snap.css';

const strings = defineStrings(
  {
    opening: 'Opening the camera page',
    take: 'Take a photo of your hospital papers',
    flat: 'Lay the page flat on a table.',
    light: 'Find bright light, with no shadow on the page.',
    corners: 'Get all four corners in the photo.',
    camera: 'Open the camera',
    choose: 'Choose a photo I already took',
    sent: 'Done. Look at the other screen.',
    sentWhy: 'Your photo is being read there. You can put this phone down.',
    read: 'Done. Look at the other screen.',
    readWhy: 'The photo for this plan has been read.',
    failed: 'That photo could not be read',
    failedWhy: 'The other screen says why. Take another photo here, flat and in bright light.',
    again: 'Take another photo',
    missing: 'This link no longer works',
    missingWhy: 'The photo for this plan may already have been read, or the plan was deleted. Look at the other screen.',
    offline: 'No connection right now. This page keeps trying.',
  },
  {
    opening: 'Ouverture de la page de la caméra',
    take: 'Photographiez vos papiers d’hôpital',
    flat: 'Posez la feuille à plat sur une table.',
    light: 'Trouvez un bon éclairage, sans ombre sur la feuille.',
    corners: 'Les quatre coins doivent être visibles.',
    camera: 'Ouvrir la caméra',
    choose: 'Choisir une photo déjà prise',
    sent: 'C’est fait. Regardez l’autre écran.',
    sentWhy: 'Votre photo se lit là-bas. Vous pouvez poser ce téléphone.',
    read: 'C’est fait. Regardez l’autre écran.',
    readWhy: 'La photo de ce plan a déjà été lue.',
    failed: 'Impossible de lire cette photo',
    failedWhy: 'L’autre écran dit pourquoi. Prenez une autre photo ici, feuille à plat et bien éclairée.',
    again: 'Prendre une autre photo',
    missing: 'Ce lien ne fonctionne plus',
    missingWhy: 'La photo de ce plan a peut-être déjà été lue, ou le plan a été supprimé. Regardez l’autre écran.',
    offline: 'Pas de connexion en ce moment. La page continue d’essayer.',
  },
);

/** How often to look whether the photo has been read, so this phone can say what happened to it. */
const EVERY_MS = 4000;

/** The phone that takes the photo for a plan open on another screen. Needs no sign-in: the link is the key. */
export default function SnapPage({ token }: { token: string }) {
  const snap = useMemo(() => api.snap(token), [token]);
  const { lang: here, setLang: remember } = useLang();
  const [status, setStatus] = useState<{ lang: Lang; status: PlanStatus } | null>(null);
  const [gone, setGone] = useState(false);
  const [offline, setOffline] = useState(false);
  const [chosen, setChosen] = useState<Lang | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      try {
        const next = await snap.get();
        if (stopped) return;
        setStatus(next);
        setOffline(false);
      } catch (error) {
        if (stopped) return;
        if (error instanceof ApiFailure && error.status === 404) {
          setGone(true);
          return;
        }
        setOffline(true);
      }
      timer = setTimeout(() => void look(), EVERY_MS);
    };
    void look();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [snap]);

  const setLang = useCallback(
    (lang: Lang) => {
      remember(lang);
      setChosen(lang);
    },
    [remember],
  );

  const send = useCallback(
    async (choice: Choice) => {
      if (choice.kind !== 'photo') return;
      await snap.send(choice.photo);
      setSent(true);
      setStatus((now) => now && { ...now, status: 'reading' });
    },
    [snap],
  );

  return (
    <LangScope lang={chosen ?? status?.lang ?? here} setLang={setLang}>
      <Shell>
        <main className="snap" id="main" tabIndex={-1}>
          <SnapBody status={status?.status ?? null} gone={gone} sent={sent} offline={offline} send={send} />
        </main>
      </Shell>
    </LangScope>
  );
}

interface BodyProps {
  status: PlanStatus | null;
  gone: boolean;
  sent: boolean;
  offline: boolean;
  send(choice: Choice): Promise<void>;
}

function SnapBody({ status, gone, sent, offline, send }: BodyProps) {
  const t = useStrings(strings);
  const attempt = useAttempt(send);

  // Once the photo has been read the link stops working, which here only means the job is done.
  const view = gone ? (sent ? 'read' : 'missing') : status === null ? 'opening' : status === 'waiting' ? 'take' : status === 'reading' ? 'sent' : status === 'failed' ? (sent ? 'failed' : 'take') : 'read';
  const heading = useHeadingFocus(view);

  const away = offline && <Notice tone="problem">{t.offline}</Notice>;

  if (view === 'opening') {
    return (
      <>
        {away}
        <p role="status" aria-busy="true">
          {t.opening}
        </p>
      </>
    );
  }
  if (view !== 'take' && view !== 'failed') {
    const words = { sent: [t.sent, t.sentWhy], read: [t.read, t.readWhy], missing: [t.missing, t.missingWhy] }[view];
    return (
      <section className="snap-done" aria-labelledby="snap-title">
        {away}
        {view !== 'missing' && <Icon name="check" size={56} className="snap-tick" />}
        <h1 id="snap-title" ref={heading} tabIndex={-1}>
          {words[0]}
        </h1>
        <p>{words[1]}</p>
      </section>
    );
  }

  const busy = attempt.trying !== null;
  const photo = (blob: Blob) => attempt.start({ kind: 'photo', photo: blob });
  const refuse = (code: 'not_a_picture' | 'too_small') => attempt.refuse(code);
  return (
    <section className="snap-take" aria-labelledby="snap-title">
      {away}
      <h1 id="snap-title" ref={heading} tabIndex={-1}>
        {view === 'failed' ? t.failed : t.take}
      </h1>
      {view === 'failed' && <p>{t.failedWhy}</p>}
      <ul className="snap-tips">
        <li>{t.flat}</li>
        <li>{t.light}</li>
        <li>{t.corners}</li>
      </ul>
      <AttemptNotice attempt={attempt} />
      <PhotoButton look="primary" camera wide busy={busy} onPhoto={photo} onProblem={refuse}>
        {view === 'failed' ? t.again : t.camera}
      </PhotoButton>
      <PhotoButton look="quiet" icon="picture" wide busy={busy} onPhoto={photo} onProblem={refuse}>
        {t.choose}
      </PhotoButton>
    </section>
  );
}
