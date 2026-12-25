import type { PlanItem, PlanView, QuestionKind } from '../../../../../shared/types.ts';

export interface Ask {
  item: PlanItem;
  /** The question that did not land, or null when the line itself was not clear. */
  kind: QuestionKind | null;
}

/** What did not land when talking it through, and the lines nobody could settle. */
export function thingsToAsk(plan: PlanView): Ask[] {
  const missed = (plan.teachback?.questions ?? []).filter((q) => q.outcome === 'needs_help');
  const asks: Ask[] = [];
  for (const q of missed) {
    const item = plan.items.find((one) => one.id === q.itemId);
    if (item) asks.push({ item, kind: q.kind });
  }
  for (const item of plan.items) if (item.status === 'ask') asks.push({ item, kind: null });
  return asks;
}
