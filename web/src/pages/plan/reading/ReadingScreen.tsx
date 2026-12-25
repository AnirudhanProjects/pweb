import { localize } from '../../../../../shared/format.ts';
import type { ReadError, ReadingStage } from '../../../../../shared/types.ts';
import { useHeadingFocus } from '../../../lib/focus.ts';
import { useArrivalFocus } from '../check/focus.ts';
import { defineStrings, useLang, useStrings } from '../../../lib/lang.tsx';
import { useStatus } from '../../../lib/live.ts';
import { Button } from '../../../ui/controls.tsx';
import { Icon } from '../../../ui/Icon.tsx';
import { PhotoButton } from '../../../ui/PhotoButton.tsx';
import { Qr } from '../../../ui/Qr.tsx';
import { useAttempt, type Choice } from '../../start/attempt.ts';
import { AttemptNotice } from '../../start/AttemptNotice.tsx';
import { TOUCH, useMedia } from '../../start/useMedia.ts';
import { usePlan } from '../context.ts';
import './reading.css';

const strings = defineStrings(
  {
    waiting: 'Take a photo of your papers',
    tips: 'Lay the page flat in bright light, with all four corners in the photo.',
    scan: 'Point your phone’s camera at this code. It opens the camera on your phone, and the photo comes straight to this screen.',
    code: 'Code that opens the camera on your phone',
    link: 'Or open this link on your phone:',
    camera: 'Take a photo with this phone',
    choose: 'Choose a photo I already have',
    upload: 'Choose a photo on this computer',
    samples: 'No papers with you?',
    samplesWhy: 'Try a sample paper. It is read the same way as a real photo.',
    tryAgain: 'Try a new photo',

    reading: 'Reading your paper',
    readingWhy: 'This takes about a minute. Keep this page open.',
    photo: 'Straightening the photo and making it clearer',
    words: 'Copying the words, line by line',
    matching: 'Finding where each line is on the paper',
    stageDone: 'Done',
    stageNow: 'Working on it',
    stageNext: 'Next',
    claude: 'Claude, an AI model, is copying the words. It only copies. You will check every line.',
    offline: 'A simple text reader on this server is copying the words. It is a stand-in that works without an account. You will check every line.',

    not_a_paper: 'This photo does not look like a printed page',
    not_a_paperWhy: 'Take a photo of the paper the hospital gave you, with the words facing up.',
    too_blurry: 'This photo is too blurry to read',
    too_blurryWhy: 'Hold the phone still, find bright light, and move close enough that the page fills the photo.',
    reader_unavailable: 'The reader is not working right now',
    reader_unavailableWhy: 'The problem is on our side, not your photo. Wait a minute, then send a photo again.',
    unknown: 'This photo could not be read',
    unknownWhy: 'Take a new photo, or try a sample paper.',
  },
  {
    waiting: 'Photographiez vos papiers',
    tips: 'Posez la feuille à plat sous un bon éclairage, les quatre coins dans la photo.',
    scan: 'Visez ce code avec la caméra de votre téléphone. La caméra s’ouvre sur le téléphone et la photo arrive directement ici.',
    code: 'Code qui ouvre la caméra sur votre téléphone',
    link: 'Ou ouvrez ce lien sur votre téléphone\u00a0:',
    camera: 'Prendre une photo avec ce téléphone',
    choose: 'Choisir une photo que j’ai déjà',
    upload: 'Choisir une photo sur cet ordinateur',
    samples: 'Vous n’avez pas vos papiers\u00a0?',
    samplesWhy: 'Essayez avec une feuille d’exemple. Elle se lit comme une vraie photo.',
    tryAgain: 'Essayez avec une nouvelle photo',

    reading: 'Lecture de votre feuille',
    readingWhy: 'Cela prend environ une minute. Ne fermez pas cette page.',
    photo: 'Redressement et éclaircissement de la photo',
    words: 'Copie des mots, ligne par ligne',
    matching: 'Repérage de chaque ligne sur la feuille',
    stageDone: 'Fait',
    stageNow: 'En cours',
    stageNext: 'Ensuite',
    claude: 'Claude, un modèle d’intelligence artificielle, copie les mots. Il ne fait que copier. Vous vérifierez chaque ligne.',
    offline: 'Un lecteur de texte simple sur ce serveur copie les mots. C’est un remplaçant qui fonctionne sans compte. Vous vérifierez chaque ligne.',

    not_a_paper: 'Cette photo ne ressemble pas à une feuille imprimée',
    not_a_paperWhy: 'Photographiez la feuille remise par l’hôpital, le texte vers le haut.',
    too_blurry: 'Cette photo est trop floue pour être lue',
    too_blurryWhy: 'Tenez le téléphone immobile, trouvez un bon éclairage et approchez-vous pour que la feuille remplisse la photo.',
    reader_unavailable: 'Le lecteur ne fonctionne pas en ce moment',
    reader_unavailableWhy: 'Le problème vient de nous, pas de votre photo. Attendez une minute et renvoyez une photo.',
    unknown: 'Impossible de lire cette photo',
    unknownWhy: 'Prenez une nouvelle photo, ou essayez avec une feuille d’exemple.',
  },
);

/** Before there is anything to check: getting a photo, reading it, or saying why it could not be read. */
export function ReadingScreen() {
  const { plan } = usePlan();
  if (plan.status === 'reading') return <Reading stage={plan.stage} />;
  return <GetPhoto failed={plan.status === 'failed'} error={plan.readError} />;
}

function GetPhoto({ failed, error }: { failed: boolean; error: ReadError | null }) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const { plan, api, act } = usePlan();
  const touch = useMedia(TOUCH);
  const samples = useStatus()?.samples ?? [];
  const attempt = useAttempt((choice: Choice) => {
    if (choice.kind === 'photo') return act(() => api.attachPhoto(choice.photo));
    if (choice.kind === 'sample') return act(() => api.useSample(choice.id));
    return Promise.resolve();
  });
  const why = error ?? 'unknown';
  const heading = useHeadingFocus(failed ? why : 'waiting');
  const busy = attempt.trying !== null;
  const sending = (kind: Choice['kind']) => attempt.trying?.kind === kind;
  const photo = (blob: Blob) => attempt.start({ kind: 'photo', photo: blob });
  const refuse = (code: 'not_a_picture' | 'too_small') => attempt.refuse(code);

  return (
    <section className="reading" aria-labelledby="reading-title">
      {failed ? (
        <>
          <h1 id="reading-title" ref={heading} tabIndex={-1}>
            {t[why]}
          </h1>
          <p>{t[`${why}Why`]}</p>
          <h2>{t.tryAgain}</h2>
        </>
      ) : (
        <h1 id="reading-title" ref={heading} tabIndex={-1}>
          {t.waiting}
        </h1>
      )}
      <p>{t.tips}</p>

      {!touch && plan.snapUrl && (
        <div className="reading-scan">
          <Qr text={plan.snapUrl} label={t.code} />
          <div>
            <p>{t.scan}</p>
            <p className="reading-link">
              {t.link} <a href={plan.snapUrl}>{plan.snapUrl}</a>
            </p>
          </div>
        </div>
      )}

      <AttemptNotice attempt={attempt} />

      <div className="reading-buttons">
        {touch && (
          <PhotoButton look="primary" camera wide busy={sending('photo')} onPhoto={photo} onProblem={refuse}>
            {t.camera}
          </PhotoButton>
        )}
        <PhotoButton look="secondary" icon="picture" wide={touch} busy={sending('photo')} onPhoto={photo} onProblem={refuse}>
          {touch ? t.choose : t.upload}
        </PhotoButton>
      </div>

      {samples.length > 0 && (
        <section className="reading-samples" aria-labelledby="samples-title">
          <h2 id="samples-title">{t.samples}</h2>
          <p>{t.samplesWhy}</p>
          <div className="reading-buttons">
            {samples.map((sample) => (
              <Button
                key={sample.id}
                icon="paper"
                busy={attempt.trying?.kind === 'sample' && attempt.trying.id === sample.id}
                disabled={busy}
                onClick={() => attempt.start({ kind: 'sample', id: sample.id })}
              >
                {localize(sample.title, lang).text}
              </Button>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}

const STAGES: Exclude<ReadingStage, 'done'>[] = ['photo', 'words', 'matching'];

/** Calm progress, and who is doing the reading. The photo itself is on the paper side of the desk. */
function Reading({ stage }: { stage: ReadingStage | null }) {
  const t = useStrings(strings);
  const { plan } = usePlan();
  // It only ever appears because a photo was just sent.
  const heading = useArrivalFocus('reading', true);
  const now = stage === 'done' ? STAGES.length : Math.max(0, STAGES.indexOf(stage ?? 'photo'));

  return (
    <section className="reading" aria-labelledby="reading-title" aria-busy="true">
      <h1 id="reading-title" ref={heading} tabIndex={-1}>
        {t.reading}
      </h1>
      <p>{t.readingWhy}</p>
      <ol className="reading-stages" aria-live="polite">
        {STAGES.map((name, i) => {
          const state = i < now ? 'done' : i === now ? 'now' : 'next';
          return (
            <li key={name} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
              {state === 'done' ? <Icon name="check" /> : state === 'now' ? <span className="reading-pulse" aria-hidden="true" /> : <span className="reading-dot" aria-hidden="true" />}
              <span>
                {t[name]}
                <span className="visually-hidden">: {state === 'done' ? t.stageDone : state === 'now' ? t.stageNow : t.stageNext}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="reading-note">{plan.reader === 'claude' ? t.claude : t.offline}</p>
    </section>
  );
}
