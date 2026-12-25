/** What a person may correct on a line, and what a correction does to its warning flag. Pure. */
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { CareItem, DoseUnit, FlagReason, Lang, Localized, PlanItem } from '../shared/types.ts';
import { HttpProblem } from './limits.ts';

const UNITS = ['tablet', 'capsule', 'ml', 'puff', 'drop', 'unit', 'patch', 'dose'] as const satisfies readonly DoseUnit[];

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const clocks = z
  .array(clock)
  .max(12)
  .transform((times) => [...new Set(times)].sort());
/** February 30 looks like a date but comes back as another one. */
const day = z.iso.date().refine((date) => new Date(date).toISOString().startsWith(date));
const required = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((text) => text || null);
/** The words in the plan's language, or both languages. */
const words = z.union([required(600), z.strictObject({ en: required(600), es: required(600).nullable() })]);

/** One form per kind of line. Anything not listed, such as `sourceText`, is refused. */
const FORMS = {
  medicine: z
    .strictObject({
      name: required(120),
      strength: optional(60),
      amount: z.number().positive().max(1000).nullable(),
      unit: z.enum(UNITS),
      times: clocks,
      days: z.int().min(1).max(365).nullable(),
      lastDay: day.nullable(),
      food: z.enum(['with', 'without']).nullable(),
      asNeeded: z.boolean(),
    })
    .partial(),
  stop: z.strictObject({ name: required(120), reason: words.nullable() }).partial(),
  warning: z.strictObject({ sign: words, action: z.enum(['call_911', 'call_clinic']) }).partial(),
  followup: z
    .strictObject({ who: required(120), date: day.nullable(), time: clock.nullable(), place: optional(160), phone: optional(40) })
    .partial(),
  care: z.strictObject({ text: words, times: clocks }).partial(),
};

const NAMES: Record<string, string> = { lastDay: 'last day', asNeeded: '"only when needed"', who: 'name', sign: 'words', text: 'words', reason: 'reason' };

function readForm<T>(form: z.ZodType<T>, raw: unknown): T {
  const result = form.safeParse(raw);
  if (result.success) return result.data;
  const field = String(result.error.issues[0]?.path[0] ?? '');
  throw new HttpProblem(400, 'bad_edit', field ? `Please check the ${NAMES[field] ?? field}.` : 'Only what is printed on the paper can be corrected.');
}

/** Capitals, spaces and punctuation do not change what a sentence says. */
const gist = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * A sentence after a person corrected it. The other language is dropped when the meaning may have
 * changed, because a translation of the old words would now say something the paper does not.
 * `en` cannot be empty, so after a Spanish correction it holds the Spanish words: still what the
 * person checked, unlike the old English.
 */
export function reword(before: Localized | null, edit: z.output<typeof words>, lang: Lang): Localized {
  const next = typeof edit === 'string' ? { en: before?.en ?? edit, es: before?.es ?? null, [lang]: edit } : edit;
  const changed = (language: Lang) => gist(next[language] ?? '') !== gist(before?.[language] ?? '');
  if (changed('en') && !changed('es')) return { en: next.en, es: null };
  if (changed('es') && next.es !== null && !changed('en')) return { en: next.es, es: next.es };
  return { en: next.en, es: next.es };
}

const texts = (item: PlanItem): Localized[] => {
  if (item.kind === 'warning') return [item.sign];
  if (item.kind === 'care') return [item.text];
  if (item.kind === 'stop') return item.reason ? [item.reason] : [];
  return item.kind === 'medicine' ? [...(item.purpose ? [item.purpose] : []), ...item.notes] : [];
};

const untranslated = (item: PlanItem): FlagReason | null => (texts(item).some((text) => text.es === null) ? 'not_translated' : null);

/** What the paper still has to tell us before this line can be used. */
function gap(item: PlanItem): FlagReason | null {
  if (item.kind === 'medicine') {
    if (!item.asNeeded && item.times.length === 0) return 'missing_time';
    return item.amount === null ? 'missing_amount' : null;
  }
  const noTime = (item.kind === 'followup' && (item.date === null || item.time === null)) || (item.kind === 'care' && item.times.length === 0);
  // A visit without a time or a daily habit without one is fine, unless the reader stumbled on it.
  return item.flag === 'missing_time' && noTime ? 'missing_time' : null;
}

function flagAfterSaving(before: PlanItem, after: PlanItem, changed: boolean): FlagReason | null {
  const missing = gap(after);
  if (missing) return before.flag === 'unreadable' ? 'unreadable' : missing;
  // Nobody has supplied anything yet, so the line is as unreadable as it was.
  if (before.flag === 'unreadable' && !changed) return 'unreadable';
  return untranslated(after);
}

function correct(item: PlanItem, raw: unknown, lang: Lang): PlanItem {
  switch (item.kind) {
    case 'medicine': {
      const form = readForm(FORMS.medicine, raw);
      // Someone who writes a time wants it at that time, unless they also said "only when needed".
      const asNeeded = form.asNeeded ?? (form.times?.length ? false : item.asNeeded);
      return { ...item, ...form, asNeeded, times: asNeeded ? [] : (form.times ?? item.times) };
    }
    case 'stop': {
      const { reason, ...form } = readForm(FORMS.stop, raw);
      return { ...item, ...form, ...(reason !== undefined && { reason: reason === null ? null : reword(item.reason, reason, lang) }) };
    }
    case 'warning': {
      const { sign, ...form } = readForm(FORMS.warning, raw);
      return { ...item, ...form, ...(sign && { sign: reword(item.sign, sign, lang) }) };
    }
    case 'followup':
      return { ...item, ...readForm(FORMS.followup, raw) };
    case 'care': {
      const { text, ...form } = readForm(FORMS.care, raw);
      return { ...item, ...form, ...(text && { text: reword(item.text, text, lang) }) };
    }
  }
}

/** A line after a person saved the edit form. Whatever was confirmed before has to be confirmed again if it changed. */
export function saveEdits(item: PlanItem, raw: unknown, lang: Lang): PlanItem {
  const next = correct(item, raw, lang);
  const changed = !isDeepStrictEqual(next, item);
  return {
    ...next,
    flag: flagAfterSaving(item, next, changed),
    edited: item.edited || changed,
    status: changed ? 'unconfirmed' : item.status,
  };
}

/** Why a line cannot be confirmed as it is, if it cannot. */
export const blocked = (item: PlanItem): boolean => item.flag !== null && item.flag !== 'not_translated';

/** A line the person adds: one the reader did not use, or their own words. They have just looked at it, so it is confirmed. */
export function addedByHand(id: string, lang: Lang, from: { text: string; sourceText: string; box: CareItem['box'] }): CareItem {
  // The paper is in English, but someone typing writes in their own language.
  const text: Localized = lang === 'es' && !from.sourceText ? { en: from.text, es: from.text } : { en: from.text, es: null };
  return {
    id,
    kind: 'care',
    text,
    times: [],
    sourceText: from.sourceText,
    box: from.box,
    status: 'confirmed',
    flag: text.es === null ? 'not_translated' : null,
    edited: !from.sourceText,
  };
}
