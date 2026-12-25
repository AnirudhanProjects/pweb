import { useEffect, useState } from 'react';
import { clockIn, formatDate, formatTime } from '../../../shared/format.ts';
import type { Lang } from '../../../shared/types.ts';

/** The present moment, refreshed when the minute changes. */
export function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), 60_000 - (now.getTime() % 60_000));
    return () => clearTimeout(timer);
  }, [now]);
  return now;
}

/** The calendar day after a "YYYY-MM-DD" date. */
export function dayAfter(date: string): string {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/** "today at 2:00 PM", "mañana a las 8:00 a. m.", "on Thursday, January 14 at 10:30 AM". Fits inside a sentence. */
export function sayWhen(iso: string, now: Date, timezone: string, lang: Lang): string {
  const { date, time } = clockIn(iso, timezone);
  const today = clockIn(now.toISOString(), timezone).date;
  const clock = formatTime(time, lang);
  if (lang === 'en') {
    const day = date === today ? 'today' : date === dayAfter(today) ? 'tomorrow' : `on ${formatDate(date, lang)}`;
    return `${day} at ${clock}`;
  }
  const day = date === today ? 'hoy' : date === dayAfter(today) ? 'mañana' : `el ${formatDate(date, lang)}`;
  return `${day} a ${clock.startsWith('1:') ? 'la' : 'las'} ${clock}`;
}
