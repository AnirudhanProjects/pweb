import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Lang } from '../../../shared/types.ts';

interface LangValue {
  lang: Lang;
  setLang(lang: Lang): void;
}

const LangContext = createContext<LangValue>({ lang: 'en', setLang: () => {} });
const KEY = 'carrycare:lang';

function firstLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'es') return saved;
  } catch {
    // Private browsing can refuse storage. The browser's language still works.
  }
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
}

/** The language of the screen. Remembered on this device. */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(firstLang);
  const setLang = useCallback((next: Lang) => {
    set(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Not remembered, still applied.
    }
  }, []);
  return <LangScope lang={lang} setLang={setLang}>{children}</LangScope>;
}

/** Overrides the language below it, for example with the plan's own language. */
export function LangScope({ lang, setLang, children }: LangValue & { children: ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <LangContext value={value}>{children}</LangContext>;
}

export function useLang(): LangValue {
  return use(LangContext);
}

type Text = string | ((...args: never[]) => string);

/**
 * Both languages side by side. TypeScript refuses a missing Spanish string.
 *
 *   const strings = defineStrings({ hello: 'Hello' }, { hello: 'Hola' });
 *   const t = useStrings(strings);  t.hello
 */
export function defineStrings<T extends Record<string, Text>>(
  en: T,
  es: { [K in keyof T]: T[K] extends (...args: infer A) => string ? (...args: A) => string : string },
): Record<Lang, T> {
  return { en, es: es as unknown as T };
}

export function useStrings<T>(strings: Record<Lang, T>): T {
  return strings[useLang().lang];
}
