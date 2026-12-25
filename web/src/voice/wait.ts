/** Waiting that stops the moment it is no longer wanted. */

/** Resolves after `ms`, or straight away once the signal is aborted. Never rejects: callers look at the signal. */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const over = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', over);
      resolve();
    };
    const timer = setTimeout(over, ms);
    if (signal.aborted) over();
    else signal.addEventListener('abort', over);
  });
}

/**
 * Runs `work` with a time limit. Null when it failed, took too long or was cancelled.
 * AbortSignal.any would be shorter, but phones from before 2024 do not have it.
 */
export async function within<T>(ms: number, signal: AbortSignal, work: (signal: AbortSignal) => Promise<T>): Promise<T | null> {
  const limit = new AbortController();
  const cancel = () => limit.abort();
  const timer = setTimeout(cancel, ms);
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel);
  try {
    return await work(limit.signal);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}
