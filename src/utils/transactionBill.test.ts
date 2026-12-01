import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateBuyBillAcrossItems,
  buildSellCatalog,
  computeBuyBillSummary,
  computeBuyLineTotal,
  computeSellBillSummary,
  getRemainingAvailableForLotOnLine,
  groupSellLinesForSaleSubmission,
} from './transactionBill';
import { ChiliVariety, StockLot } from '../types';

test('computeBuyLineTotal calculates exact rounded line amounts including fractional weights', () => {
  assert.equal(computeBuyLineTotal(100, 520), 52000);
  assert.equal(computeBuyLineTotal(0.25, 480), 120);
  assert.equal(computeBuyLineTotal(0.1, 350), 35);
  assert.equal(computeBuyLineTotal(12.5, 220), 2750);
});

test('computeBuyBillSummary and allocateBuyBillAcrossItems handle mixed Chilli + produce bills with split payment and fees', () => {
  const summary = computeBuyBillSummary(
    [
      { rowId: 'r1', itemName: 'Wanni', varietyId: 'var-wanni', weightKg: 100, ratePerKg: 500, bagsCount: 2 },
      { rowId: 'r2', itemName: 'Mango', varietyId: 'var-mango', weightKg: 50, ratePerKg: 200, bagsCount: 0 },
    ],
    500, // labor
    500, // scale
    'SPLIT',
    25000
  );

  assert.equal(summary.totalWeightKg, 150);
  assert.equal(summary.subtotalGross, 60000);
  assert.equal(summary.totalFees, 1000);
  assert.equal(summary.netTotalPayable, 59000);
  assert.equal(summary.actualCashPaid, 25000);
  assert.equal(summary.unpaidPayable, 34000);

  const allocated = allocateBuyBillAcrossItems(summary);
  assert.equal(allocated.length, 2);

  const sumLabor = allocated.reduce((a, l) => a + l.unloadingLaborFee, 0);
  const sumScale = allocated.reduce((a, l) => a + l.weighScaleFee, 0);
  const sumCash = allocated.reduce((a, l) => a + l.netCashPaidToFarmer, 0);
  const sumUnpaid = allocated.reduce((a, l) => a + l.unpaidPayableToFarmer, 0);

  assert.equal(sumLabor, 500);
  assert.equal(sumScale, 500);
  assert.equal(sumCash, 25000);
  assert.equal(sumUnpaid, 34000);
});

test('buildSellCatalog hides 0 kg varieties and 0 kg batches by default and reveals them when toggled', () => {
  const varieties: ChiliVariety[] = [
    {
      id: 'var-wanni',
      name: 'Wanni',
      localName: 'Wanni',
      grade: 'Grade A (Fresh Green)',
      bagsInStock: 4,
      netKgInStock: 160,
      avgCostPerKg: 500,
      benchmarkMarketRate: 620,
    },
    {
      id: 'var-mich',
      name: 'MICH',
      localName: 'MICH',
      grade: 'Medium Green',
      bagsInStock: 0,
      netKgInStock: 0,
      avgCostPerKg: 480,
      benchmarkMarketRate: 590,
    },
    {
      id: 'var-mango',
      name: 'Mango',
      localName: 'Mango',
      grade: 'Commercial Green',
      bagsInStock: 0,
      netKgInStock: 20,
      avgCostPerKg: 180,
      benchmarkMarketRate: 0,
    },
  ];

  const lots: StockLot[] = [
    {
      id: 'lot-w1',
      invoiceNo: 'FP-101',
      date: '2026-11-30',
      farmerName: 'Bandara',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 500,
      initialBags: 4,
      remainingBags: 4,
      initialWeightKg: 160,
      remainingWeightKg: 160,
    },
    {
      id: 'lot-w0',
      invoiceNo: 'FP-090',
      date: '2026-11-28',
      farmerName: 'Silva',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 470,
      initialBags: 2,
      remainingBags: 0,
      initialWeightKg: 80,
      remainingWeightKg: 0,
    },
    {
      id: 'lot-m0',
      invoiceNo: 'FP-088',
      date: '2026-11-27',
      farmerName: 'Perera',
      varietyId: 'var-mich',
      varietyName: 'MICH',
      ratePerKg: 480,
      initialBags: 2,
      remainingBags: 0,
      initialWeightKg: 90,
      remainingWeightKg: 0,
    },
    {
      id: 'lot-mango-1',
      invoiceNo: 'FP-105',
      date: '2026-11-30',
      farmerName: 'Market',
      varietyId: 'var-mango',
      varietyName: 'Mango',
      ratePerKg: 180,
      initialBags: 0,
      remainingBags: 0,
      initialWeightKg: 20,
      remainingWeightKg: 20,
    },
  ];

  const defaultCatalog = buildSellCatalog(varieties, lots, false);
  assert.equal(defaultCatalog.items.length, 2); // MICH (0 kg) hidden
  assert.equal(defaultCatalog.items[0].displayName, 'Wanni');
  assert.equal(defaultCatalog.items[0].activeLots.length, 1); // 0 kg lot-w0 hidden
  assert.equal(defaultCatalog.items[1].displayName, 'Mango');
  assert.equal(defaultCatalog.emptyItemCount, 1);
  assert.equal(defaultCatalog.emptyBatchCount, 2);

  const expandedCatalog = buildSellCatalog(varieties, lots, true);
  assert.equal(expandedCatalog.items.length, 3);
  assert.equal(expandedCatalog.items[2].displayName, 'MICH');
  assert.equal(expandedCatalog.items[2].isEmpty, true);
});

test('getRemainingAvailableForLotOnLine, computeSellBillSummary, and groupSellLinesForSaleSubmission handle multi-item & split-batch sales accurately', () => {
  const baseLines = [
    {
      rowId: 's1',
      varietyId: 'var-wanni',
      lotId: 'lot-w1',
      weightKg: 10,
      sellRatePerKg: 620,
      buyRatePerKg: 500,
      bagsCount: 0,
      maxLotWeightKg: 15,
    },
    {
      rowId: 's2',
      varietyId: 'var-wanni',
      lotId: 'lot-w1',
      weightKg: 2,
      sellRatePerKg: 650,
      buyRatePerKg: 500,
      bagsCount: 0,
      maxLotWeightKg: 15,
    },
    {
      rowId: 's3',
      varietyId: 'var-mango',
      lotId: 'lot-mango-1',
      weightKg: 0.25, // 250g chip
      sellRatePerKg: 300,
      buyRatePerKg: 180,
      bagsCount: 0,
      maxLotWeightKg: 20,
    },
  ];

  const remainingForS2 = getRemainingAvailableForLotOnLine(15, 'lot-w1', baseLines, 's2');
  assert.equal(remainingForS2, 5);

  const summary = computeSellBillSummary(baseLines, 'FULL_CASH', 0);
  assert.equal(summary.hasOverflow, false);
  assert.equal(summary.hasMissingRate, false);
  assert.equal(summary.totalWeightKg, 12.25);
  assert.equal(summary.totalAmount, 6200 + 1300 + 75);
  assert.equal(summary.totalCost, 5000 + 1000 + 45);
  assert.equal(summary.totalProfit, 1530);

  const grouped = groupSellLinesForSaleSubmission(summary.lines);
  assert.equal(grouped.length, 3); // Wanni@620, Wanni@650, Mango@300
  assert.equal(grouped[2].netWeightKg, 0.25);

  // Exceeding cumulative lot capacity across two rows triggers overflow
  const overflowSummary = computeSellBillSummary(
    [
      ...baseLines.slice(0, 1),
      { ...baseLines[1], weightKg: 6 }, // 10 + 6 = 16 > 15
    ],
    'FULL_CASH',
    0
  );
  assert.equal(overflowSummary.hasOverflow, true);
});
