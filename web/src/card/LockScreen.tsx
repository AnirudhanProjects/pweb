import { useEffect } from 'react';
import { clockIn, formatDate, formatTime } from '../../../shared/format.ts';
import type { Lang } from '../../../shared/types.ts';
import { defineStrings } from '../lib/lang.tsx';
import { useMinute } from './clock.ts';
import { Phone } from './Phone.tsx';
import './lock.css';

const strings = defineStrings(
  { screen: 'A locked phone' },
  { screen: 'Un téléphone verrouillé' },
);

interface LockScreenProps {
  /** A new `at` is a new buzz. */
  push: { at: string; text: string } | null;
  lang: Lang;
  timezone: string;
}

/** A locked phone, where anyone can read what it says. That is why it only ever shows `push.text`. */
export function LockScreen({ push, lang, timezone }: LockScreenProps) {
  const now = clockIn(useMinute().toISOString(), timezone);
  const [clock, ...half] = formatTime(now.time, lang).split(' ');
  const at = push?.at;

  useEffect(() => {
    // Someone looking at this on an Android phone feels it too. Browsers only allow it after a tap.
    if (at && navigator.userActivation?.hasBeenActive) navigator.vibrate?.([130, 100, 130]);
  }, [at]);

  return (
    <section aria-label={strings[lang].screen} lang={lang}>
      <Phone key={at} buzzing={push !== null}>
        <div className="lock">
          <p>{formatDate(now.date, lang)}</p>
          <p className="lock-clock numerals">
            {clock} <span>{half.join(' ')}</span>
          </p>
          {push && (
            <div className="lock-note">
              <img src="/favicon.svg" alt="" width="34" height="34" />
              <p>
                <strong>CarryCare</strong> <time dateTime={push.at}>{formatTime(clockIn(push.at, timezone).time, lang)}</time>
              </p>
              <p>{push.text}</p>
            </div>
          )}
        </div>
      </Phone>
    </section>
  );
}
