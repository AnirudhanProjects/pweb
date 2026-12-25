import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { defineStrings, useStrings } from '../lib/lang.tsx';
import { LangSwitch } from './controls.tsx';
import { Icon } from './Icon.tsx';
import './shell.css';

const strings = defineStrings(
  {
    skip: 'Skip to the main part',
    home: 'CarryCare, start page',
    check: 'Check',
    talk: 'Talk it through',
    carry: 'Carry it',
    progress: 'Your progress',
    now: (n: number) => `Step ${n} of 3:`,
    done: 'Done',
    how: 'How it works',
    sample: 'Demonstration only. Not medical advice.',
  },
  {
    skip: 'Aller au contenu principal',
    home: 'CarryCare, page d’accueil',
    check: 'Vérifier',
    talk: 'Revoir',
    carry: 'Emporter',
    progress: 'Votre progression',
    now: (n: number) => `Étape ${n} sur 3\u00a0:`,
    done: 'Fait',
    how: 'Comment ça marche',
    sample: 'Démonstration seulement. Pas un avis médical.',
  },
);

export type FlowStep = 'check' | 'talk' | 'carry';
const FLOW: FlowStep[] = ['check', 'talk', 'carry'];

interface ShellProps {
  /** Where the person is, when they are inside a plan. */
  step?: FlowStep;
  /** Fills the window with the paper on the left. */
  desk?: boolean;
  /** Extra footer actions, for example deleting the plan. */
  footer?: ReactNode;
  /** Hides the language switch where the page brings its own. */
  children: ReactNode;
}

export function Shell({ step, desk = false, footer, children }: ShellProps) {
  const t = useStrings(strings);
  const index = step ? FLOW.indexOf(step) : -1;

  return (
    <>
      <a className="skip" href="#main">
        {t.skip}
      </a>
      <header className="top" data-desk={desk || undefined}>
        <Link href="/" className="brand" aria-label={t.home}>
          <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
            <path d="M6 3h14l6 6v20H6z" className="brand-paper" />
            <path d="M20 3v6h6" className="brand-fold" />
            <path d="m10.500 18.500 4 4 7.500-9" className="brand-tick" />
          </svg>
          <span>CarryCare</span>
        </Link>

        {step && (
          <nav className="flow" aria-label={t.progress}>
            <ol>
              {FLOW.map((name, i) => (
                <li key={name} data-state={i < index ? 'done' : i === index ? 'now' : 'next'} aria-current={i === index ? 'step' : undefined}>
                  {i < index ? <Icon name="check" size={20} aria-label={t.done} /> : <span className="flow-count">{i + 1}</span>}
                  <span>{t[name]}</span>
                </li>
              ))}
            </ol>
            <p>
              {t.now(index + 1)} <strong>{t[step]}</strong>
            </p>
          </nav>
        )}

        <LangSwitch />
      </header>

      {children}

      <footer className="bottom" data-desk={desk || undefined}>
        <p>{t.sample}</p>
        <Link href="/how">{t.how}</Link>
        {footer}
      </footer>
    </>
  );
}
