import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DATE_RANGE_OPTIONS,
  resolveDateRangeBounds,
  filterRecordsByDateRange,
} from './dateRanges';

test('DATE_RANGE_OPTIONS exposes the exact 8 requested options in order', () => {
  assert.deepEqual(
    DATE_RANGE_OPTIONS.map((o) => o.label),
    [
      'Today',
      'Last 7 Days',
      'Last 30 Days',
      'This Month',
      'Last Month',
      'This Year',
      'All Time',
      'Custom Range',
    ]
  );
});

test('resolveDateRangeBounds calculates exact calendar windows for all presets', () => {
  const today = '2026-10-28';

  assert.deepEqual(resolveDateRangeBounds('TODAY', today), {
    startDate: '2026-10-28',
    endDate: '2026-10-28',
  });

  assert.deepEqual(resolveDateRangeBounds('LAST_7_DAYS', today), {
    startDate: '2026-10-22',
    endDate: '2026-10-28',
  });

  assert.deepEqual(resolveDateRangeBounds('LAST_30_DAYS', today), {
    startDate: '2026-09-29',
    endDate: '2026-10-28',
  });

  assert.deepEqual(resolveDateRangeBounds('THIS_MONTH', today), {
    startDate: '2026-10-01',
    endDate: '2026-10-31',
  });

  assert.deepEqual(resolveDateRangeBounds('LAST_MONTH', today), {
    startDate: '2026-09-01',
    endDate: '2026-09-30',
  });

  assert.deepEqual(resolveDateRangeBounds('THIS_YEAR', today), {
    startDate: '2026-01-01',
    endDate: '2026-12-31',
  });

  assert.deepEqual(resolveDateRangeBounds('ALL_TIME', today), {
    startDate: null,
    endDate: null,
  });
});

test('resolveDateRangeBounds handles year rollover for Last Month in January and leap-year February', () => {
  assert.deepEqual(resolveDateRangeBounds('LAST_MONTH', '2026-01-15'), {
    startDate: '2025-12-01',
    endDate: '2025-12-31',
  });

  assert.deepEqual(resolveDateRangeBounds('LAST_MONTH', '2024-03-10'), {
    startDate: '2024-02-01',
    endDate: '2024-02-29',
  });
});

test('resolveDateRangeBounds normalizes swapped custom range dates', () => {
  assert.deepEqual(resolveDateRangeBounds('CUSTOM', '2026-10-28', '2026-10-28', '2026-10-20'), {
    startDate: '2026-10-20',
    endDate: '2026-10-28',
  });
});

test('filterRecordsByDateRange filters inclusively and sorts ascending by date', () => {
  const sample = [
    { date: '2026-10-28', value: 10 },
    { date: '2026-10-25', value: 20 },
    { date: '2026-10-20', value: 30 },
    { date: '2026-09-15', value: 40 },
    { date: '2025-12-30', value: 50 },
  ];

  assert.deepEqual(
    filterRecordsByDateRange(sample, 'TODAY', '2026-10-28').map((r) => r.date),
    ['2026-10-28']
  );

  assert.deepEqual(
    filterRecordsByDateRange(sample, 'LAST_7_DAYS', '2026-10-28').map((r) => r.date),
    ['2026-10-25', '2026-10-28']
  );

  assert.deepEqual(
    filterRecordsByDateRange(sample, 'THIS_MONTH', '2026-10-28').map((r) => r.date),
    ['2026-10-20', '2026-10-25', '2026-10-28']
  );

  assert.deepEqual(
    filterRecordsByDateRange(sample, 'LAST_MONTH', '2026-10-28').map((r) => r.date),
    ['2026-09-15']
  );

  assert.deepEqual(
    filterRecordsByDateRange(sample, 'THIS_YEAR', '2026-10-28').map((r) => r.date),
    ['2026-09-15', '2026-10-20', '2026-10-25', '2026-10-28']
  );

  assert.deepEqual(
    filterRecordsByDateRange(sample, 'ALL_TIME', '2026-10-28').map((r) => r.date),
    ['2025-12-30', '2026-09-15', '2026-10-20', '2026-10-25', '2026-10-28']
  );

  assert.deepEqual(
    filterRecordsByDateRange(sample, 'CUSTOM', '2026-10-28', '2026-09-01', '2026-10-25').map(
      (r) => r.date
    ),
    ['2026-09-15', '2026-10-20', '2026-10-25']
  );
});
