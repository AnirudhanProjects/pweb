/** The secret for each plan made on this device. Kept in the browser, never in a link. */
const key = (planId: string) => `carrycare:plan:${planId}`;
const LAST = 'carrycare:last';

/** Storage can be refused in private windows, so the plan still works until the tab closes. */
const memory = new Map<string, string>();

function read(name: string): string | null {
  try {
    return localStorage.getItem(name) ?? memory.get(name) ?? null;
  } catch {
    return memory.get(name) ?? null;
  }
}

function write(name: string, value: string | null) {
  if (value === null) memory.delete(name);
  else memory.set(name, value);
  try {
    if (value === null) localStorage.removeItem(name);
    else localStorage.setItem(name, value);
  } catch {
    // Kept in memory above.
  }
}

export const session = {
  save(planId: string, token: string) {
    write(key(planId), token);
    write(LAST, planId);
  },
  token: (planId: string) => read(key(planId)),
  /** The plan last opened here, so the start page can offer to continue it. */
  last: () => read(LAST),
  forget(planId: string) {
    write(key(planId), null);
    if (read(LAST) === planId) write(LAST, null);
  },
};
