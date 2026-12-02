import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetTotals, dateRange, generateTrip, normalizeDestination } from './travel.js';
import { sampleDestinations } from './destinations.js';

test('dateRange includes both start and end dates', () => {
  assert.deepEqual(dateRange('2026-12-01', '2026-12-03'), ['2026-12-01', '2026-12-02', '2026-12-03']);
});

test('dateRange rejects an end date before the start date', () => {
  assert.throws(() => dateRange('2026-12-03', '2026-12-01'), /on or after/);
});

test('budgetTotals calculates activity costs and remaining balance', () => {
  const result = budgetTotals(
    { accommodation: 10000, food: 3000, transportation: 2000 },
    [{ activities: [{ cost: 1500 }, { cost: 500 }] }],
    20000,
  );
  assert.equal(result.total, 17000);
  assert.equal(result.remaining, 3000);
});

test('starter destination catalogue validates and includes international destinations', () => {
  assert.ok(sampleDestinations.length >= 15);
  for (const item of sampleDestinations) assert.equal(normalizeDestination(item).name, item.name);
  assert.ok(sampleDestinations.some(item => item.name === 'Baku'));
  assert.ok(sampleDestinations.some(item => item.name === 'Dubai'));
  assert.ok(sampleDestinations.some(item => item.name === 'Kuala Lumpur'));
});

test('generateTrip creates one day per selected date and respects group size', () => {
  const destination = sampleDestinations.find(item => item.name === 'Baku');
  const trip = generateTrip({
    title: 'Baku weekend', destinationName: 'Baku', startDate: '2026-12-01', endDate: '2026-12-02',
    travelers: 2, budget: 150000, preferences: ['Culture'],
  }, destination);
  assert.equal(trip.days.length, 2);
  assert.equal(trip.travelers, 2);
  assert.ok(trip.costs.accommodation > 0);
});
