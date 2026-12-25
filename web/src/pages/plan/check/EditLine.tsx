import { useId, useState, type ReactNode } from 'react';
import { formatTime, localize, unitName } from '../../../../../shared/format.ts';
import type { DoseUnit, Lang, PlanItem } from '../../../../../shared/types.ts';
import type { ItemEdits } from '../../../lib/api.ts';
import { defineStrings, useLang, useStrings } from '../../../lib/lang.tsx';
import { Button, Choice, Field, Notice } from '../../../ui/controls.tsx';
import { usePlan } from '../context.ts';
import { useArrivalFocus } from './focus.ts';
import { gapsOf } from './walk.ts';
import { problemText } from './problems.ts';
import { useRun } from './useRun.ts';

const strings = defineStrings(
  {
    title: 'What does your paper say?',
    how: 'Change only what is different on your paper. Leave a box empty when your paper does not say.',
    compare: 'Check each box against your paper, then save.',
    name: 'Name of the medicine',
    strength: 'Strength, for example 40 mg',
    amount: 'How many each time',
    amountHint: 'Write 0.5 for half.',
    unit: 'Of what',
    times: 'Times of day',
    noTimes: 'No times yet.',
    addTime: 'Add a time',
    removeTime: (time: string) => `Remove ${time}`,
    time: (n: number) => `Time ${n}`,
    asNeeded: 'Only when needed, no set times',
    days: 'For how many days',
    lastDay: 'Last day to take it',
    food: 'With or without food',
    with: 'With food',
    without: 'Without food',
    none: 'The paper does not say',
    stopName: 'Name of the medicine to stop',
    reason: 'Why, if your paper says',
    sign: 'The warning sign, in your paper’s words',
    action: 'What to do',
    call911: 'Call 911',
    callClinic: 'Call the clinic',
    who: 'Who you will see',
    date: 'Date',
    clock: 'Time',
    place: 'Place',
    phone: 'Phone',
    text: 'What your paper says',
    missing: 'Your paper does not make this clear. Fill it in if you can read it.',
    badNumber: 'Write a number, for example 1 or 0.5.',
    badDays: 'Write a whole number of days, or leave it empty.',
    needsTime: 'Add the time from your paper, or choose “Only when needed”.',
    save: 'Save this line',
    cancel: 'Go back without saving',
  },
  {
    title: '¿Qué dice su papel?',
    how: 'Cambie solo lo que es distinto en su papel. Deje vacía una casilla si su papel no lo dice.',
    compare: 'Revise cada casilla con su papel y luego guarde.',
    name: 'Nombre de la medicina',
    strength: 'Dosis, por ejemplo 40 mg',
    amount: 'Cuántas cada vez',
    amountHint: 'Escriba 0.5 para la mitad.',
    unit: 'De qué',
    times: 'Horas del día',
    noTimes: 'Todavía no hay horas.',
    addTime: 'Agregar una hora',
    removeTime: (time: string) => `Quitar ${time}`,
    time: (n: number) => `Hora ${n}`,
    asNeeded: 'Solo cuando la necesite, sin horas fijas',
    days: 'Por cuántos días',
    lastDay: 'Último día para tomarla',
    food: 'Con o sin comida',
    with: 'Con comida',
    without: 'Sin comida',
    none: 'El papel no lo dice',
    stopName: 'Nombre de la medicina que debe dejar',
    reason: 'Por qué, si su papel lo dice',
    sign: 'La señal de alarma, con las palabras de su papel',
    action: 'Qué hacer',
    call911: 'Llamar al 911',
    callClinic: 'Llamar a la clínica',
    who: 'A quién verá',
    date: 'Fecha',
    clock: 'Hora',
    place: 'Lugar',
    phone: 'Teléfono',
    text: 'Lo que dice su papel',
    missing: 'Su papel no lo deja claro. Escríbalo si lo puede leer.',
    badNumber: 'Escriba un número, por ejemplo 1 o 0.5.',
    badDays: 'Escriba un número entero de días, o déjelo vacío.',
    needsTime: 'Agregue la hora de su papel, o elija “Solo cuando la necesite”.',
    save: 'Guardar esta línea',
    cancel: 'Volver sin guardar',
  },
);

type Words = (typeof strings)['en'];
type Form = Record<string, string | boolean | string[]>;

const UNITS: DoseUnit[] = ['tablet', 'capsule', 'ml', 'puff', 'drop', 'unit', 'patch', 'dose'];

const text = (value: string | null | undefined) => value ?? '';

function formOf(item: PlanItem, lang: Lang): Form {
  switch (item.kind) {
    case 'medicine':
      return {
        name: item.name,
        strength: text(item.strength),
        amount: item.amount === null ? '' : String(item.amount),
        unit: item.unit,
        times: item.times,
        asNeeded: item.asNeeded,
        days: item.days === null ? '' : String(item.days),
        lastDay: text(item.lastDay),
        food: item.food ?? 'none',
      };
    case 'stop':
      return { name: item.name, reason: item.reason ? localize(item.reason, lang).text : '' };
    case 'warning':
      return { sign: localize(item.sign, lang).text, action: item.action };
    case 'followup':
      return { who: item.who, date: text(item.date), time: text(item.time), place: text(item.place), phone: text(item.phone) };
    case 'care':
      return { text: localize(item.text, lang).text, times: item.times };
  }
}

/** "1,5", "½" and "1/2" are how people write amounts. */
function readAmount(raw: string): number | null | undefined {
  const value = raw.trim().replace(',', '.');
  if (!value) return null;
  if (value === '½' || value === '1/2') return 0.5;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

type Read = { edits: ItemEdits } | { problem: { field: string; text: string } };

/** What the server gets: only the parts that changed, so words that were not touched keep both languages. */
function editsOf(item: PlanItem, before: Form, after: Form, t: Words): Read {
  if (Array.isArray(after.times)) after = { ...after, times: after.times.filter(Boolean) };
  const edits: ItemEdits = {};
  const changed = (key: string) => JSON.stringify(before[key]) !== JSON.stringify(after[key]);
  const orNull = (key: string) => String(after[key]).trim() || null;

  for (const key of Object.keys(after)) {
    if (!changed(key)) continue;
    const value = after[key];
    if (key === 'amount') {
      const amount = readAmount(String(value));
      if (amount === undefined) return { problem: { field: key, text: t.badNumber } };
      edits.amount = amount;
    } else if (key === 'days') {
      const raw = String(value).trim();
      const days = raw ? Number(raw) : null;
      if (days !== null && !(Number.isInteger(days) && days > 0)) return { problem: { field: key, text: t.badDays } };
      edits.days = days;
    } else if (key === 'food') {
      edits.food = value === 'none' ? null : value;
    } else if (key === 'times' || key === 'asNeeded' || key === 'unit' || key === 'action' || key === 'name' || key === 'who' || key === 'sign' || key === 'text') {
      edits[key] = typeof value === 'string' ? value.trim() : value;
    } else {
      edits[key] = orNull(key);
    }
  }
  if (item.kind === 'medicine' && after.asNeeded === false && (after.times as string[]).length === 0 && changed('times')) {
    return { problem: { field: 'times', text: t.needsTime } };
  }
  return { edits };
}

interface EditLineProps {
  item: PlanItem;
  onDone(): void;
  onCancel(): void;
}

/** The parts of one line a person can check on the paper. The server decides whether what they typed can be used. */
export function EditLine({ item, onDone, onCancel }: EditLineProps) {
  const t = useStrings(strings);
  const { lang } = useLang();
  const { api, act } = usePlan();
  const [before] = useState(() => formOf(item, lang));
  const [form, setForm] = useState(before);
  const [local, setLocal] = useState<{ field: string; text: string } | null>(null);
  const { busy, failure, run } = useRun();
  const heading = useArrivalFocus('edit', true);
  const gaps = item.kind === 'medicine' ? gapsOf(item) : { amount: false, times: false };

  const set = (key: string, value: Form[string]) => {
    setForm((now) => ({ ...now, [key]: value }));
    if (local?.field === key) setLocal(null);
  };
  const field = (key: string, label: string, more: { hint?: string; type?: string; inputMode?: 'decimal' | 'numeric' | 'tel'; missing?: boolean } = {}) => (
    <Field
      label={label}
      type={more.type ?? 'text'}
      inputMode={more.inputMode}
      value={String(form[key])}
      hint={more.missing ? t.missing : more.hint}
      problem={local?.field === key ? local.text : null}
      onChange={(event) => set(key, event.target.value)}
    />
  );

  const save = async () => {
    const read = editsOf(item, before, form, t);
    if ('problem' in read) {
      setLocal(read.problem);
      return;
    }
    if (await run('save', () => act(() => api.updateItem(item.id, { edits: read.edits })))) onDone();
  };

  return (
    <form
      className="edit"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h1 ref={heading} tabIndex={-1}>
        {t.title}
      </h1>
      <p>{item.flag === 'readers_disagree' ? t.compare : t.how}</p>

      {item.kind === 'medicine' && (
        <>
          {field('name', t.name)}
          {field('strength', t.strength)}
          <div className="edit-pair">
            {field('amount', t.amount, { inputMode: 'decimal', hint: t.amountHint, missing: gaps.amount })}
            <Select label={t.unit} value={String(form.unit)} onChange={(value) => set('unit', value)}>
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unitName(unit, 2, lang)}
                </option>
              ))}
            </Select>
          </div>
          <Check label={t.asNeeded} checked={form.asNeeded === true} onChange={(checked) => set('asNeeded', checked)} />
          {form.asNeeded !== true && (
            <Times t={t} times={form.times as string[]} lang={lang} missing={gaps.times} problem={local?.field === 'times' ? local.text : null} onChange={(times) => set('times', times)} />
          )}
          <Choice<string>
            label={t.food}
            value={String(form.food)}
            onChange={(value) => set('food', value)}
            options={[
              { value: 'with', text: t.with },
              { value: 'without', text: t.without },
              { value: 'none', text: t.none },
            ]}
          />
          <div className="edit-pair">
            {field('days', t.days, { inputMode: 'numeric' })}
            {field('lastDay', t.lastDay, { type: 'date' })}
          </div>
        </>
      )}

      {item.kind === 'stop' && (
        <>
          {field('name', t.stopName)}
          {field('reason', t.reason)}
        </>
      )}

      {item.kind === 'warning' && (
        <>
          {field('sign', t.sign)}
          <Choice<string>
            label={t.action}
            value={String(form.action)}
            onChange={(value) => set('action', value)}
            options={[
              { value: 'call_911', text: t.call911 },
              { value: 'call_clinic', text: t.callClinic },
            ]}
          />
        </>
      )}

      {item.kind === 'followup' && (
        <>
          {field('who', t.who)}
          <div className="edit-pair">
            {field('date', t.date, { type: 'date', missing: item.flag === 'missing_time' && !item.date })}
            {field('time', t.clock, { type: 'time', missing: item.flag === 'missing_time' && !item.time })}
          </div>
          {field('place', t.place)}
          {field('phone', t.phone, { type: 'tel', inputMode: 'tel' })}
        </>
      )}

      {item.kind === 'care' && (
        <>
          {field('text', t.text)}
          <Times t={t} times={form.times as string[]} lang={lang} missing={false} problem={null} onChange={(times) => set('times', times)} />
        </>
      )}

      {failure && <Notice tone="problem">{problemText(failure, lang)}</Notice>}

      <div className="check-buttons">
        <Button type="submit" look="primary" icon="check" busy={busy === 'save'}>
          {t.save}
        </Button>
        <Button look="quiet" icon="arrowLeft" onClick={onCancel} disabled={busy !== null}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange(value: string): void; children: ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="edit-select" value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange(checked: boolean): void }) {
  return (
    <label className="edit-check">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

interface TimesProps {
  t: Words;
  times: string[];
  lang: Lang;
  missing: boolean;
  problem: string | null;
  onChange(times: string[]): void;
}

function Times({ t, times, lang, missing, problem, onChange }: TimesProps) {
  const id = useId();
  const note = problem ?? (missing ? t.missing : null);
  return (
    <fieldset className="edit-times" aria-describedby={note ? `${id}-note` : undefined} data-problem={Boolean(problem) || undefined}>
      <legend>{t.times}</legend>
      {times.length === 0 && <p>{t.noTimes}</p>}
      <ul>
        {times.map((time, i) => (
          <li key={i}>
            <input
              type="time"
              aria-label={t.time(i + 1)}
              value={time}
              onChange={(event) => onChange(times.map((one, j) => (j === i ? event.target.value : one)))}
            />
            <Button look="quiet" icon="close" aria-label={t.removeTime(time ? formatTime(time, lang) : t.time(i + 1))} onClick={() => onChange(times.filter((_, j) => j !== i))} />
          </li>
        ))}
      </ul>
      <Button icon="plus" onClick={() => onChange([...times, ''])}>
        {t.addTime}
      </Button>
      {note && (
        <p id={`${id}-note`} className="edit-note" role={problem ? 'alert' : undefined}>
          {note}
        </p>
      )}
    </fieldset>
  );
}
