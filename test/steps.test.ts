/** When things are due: one buzz per clock time, courses that end, and clocks that change. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scenarios } from '../eval/scenarios.ts';
import { clockIn } from '../shared/format.ts';
import { dueBetween, instantAt } from '../server/steps.ts';

const zone = 'America/Toronto';
const start = new Date('2027-01-08T15:00:00Z'); // Friday 10:00 AM in Toronto
const weekLater = new Date('2027-01-15T15:00:00Z');

test('things due at the same clock time are one step', () => {
  const steps = dueBetween(scenarios.heart, zone, start, start, weekLater);
  const eight = steps.filter((s) => clockIn(s.dueAt, zone).time === '08:00');
  assert.ok(eight.length > 0);
  for (const step of eight) assert.deepEqual([...step.itemIds].sort(), ['furosemide', 'metoprolol']);
  // The first step is the 2 PM water pill on the day of going home, not one already past.
  assert.equal(clockIn(steps[0]!.dueAt, zone).time, '14:00');
});

test('an antibiotic for 5 days stops after 10 doses and never keeps buzzing', () => {
  const steps = dueBetween(scenarios.stained, zone, start, start, new Date('2027-01-29T15:00:00Z'));
  const doses = steps.filter((s) => s.itemIds.includes('doxycycline'));
  assert.equal(doses.length, 10);
  const prednisone = steps.filter((s) => s.itemIds.includes('prednisone'));
  assert.equal(prednisone.length, 5);
});

test('a line to ask the nurse about is never scheduled', () => {
  const items = scenarios.heart.map((item) => (item.id === 'atorvastatin' ? { ...item, status: 'ask' as const } : item));
  const steps = dueBetween(items, zone, start, start, weekLater);
  assert.ok(steps.every((s) => !s.itemIds.includes('atorvastatin')));
});

test('daylight saving: 2:30 AM on the day clocks go forward becomes 3:30 AM', () => {
  const at = instantAt('2027-03-14', '02:30', zone);
  assert.equal(clockIn(at.toISOString(), zone).time, '03:30');
  assert.equal(clockIn(instantAt('2027-03-15', '08:00', zone).toISOString(), zone).time, '08:00');
});
