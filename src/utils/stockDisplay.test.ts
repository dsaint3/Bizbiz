import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStockAgeDays,
  getStockAgeSeverity,
  classifyStockItemKind,
  buildStockTileGroups,
  buildCropStockCards,
  getLastSellingPriceForItem,
  collectKnownOtherItemNames,
} from './stockDisplay';
import { BuyerSale, ChiliVariety, FarmerPurchase, StockLot } from '../types';

const BASE_VARIETIES: ChiliVariety[] = [
  {
    id: 'var-wanni',
    name: 'Wanni',
    localName: 'Wanni Green Chilli',
    grade: 'Grade A (Fresh Green)',
    bagsInStock: 0,
    netKgInStock: 0,
    avgCostPerKg: 0,
    benchmarkMarketRate: 580,
  },
  {
    id: 'var-mich',
    name: 'MICH',
    localName: 'MICH Hybrid Green',
    grade: 'Thin Spicy Green',
    bagsInStock: 0,
    netKgInStock: 0,
    avgCostPerKg: 0,
    benchmarkMarketRate: 660,
  },
];

test('calculateStockAgeDays and getStockAgeSeverity handle 0-4 neutral, 5-9 amber, and 10+ red thresholds', () => {
  assert.equal(calculateStockAgeDays('2026-11-27', '2026-11-27'), 0);
  assert.equal(calculateStockAgeDays('2026-11-23', '2026-11-27'), 4);
  assert.equal(calculateStockAgeDays('2026-11-22', '2026-11-27'), 5);
  assert.equal(calculateStockAgeDays('2026-11-18', '2026-11-27'), 9);
  assert.equal(calculateStockAgeDays('2026-11-17', '2026-11-27'), 10);
  assert.equal(calculateStockAgeDays('2026-11-10', '2026-11-27'), 17);

  // Future or missing/invalid dates clamp safely to 0
  assert.equal(calculateStockAgeDays('2026-12-01', '2026-11-27'), 0);
  assert.equal(calculateStockAgeDays(undefined, '2026-11-27'), 0);
  assert.equal(calculateStockAgeDays('invalid-date', '2026-11-27'), 0);

  assert.equal(getStockAgeSeverity(0), 'neutral');
  assert.equal(getStockAgeSeverity(4), 'neutral');
  assert.equal(getStockAgeSeverity(5), 'amber');
  assert.equal(getStockAgeSeverity(9), 'amber');
  assert.equal(getStockAgeSeverity(10), 'red');
  assert.equal(getStockAgeSeverity(25), 'red');
});

test('classifyStockItemKind identifies Wanni, MICH, and other items cleanly', () => {
  assert.equal(classifyStockItemKind('var-wanni', 'Wanni'), 'WANNI');
  assert.equal(classifyStockItemKind('var-custom', 'Wanni Green Chilli'), 'WANNI');
  assert.equal(classifyStockItemKind('var-mich', 'MICH'), 'MICH');
  assert.equal(classifyStockItemKind('var-custom', 'mich hybrid'), 'MICH');
  assert.equal(classifyStockItemKind('var-mango', 'Mango'), 'OTHER');
  assert.equal(classifyStockItemKind('', 'Beans'), 'OTHER');
});

test('buildStockTileGroups keeps each purchase price batch separate and splits Chilli from other bought items', () => {
  const lots: StockLot[] = [
    {
      id: 'l1',
      invoiceNo: 'FP-1',
      date: '2026-11-27',
      farmerName: 'A',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 510,
      initialBags: 10,
      remainingBags: 10,
      initialWeightKg: 400,
      remainingWeightKg: 400,
    },
    {
      id: 'l2',
      invoiceNo: 'FP-2',
      date: '2026-11-22', // 5 days -> amber
      farmerName: 'B',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 475,
      initialBags: 15,
      remainingBags: 15,
      initialWeightKg: 600,
      remainingWeightKg: 600,
    },
    {
      id: 'l3',
      invoiceNo: 'FP-3',
      date: '2026-11-15', // 12 days -> red
      farmerName: 'C',
      varietyId: 'var-mich',
      varietyName: 'MICH',
      ratePerKg: 560,
      initialBags: 20,
      remainingBags: 20,
      initialWeightKg: 800,
      remainingWeightKg: 800,
    },
    {
      id: 'l4',
      invoiceNo: 'FP-4',
      date: '2026-11-26', // 1 day -> neutral
      farmerName: 'D',
      varietyId: 'var-mango',
      varietyName: 'Mango',
      ratePerKg: 240,
      initialBags: 5,
      remainingBags: 5,
      initialWeightKg: 120,
      remainingWeightKg: 120,
    },
    {
      id: 'l5',
      invoiceNo: 'FP-5',
      date: '2026-11-22', // 5 days -> amber
      farmerName: 'E',
      varietyId: 'var-mango',
      varietyName: 'Mango',
      ratePerKg: 210,
      initialBags: 4,
      remainingBags: 4,
      initialWeightKg: 95,
      remainingWeightKg: 95,
    },
    {
      id: 'l6',
      invoiceNo: 'FP-6',
      date: '2026-11-16', // 11 days -> red
      farmerName: 'F',
      varietyId: 'var-beans',
      varietyName: 'Beans',
      ratePerKg: 350,
      initialBags: 2,
      remainingBags: 2,
      initialWeightKg: 60,
      remainingWeightKg: 60,
    },
    {
      id: 'l-sold-out',
      invoiceNo: 'FP-7',
      date: '2026-11-10',
      farmerName: 'G',
      varietyId: 'var-lime',
      varietyName: 'Lime',
      ratePerKg: 300,
      initialBags: 2,
      remainingBags: 0,
      initialWeightKg: 50,
      remainingWeightKg: 0,
    },
  ];

  const { chilliTiles, otherTiles } = buildStockTileGroups(BASE_VARIETIES, lots, '2026-11-27');

  assert.equal(chilliTiles.length, 3);
  assert.equal(chilliTiles[0].itemName, 'Wanni');
  assert.equal(chilliTiles[0].ratePerKg, 510);
  assert.equal(chilliTiles[0].ageSeverity, 'neutral');
  assert.equal(chilliTiles[1].itemName, 'Wanni');
  assert.equal(chilliTiles[1].ratePerKg, 475);
  assert.equal(chilliTiles[1].ageDays, 5);
  assert.equal(chilliTiles[1].ageSeverity, 'amber');
  assert.equal(chilliTiles[2].itemName, 'MICH');
  assert.equal(chilliTiles[2].ageDays, 12);
  assert.equal(chilliTiles[2].ageSeverity, 'red');

  // Sold out Lime should not appear; Mango has 2 separate price-batch tiles + Beans has 1 tile
  assert.equal(otherTiles.length, 3);
  assert.equal(otherTiles[0].itemName, 'Beans');
  assert.equal(otherTiles[0].ageSeverity, 'red');
  assert.equal(otherTiles[1].itemName, 'Mango');
  assert.equal(otherTiles[1].ratePerKg, 240);
  assert.equal(otherTiles[2].itemName, 'Mango');
  assert.equal(otherTiles[2].ratePerKg, 210);
  assert.equal(otherTiles[2].ageSeverity, 'amber');
});

test('buildStockTileGroups handles legacy/partial stock entries safely without crashing', () => {
  const legacyLots = [
    {
      id: 'legacy-1',
      varietyId: 'var-tomato',
      // missing varietyName, date, remainingBags, ratePerKg
      initialWeightKg: 45,
    },
  ] as unknown as StockLot[];

  const { chilliTiles, otherTiles } = buildStockTileGroups(BASE_VARIETIES, legacyLots, '2026-11-27');
  // Empty Wanni & MICH placeholders render safely
  assert.equal(chilliTiles.length, 2);
  assert.equal(chilliTiles[0].isEmptyPlaceholder, true);
  assert.equal(chilliTiles[1].isEmptyPlaceholder, true);

  // Legacy Tomato renders with sensible defaults
  assert.equal(otherTiles.length, 1);
  assert.equal(otherTiles[0].itemName, 'tomato');
  assert.equal(otherTiles[0].remainingWeightKg, 45);
  assert.equal(otherTiles[0].ratePerKg, 0);
  assert.equal(otherTiles[0].ageDays, 0);
  assert.equal(otherTiles[0].ageSeverity, 'neutral');
});

test('getLastSellingPriceForItem pre-fills last used selling price across line items or falls back to benchmark', () => {
  const sales: Pick<BuyerSale, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'items'>[] = [
    {
      date: '2026-11-27',
      varietyId: 'var-multi',
      varietyName: 'Mango & Wanni (Both)',
      ratePerKg: 400,
      items: [
        {
          varietyId: 'var-mango',
          varietyName: 'Mango',
          bagsCount: 0,
          netWeightKg: 2,
          ratePerKg: 360,
          costBasisPerKg: 240,
          lineTotal: 720,
          lineGrossProfit: 240,
        },
        {
          varietyId: 'var-wanni',
          varietyName: 'Wanni',
          bagsCount: 1,
          netWeightKg: 40,
          ratePerKg: 615,
          costBasisPerKg: 510,
          lineTotal: 24600,
          lineGrossProfit: 4200,
        },
      ],
    },
  ];

  assert.equal(getLastSellingPriceForItem(sales, 'var-mango', 'Mango', 0), 360);
  assert.equal(getLastSellingPriceForItem(sales, 'var-wanni', 'Wanni', 580), 615);
  assert.equal(getLastSellingPriceForItem(sales, 'var-mich', 'MICH', 660), 660);
  assert.equal(getLastSellingPriceForItem(sales, 'var-beans', 'Beans', 0), '');
});

test('collectKnownOtherItemNames deduplicates non-Chilli item names case-insensitively', () => {
  const varieties: Pick<ChiliVariety, 'id' | 'name'>[] = [
    { id: 'var-wanni', name: 'Wanni' },
    { id: 'var-mich', name: 'MICH' },
    { id: 'var-mango', name: 'Mango' },
  ];
  const lots = [
    { varietyId: 'var-mango', varietyName: 'mango' },
    { varietyId: 'var-beans', varietyName: 'Beans' },
  ];
  const purchases: Pick<FarmerPurchase, 'varietyId' | 'varietyName'>[] = [
    { varietyId: 'var-tomato', varietyName: 'Tomato' },
    { varietyId: 'var-beans', varietyName: 'beans' },
  ];

  const names = collectKnownOtherItemNames(varieties, lots, purchases);
  assert.deepEqual(names, ['Beans', 'Mango', 'Tomato']);
});

test('buildCropStockCards collapses multiple purchase prices into one card per crop with summed totals and batch list', () => {
  const lots: StockLot[] = [
    {
      id: 'w1',
      invoiceNo: 'FP-1',
      date: '2026-11-27',
      farmerName: 'A',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 510,
      initialBags: 1,
      remainingBags: 1,
      initialWeightKg: 5,
      remainingWeightKg: 5,
    },
    {
      id: 'w2',
      invoiceNo: 'FP-2',
      date: '2026-11-22', // 5 days -> amber
      farmerName: 'B',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 475,
      initialBags: 1,
      remainingBags: 1,
      initialWeightKg: 3,
      remainingWeightKg: 3,
    },
    {
      id: 'm1',
      invoiceNo: 'FP-3',
      date: '2026-11-27',
      farmerName: 'C',
      varietyId: 'var-mango',
      varietyName: 'Mango',
      ratePerKg: 240,
      initialBags: 0,
      remainingBags: 0,
      initialWeightKg: 10,
      remainingWeightKg: 10,
    },
    {
      id: 'm2',
      invoiceNo: 'FP-4',
      date: '2026-11-16', // 11 days -> red
      farmerName: 'D',
      varietyId: 'var-mango',
      varietyName: 'Mango',
      ratePerKg: 210,
      initialBags: 0,
      remainingBags: 0,
      initialWeightKg: 4.5,
      remainingWeightKg: 4.5,
    },
    {
      id: 'empty-lime',
      invoiceNo: 'FP-5',
      date: '2026-11-10',
      farmerName: 'E',
      varietyId: 'var-lime',
      varietyName: 'Lime',
      ratePerKg: 300,
      initialBags: 0,
      remainingBags: 0,
      initialWeightKg: 20,
      remainingWeightKg: 0,
    },
  ];

  const cards = buildCropStockCards(BASE_VARIETIES, lots, '2026-11-27');
  assert.deepEqual(
    cards.map((c) => c.itemName),
    ['Wanni', 'MICH', 'Mango']
  );

  // Wanni collapses 2 price batches into 1 card with summed 8 kg
  assert.equal(cards[0].totalWeightKg, 8);
  assert.equal(cards[0].totalBags, 2);
  assert.equal(cards[0].totalValue, 5 * 510 + 3 * 475);
  assert.equal(cards[0].activeBatches.length, 2);
  assert.equal(cards[0].activeBatches[0].ratePerKg, 510);
  assert.equal(cards[0].activeBatches[0].ageDays, 0);
  assert.equal(cards[0].activeBatches[1].ratePerKg, 475);
  assert.equal(cards[0].activeBatches[1].ageDays, 5);
  assert.equal(cards[0].activeBatches[1].ageSeverity, 'amber');

  // MICH has 0 stock -> still 1 card with empty batches
  assert.equal(cards[1].totalWeightKg, 0);
  assert.equal(cards[1].activeBatches.length, 0);

  // Mango collapses 2 price batches into 1 card with summed 14.5 kg
  assert.equal(cards[2].totalWeightKg, 14.5);
  assert.equal(cards[2].activeBatches.length, 2);
  assert.equal(cards[2].activeBatches[1].ageSeverity, 'red');
});

test('buildCropStockCards returns Wanni and MICH cards when warehouse is empty', () => {
  const cards = buildCropStockCards(BASE_VARIETIES, [], '2026-11-27');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].itemName, 'Wanni');
  assert.equal(cards[0].totalWeightKg, 0);
  assert.equal(cards[1].itemName, 'MICH');
  assert.equal(cards[1].totalWeightKg, 0);
});

test('buildStockTileGroups and buildCropStockCards merge same-price batches across different dates while keeping distinct prices separate', () => {
  const lots: StockLot[] = [
    {
      id: 'lot-w1',
      invoiceNo: 'FP-101',
      date: '2026-11-20', // 7 days -> amber
      farmerName: 'Farmer A',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 500,
      initialBags: 1,
      remainingBags: 1,
      initialWeightKg: 5,
      remainingWeightKg: 5,
    },
    {
      id: 'lot-w2',
      invoiceNo: 'FP-102',
      date: '2026-11-27', // 0 days -> neutral, same Rs. 500/kg
      farmerName: 'Farmer B',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 500,
      initialBags: 0,
      remainingBags: 0,
      initialWeightKg: 2.5,
      remainingWeightKg: 2.5,
    },
    {
      id: 'lot-w3',
      invoiceNo: 'FP-103',
      date: '2026-11-27',
      farmerName: 'Farmer C',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 520,
      initialBags: 1,
      remainingBags: 1,
      initialWeightKg: 4,
      remainingWeightKg: 4,
    },
  ];

  const cards = buildCropStockCards(BASE_VARIETIES, lots, '2026-11-27');
  const wanni = cards.find((c) => c.itemName === 'Wanni')!;
  assert.equal(wanni.totalWeightKg, 11.5);
  assert.equal(wanni.activeBatches.length, 2);

  const merged500 = wanni.activeBatches.find((b) => b.ratePerKg === 500)!;
  assert.equal(merged500.remainingWeightKg, 7.5);
  assert.equal(merged500.batchCount, 2);
  assert.deepEqual(merged500.lotIds, ['lot-w1', 'lot-w2']);
  assert.equal(merged500.purchaseDate, '2026-11-20'); // oldest purchase date retained
  assert.equal(merged500.ageDays, 7);
  assert.equal(merged500.ageSeverity, 'amber');

  const batch520 = wanni.activeBatches.find((b) => b.ratePerKg === 520)!;
  assert.equal(batch520.remainingWeightKg, 4);
  assert.equal(batch520.batchCount, 1);
});


