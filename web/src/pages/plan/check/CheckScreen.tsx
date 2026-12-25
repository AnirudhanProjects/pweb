import { Button } from '../../../ui/controls.tsx';
import { useActiveItem } from '../../../ui/Desk.tsx';
import { usePlan } from '../context.ts';

export function CheckScreen() {
  const { plan } = usePlan();
  const item = plan.items.find((i) => i.id === (new URLSearchParams(location.search).get('i') ?? 'm1'));
  useActiveItem(item?.id ?? null);
  return (
    <>
      <h1 style={{ fontSize: 'var(--t-main)' }}>Does this match your paper?</h1>
      <p>{item?.sourceText}</p>
      <Button look="primary" icon="check">
        Yes, that matches
      </Button>
      <Button icon="pencil">Fix this line</Button>
    </>
  );
}
