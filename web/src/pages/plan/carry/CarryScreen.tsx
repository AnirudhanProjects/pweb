import { PaperView } from '../../../paper/PaperView.tsx';
import { usePhotoUrl } from '../../../paper/usePhotoUrl.ts';
import { usePlan } from '../context.ts';
import { OfflineNotice } from '../PlanPage.tsx';
import { AfterCard } from './AfterCard.tsx';
import { BeforeCard } from './BeforeCard.tsx';
import { Stage } from './Stage.tsx';
import './carry.css';

/** The end of the flow: the plan leaves the paper and goes home on a phone. */
export function CarryScreen() {
  const { plan, api, offline } = usePlan();
  const photoUrl = usePhotoUrl(plan.photo, api.photoBlob);

  return (
    <main className="carry" id="main" tabIndex={-1}>
      {plan.photo && (
        <div className="carry-paper">
          <PaperView photo={plan.photo} url={photoUrl} items={plan.items} activeId={null} />
        </div>
      )}
      <Stage card={plan.card} lang={plan.lang} timezone={plan.timezone} />
      <div className="carry-work">
        {offline && <OfflineNotice />}
        {plan.card ? <AfterCard card={plan.card} photoUrl={photoUrl} /> : <BeforeCard photoUrl={photoUrl} />}
      </div>
    </main>
  );
}
