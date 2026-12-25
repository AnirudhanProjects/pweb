import { useRef, useState } from 'react';
import { ApiFailure } from '../../lib/api.ts';

/** What someone can do to get their paper read. The start page, the phone camera page and the reading screen all offer some of these. */
export type Choice = { kind: 'camera' } | { kind: 'photo'; photo: Blob } | { kind: 'sample'; id: string };

/** Why it did not work, in terms a person can do something about. */
export type Problem = 'offline' | 'busy' | 'not_a_picture' | 'too_small' | 'unknown';

function problemOf(error: unknown): Problem {
  if (!(error instanceof ApiFailure)) return 'unknown';
  if (error.code === 'offline') return 'offline';
  if (error.status === 429) return 'busy';
  if (error.code === 'not_a_picture') return 'not_a_picture';
  if (error.code === 'picture_too_small') return 'too_small';
  return 'unknown';
}

/** Most photos arrive sooner than this. After it, silence would look like a broken page. */
const SLOW_MS = 5000;

export interface Attempt {
  /** What is being done right now. Nothing else can be started meanwhile. */
  trying: Choice | null;
  slow: boolean;
  /** `choice` is kept so it can be tried again without taking the photo again. Null when a file was turned down before sending. */
  failed: { problem: Problem; choice: Choice | null } | null;
  start(choice: Choice): void;
  refuse(problem: Problem): void;
}

export function useAttempt(run: (choice: Choice) => Promise<unknown>): Attempt {
  const running = useRef(false);
  const [trying, setTrying] = useState<Choice | null>(null);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState<Attempt['failed']>(null);

  const attempt = async (choice: Choice) => {
    if (running.current) return;
    running.current = true;
    setTrying(choice);
    setFailed(null);
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    try {
      await run(choice);
    } catch (error) {
      setFailed({ problem: problemOf(error), choice });
    } finally {
      clearTimeout(timer);
      running.current = false;
      setSlow(false);
      setTrying(null);
    }
  };

  return {
    trying,
    slow,
    failed,
    start: (choice) => void attempt(choice),
    refuse: (problem) => setFailed({ problem, choice: null }),
  };
}
