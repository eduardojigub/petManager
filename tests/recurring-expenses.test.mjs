import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDeleteToDocuments,
  buildExpenseView,
  groupExclusions,
  isoAtNoonFromKey,
  listExpensesForExport,
  localDateKey,
  normalizeExpense,
  occurrenceDatesInMonth,
  planDeleteMonth,
  planDeleteOccurrence,
  planDeleteSeries,
  planOccurrenceSave,
  planSeriesSave,
  recurringInstanceId,
  splitTotals,
} from '../src/utils/recurringExpenses.ts';

function expense(overrides) {
  return {
    id: 'expense',
    title: 'Food',
    amount: 10,
    type: 'Food',
    date: isoAtNoonFromKey('2026-01-07'),
    dogId: 'dog',
    userId: 'user',
    recurring: false,
    recurringFrequency: null,
    ...overrides,
  };
}

function weeklySeries(overrides = {}) {
  return expense({
    id: 'series',
    title: 'Racao',
    amount: 12,
    recurring: true,
    recurringFrequency: 'weekly',
    date: isoAtNoonFromKey('2026-01-07'),
    ...overrides,
  });
}

test('noon timestamps keep the same calendar day', () => {
  assert.equal(localDateKey(new Date(isoAtNoonFromKey('2026-02-28'))), '2026-02-28');
});

test('weekly lists every occurrence in the month and skips days before the anchor', () => {
  assert.deepEqual(occurrenceDatesInMonth('2026-01-01', 'weekly', 2026, 0), [
    '2026-01-01', '2026-01-08', '2026-01-15', '2026-01-22', '2026-01-29',
  ]);
  assert.deepEqual(occurrenceDatesInMonth('2026-01-07', 'weekly', 2026, 1), [
    '2026-02-04', '2026-02-11', '2026-02-18', '2026-02-25',
  ]);
  assert.deepEqual(occurrenceDatesInMonth('2026-01-07', 'weekly', 2025, 11), []);
});

test('monthly clamps to the last day and yearly stays in the origin month', () => {
  assert.deepEqual(occurrenceDatesInMonth('2026-01-31', 'monthly', 2026, 0), ['2026-01-31']);
  assert.deepEqual(occurrenceDatesInMonth('2026-01-31', 'monthly', 2026, 1), ['2026-02-28']);
  assert.deepEqual(occurrenceDatesInMonth('2026-01-31', 'monthly', 2026, 2), ['2026-03-31']);
  assert.deepEqual(occurrenceDatesInMonth('2026-01-31', 'monthly', 2026, 3), ['2026-04-30']);
  assert.deepEqual(occurrenceDatesInMonth('2024-01-31', 'monthly', 2024, 1), ['2024-02-29']);
  assert.deepEqual(occurrenceDatesInMonth('2026-03-15', 'monthly', 2026, 1), []);
  assert.deepEqual(occurrenceDatesInMonth('2024-02-29', 'yearly', 2024, 1), ['2024-02-29']);
  assert.deepEqual(occurrenceDatesInMonth('2024-02-29', 'yearly', 2025, 1), ['2025-02-28']);
  assert.deepEqual(occurrenceDatesInMonth('2024-02-29', 'yearly', 2028, 1), ['2028-02-29']);
  assert.deepEqual(occurrenceDatesInMonth('2024-02-29', 'yearly', 2025, 2), []);
  assert.deepEqual(occurrenceDatesInMonth('2024-02-29', 'yearly', 2023, 1), []);
});

test('a month shows every past week and future weeks as forecasts, without duplicates', () => {
  const series = weeklySeries();
  const today = '2026-02-04';
  const first = buildExpenseView([series], 1, 2026, today);
  const second = buildExpenseView([series], 1, 2026, today);
  assert.deepEqual(first.monthItems.map((item) => item.id), second.monthItems.map((item) => item.id));

  const byDate = Object.fromEntries(first.monthItems.map((item) => [item.occurrenceDate || item.date, item]));
  assert.equal(byDate['2026-02-04'].isForecast, false);
  assert.equal(byDate['2026-02-04'].projected, true);
  assert.equal(byDate['2026-02-11'].isForecast, true);
  assert.equal(byDate['2026-02-11'].id.startsWith('virtual_'), true);
  assert.equal(first.monthItems.some((item) => item.id === series.id), false);

  const saved = expense({
    id: recurringInstanceId(series.id, '2026-02-04'),
    date: isoAtNoonFromKey('2026-02-04'),
    occurrenceDate: '2026-02-04',
    recurringSourceId: series.id,
    amount: 12,
  });
  const again = buildExpenseView([series, saved], 1, 2026, today);
  const feb4 = again.monthItems.filter((item) => item.occurrenceDate === '2026-02-04');
  assert.equal(feb4.length, 1);
  assert.equal(feb4[0].projected, false);
  assert.equal(feb4[0].id, saved.id);
});

test('January weekly series shows all five occurrences', () => {
  const series = weeklySeries({ date: isoAtNoonFromKey('2026-01-01') });
  const view = buildExpenseView([series], 0, 2026, '2026-02-01');
  assert.deepEqual(
    view.monthItems.map((item) => item.occurrenceDate || '2026-01-01').sort(),
    ['2026-01-01', '2026-01-08', '2026-01-15', '2026-01-22', '2026-01-29'],
  );
  assert.equal(view.monthItems.every((item) => !item.isForecast), true);
});

test('future months are forecasts and a stored future row is not repeated', () => {
  const series = weeklySeries();
  const future = buildExpenseView([series], 2, 2026, '2026-02-01');
  assert.equal(future.monthItems.length > 0, true);
  assert.equal(future.monthItems.every((item) => item.isForecast && item.projected), true);

  const legacy = expense({
    id: 'legacy',
    date: isoAtNoonFromKey('2026-03-04'),
    occurrenceDate: '2026-03-04',
    recurringSourceId: series.id,
    amount: 9,
  });
  const withLegacy = buildExpenseView([series, legacy], 2, 2026, '2026-02-01');
  const march4 = withLegacy.monthItems.filter((item) => item.occurrenceDate === '2026-03-04');
  assert.equal(march4.length, 1);
  assert.equal(march4[0].id, 'legacy');
  assert.equal(march4[0].isForecast, true);
  assert.equal(march4[0].amount, 9);
});

test('a one-off future expense stays actual and totals split forecast from actual', () => {
  const series = weeklySeries();
  const toy = expense({
    id: 'toy',
    title: 'Ball',
    type: 'Toys',
    amount: 5,
    date: isoAtNoonFromKey('2026-02-20'),
  });
  const view = buildExpenseView([series, toy], 1, 2026, '2026-02-04');
  const totals = splitTotals(view.monthItems);
  assert.equal(view.monthItems.find((item) => item.id === 'toy').isForecast, false);
  assert.equal(totals.realized, 17);
  assert.equal(totals.forecast, 36);
});

test('skipping the original date hides it and keeps the later dates', () => {
  const series = weeklySeries({
    date: isoAtNoonFromKey('2026-01-01'),
    excludedOccurrenceDates: ['2026-01-01'],
  });
  const view = buildExpenseView([series], 0, 2026, '2026-02-01');
  const dates = view.monthItems.map((item) => item.occurrenceDate).filter(Boolean);
  assert.equal(dates.includes('2026-01-01'), false);
  assert.equal(view.monthItems.some((item) => item.id === series.id), false);
  assert.deepEqual(dates, ['2026-01-29', '2026-01-22', '2026-01-15', '2026-01-08']);
});

test('editing only the original date keeps one row with the new amount', () => {
  const series = weeklySeries({ date: isoAtNoonFromKey('2026-01-07') });
  const plan = planOccurrenceSave(series, {
    title: 'Racao especial',
    amount: 20,
    type: 'Food',
    date: isoAtNoonFromKey('2026-01-07'),
    dateKey: '2026-01-07',
    dogId: 'dog',
    userId: 'user',
  });
  assert.equal(plan.mode, 'create');
  assert.equal(plan.exclusion.dateKey, '2026-01-07');
  const hiddenSeries = applyDeleteToDocuments([series], { deleteIds: [], exclusions: [plan.exclusion] });
  const override = expense({
    ...plan.data,
    id: plan.id,
    projected: false,
  });
  const view = buildExpenseView([...hiddenSeries, override], 0, 2026, '2026-02-01');
  const anchor = view.monthItems.filter((item) => (item.occurrenceDate || '2026-01-07') === '2026-01-07');
  assert.equal(anchor.length, 1);
  assert.equal(anchor[0].id, plan.id);
  assert.equal(anchor[0].amount, 20);
  assert.equal(anchor[0].seriesOverride, true);
});

test('delete this occurrence does not write a virtual id and does not come back', () => {
  const series = weeklySeries();
  const view = buildExpenseView([series], 1, 2026, '2026-02-01');
  const forecast = view.monthItems.find((item) => item.occurrenceDate === '2026-02-11');
  const plan = planDeleteOccurrence(forecast);
  assert.deepEqual(plan.deleteIds, []);
  assert.equal(plan.exclusions[0].templateId, series.id);
  const next = applyDeleteToDocuments([series], plan);
  const again = buildExpenseView(next, 1, 2026, '2026-02-01');
  assert.equal(again.monthItems.some((item) => item.occurrenceDate === '2026-02-11'), false);
  assert.equal(again.monthItems.some((item) => item.occurrenceDate === '2026-02-18'), true);
});

test('delete this saved occurrence records the date so it is not projected again', () => {
  const series = weeklySeries();
  const saved = expense({
    id: 'saved',
    date: isoAtNoonFromKey('2026-01-21'),
    occurrenceDate: '2026-01-21',
    recurringSourceId: series.id,
  });
  const plan = planDeleteOccurrence(saved);
  assert.deepEqual(plan.deleteIds, ['saved']);
  const next = applyDeleteToDocuments([series, saved], plan);
  const view = buildExpenseView(next, 0, 2026, '2026-02-01');
  assert.equal(view.monthItems.some((item) => item.occurrenceDate === '2026-01-21'), false);
});

test('delete the series removes the original and saved rows and stops forecasts', () => {
  const series = weeklySeries();
  const saved = expense({
    id: 'saved',
    recurringSourceId: series.id,
    occurrenceDate: '2026-01-21',
    date: isoAtNoonFromKey('2026-01-21'),
  });
  const other = expense({ id: 'other', title: 'Toy', amount: 4, date: isoAtNoonFromKey('2026-01-21') });
  const plan = planDeleteSeries([series, saved, other], saved);
  assert.deepEqual(plan.deleteIds.sort(), ['saved', 'series']);
  const next = applyDeleteToDocuments([series, saved, other], plan);
  const view = buildExpenseView(next, 0, 2026, '2026-02-01');
  assert.deepEqual(view.monthItems.map((item) => item.id), ['other']);
});

test('delete all in the month removes rows without deleting the series document', () => {
  const series = weeklySeries({ date: isoAtNoonFromKey('2026-01-01') });
  const view = buildExpenseView([series], 0, 2026, '2026-02-01');
  const plan = planDeleteMonth(view.monthItems);
  assert.equal(plan.deleteIds.includes(series.id), false);
  assert.equal(plan.exclusions.some((item) => item.dateKey === '2026-01-01'), true);
  assert.equal(plan.exclusions.length, 5);
  const next = applyDeleteToDocuments([series], plan);
  const again = buildExpenseView(next, 0, 2026, '2026-02-01');
  assert.equal(again.monthItems.length, 0);
  const february = buildExpenseView(next, 1, 2026, '2026-02-01');
  assert.equal(february.monthItems.length > 0, true);
});

test('series edit updates saved rows and leaves an edited occurrence alone', () => {
  const series = weeklySeries();
  const saved = expense({ id: 'saved', recurringSourceId: series.id, amount: 12, occurrenceDate: '2026-01-14' });
  const custom = expense({
    id: 'custom',
    recurringSourceId: series.id,
    amount: 30,
    seriesOverride: true,
    occurrenceDate: '2026-01-21',
  });
  const plan = planSeriesSave([series, saved, custom], series, {
    title: 'Racao nova',
    amount: 18,
    type: 'Food',
    date: series.date,
    dogId: 'dog',
    userId: 'user',
    recurring: true,
    frequency: 'weekly',
  });
  assert.equal(plan.templateUpdate.data.amount, 18);
  assert.deepEqual(plan.instanceUpdates.map((item) => item.id), ['saved']);
  assert.equal(plan.instanceUpdates[0].data.amount, 18);
});

test('moving one forecast excludes the old date and writes a stable id', () => {
  const series = weeklySeries();
  const view = buildExpenseView([series], 1, 2026, '2026-02-01');
  const forecast = view.monthItems.find((item) => item.occurrenceDate === '2026-02-11');
  const plan = planOccurrenceSave(forecast, {
    title: 'Racao',
    amount: 15,
    type: 'Food',
    date: isoAtNoonFromKey('2026-02-12'),
    dateKey: '2026-02-12',
    dogId: 'dog',
    userId: 'user',
  });
  assert.equal(plan.mode, 'create');
  assert.equal(plan.id, recurringInstanceId(series.id, '2026-02-12'));
  assert.equal(plan.exclusion.dateKey, '2026-02-11');
  assert.equal(plan.data.seriesOverride, true);
  const sameDay = planOccurrenceSave(forecast, {
    title: 'Racao',
    amount: 15,
    type: 'Food',
    date: isoAtNoonFromKey('2026-02-11'),
    dateKey: '2026-02-11',
    dogId: 'dog',
    userId: 'user',
  });
  assert.equal(sameDay.exclusion, undefined);
});

test('legacy documents and string amounts still count', () => {
  const normalized = normalizeExpense('old', {
    title: 'Racao',
    amount: '12.50',
    type: 'Food',
    date: isoAtNoonFromKey('2026-01-07'),
    dogId: 'dog',
    recurring: true,
    recurringFrequency: 'monthly',
  });
  assert.equal(normalized.amount, 12.5);
  const view = buildExpenseView([normalized], 1, 2026, '2026-01-15');
  assert.equal(view.monthItems[0].occurrenceDate, '2026-02-07');
  assert.equal(view.monthItems[0].isForecast, true);
  assert.equal(splitTotals(view.monthItems).forecast, 12.5);
});

test('export includes past occurrences and stored rows, and omits forecasts and a removed original', () => {
  const series = weeklySeries({
    date: isoAtNoonFromKey('2026-01-01'),
    excludedOccurrenceDates: ['2026-01-01'],
  });
  const legacyFuture = expense({
    id: 'future-doc',
    date: isoAtNoonFromKey('2026-04-02'),
    occurrenceDate: '2026-04-02',
    recurringSourceId: series.id,
    amount: 12,
  });
  const exported = listExpensesForExport([series, legacyFuture], '2026-02-01');
  const ids = exported.map((item) => item.occurrenceDate || item.id);
  assert.equal(ids.includes('2026-01-01'), false);
  assert.equal(ids.includes('2026-01-08'), true);
  assert.equal(ids.includes('2026-02-05'), false);
  assert.equal(exported.some((item) => item.id === 'future-doc'), true);
  assert.equal(exported.some((item) => item.id.startsWith('virtual_') && item.occurrenceDate > '2026-02-01'), false);
});

test('exclusion groups ignore blank dates and repeated ones', () => {
  const grouped = groupExclusions([
    { templateId: 'series', dateKey: '2026-02-11' },
    { templateId: 'series', dateKey: '2026-02-11' },
    { templateId: 'series', dateKey: 'not-a-date' },
    { templateId: 'series', dateKey: '2026-02-18' },
  ]);
  assert.deepEqual(grouped.get('series'), ['2026-02-11', '2026-02-18']);
});
