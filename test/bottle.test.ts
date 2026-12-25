import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MedicineItem, PlanItem, Step, StopItem } from '../shared/types.ts';
import { checkBottle } from '../server/bottle.ts';
import type { LabelReading } from '../server/ports.ts';

const common = { sourceText: '', box: null, flag: null, edited: false } as const;

const medicine = (id: string, name: string, strength: string | null, status: PlanItem['status'] = 'confirmed'): MedicineItem => ({
  ...common,
  id,
  status,
  kind: 'medicine',
  name,
  strength,
  purpose: null,
  amount: 1,
  unit: 'tablet',
  times: ['08:00'],
  timesFrom: 'paper',
  asNeeded: false,
  days: null,
  lastDay: null,
  food: null,
  notes: [],
  change: null,
});

const stop = (id: string, name: string, aliases: string[], status: PlanItem['status'] = 'confirmed'): StopItem => ({
  ...common,
  id,
  status,
  kind: 'stop',
  name,
  aliases,
  reason: null,
});

const ITEMS: PlanItem[] = [
  medicine('furosemide', 'Furosemide', '40 mg'),
  medicine('metoprolol', 'Metoprolol succinate', '25 mg'),
  medicine('prednisone', 'Prednisone', '20 mg', 'ask'),
  stop('ibuprofen', 'Ibuprofen', ['Advil', 'Motrin']),
];

const step = (id: string, dueAt: string, itemIds: string[], state: Step['state'] = 'upcoming'): Step => ({ id, dueAt, itemIds, state, sentAt: null, doneAt: null });

const STEPS: Step[] = [
  step('a', '2027-01-09T14:00:00.000Z', ['furosemide', 'metoprolol'], 'done'),
  step('c', '2027-01-10T14:00:00.000Z', ['furosemide', 'metoprolol']),
  step('b', '2027-01-09T20:00:00.000Z', ['furosemide']),
  step('d', '2027-01-09T19:00:00.000Z', ['metoprolol'], 'sent'),
];

const label = (name: string | null, strength: string | null = null, text = [name, strength].filter(Boolean).join('\n')): LabelReading => ({ name, strength, text });

test('a confirmed medicine on the paper: take it, and when it is next due', () => {
  assert.deepEqual(checkBottle(label('Furosemide', '40 mg'), ITEMS, STEPS), {
    verdict: 'take',
    labelName: 'Furosemide',
    labelStrength: '40 mg',
    itemId: 'furosemide',
    strengthMismatch: false,
    nextDueAt: '2027-01-09T20:00:00.000Z',
  });
});

test('a brand name finds the medicine the paper names another way', () => {
  const result = checkBottle(label('Lasix', '40 MG'), ITEMS, STEPS);
  assert.deepEqual([result.verdict, result.itemId, result.strengthMismatch], ['take', 'furosemide', false]);
  assert.equal(checkBottle(label('Toprol XL', '25 mg'), ITEMS, STEPS).itemId, 'metoprolol');
});

test('the right medicine at another strength says so', () => {
  const result = checkBottle(label('Furosemide', '20 mg'), ITEMS, STEPS);
  assert.deepEqual([result.verdict, result.strengthMismatch], ['take', true]);
});

test('a medicine on the STOP list, by name or by brand', () => {
  for (const name of ['Ibuprofen', 'Advil', 'MOTRIN IB']) {
    const result = checkBottle(label(name, '200 mg'), ITEMS, STEPS);
    assert.deepEqual([result.verdict, result.itemId, result.strengthMismatch, result.nextDueAt], ['stop', 'ibuprofen', false, null], name);
  }
});

test('a line the person could not read is "ask", never "take"', () => {
  const result = checkBottle(label('Prednisone', '20 mg'), ITEMS, STEPS);
  assert.deepEqual([result.verdict, result.itemId], ['ask', 'prednisone']);
  const stopToAsk = checkBottle(label('Advil'), [stop('ibuprofen', 'Ibuprofen', ['Advil'], 'ask')], []);
  assert.equal(stopToAsk.verdict, 'ask');
});

test('a line nobody has confirmed yet is "ask" too, and a removed one is not on the paper', () => {
  assert.equal(checkBottle(label('Furosemide'), [medicine('f', 'Furosemide', '40 mg', 'unconfirmed')], []).verdict, 'ask');
  assert.equal(checkBottle(label('Furosemide'), [medicine('f', 'Furosemide', '40 mg', 'removed')], []).verdict, 'not_on_paper');
});

test('a medicine the paper does not mention is "not on paper", never safe', () => {
  for (const name of ['Naproxen', 'Aleve', 'Vitamin D3', 'Zembrinol']) {
    const result = checkBottle(label(name, '220 mg'), ITEMS, STEPS);
    assert.deepEqual([result.verdict, result.itemId, result.nextDueAt], ['not_on_paper', null, null], name);
  }
});

test('no name read: the rest of the label may still name a medicine on the paper', () => {
  assert.equal(checkBottle(label(null, null, 'MAPLE PHARMACY\nFUROSEMIDE 40 MG\nQty 60'), ITEMS, STEPS).verdict, 'take');
  assert.deepEqual(checkBottle(label(null, null, 'MAPLE PHARMACY\nQty 60'), ITEMS, STEPS), {
    verdict: 'unreadable',
    labelName: null,
    labelStrength: null,
    itemId: null,
    strengthMismatch: false,
    nextDueAt: null,
  });
});

test('a known name read off the label is not overruled by small print', () => {
  assert.equal(checkBottle(label('Naproxen', null, 'Naproxen 220 mg\nDo not use with ibuprofen'), ITEMS, STEPS).verdict, 'not_on_paper');
  assert.equal(checkBottle(label('Zembrinol', null, 'Zembrinol 5 mg\nDo not use with Lasix'), ITEMS, STEPS).verdict, 'not_on_paper');
});

test('no upcoming step left: no next time', () => {
  assert.equal(checkBottle(label('Metoprolol'), ITEMS, STEPS.filter((s) => s.id !== 'c')).nextDueAt, null);
});
