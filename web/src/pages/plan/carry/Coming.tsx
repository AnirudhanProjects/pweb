import { clockIn, formatCourse, formatDate, formatDose, formatTime, medicineFullName, medicineNickname } from '../../../../../shared/format.ts';
import type { Lang, PlanItem, Step } from '../../../../../shared/types.ts';
import { dayAfter, useMinute } from '../../../card/clock.ts';
import { Said } from '../../../card/Said.tsx';
import { defineStrings, useLang, useStrings } from '../../../lib/lang.tsx';
import { usePlan } from '../context.ts';

const strings = defineStrings(
  {
    title: 'What happens next',
    today: 'Today',
    tomorrow: 'Tomorrow',
    none: 'Nothing more today.',
    noneTomorrow: 'Nothing planned.',
    with: 'with food',
    without: 'without food',
    done: 'Done',
    sent: 'Reminder sent',
    passed: 'Its time passed and no reminder went out',
  },
  {
    title: 'La suite',
    today: 'Aujourd’hui',
    tomorrow: 'Demain',
    none: 'Rien d’autre aujourd’hui.',
    noneTomorrow: 'Rien au plan.',
    with: 'avec nourriture',
    without: 'sans nourriture',
    done: 'Fait',
    sent: 'Rappel envoyé',
    passed: 'L’heure est passée sans rappel',
  },
);

/** Today and tomorrow, by the clock. */
export function Coming() {
  const t = useStrings(strings);
  const { plan } = usePlan();
  const { lang } = useLang();
  const today = clockIn(useMinute().toISOString(), plan.timezone).date;
  const days = [
    { date: today, name: t.today, none: t.none },
    { date: dayAfter(today), name: t.tomorrow, none: t.noneTomorrow },
  ];

  return (
    <section className="carry-coming">
      <h2>{t.title}</h2>
      {days.map(({ date, name, none }) => {
        const steps = plan.steps.filter((step) => clockIn(step.dueAt, plan.timezone).date === date);
        return (
          <section key={date}>
            <h3>
              {name}, {formatDate(date, lang)}
            </h3>
            {steps.length === 0 ? (
              <p>{none}</p>
            ) : (
              <ol>
                {steps.map((step) => (
                  <li key={step.id} data-state={step.state}>
                    <time className="numerals" dateTime={step.dueAt}>
                      {formatTime(clockIn(step.dueAt, plan.timezone).time, lang)}
                    </time>
                    <div>
                      {step.itemIds.map((id) => {
                        const item = plan.items.find((one) => one.id === id);
                        return item && <Due key={id} item={item} lang={lang} />;
                      })}
                      <State step={step} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        );
      })}
    </section>
  );
}

function Due({ item, lang }: { item: PlanItem; lang: Lang }) {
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
    </p>
  );
}

function State({ step }: { step: Step }) {
  const t = useStrings(strings);
  if (step.state === 'upcoming') return null;
  return <p className="carry-state">{step.state === 'done' ? t.done : step.sentAt ? t.sent : t.passed}</p>;
}
