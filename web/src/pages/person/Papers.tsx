import { isKind } from '../../../../shared/format.ts';
import type { PersonView } from '../../../../shared/types.ts';
import { Said } from '../../card/Said.tsx';
import { defineStrings, useLang, useStrings } from '../../lib/lang.tsx';
import { ButtonLink } from '../../ui/controls.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { LineCard } from '../plan/check/LineCard.tsx';
import { asksOf, outcomeWords, questionWords } from './asks.ts';

const strings = defineStrings(
  {
    askTitle: 'Ask your nurse',
    askTitleCare: 'What to follow up on',
    askHow: 'Read these out loud, or show this screen.',
    askHowCare: 'These did not land, or could not be read. Go over them together, or call the clinic.',
    nothingCare: 'Nothing to follow up on right now.',
    talkTitle: 'How the talk went',
    talkHow: 'After hearing the plan, they were asked to say each of these back in their own words.',
    talkNone: 'No questions were asked.',
    medicines: 'Medicines',
    stop: 'Stop taking',
    call911: 'Call 911 if',
    callClinic: (name: string) => `Call the ${name} if`,
    callYourClinic: 'Call your clinic if',
    phone: (phone: string) => `Call ${phone}`,
    visit: 'Next visit',
    everyDay: 'Every day',
  },
  {
    askTitle: 'Demandez à votre infirmière',
    askTitleCare: 'Ce qu’il faut vérifier',
    askHow: 'Lisez ceci à voix haute ou montrez cet écran.',
    askHowCare: 'Ceci n’était pas clair, ou n’a pas pu être lu. Revoyez-le ensemble, ou appelez la clinique.',
    nothingCare: 'Rien à vérifier pour le moment.',
    talkTitle: 'Comment s’est passée la discussion',
    talkHow: 'Après avoir écouté le plan, on a demandé de redire chaque chose dans ses propres mots.',
    talkNone: 'Aucune question n’a été posée.',
    medicines: 'Médicaments',
    stop: 'Arrêtez de prendre',
    call911: 'Appelez le 911 si',
    callClinic: (name: string) => `Appelez ${name} si`,
    callYourClinic: 'Appelez votre clinique si',
    phone: (phone: string) => `Appeler le ${phone}`,
    visit: 'Prochain rendez-vous',
    everyDay: 'Tous les jours',
  },
);

type Part = Pick<PersonView, 'items' | 'understanding' | 'clinic'>;

/** Answers that did not land and lines nobody could read. The patient asks; the caregiver follows up. */
export function Asks({ view, caregiver }: { view: Part; caregiver: boolean }) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const asks = asksOf(view, lang);
  if (asks.length === 0 && !caregiver) return null;
  return (
    <section className="person-section person-ask" aria-labelledby="ask-title">
      <h2 id="ask-title">{caregiver ? t.askTitleCare : t.askTitle}</h2>
      {asks.length === 0 ? (
        <p>{t.nothingCare}</p>
      ) : (
        <>
          <p>{caregiver ? t.askHowCare : t.askHow}</p>
          <ul>
            {asks.map((ask) => (
              <li key={ask.key}>
                <p>
                  <Icon name="help" />
                  <strong>{ask.words}</strong>
                </p>
                {ask.item && <LineCard item={ask.item} clinic={view.clinic} compact evidence={ask.unclear} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** For the caregiver: each question, and whether it landed. */
export function Understanding({ view }: { view: Part }) {
  const t = useStrings(strings);
  const { lang } = useLang();
  return (
    <section className="person-section" aria-labelledby="talk-title">
      <h2 id="talk-title">{t.talkTitle}</h2>
      {view.understanding.length === 0 ? (
        <p>{t.talkNone}</p>
      ) : (
        <>
          <p>{t.talkHow}</p>
          <ul className="person-talk">
            {view.understanding.map((q) => {
              const item = view.items.find((one) => one.id === q.itemId);
              const landed = q.outcome === 'first_try' || q.outcome === 'after_review';
              return (
                <li key={q.questionId} data-outcome={q.outcome}>
                  <Icon name={landed ? 'check' : q.outcome === 'needs_help' ? 'help' : 'minus'} />
                  <p>
                    <strong>{questionWords(q.kind, item, lang)}</strong>
                    <span>{outcomeWords(q.outcome, lang)}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** Everything else the paper says, in plain words: medicines, what to stop, when to call, the next visit. */
export function Papers({ view }: { view: Part }) {
  const t = useStrings(strings);
  const confirmed = view.items.filter((item) => item.status === 'confirmed');
  const medicines = confirmed.filter(isKind('medicine'));
  const stops = confirmed.filter(isKind('stop'));
  const warnings = confirmed.filter(isKind('warning'));
  const visits = confirmed.filter(isKind('followup'));
  const care = confirmed.filter(isKind('care')).filter((item) => item.times.length === 0);
  const emergency = warnings.filter((item) => item.action === 'call_911');
  const clinic = warnings.filter((item) => item.action === 'call_clinic');
  const { name, phone } = view.clinic;

  return (
    <>
      {medicines.length > 0 && (
        <section className="person-section" aria-labelledby="medicines-title">
          <h2 id="medicines-title">{t.medicines}</h2>
          <ul className="person-cards">
            {medicines.map((item) => (
              <li key={item.id}>
                <LineCard item={item} clinic={view.clinic} compact />
              </li>
            ))}
          </ul>
        </section>
      )}

      {stops.length > 0 && (
        <section className="person-section person-red" aria-labelledby="stop-title">
          <h2 id="stop-title">
            <Icon name="stop" />
            {t.stop}
          </h2>
          <ul>
            {stops.map((item) => (
              <li key={item.id}>
                <strong>{item.aliases.length > 0 ? `${item.name} (${item.aliases.join(', ')})` : item.name}</strong>
                {item.reason && (
                  <span>
                    <Said text={item.reason} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {emergency.length > 0 && (
        <section className="person-section person-red" aria-labelledby="emergency-title">
          <h2 id="emergency-title">
            <Icon name="warning" />
            {t.call911}
          </h2>
          <ul>
            {emergency.map((item) => (
              <li key={item.id}>
                <Said text={item.sign} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {clinic.length > 0 && (
        <section className="person-section" aria-labelledby="clinic-title">
          <h2 id="clinic-title">
            <Icon name="phoneCall" />
            {name ? t.callClinic(name) : t.callYourClinic}
          </h2>
          <ul>
            {clinic.map((item) => (
              <li key={item.id}>
                <Said text={item.sign} />
              </li>
            ))}
          </ul>
          {phone && (
            <p>
              <ButtonLink icon="phoneCall" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
                {t.phone(phone)}
              </ButtonLink>
            </p>
          )}
        </section>
      )}

      {visits.length > 0 && (
        <section className="person-section" aria-labelledby="visit-title">
          <h2 id="visit-title">{t.visit}</h2>
          <ul className="person-cards">
            {visits.map((item) => (
              <li key={item.id}>
                <LineCard item={item} clinic={view.clinic} compact />
              </li>
            ))}
          </ul>
        </section>
      )}

      {care.length > 0 && (
        <section className="person-section" aria-labelledby="care-title">
          <h2 id="care-title">{t.everyDay}</h2>
          <ul>
            {care.map((item) => (
              <li key={item.id}>
                <Said text={item.text} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
