import { createContext, use } from 'react';
import type { PlanView } from '../../../../shared/types.ts';
import type { PlanApi } from '../../lib/api.ts';

interface PlanValue {
  plan: PlanView;
  api: PlanApi;
  ownerToken: string;
  /** Runs an action and shows its result straight away. Throws ApiFailure for the screen to explain. */
  act(action: () => Promise<PlanView>): Promise<PlanView>;
  /** Teach-back ends on the server with the last answer. The talk screen calls this once the closing words have been heard. */
  leaveTalk(): void;
  /** The server cannot be reached right now. The page keeps trying. */
  offline: boolean;
}

export const PlanContext = createContext<PlanValue | null>(null);

export function usePlan(): PlanValue {
  const value = use(PlanContext);
  if (!value) throw new Error('usePlan needs a PlanPage around it');
  return value;
}
