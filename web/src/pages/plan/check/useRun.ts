import { useCallback, useRef, useState } from 'react';
import { ApiFailure } from '../../../lib/api.ts';

export interface Run {
  /** Which action is under way, so only its button shows it is working. */
  busy: string | null;
  /** What the server said, or `offline`, for the last action that failed. Cleared by the next one. */
  failure: ApiFailure | null;
  /** Runs one action at a time. A second tap while one is under way does nothing. Resolves false when it failed. */
  run(name: string, action: () => Promise<unknown>): Promise<boolean>;
  clear(): void;
}

export function useRun(): Run {
  const running = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiFailure | null>(null);

  const run = useCallback(async (name: string, action: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(name);
    setFailure(null);
    try {
      await action();
      return true;
    } catch (error) {
      setFailure(error instanceof ApiFailure ? error : new ApiFailure(0, 'unknown', 'Something went wrong.'));
      return false;
    } finally {
      running.current = false;
      setBusy(null);
    }
  }, []);

  const clear = useCallback(() => setFailure(null), []);
  return { busy, failure, run, clear };
}
