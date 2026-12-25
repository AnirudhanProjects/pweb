import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppStatus } from '../../../shared/types.ts';
import { api, ApiFailure } from './api.ts';

interface Versioned {
  version: number;
}

export interface Live<T> {
  data: T | null;
  /** `missing`: wrong link or deleted. `offline`: the server cannot be reached right now, still trying. */
  problem: 'missing' | 'offline' | null;
  /** Put a newer copy in place, for example the answer to something the person just did. */
  accept(next: T): void;
  /** Runs an action that returns a new copy. Failures are thrown to the caller. */
  act(action: () => Promise<T>): Promise<T>;
}

/**
 * Keeps a copy fresh by asking "anything newer than version N?" on a timer.
 * Plain asking survives a sleeping server, a hall's wifi and a closed laptop lid, which a held-open connection does not.
 */
export function useLive<T extends Versioned>(
  load: ((after: number | undefined, signal: AbortSignal) => Promise<T | null>) | null,
  everyMs: (data: T | null) => number,
): Live<T> {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState<Live<T>['problem']>(null);
  const latest = useRef<T | null>(null);
  const pace = useRef(everyMs);
  useEffect(() => {
    pace.current = everyMs;
  }, [everyMs]);

  const accept = useCallback((next: T) => {
    if (latest.current && next.version < latest.current.version) return;
    latest.current = next;
    setData(next);
    setProblem(null);
  }, []);

  useEffect(() => {
    if (!load) return;
    latest.current = null;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      try {
        const next = await load(latest.current?.version, abort.signal);
        if (abort.signal.aborted) return;
        if (next) accept(next);
        else setProblem(null);
      } catch (error) {
        if (abort.signal.aborted) return;
        if (error instanceof ApiFailure && error.status === 404) {
          setProblem('missing');
          return;
        }
        setProblem('offline');
      }
      schedule();
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void tick(), document.hidden ? 15_000 : pace.current(latest.current));
    };
    const wake = () => {
      if (document.hidden) return;
      clearTimeout(timer);
      void tick();
    };

    void tick();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      abort.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [load, accept]);

  const act = useCallback(
    async (action: () => Promise<T>) => {
      const next = await action();
      accept(next);
      return next;
    },
    [accept],
  );

  return { data, problem, accept, act };
}

let statusRequest: Promise<AppStatus> | null = null;

/** Which services are live. Asked once per visit. */
export function useStatus(): AppStatus | null {
  const [status, setStatus] = useState<AppStatus | null>(null);
  useEffect(() => {
    let gone = false;
    statusRequest ??= api.status();
    statusRequest.then(
      (s) => !gone && setStatus(s),
      () => {
        statusRequest = null;
      },
    );
    return () => {
      gone = true;
    };
  }, []);
  return status;
}
