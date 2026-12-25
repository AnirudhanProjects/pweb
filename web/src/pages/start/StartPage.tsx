import { useLocation } from 'wouter';
import { api } from '../../lib/api.ts';
import { defineStrings, useLang, useStrings } from '../../lib/lang.tsx';
import { session } from '../../lib/session.ts';
import { Button, ButtonLink } from '../../ui/controls.tsx';
import { PhotoButton } from '../../ui/PhotoButton.tsx';
import { Shell } from '../../ui/Shell.tsx';
import { useAttempt, type Choice } from './attempt.ts';
import { AttemptNotice } from './AttemptNotice.tsx';
import { SamplePaper } from './SamplePaper.tsx';
import { SamplePicker } from './SamplePicker.tsx';
import { TOUCH, useMedia } from './useMedia.ts';
import './start.css';

const strings = defineStrings(
  {
    take: 'Take a photo of your hospital papers.',
    together: "We'll go through them together.",
    what: 'Check each line, hear it in English or French, say it back, and keep the next step on your phone.',
    camera: 'Take a photo of my papers',
    phone: "Use my phone's camera",
    choose: 'Choose a photo I already have',
    samples: 'No papers with you? Try a sample',
    continue: 'Go back to my last plan',
  },
  {
    take: 'Photographiez vos papiers d’hôpital.',
    together: 'Nous les revoyons ensemble.',
    what: 'Vérifiez chaque ligne, écoutez-la en français ou en anglais, redites-la dans vos mots et gardez la prochaine étape sur votre téléphone.',
    camera: 'Photographier mes papiers',
    phone: 'Utiliser la caméra de mon téléphone',
    choose: 'Choisir une photo que j’ai déjà',
    samples: 'Pas de papiers\u00a0? Essayez un exemple',
    continue: 'Revenir à mon dernier plan',
  },
);

export default function StartPage() {
  const t = useStrings(strings);
  const { lang } = useLang();
  const [, go] = useLocation();
  const touch = useMedia(TOUCH);
  const last = session.last();
  const lastOpen = last && session.token(last) ? last : null;

  /** A plan exists from the first tap, so the photo, the sample or the phone all attach to it. */
  const attempt = useAttempt(async (choice: Choice) => {
    const { plan, ownerToken } = await api.createPlan(lang);
    session.save(plan.id, ownerToken);
    const planApi = api.plan(plan.id, ownerToken);
    if (choice.kind === 'photo') await planApi.attachPhoto(choice.photo);
    if (choice.kind === 'sample') await planApi.useSample(choice.id);
    go(`/plan/${plan.id}`);
  });
  const busy = (kind: Choice['kind']) => attempt.trying?.kind === kind;

  return (
    <Shell>
      <main className="start" id="main" tabIndex={-1}>
      <SamplePaper />
      <div className="start-words">
        <h1>
          <span>{t.take}</span> <span>{t.together}</span>
        </h1>
        <p>{t.what}</p>
        {attempt.failed && attempt.failed.choice?.kind !== 'sample' && <AttemptNotice attempt={attempt} />}
        <div className="start-actions">
          {touch ? (
            <PhotoButton look="primary" camera wide busy={busy('photo')} onPhoto={(photo) => attempt.start({ kind: 'photo', photo })} onProblem={() => attempt.refuse('not_a_picture')}>
              {t.camera}
            </PhotoButton>
          ) : (
            <Button look="primary" icon="phone" wide busy={busy('camera')} onClick={() => attempt.start({ kind: 'camera' })}>
              {t.phone}
            </Button>
          )}
          <PhotoButton look="secondary" icon="picture" busy={busy('photo') && !touch} onPhoto={(photo) => attempt.start({ kind: 'photo', photo })} onProblem={() => attempt.refuse('not_a_picture')}>
            {t.choose}
          </PhotoButton>
          {lastOpen && (
            <ButtonLink look="quiet" href={`/plan/${lastOpen}`}>
              {t.continue}
            </ButtonLink>
          )}
        </div>
        <SamplePicker title={t.samples} attempt={attempt} />
      </div>
      </main>
    </Shell>
  );
}
