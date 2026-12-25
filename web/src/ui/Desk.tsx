import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Leftover, PlanItem, PlanView } from '../../../shared/types.ts';
import { PaperStrip } from '../paper/PaperStrip.tsx';
import { PaperView } from '../paper/PaperView.tsx';
import { usePhotoUrl, type LoadPhoto } from '../paper/usePhotoUrl.ts';

interface DeskValue {
  activeId: string | null;
  setActiveId(id: string | null): void;
  photoUrl: string | null;
}

const DeskContext = createContext<DeskValue>({ activeId: null, setActiveId: () => {}, photoUrl: null });

/** An unused line can be pointed at the same way as an item. */
function asItem(line: Leftover): PlanItem {
  return { id: line.id, kind: 'care', sourceText: line.text, box: line.box, status: 'unconfirmed', flag: null, edited: false, text: { en: line.text, es: null }, times: [] };
}

interface DeskProps {
  plan: PlanView;
  loadPhoto: LoadPhoto;
  children: ReactNode;
}

/**
 * The paper on the left through the whole flow, the work on the right.
 * On a phone the matching lines are cut out and shown above the work instead.
 */
export function Desk({ plan, loadPhoto, children }: DeskProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const photoUrl = usePhotoUrl(plan.photo, loadPhoto);
  const value = useMemo(() => ({ activeId, setActiveId, photoUrl }), [activeId, photoUrl]);
  const unused = plan.leftovers.find((line) => line.id === activeId);
  const items = unused ? [...plan.items, asItem(unused)] : plan.items;
  const active = items.find((item) => item.id === activeId) ?? null;
  const reading = plan.status === 'reading';

  return (
    <DeskContext value={value}>
      <div className="desk" data-paper={plan.photo ? undefined : 'none'} data-reading={reading || undefined}>
        {plan.photo && (
          <div className="desk-paper">
            <PaperView photo={plan.photo} url={photoUrl} items={items} activeId={activeId} reading={reading} />
          </div>
        )}
        <main className="desk-work" id="main" tabIndex={-1}>
          {plan.photo && active && (
            <div className="desk-strip">
              <PaperStrip key={active.id} photo={plan.photo} url={photoUrl} item={active} />
            </div>
          )}
          {children}
        </main>
      </div>
    </DeskContext>
  );
}

/** Points the paper at one item or unused line while the calling screen shows it. Null shows the whole page. */
export function useActiveItem(id: string | null): void {
  const { setActiveId } = use(DeskContext);
  useEffect(() => {
    setActiveId(id);
  }, [id, setActiveId]);
}

export function useDesk(): DeskValue {
  return use(DeskContext);
}
