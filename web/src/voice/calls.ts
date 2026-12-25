/** The two voice calls to our own server. Neither ever throws: a voice that fails must hand over, not stop. */
import type { Line } from '../../../shared/types.ts';
import { within } from './wait.ts';

export interface PlanAccess {
  planId: string;
  ownerToken: string;
}

const ask = (plan: PlanAccess, path: string, signal: AbortSignal, body?: FormData) =>
  fetch(`/api/plans/${encodeURIComponent(plan.planId)}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${plan.ownerToken}` },
    body,
    signal,
  });

/** The line, spoken. Null when the browser should say it instead. */
export function fetchLine(plan: PlanAccess, line: Line, signal: AbortSignal): Promise<Blob | null> {
  return within(8_000, signal, async (limit) => {
    const response = await ask(plan, `/lines/${encodeURIComponent(line.id)}/audio`, limit);
    if (response.status !== 200) return null;
    const sound = await response.blob();
    return sound.size > 0 ? sound : null;
  });
}

const endings: Record<string, string> = { 'audio/mp4': 'mp4', 'audio/ogg': 'ogg' };

/** The words, "" when there were none, `browser` when the server cannot turn sound into words, null when it did not answer. */
export async function fetchWords(plan: PlanAccess, sound: Blob, signal: AbortSignal): Promise<{ heard: string } | 'browser' | null> {
  const form = new FormData();
  form.append('audio', sound, `answer.${endings[sound.type.split(';')[0]!] ?? 'webm'}`);
  return within(20_000, signal, async (limit) => {
    const response = await ask(plan, '/listen', limit, form);
    if (response.status === 204) return 'browser';
    if (!response.ok) return null;
    const { heard } = (await response.json()) as { heard?: unknown };
    return { heard: typeof heard === 'string' ? heard.trim() : '' };
  });
}
