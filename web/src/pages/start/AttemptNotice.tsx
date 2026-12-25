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
    slow: 'Votre photo est encore en cours d’envoi. Avec un wifi lent, cela peut prendre une minute. Ne fermez pas cette page.',
    slowStart: 'Nous essayons encore de joindre CarryCare. Ne fermez pas cette page.',
    photoOffline: 'Votre photo n’est pas arrivée. Nous l’avons toujours ici\u00a0: pas besoin de la reprendre. Vérifiez votre connexion et renvoyez-la.',
    photoBusy: 'Beaucoup de photos arrivent en ce moment. Attendez une minute et renvoyez la vôtre. Pas besoin de la reprendre.',
    photoUnknown: 'Votre photo n’est pas arrivée. Le problème vient de nous, pas de votre photo. Attendez un moment et renvoyez-la.',
    startOffline: 'Impossible de commencer. Vérifiez votre connexion et réessayez.',
    startBusy: 'Beaucoup de gens commencent en ce moment. Attendez une minute et réessayez.',
    startUnknown: 'Impossible de commencer. Le problème vient de nous. Attendez un moment et réessayez.',
    notAPicture: 'Ce fichier ne s’est pas ouvert comme photo. Choisissez une photo ou prenez-en une nouvelle.',
    tooSmall: 'Cette image est trop petite pour être lue. Prenez une nouvelle photo ou choisissez-en une plus grande.',
    send: 'La renvoyer',
    again: 'Réessayer',
    yourPhoto: 'Votre photo',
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
