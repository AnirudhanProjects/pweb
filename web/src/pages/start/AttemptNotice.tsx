import { useCallback } from 'react';
import { defineStrings, useStrings } from '../../lib/lang.tsx';
import { Button, Notice } from '../../ui/controls.tsx';
import type { Attempt, Choice, Problem } from './attempt.ts';
import './attempt.css';

const strings = defineStrings(
  {
    slow: 'Still sending your photo. Slow wifi can make this take a minute. Keep this page open.',
    slowStart: 'Still trying to reach CarryCare. Keep this page open.',
    photoOffline: 'Your photo did not go through. We still have it here, so you do not need to take it again. Check your connection, then send it.',
    photoBusy: 'Too many photos are coming in right now. Wait a minute, then send yours again. You do not need to take it again.',
    photoUnknown: 'Your photo did not go through. The problem is on our side, not your photo. Wait a moment, then send it again.',
    startOffline: 'We could not get started. Check your connection, then try again.',
    startBusy: 'Many people are starting right now. Wait a minute, then try again.',
    startUnknown: 'We could not get started. The problem is on our side. Wait a moment, then try again.',
    notAPicture: 'That file did not open as a picture. Choose a photo, or take a new one.',
    tooSmall: 'That picture is too small to read. Take a new photo, or choose a larger one.',
    send: 'Send it again',
    again: 'Try again',
    yourPhoto: 'Your photo',
  },
  {
    slow: 'Su foto se sigue enviando. Con un wifi lento puede tardar un minuto. No cierre esta página.',
    slowStart: 'Seguimos intentando conectarnos con CarryCare. No cierre esta página.',
    photoOffline: 'Su foto no llegó. Todavía la tenemos aquí, así que no tiene que tomarla otra vez. Revise su conexión y vuelva a enviarla.',
    photoBusy: 'Están llegando muchas fotos en este momento. Espere un minuto y vuelva a enviar la suya. No tiene que tomarla otra vez.',
    photoUnknown: 'Su foto no llegó. El problema es nuestro, no de su foto. Espere un momento y vuelva a enviarla.',
    startOffline: 'No pudimos empezar. Revise su conexión e inténtelo otra vez.',
    startBusy: 'Mucha gente está empezando en este momento. Espere un minuto e inténtelo otra vez.',
    startUnknown: 'No pudimos empezar. El problema es nuestro. Espere un momento e inténtelo otra vez.',
    notAPicture: 'Ese archivo no se abrió como foto. Elija una foto o tome una nueva.',
    tooSmall: 'Esa imagen es muy pequeña para leerla. Tome una foto nueva o elija una más grande.',
    send: 'Enviarla otra vez',
    again: 'Intentar otra vez',
    yourPhoto: 'Su foto',
  },
);

type Words = (typeof strings)['en'];

function explain(t: Words, problem: Problem, choice: Choice | null): string {
  if (problem === 'not_a_picture') return t.notAPicture;
  if (problem === 'too_small') return t.tooSmall;
  if (choice?.kind === 'photo') return { offline: t.photoOffline, busy: t.photoBusy, unknown: t.photoUnknown }[problem];
  return { offline: t.startOffline, busy: t.startBusy, unknown: t.startUnknown }[problem];
}

/** Says that a photo is slow to arrive, or what went wrong and how to go on. Shows nothing while all is well. */
export function AttemptNotice({ attempt }: { attempt: Attempt }) {
  const t = useStrings(strings);
  const { trying, slow, failed, start } = attempt;

  if (trying && slow) {
    const photo = trying.kind === 'photo' ? trying.photo : null;
    return (
      <Notice icon="clock">
        <div className="attempt">
          {photo && <Preview photo={photo} alt={t.yourPhoto} />}
          <p>{photo ? t.slow : t.slowStart}</p>
        </div>
      </Notice>
    );
  }
  if (!failed) return null;

  const { problem, choice } = failed;
  const canRepeat = choice !== null && problem !== 'not_a_picture' && problem !== 'too_small';
  return (
    <Notice tone="problem">
      <div className="attempt">
        {choice?.kind === 'photo' && <Preview photo={choice.photo} alt={t.yourPhoto} />}
        <p>{explain(t, problem, choice)}</p>
        {canRepeat && (
          <Button icon="repeat" onClick={() => start(choice)}>
            {choice.kind === 'photo' ? t.send : t.again}
          </Button>
        )}
      </div>
    </Notice>
  );
}

/** The person's own photo, so they can see it is not lost. */
export function Preview({ photo, alt }: { photo: Blob; alt: string }) {
  const show = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image) return;
      const url = URL.createObjectURL(photo);
      image.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [photo],
  );
  return <img className="attempt-photo" ref={show} alt={alt} />;
}
