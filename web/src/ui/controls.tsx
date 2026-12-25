import { useId, type ButtonHTMLAttributes, type AnchorHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import type { Lang } from '../../../shared/types.ts';
import { useLang } from '../lib/lang.tsx';
import { Icon, type IconName } from './Icon.tsx';
import './controls.css';

type Look = 'primary' | 'secondary' | 'quiet' | 'stop';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: Look;
  icon?: IconName;
  /** Puts the icon after the words. */
  iconAfter?: boolean;
  /** Working on it: stays readable, cannot be pressed twice. */
  busy?: boolean;
  wide?: boolean;
}

/** One `primary` per screen. */
export function Button({ look = 'secondary', icon, iconAfter, busy, wide, children, disabled, className = '', ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={`button ${className}`}
      data-look={look}
      data-wide={wide || undefined}
      data-busy={busy || undefined}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      {...rest}
    >
      {icon && !iconAfter && <Icon name={icon} />}
      <span>{children}</span>
      {icon && iconAfter && <Icon name={icon} />}
    </button>
  );
}

interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  look?: Look;
  icon?: IconName;
  wide?: boolean;
}

export function ButtonLink({ look = 'secondary', icon, wide, children, className = '', ...rest }: ButtonLinkProps) {
  return (
    <a className={`button ${className}`} data-look={look} data-wide={wide || undefined} {...rest}>
      {icon && <Icon name={icon} />}
      <span>{children}</span>
    </a>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  problem?: string | null;
}

export function Field({ label, hint, problem, className = '', ...rest }: FieldProps) {
  const id = useId();
  const note = problem ?? hint;
  return (
    <div className={`field ${className}`} data-problem={Boolean(problem) || undefined}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={note ? `${id}-note` : undefined} aria-invalid={Boolean(problem) || undefined} {...rest} />
      {note && (
        <p id={`${id}-note`} role={problem ? 'alert' : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  hideLabel?: boolean;
  value: T | null;
  options: { value: T; text: string; lang?: Lang }[];
  onChange(value: T): void;
}

/** Pick one of a few. Works as a radio group with arrow keys. */
export function Choice<T extends string>({ label, hideLabel, value, options, onChange }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className={hideLabel ? 'visually-hidden' : undefined}>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value} lang={option.lang}>
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span>{option.text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function LangSwitch() {
  const { lang, setLang } = useLang();
  return (
    <Choice<Lang>
      label={lang === 'en' ? 'Language' : 'Idioma'}
      hideLabel
      value={lang}
      onChange={setLang}
      options={[
        { value: 'en', text: 'English', lang: 'en' },
        { value: 'fr', text: 'Français', lang: 'fr' },
      ]}
    />
  );
}

/** Something the person needs to know now. `problem` is announced by screen readers. */
export function Notice({ tone = 'note', icon, children }: { tone?: 'note' | 'problem'; icon?: IconName; children: ReactNode }) {
  return (
    <div className="notice" data-tone={tone} role={tone === 'problem' ? 'alert' : 'status'}>
      <Icon name={icon ?? (tone === 'problem' ? 'warning' : 'help')} />
      <div>{children}</div>
    </div>
  );
}
