import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyPriceHistoryForItem,
  collectPriceHistoryItems,
  formatLastPriceHint,
  getLatestItemPriceHint,
  normalizePriceItemIdentity,
} from './priceHistory';

test('normalizePriceItemIdentity unifies Wanni, MICH, and case-insensitive produce items', () => {
  assert.deepEqual(normalizePriceItemIdentity('var-wanni', 'Wanni Green Chilli'), {
    itemKey: 'WANNI',
    displayName: 'Wanni',
  });
  assert.deepEqual(normalizePriceItemIdentity('var-mich', 'MICH Hybrid'), {
    itemKey: 'MICH',
    displayName: 'MICH',
  });
  assert.deepEqual(normalizePriceItemIdentity('var-mango', 'Mango'), {
    itemKey: 'OTHER:mango',
    displayName: 'Mango',
  });
});

test('buildDailyPriceHistoryForItem computes exact min, max, weighted average, and spread per day', () => {
  const purchases = [
    { date: '2026-11-20', varietyId: 'var-wanni', varietyName: 'Wanni', ratePerKg: 400, netWeightKg: 100 },
    { date: '2026-11-20', varietyId: 'var-wanni', varietyName: 'Wanni', ratePerKg: 500, netWeightKg: 300 },
    // Weighted buy avg = (400*100 + 500*300)/400 = 190000/400 = 475
    { date: '2026-11-21', varietyId: 'var-wanni', varietyName: 'Wanni', ratePerKg: 520, netWeightKg: 200 },
  ];

  const sales = [
    {
      date: '2026-11-20',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 600,
      netWeightKg: 250,
      items: [
        { varietyId: 'var-wanni', varietyName: 'Wanni', ratePerKg: 580, netWeightKg: 100 },
        { varietyId: 'var-wanni', varietyName: 'Wanni', ratePerKg: 620, netWeightKg: 150 },
      ],
      // Weighted sell avg = (580*100 + 620*150)/250 = 151000/250 = 604
    },
  ];

  const points = buildDailyPriceHistoryForItem(
    { itemKey: 'WANNI', itemName: 'Wanni' },
    purchases as any,
    sales as any,
    []
  );

  assert.equal(points.length, 2);
  assert.equal(points[0].date, '2026-11-20');
  assert.deepEqual(points[0].buy, {
    min: 400,
    max: 500,
    weightedAvg: 475,
    totalKg: 400,
    count: 2,
    source: 'TRANSACTIONS',
  });
  assert.deepEqual(points[0].sell, {
    min: 580,
    max: 620,
    weightedAvg: 604,
    totalKg: 250,
    count: 2,
    source: 'TRANSACTIONS',
  });
  assert.equal(points[0].spreadWeightedAvg, 129); // 604 - 475

  assert.equal(points[1].date, '2026-11-21');
  assert.equal(points[1].buy?.weightedAvg, 520);
  assert.equal(points[1].sell, undefined);
  assert.equal(points[1].spreadWeightedAvg, null);
});

test('manual market rates fill days without transactions while actual trades remain authoritative on traded days', () => {
  const purchases = [
    { date: '2026-11-22', varietyId: 'var-mango', varietyName: 'Mango', ratePerKg: 200, netWeightKg: 10 },
  ];
  const manualRates = [
    {
      id: 'mr-1',
      date: '2026-11-21',
      itemKey: 'OTHER:mango',
      varietyId: 'var-mango',
      itemName: 'Mango',
      buyRatePerKg: 190,
      sellRatePerKg: 280,
      updatedAt: '2026-11-21T10:00:00Z',
    },
    {
      id: 'mr-2',
      date: '2026-11-22',
      itemKey: 'OTHER:mango',
      varietyId: 'var-mango',
      itemName: 'Mango',
      buyRatePerKg: 185, // Should NOT override actual buy transaction of 200
      sellRatePerKg: 310, // Should fill sell side since no sales on 2026-11-22
      updatedAt: '2026-11-22T10:00:00Z',
    },
  ];

  const points = buildDailyPriceHistoryForItem(
    { itemName: 'Mango' },
    purchases as any,
    [],
    manualRates
  );

  assert.equal(points.length, 2);
  assert.equal(points[0].date, '2026-11-21');
  assert.equal(points[0].buy?.weightedAvg, 190);
  assert.equal(points[0].buy?.source, 'MANUAL');
  assert.equal(points[0].sell?.weightedAvg, 280);
  assert.equal(points[0].spreadWeightedAvg, 90);

  assert.equal(points[1].date, '2026-11-22');
  assert.equal(points[1].buy?.weightedAvg, 200);
  assert.equal(points[1].buy?.source, 'TRANSACTIONS');
  assert.equal(points[1].sell?.weightedAvg, 310);
  assert.equal(points[1].sell?.source, 'MANUAL');
  assert.equal(points[1].spreadWeightedAvg, 110);
});

test('getLatestItemPriceHint and formatLastPriceHint return crisp 1-line Buy/Sell reference', () => {
  const purchases = [
    { date: '2026-11-20', varietyId: 'var-mich', varietyName: 'MICH', ratePerKg: 820, netWeightKg: 50 },
    { date: '2026-11-24', varietyId: 'var-mich', varietyName: 'MICH', ratePerKg: 850, netWeightKg: 100 },
  ];
  const sales = [
    {
      date: '2026-11-25',
      varietyId: 'var-mich',
      varietyName: 'MICH',
      ratePerKg: 980,
      netWeightKg: 40,
      items: [{ varietyId: 'var-mich', varietyName: 'MICH', ratePerKg: 980, netWeightKg: 40 }],
    },
  ];

  const hint = getLatestItemPriceHint({ varietyId: 'var-mich', itemName: 'MICH' }, purchases as any, sales as any, []);
  assert.ok(hint);
  assert.equal(hint.lastBuyRate, 850);
  assert.equal(hint.lastSellRate, 980);
  assert.equal(formatLastPriceHint(hint), 'Last: Buy Rs. 850/kg • Sell Rs. 980/kg');

  assert.equal(
    formatLastPriceHint(getLatestItemPriceHint({ itemName: 'Dragonfruit' }, purchases as any, sales as any, [])),
    null
  );
});

test('collectPriceHistoryItems places Wanni and MICH first followed by deduplicated produce items', () => {
  const items = collectPriceHistoryItems(
    [{ id: 'var-wanni', name: 'Wanni' }, { id: 'var-mich', name: 'MICH' }],
    [{ varietyId: 'var-mango', varietyName: 'Mango' }],
    [{ varietyId: 'var-beans', varietyName: 'Beans', items: [] }],
    [{ itemKey: 'OTHER:mango', varietyId: 'var-mango', itemName: 'mango' }]
  );

  assert.deepEqual(
    items.map((i) => i.itemName),
    ['Wanni', 'MICH', 'Beans', 'Mango']
  );
});
