import { useState } from 'react';
import { usePlan } from '../context.ts';
import { Finish } from './Finish.tsx';
import { Group } from './Group.tsx';
import { OneLine, type Place } from './OneLine.tsx';
import { isOpen, stepsOf } from './walk.ts';
import './check.css';

/**
 * Each line held against the paper, one at a time. Where to start is worked out from the plan, so a reload
 * goes on from the first line still waiting. "Back" can open an earlier one again.
 */
export function CheckScreen() {
  const { plan } = usePlan();
  const [picked, setPicked] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const steps = stepsOf(plan.items);
  const step = steps.find((one) => one.key === picked) ?? steps.find(isOpen) ?? steps.at(-1)!;
  const index = steps.indexOf(step);
  const before = steps[index - 1];

  const place: Place = {
    index,
    total: steps.length,
    moved,
    onNext: () => {
      setMoved(true);
      setPicked(null);
    },
    onBack: before
      ? () => {
          setMoved(true);
          setPicked(before.key);
        }
      : null,
  };

  if (step.kind === 'single') return <OneLine key={step.key} item={step.item} place={place} />;
  if (step.kind === 'group') return <Group key={step.key} name={step.key} items={step.items} place={place} />;
  return <Finish key="last" place={place} />;
}
