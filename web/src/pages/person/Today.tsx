import { clockIn, formatCourse, formatDate, formatDose, formatTime, medicineFullName, medicineNickname } from '../../../../shared/format.ts';
import type { Lang, PlanItem } from '../../../../shared/types.ts';
import { sayWhen } from '../../card/clock.ts';
import { Said } from '../../card/Said.tsx';
import { useHeadingFocus } from '../../lib/focus.ts';
import { defineStrings, useLang, useStrings } from '../../lib/lang.tsx';
import { Button, Notice } from '../../ui/controls.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { isLate, type Day, type Moment } from './day.ts';

const strings = defineStrings(
  {
    now: (time: string) => `${time}: it is time for this`,
    late: (time: string) => `This was planned for ${time}`,
    lateWhat: 'If you have not done it yet, call your clinic or pharmacist and ask what to do now.',
    next: (when: string) => `Next: ${when}`,
    doneAt: (time: string) => `Done at ${time}. Thank you.`,
    nothing: 'Nothing more is planned',
    nothingWhy: 'Your plan has no more set times.',
    did: 'I did this',
    undo: 'Undo: I have not done this',
    with: 'with food',
    without: 'without food',
    today: 'Today',
    tomorrow: 'Tomorrow',
    yesterday: 'Yesterday',
    none: 'Nothing planned.',
    stateDone: 'Done',
    stateOpen: 'Not marked yet',
    stateAhead: 'Coming',
    stateMissed: 'Its time passed. Not marked.',
    sent: 'Reminder sent',
    failed: 'That was not saved. Check your connection, then try again.',
  },
  {
    now: (time: string) => `${time}\u00a0: c’est l’heure`,
    late: (time: string) => `C’était prévu à ${time}`,
    lateWhat: 'Si ce n’est pas encore fait, appelez votre clinique ou votre pharmacie et demandez quoi faire.',
    next: (when: string) => `Ensuite\u00a0: ${when}`,
    doneAt: (time: string) => `Fait à ${time}. Merci.`,
    nothing: 'Il n’y a plus rien au plan',
    nothingWhy: 'Votre plan n’a plus d’heures fixes.',
    did: 'C’est fait',
    undo: 'Annuler\u00a0: ce n’est pas fait',
    with: 'avec nourriture',
    without: 'sans nourriture',
    today: 'Aujourd’hui',
    tomorrow: 'Demain',
    yesterday: 'Hier',
    none: 'Rien au plan.',
    stateDone: 'Fait',
    stateOpen: 'Pas encore coché',
    stateAhead: 'Plus tard',
    stateMissed: 'L’heure est passée. Pas coché.',
    sent: 'Rappel envoyé',
    failed: 'Pas enregistré. Vérifiez votre connexion et réessayez.',
  },
);

/** What is due in one step, in the words people use, with the printed name beside it. */
export function Due({ item, lang }: { item: PlanItem; lang: Lang }) {
  const t = useStrings(strings);
  if (item.kind === 'care') {
    return (
      <p>
        <strong>
          <Said text={item.text} />
        </strong>
      </p>
    );
  }
  if (item.kind !== 'medicine') return null;
  const nickname = medicineNickname(item, lang);
  const title = nickname.charAt(0).toUpperCase() + nickname.slice(1);
  const details = [item.purpose && medicineFullName(item), item.food && t[item.food], formatCourse(item, lang)].filter(Boolean).join(', ');
  return (
    <p>
      <strong>{[title, formatDose(item.amount, item.unit, lang)].filter(Boolean).join(', ')}</strong>
      {details && <span>{details}</span>}
      {item.notes.map((note) => (
        <span key={note.en}>
          <Said text={note} />
        </span>
      ))}
    </p>
  );
}

interface FrontProps {
  front: Moment | null;
  now: Date;
  timezone: string;
  /** Null for the caregiver, who only reads. */
  onMark: ((moment: Moment, done: boolean) => void) | null;
  busy: string | null;
  failed: boolean;
}

/** The one step that matters now, set large. */
export function Front({ front, now, timezone, onMark, busy, failed }: FrontProps) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const clock = front ? formatTime(front.time, lang) : '';
  const late = front ? isLate(front) : false;
  const title = !front
    ? t.nothing
    : front.phase === 'done'
      ? t.doneAt(front.step.doneAt ? formatTime(timeIn(front.step.doneAt, timezone), lang) : clock)
      : front.phase === 'open'
        ? late
          ? t.late(clock)
          : t.now(clock)
        : t.next(sayWhen(front.step.dueAt, now, timezone, lang));
  const heading = useHeadingFocus(`${front?.step.id ?? ''}:${front?.phase ?? ''}`);

  return (
    <section className="person-front" aria-labelledby="front-title" data-phase={front?.phase}>
      <h1 id="front-title" ref={heading} tabIndex={-1}>
        {front?.phase === 'done' && <Icon name="check" size={36} />}
        <span>{title}</span>
      </h1>
      {!front && <p>{t.nothingWhy}</p>}
      {front && (
        <div className="person-due">
          {front.items.map((item) => (
            <Due key={item.id} item={item} lang={lang} />
          ))}
        </div>
      )}
      {front && late && front.phase === 'open' && <Notice icon="phoneCall">{t.lateWhat}</Notice>}
      {failed && <Notice tone="problem">{t.failed}</Notice>}
      {front && onMark && front.phase === 'open' && (
        <Button look="primary" icon="check" wide busy={busy === front.step.id} onClick={() => onMark(front, true)}>
          {t.did}
        </Button>
      )}
      {front && onMark && front.phase === 'done' && (
        <Button look="quiet" icon="repeat" busy={busy === front.step.id} onClick={() => onMark(front, false)}>
          {t.undo}
        </Button>
      )}
    </section>
  );
}

const timeIn = (iso: string, timezone: string) => clockIn(iso, timezone).time;

interface DaysProps {
  day: Day;
  frontId: string | null;
  timezone: string;
  onMark: ((moment: Moment, done: boolean) => void) | null;
  busy: string | null;
}

/** Today and tomorrow, by the clock. Anything still unmarked from last night shows under yesterday. */
export function Days({ day, frontId, timezone, onMark, busy }: DaysProps) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const unmarkedYesterday = day.moments.some((m) => m.date === day.yesterday && m.phase === 'open');
  const days = [
    ...(unmarkedYesterday ? [{ date: day.yesterday, name: t.yesterday }] : []),
    { date: day.today, name: t.today },
    { date: day.tomorrow, name: t.tomorrow },
  ];

  return (
    <>
      {days.map(({ date, name }) => {
        const moments = day.moments.filter((m) => m.date === date && (date !== day.yesterday || m.phase === 'open'));
        return (
          <section key={date} className="person-day" aria-labelledby={`day-${date}`}>
            <h2 id={`day-${date}`}>
              {name}, {formatDate(date, lang)}
            </h2>
            {moments.length === 0 ? (
              <p>{t.none}</p>
            ) : (
              <ol>
                {moments.map((moment) => (
                  <li key={moment.step.id} data-phase={moment.phase} data-front={moment.step.id === frontId || undefined}>
                    <time className="numerals" dateTime={moment.step.dueAt}>
                      {formatTime(moment.time, lang)}
                    </time>
                    <div>
                      {moment.items.map((item) => (
                        <Due key={item.id} item={item} lang={lang} />
                      ))}
                      <p className="person-state">
                        {moment.phase === 'done' && <Icon name="check" size={20} />}
                        {stateWords(moment, t, timezone, lang)}
                        {moment.step.sentAt && moment.phase !== 'done' && ` · ${t.sent}`}
                      </p>
                      {onMark && moment.step.id !== frontId && moment.phase !== 'ahead' && (
                        <Button
                          look={moment.phase === 'done' ? 'quiet' : 'secondary'}
                          icon={moment.phase === 'done' ? 'repeat' : 'check'}
                          busy={busy === moment.step.id}
                          onClick={() => onMark(moment, moment.phase !== 'done')}
                        >
                          {moment.phase === 'done' ? t.undo : t.did}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        );
      })}
    </>
  );
}

function stateWords(moment: Moment, t: (typeof strings)['en'], timezone: string, lang: Lang): string {
  if (moment.phase === 'done') return moment.step.doneAt ? `${t.stateDone}, ${formatTime(timeIn(moment.step.doneAt, timezone), lang)}` : t.stateDone;
  if (moment.phase === 'ahead') return t.stateAhead;
  return isLate(moment) ? t.stateMissed : t.stateOpen;
}
