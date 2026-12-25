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
    opening: 'Abriendo la página de la cámara',
    take: 'Tómele una foto a sus papeles del hospital',
    flat: 'Ponga la hoja plana sobre una mesa.',
    light: 'Busque buena luz, sin sombra sobre la hoja.',
    corners: 'Que se vean las cuatro esquinas en la foto.',
    camera: 'Abrir la cámara',
    choose: 'Elegir una foto que ya tomé',
    sent: 'Listo. Mire la otra pantalla.',
    sentWhy: 'Su foto se está leyendo allá. Ya puede dejar este teléfono.',
    read: 'Listo. Mire la otra pantalla.',
    readWhy: 'La foto de este plan ya se leyó.',
    failed: 'No se pudo leer esa foto',
    failedWhy: 'La otra pantalla dice por qué. Tome otra foto aquí, con la hoja plana y buena luz.',
    again: 'Tomar otra foto',
    missing: 'Este enlace ya no funciona',
    missingWhy: 'Puede que la foto de este plan ya se haya leído, o que el plan se haya borrado. Mire la otra pantalla.',
    offline: 'No hay conexión en este momento. Esta página sigue intentando.',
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
