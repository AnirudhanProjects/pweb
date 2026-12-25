/** The order of the check and what each line still needs. Worked out from the plan alone, so a reload continues where the person stopped. */
import { isKind } from '../../../../../shared/format.ts';
import type { CareItem, FollowupItem, MedicineItem, PlanItem, StopItem, WarningItem } from '../../../../../shared/types.ts';

export type SingleItem = MedicineItem | StopItem;
export type GroupedItem = WarningItem | CareItem | FollowupItem;

export type CheckStep =
  | { key: string; kind: 'single'; item: SingleItem }
  | { key: 'signs' | 'everyday'; kind: 'group'; items: GroupedItem[] }
  | { key: 'last'; kind: 'last' };

/** What is taken or stopped comes first, one at a time. The rest is quicker to compare together. */
export function stepsOf(items: PlanItem[]): CheckStep[] {
  const singles: SingleItem[] = [...items.filter(isKind('medicine')), ...items.filter(isKind('stop'))];
  const signs = items.filter(isKind('warning'));
  const everyday: GroupedItem[] = [...items.filter(isKind('care')), ...items.filter(isKind('followup'))];
  const steps: CheckStep[] = singles.map((item) => ({ key: item.id, kind: 'single', item }));
  if (signs.length > 0) steps.push({ key: 'signs', kind: 'group', items: signs });
  if (everyday.length > 0) steps.push({ key: 'everyday', kind: 'group', items: everyday });
  return [...steps, { key: 'last', kind: 'last' }];
}

/** Still waiting for the person's answer. The last look always is: leaving it ends the check. */
export function isOpen(step: CheckStep): boolean {
  if (step.kind === 'last') return true;
  const items = step.kind === 'single' ? [step.item] : step.items;
  return items.some((item) => item.status === 'unconfirmed');
}

/** A person has to fill something in, or compare the words, before this line can be confirmed. */
export const isBlocked = (item: PlanItem): boolean => item.flag !== null && item.flag !== 'not_translated';

export interface Gaps {
  amount: boolean;
  times: boolean;
}

export const gapsOf = (item: MedicineItem): Gaps => ({
  amount: item.amount === null || item.flag === 'missing_amount',
  times: !item.asNeeded && (item.times.length === 0 || item.flag === 'missing_time'),
});

/**
 * match:      nothing is in the way, one tap confirms it
 * suggested:  the paper gives no clock time, so the person decides on the one we propose
 * gap:        the amount or the time is missing, and only that is asked for
 * compare:    two readers saw different words
 * unreadable: part of the line is covered, and we cannot tell which part
 * removed:    the person said it is not on the paper
 */
export type SingleView = 'match' | 'suggested' | 'gap' | 'compare' | 'unreadable' | 'removed';

export function viewOf(item: SingleItem): SingleView {
  if (item.status === 'removed') return 'removed';
  if (item.flag === 'readers_disagree') return 'compare';
  if (item.kind === 'medicine') {
    const gaps = gapsOf(item);
    if (gaps.amount || gaps.times) return 'gap';
  }
  if (isBlocked(item)) return 'unreadable';
  if (item.kind === 'medicine' && item.timesFrom === 'suggested' && !item.asNeeded && !item.edited) return 'suggested';
  return 'match';
}
