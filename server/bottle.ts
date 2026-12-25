/**
 * What a bottle in someone's hand means for their plan. Ordinary code decides, from the name read off
 * the label and the lines a person confirmed. A bottle the paper does not mention is never called safe.
 */
import { nameFinder } from '../shared/teachback/names.ts';
import type { BottleResult, MedicineItem, PlanItem, Step, StopItem } from '../shared/types.ts';
import type { LabelReading } from './ports.ts';

/** "40 MG" and "40 mg" are the same strength; "40 mg" and "20 mg" are not. */
const strengthKey = (s: string) => s.toLowerCase().replace(/\s+/g, '').replace(/\.0+(?=\D|$)/, '');

type Named = MedicineItem | StopItem;

/** The line on the paper this label is about. `unsure` when the name fits more than one line. */
function itemOn(label: LabelReading, items: PlanItem[]): { item: Named; unsure: boolean } | null {
  const finder = nameFinder(items.filter((item) => item.status !== 'removed'));
  const onPaper = (words: string) => {
    const meaning = finder.in(words);
    return meaning?.is === 'on_paper' ? { item: meaning.items[0]!, unsure: meaning.items.length > 1 } : null;
  };
  // With no name read, the paper's own names may still be somewhere on the label. A name that was read is
  // the medicine, whatever the small print mentions.
  return onPaper(label.name ?? label.text);
}

export function checkBottle(label: LabelReading, items: PlanItem[], steps: Step[]): BottleResult {
  const found = itemOn(label, items);
  if (!found) {
    const verdict = label.name ? 'not_on_paper' : 'unreadable';
    return { verdict, labelName: label.name, labelStrength: label.strength, itemId: null, strengthMismatch: false, nextDueAt: null };
  }
  const { item, unsure } = found;
  const verdict: BottleResult['verdict'] = unsure || item.status !== 'confirmed' ? 'ask' : item.kind === 'stop' ? 'stop' : 'take';
  const printed = item.kind === 'medicine' ? item.strength : null;
  const strengthMismatch = printed !== null && label.strength !== null && strengthKey(printed) !== strengthKey(label.strength);
  const next = steps
    .filter((step) => step.state === 'upcoming' && step.itemIds.includes(item.id))
    .map((step) => step.dueAt)
    .toSorted((a, b) => Date.parse(a) - Date.parse(b))[0];
  return { verdict, labelName: label.name, labelStrength: label.strength, itemId: item.id, strengthMismatch, nextDueAt: next ?? null };
}
