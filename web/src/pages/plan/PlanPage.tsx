import { useCallback, useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import type { Lang, PlanStatus, PlanView } from '../../../../shared/types.ts';
import { api } from '../../lib/api.ts';
import { defineStrings, LangScope, useLang, useStrings } from '../../lib/lang.tsx';
import { useLive } from '../../lib/live.ts';
import { session } from '../../lib/session.ts';
import { Button, Notice } from '../../ui/controls.tsx';
import { Desk } from '../../ui/Desk.tsx';
import { Shell, type FlowStep } from '../../ui/Shell.tsx';
import { CarryScreen } from './carry/CarryScreen.tsx';
import { CheckScreen } from './check/CheckScreen.tsx';
import { PlanContext } from './context.ts';
import { DeletePlan } from './DeletePlan.tsx';
import { ReadingScreen } from './reading/ReadingScreen.tsx';
import { TalkScreen } from './talk/TalkScreen.tsx';

const strings = defineStrings(
  {
    missing: 'This plan is not on this device',
    missingWhy: 'It may have been deleted, or it was made on another phone or computer. Take a new photo to start again.',
    start: 'Start again',
    loading: 'Opening your plan',
    offline: 'No connection right now. Your plan is safe, and this page keeps trying.',
  },
  {
    missing: 'Ce plan n’est pas sur cet appareil',
    missingWhy: 'Il a peut-être été supprimé, ou créé sur un autre téléphone ou ordinateur. Prenez une nouvelle photo pour recommencer.',
    start: 'Recommencer',
    loading: 'Ouverture de votre plan',
    offline: 'Pas de connexion en ce moment. Votre plan est en sécurité et la page continue d’essayer.',
  },
);

const STEP: Record<PlanStatus, FlowStep> = {
  waiting: 'check',
  reading: 'check',
  failed: 'check',
  checking: 'check',
  teaching: 'talk',
  ready: 'carry',
};

const SCREEN: Record<PlanStatus, () => React.ReactNode> = {
  waiting: ReadingScreen,
  reading: ReadingScreen,
  failed: ReadingScreen,
  checking: CheckScreen,
  teaching: TalkScreen,
  ready: CarryScreen,
};

/** Quick while something is about to change, relaxed otherwise. */
function pace(plan: PlanView | null): number {
  if (!plan || plan.status === 'waiting' || plan.status === 'reading') return 900;
  return plan.status === 'ready' ? 2000 : 6000;
}

export default function PlanPage({ id }: { id: string }) {
  const token = session.token(id);
  const planApi = useMemo(() => (token ? api.plan(id, token) : null), [id, token]);
  const load = useMemo(() => (planApi ? (after: number | undefined, signal: AbortSignal) => planApi.get(after, signal) : null), [planApi]);
  const { data: plan, problem, act } = useLive<PlanView>(load, pace);
  const { setLang: rememberLang } = useLang();
  const [talking, setTalking] = useState(false);
  const t = useStrings(strings);

  const setLang = useCallback(
    (lang: Lang) => {
      rememberLang(lang);
      if (planApi) void act(() => planApi.setLang(lang)).catch(() => {});
    },
    [act, planApi, rememberLang],
  );

  if (!token || !planApi || problem === 'missing') return <MissingPlan />;
  if (!plan) {
    return (
      <Shell>
        <main id="main" className="desk-work" aria-busy="true">
          <p>{t.loading}</p>
        </main>
      </Shell>
    );
  }

  // The server finishes teach-back with the last answer, but the person still has to hear the reply and the closing.
  if (plan.status === 'teaching' && !talking) setTalking(true);
  const status = plan.status === 'ready' && talking ? 'teaching' : plan.status;
  const Screen = SCREEN[status];

  return (
    <LangScope lang={plan.lang} setLang={setLang}>
      <PlanContext value={{ plan, api: planApi, ownerToken: token, act, leaveTalk: () => setTalking(false), offline: problem === 'offline' }}>
        <Shell step={STEP[status]} desk footer={<DeletePlan />}>
          {status === 'ready' ? (
            <Screen />
          ) : (
            <Desk plan={plan} loadPhoto={planApi.photoBlob}>
              {problem === 'offline' && <OfflineNotice />}
              <Screen />
            </Desk>
          )}
        </Shell>
      </PlanContext>
    </LangScope>
  );
}

export function OfflineNotice() {
  const t = useStrings(strings);
  return <Notice tone="problem">{t.offline}</Notice>;
}

function MissingPlan() {
  const t = useStrings(strings);
  const [, go] = useLocation();
  return (
    <Shell>
      <main id="main" className="desk-work">
        <h1>{t.missing}</h1>
        <p>{t.missingWhy}</p>
        <div>
          <Button look="primary" icon="camera" onClick={() => go('/')}>
            {t.start}
          </Button>
        </div>
      </main>
    </Shell>
  );
}
