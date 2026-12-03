import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shiftIsoDate,
  getSavedBuyingRateForItem,
  getSavedSellingRateForItem,
  getDefaultSellingRateForItem,
  collectBuyingRateCatalogItems,
  computeDayActivitySummary,
} from './todayDashboard';
import {
  BuyerSale,
  CashTransaction,
  ChiliVariety,
  FarmerPurchase,
  ManualMarketRateEntry,
  ShrinkageLog,
  StockLot,
} from '../types';

test('shiftIsoDate shifts calendar dates cleanly across month and year boundaries', () => {
  assert.equal(shiftIsoDate('2026-11-30', 1), '2026-12-01');
  assert.equal(shiftIsoDate('2026-12-01', -1), '2026-11-30');
  assert.equal(shiftIsoDate('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftIsoDate('2024-02-28', 1), '2024-02-29');
});

test('getSavedBuyingRateForItem returns today saved buying rate and respects item normalization', () => {
  const rates: ManualMarketRateEntry[] = [
    {
      id: 'mkt-WANNI-2026-11-30',
      date: '2026-11-30',
      itemKey: 'WANNI',
      varietyId: 'var-wanni',
      itemName: 'Wanni',
      buyRatePerKg: 515,
      sellRatePerKg: 600,
      updatedAt: '2026-11-30T08:00:00.000Z',
    },
    {
      id: 'mkt-OTHER:mango-2026-11-30',
      date: '2026-11-30',
      itemKey: 'OTHER:mango',
      itemName: 'Mango',
      buyRatePerKg: 210,
      updatedAt: '2026-11-30T08:05:00.000Z',
    },
    {
      id: 'mkt-WANNI-2026-11-29',
      date: '2026-11-29',
      itemKey: 'WANNI',
      varietyId: 'var-wanni',
      itemName: 'Wanni',
      buyRatePerKg: 490,
      updatedAt: '2026-11-29T08:00:00.000Z',
    },
  ];

  assert.equal(
    getSavedBuyingRateForItem('2026-11-30', { varietyId: 'var-wanni', itemName: 'Wanni' }, rates),
    515
  );
  assert.equal(
    getSavedBuyingRateForItem('2026-11-30', { itemName: 'mango' }, rates),
    210
  );
  assert.equal(
    getSavedBuyingRateForItem('2026-11-30', { varietyId: 'var-mich', itemName: 'MICH' }, rates),
    undefined
  );
  assert.equal(
    getSavedBuyingRateForItem('2026-11-29', { varietyId: 'var-wanni', itemName: 'Wanni' }, rates),
    490
  );
});

test('collectBuyingRateCatalogItems puts Wanni and MICH first, includes active produce & rated items', () => {
  const varieties: Pick<ChiliVariety, 'id' | 'name' | 'netKgInStock'>[] = [
    { id: 'var-wanni', name: 'Wanni', netKgInStock: 100 },
    { id: 'var-mich', name: 'MICH', netKgInStock: 0 },
    { id: 'var-mango', name: 'Mango', netKgInStock: 50 },
    { id: 'var-old-beans', name: 'Beans', netKgInStock: 0 },
  ];
  const lots: Pick<StockLot, 'varietyId' | 'varietyName' | 'remainingWeightKg'>[] = [
    { varietyId: 'var-mango', varietyName: 'Mango', remainingWeightKg: 50 },
  ];
  const rates: ManualMarketRateEntry[] = [
    {
      id: 'mkt-WANNI-2026-11-30',
      date: '2026-11-30',
      itemKey: 'WANNI',
      varietyId: 'var-wanni',
      itemName: 'Wanni',
      buyRatePerKg: 505,
      updatedAt: '2026-11-30T09:00:00.000Z',
    },
    {
      id: 'mkt-OTHER:lime-2026-11-30',
      date: '2026-11-30',
      itemKey: 'OTHER:lime',
      itemName: 'Lime',
      buyRatePerKg: 320,
      updatedAt: '2026-11-30T09:05:00.000Z',
    },
  ];

  const items = collectBuyingRateCatalogItems('2026-11-30', varieties, lots, [], rates);
  assert.deepEqual(
    items.map((i) => i.itemName),
    ['Wanni', 'MICH', 'Lime', 'Mango']
  );
  assert.equal(items[0].savedRatePerKg, 505);
  assert.equal(items[2].savedRatePerKg, 320);
  assert.equal(items[3].inStockKg, 50);
});

test('computeDayActivitySummary aggregates bought, sold, expenses, spoilage, and itemized lines accurately', () => {
  const purchases: FarmerPurchase[] = [
    {
      id: 'p1',
      invoiceNo: 'FP-1',
      date: '2026-11-30',
      farmerName: 'K. Bandara',
      phone: '',
      village: '',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      bagsCount: 5,
      grossWeightKg: 200,
      tarePerBagKg: 0,
      netWeightKg: 200,
      ratePerKg: 500,
      totalGrossAmount: 100000,
      unloadingLaborFee: 0,
      weighScaleFee: 0,
      netCashPaidToFarmer: 100000,
      paymentStatus: 'PAID',
      unpaidPayableToFarmer: 0,
    },
    {
      id: 'p2',
      invoiceNo: 'FP-2',
      date: '2026-11-29',
      farmerName: 'Old Farmer',
      phone: '',
      village: '',
      varietyId: 'var-mich',
      varietyName: 'MICH',
      bagsCount: 2,
      grossWeightKg: 100,
      tarePerBagKg: 0,
      netWeightKg: 100,
      ratePerKg: 550,
      totalGrossAmount: 55000,
      unloadingLaborFee: 0,
      weighScaleFee: 0,
      netCashPaidToFarmer: 55000,
      paymentStatus: 'PAID',
      unpaidPayableToFarmer: 0,
    },
  ];

  const sales: BuyerSale[] = [
    {
      id: 's1',
      invoiceNo: 'INV-1',
      date: '2026-11-30',
      buyerName: 'Walk-in Cash',
      buyerPhone: '',
      items: [
        {
          varietyId: 'var-wanni',
          varietyName: 'Wanni',
          bagsCount: 1,
          netWeightKg: 50,
          ratePerKg: 590,
          costBasisPerKg: 500,
          lineTotal: 29500,
          lineGrossProfit: 4500,
        },
        {
          varietyId: 'var-mango',
          varietyName: 'Mango',
          bagsCount: 0,
          netWeightKg: 20,
          ratePerKg: 300,
          costBasisPerKg: 200,
          lineTotal: 6000,
          lineGrossProfit: 2000,
        },
      ],
      varietyId: 'var-wanni',
      varietyName: 'Wanni + Mango',
      bagsCount: 1,
      netWeightKg: 70,
      ratePerKg: 507.14,
      totalAmount: 35500,
      costBasisPerKg: 414.29,
      grossProfit: 6500,
      cashReceivedNow: 35500,
      creditAmount: 0,
      dueDate: '2026-11-30',
      status: 'PAID',
      paymentHistory: [],
    },
  ];

  const txs: CashTransaction[] = [
    {
      id: 'tx-exp-1',
      date: '2026-11-30',
      time: '10:00 AM',
      type: 'OPERATING_EXPENSE',
      category: 'Transport',
      amount: 1500,
      description: 'Lorry diesel',
      paymentMode: 'CASH_DRAWER',
    },
    {
      id: 'tx-exp-old',
      date: '2026-11-29',
      time: '10:00 AM',
      type: 'OPERATING_EXPENSE',
      category: 'Food',
      amount: 900,
      description: 'Lunch',
      paymentMode: 'CASH_DRAWER',
    },
  ];

  const spoilage: ShrinkageLog[] = [
    {
      id: 'sp-1',
      date: '2026-11-30',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      lostKg: 2,
      reason: 'SPOILAGE_LOSS',
      estimatedCostLoss: 1000,
    },
    {
      id: 'sh-moisture-1',
      date: '2026-11-30',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      lostKg: 1.5,
      reason: 'DRYING_MOISTURE_LOSS',
      estimatedCostLoss: 750,
    },
  ];

  const summary = computeDayActivitySummary('2026-11-30', purchases, sales, txs, spoilage);
  assert.equal(summary.boughtKg, 200);
  assert.equal(summary.boughtTotal, 100000);
  assert.equal(summary.soldKg, 70);
  assert.equal(summary.soldRevenue, 35500);
  assert.equal(summary.cashExpensesTotal, 1500);
  assert.equal(summary.spoilageLosses, 1750);
  assert.equal(summary.expensesTotal, 3250); // 1500 cash + 1750 non-cash moisture/spoilage loss
  assert.equal(summary.grossProfit, 6500);
  assert.equal(summary.netProfit, 3250); // 6500 - 3250 (subtracted ONLY ONCE)
  assert.equal(summary.boughtLines.length, 1);
  assert.equal(summary.soldLines.length, 2);
  assert.equal(summary.boughtByCrop.length, 1);
  assert.equal(summary.boughtByCrop[0].itemName, 'Wanni');
  assert.equal(summary.boughtByCrop[0].weightKg, 200);
  assert.equal(summary.soldByCrop.length, 2);
  assert.equal(summary.soldByCrop[0].itemName, 'Wanni');
  assert.equal(summary.soldByCrop[0].profit, 4500);
  assert.equal(summary.soldByCrop[1].itemName, 'Mango');
  assert.equal(summary.soldByCrop[1].profit, 2000);
  assert.equal(summary.expenseLines.length, 3);
  assert.equal(summary.expenseLines[0].isNonCash, false);
  assert.equal(summary.expenseLines[1].isNonCash, true);
  assert.equal(summary.expenseLines[2].isNonCash, true);
});

test('getSavedSellingRateForItem and getDefaultSellingRateForItem prioritize today sell rate while preserving past sales and benchmark fallbacks', () => {
  const rates: ManualMarketRateEntry[] = [
    {
      id: 'mkt-WANNI-2026-11-30',
      date: '2026-11-30',
      itemKey: 'WANNI',
      varietyId: 'var-wanni',
      itemName: 'Wanni',
      sellRatePerKg: 640,
      updatedAt: '2026-11-30T08:00:00.000Z',
    },
    {
      id: 'mkt-OTHER:lf-2026-11-29',
      date: '2026-11-29',
      itemKey: 'OTHER:lf',
      itemName: 'LF',
      sellRatePerKg: 260,
      updatedAt: '2026-11-29T08:00:00.000Z',
    },
  ];
  const pastSales: Pick<BuyerSale, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'items'>[] = [
    {
      date: '2026-11-28',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 595,
      items: [],
    },
  ];

  assert.equal(
    getSavedSellingRateForItem('2026-11-30', { varietyId: 'var-wanni', itemName: 'Wanni' }, rates),
    640
  );
  // Today's Default Sell Rate overrides older sales without mutating them
  assert.equal(
    getDefaultSellingRateForItem('2026-11-30', { varietyId: 'var-wanni', itemName: 'Wanni' }, rates, pastSales, 580),
    640
  );
  // Latest manual sell rate carries forward as hint if today is blank
  assert.equal(
    getDefaultSellingRateForItem('2026-11-30', { itemName: 'LF' }, rates, pastSales, 0),
    260
  );
  // Benchmark fallback when neither manual rate nor past sales exist
  assert.equal(
    getDefaultSellingRateForItem('2026-11-30', { varietyId: 'var-mich', itemName: 'MICH' }, rates, pastSales, 660),
    660
  );

  // Catalog includes items that only have sellRatePerKg saved today
  const catalog = collectBuyingRateCatalogItems(
    '2026-11-30',
    [{ id: 'var-wanni', name: 'Wanni', netKgInStock: 0, benchmarkMarketRate: 580 }],
    [],
    [],
    [
      ...rates,
      {
        id: 'mkt-OTHER:breadfruit-2026-11-30',
        date: '2026-11-30',
        itemKey: 'OTHER:breadfruit',
        itemName: 'BreadFruit',
        sellRatePerKg: 180,
        updatedAt: '2026-11-30T09:00:00.000Z',
      },
    ],
    [],
    pastSales
  );
  const bf = catalog.find((c) => c.itemName === 'BreadFruit');
  assert.ok(bf);
  assert.equal(bf.savedSellRatePerKg, 180);
});

