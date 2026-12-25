/** Typed calls to our own server. Every failure becomes an ApiFailure the screens can explain. */
import type { ApiError, AppStatus, BottleResult, CreatedPlan, Lang, PersonView, PlanItem, PlanView } from '../../../shared/types.ts';

export class ApiFailure extends Error {
  readonly status: number;
  /** Short code from the server, or "offline" when it could not be reached. */
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiFailure';
    this.status = status;
    this.code = code;
  }
}

interface Call {
  method?: string;
  token?: string;
  body?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

async function call<T>(path: string, { method = 'GET', token, body, form, signal }: Call = {}): Promise<T | null> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(path, { method, headers, signal, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiFailure(0, 'offline', 'Could not reach the server.');
  }
  if (response.status === 204) return null;
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as ApiError | null;
    throw new ApiFailure(response.status, problem?.error ?? 'unknown', problem?.message ?? 'Something went wrong.');
  }
  return (await response.json()) as T;
}

async function must<T>(request: Promise<T | null>): Promise<T> {
  const result = await request;
  if (result === null) throw new ApiFailure(204, 'empty', 'The server sent nothing back.');
  return result;
}

function photoForm(photo: Blob): FormData {
  const form = new FormData();
  form.append('photo', photo, 'photo.jpg');
  return form;
}

export type ItemEdits = Partial<Record<string, unknown>>;

export const api = {
  status: () => must(call<AppStatus>('/api/status')),

  createPlan: (lang: Lang) =>
    must(call<CreatedPlan>('/api/plans', { method: 'POST', body: { lang, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } })),

  /** Actions on one plan by the device that made it. */
  plan(id: string, token: string) {
    const at = `/api/plans/${id}`;
    const post = (path: string, body: unknown = {}) => must(call<PlanView>(`${at}${path}`, { method: 'POST', token, body }));
    return {
      get: (after?: number, signal?: AbortSignal) => call<PlanView>(after === undefined ? at : `${at}?after=${after}`, { token, signal }),
      setLang: (lang: Lang) => must(call<PlanView>(at, { method: 'PATCH', token, body: { lang } })),
      delete: () => call<never>(at, { method: 'DELETE', token }),
      attachPhoto: (photo: Blob) => must(call<PlanView>(`${at}/photo`, { method: 'POST', token, form: photoForm(photo) })),
      useSample: (sample: string) => post('/sample', { sample }),
      photoBlob: async (signal?: AbortSignal): Promise<Blob> => {
        const response = await fetch(`${at}/photo`, { headers: { Authorization: `Bearer ${token}` }, signal });
        if (!response.ok) throw new ApiFailure(response.status, 'photo', 'The photo could not be loaded.');
        return response.blob();
      },
      updateItem: (itemId: string, change: { edits?: ItemEdits; status?: PlanItem['status'] }) =>
        must(call<PlanView>(`${at}/items/${itemId}`, { method: 'PATCH', token, body: change })),
      confirmItems: (ids: string[]) => post('/items/confirm', { ids }),
      addItem: (from: { leftoverId: string } | { text: string }) => post('/items', from),
      checkDone: () => post('/check-done'),
      answer: (questionId: string, heard: string, via: 'voice' | 'text' | 'button') => post('/answers', { questionId, heard, via }),
      finishEarly: () => post('/finish-early'),
      makeCard: () => post('/card'),
      remind: () => post('/remind'),
      checkBottle: (photo: Blob) => must(call<BottleResult>(`${at}/bottle`, { method: 'POST', token, form: photoForm(photo) })),
    };
  },

  /** The phone that takes the photo for a plan open on another screen. */
  snap(token: string) {
    return {
      get: () => must(call<{ lang: Lang; status: PlanView['status'] }>(`/api/snap/${token}`)),
      send: (photo: Blob) => call<unknown>(`/api/snap/${token}`, { method: 'POST', form: photoForm(photo) }),
    };
  },

  /** The patient's phone (`card`) and the caregiver (`care`). */
  person(role: 'card' | 'care', token: string) {
    const at = `/api/${role}/${token}`;
    return {
      get: (after?: number, signal?: AbortSignal) => call<PersonView>(after === undefined ? at : `${at}?after=${after}`, { signal }),
      markStep: (stepId: string, done: boolean) => must(call<PersonView>(`${at}/steps/${stepId}`, { method: 'POST', body: { done } })),
      checkBottle: (photo: Blob) => must(call<BottleResult>(`${at}/bottle`, { method: 'POST', form: photoForm(photo) })),
    };
  },
};

export type PlanApi = ReturnType<typeof api.plan>;
export type PersonApi = ReturnType<typeof api.person>;
