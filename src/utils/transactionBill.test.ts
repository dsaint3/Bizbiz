import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateBuyBillAcrossItems,
  buildSellCatalog,
  buildSellPriceBatchGroups,
  computeBuyBillSummary,
  computeBuyLineTotal,
  computeSellBillSummary,
  getExistingWarehouseStockKg,
  getRemainingAvailableForLotOnLine,
  groupResolvedSellLinesForSaleSubmission,
  groupSellLinesForSaleSubmission,
  recalculateRowOnRateChange,
  recalculateRowOnTotalChange,
  recalculateRowOnWeightChange,
  resolveSellCartSummary,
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

test('buildSellPriceBatchGroups combines same-buy-price lots and resolveSellCartSummary allows FIFO multi-batch selling across mixed prices', () => {
  const varieties: ChiliVariety[] = [
    {
      id: 'var-wanni',
      name: 'Wanni',
      localName: 'Wanni',
      grade: 'Grade A (Fresh Green)',
      bagsInStock: 6,
      netKgInStock: 243,
      avgCostPerKg: 508.23,
      benchmarkMarketRate: 650,
    },
  ];
  const lots: StockLot[] = [
    {
      id: 'lot-w1',
      invoiceNo: 'FP-101',
      date: '2026-11-28',
      farmerName: 'Bandara',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 500,
      initialBags: 2,
      remainingBags: 2,
      initialWeightKg: 50,
      remainingWeightKg: 50,
    },
    {
      id: 'lot-w2',
      invoiceNo: 'FP-102',
      date: '2026-11-29',
      farmerName: 'Silva',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 500,
      initialBags: 2,
      remainingBags: 2,
      initialWeightKg: 93,
      remainingWeightKg: 93,
    },
    {
      id: 'lot-w3',
      invoiceNo: 'FP-103',
      date: '2026-11-30',
      farmerName: 'Perera',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 520,
      initialBags: 2,
      remainingBags: 2,
      initialWeightKg: 100,
      remainingWeightKg: 100,
    },
  ];

  const catalog = buildSellCatalog(varieties, lots, false);
  const wanniGroups = buildSellPriceBatchGroups(catalog.items[0].activeLots);

  // Two batches at Rs. 500/kg combine into 143 kg; Rs. 520/kg remains separate (100 kg)
  assert.equal(wanniGroups.length, 2);
  assert.equal(wanniGroups[0].ratePerKg, 500);
  assert.equal(wanniGroups[0].totalWeightKg, 143);
  assert.equal(wanniGroups[0].lots.length, 2);
  assert.equal(wanniGroups[1].ratePerKg, 520);
  assert.equal(wanniGroups[1].totalWeightKg, 100);

  // Selling 200 kg while price group @ 500 (143 kg) is active spills FIFO into @ 520 without blocking
  const spilloverSummary = resolveSellCartSummary(
    [
      {
        rowId: 'r1',
        varietyId: 'var-wanni',
        selectionMode: 'PRICE_GROUP',
        selectedBuyRate: 500,
        weightKg: 200,
        sellRatePerKg: 650,
      },
    ],
    catalog.items,
    'FULL_CASH',
    0
  );
  assert.equal(spilloverSummary.hasOverflow, false);
  assert.equal(spilloverSummary.lines[0].usedMultiBatchSpillover, true);
  assert.equal(spilloverSummary.lines[0].availableCropKgOnLine, 243);
  assert.equal(spilloverSummary.totalAmount, 130000);
  // Cost: (50 * 500) + (93 * 500) + (57 * 520) = 25000 + 46500 + 29640 = 101140
  assert.equal(spilloverSummary.totalCost, 101140);
  assert.equal(spilloverSummary.totalProfit, 28860);
  assert.equal(spilloverSummary.lines[0].lotAllocations.length, 3);

  // "Sell All" 243 kg using ALL_FIFO consumes every lot cleanly
  const sellAllSummary = resolveSellCartSummary(
    [
      {
        rowId: 'r1',
        varietyId: 'var-wanni',
        selectionMode: 'ALL_FIFO',
        weightKg: 243,
        sellRatePerKg: 700,
      },
    ],
    catalog.items,
    'FULL_CASH',
    0
  );
  assert.equal(sellAllSummary.hasOverflow, false);
  assert.equal(sellAllSummary.totalBagsCount, 6);
  const payload = groupResolvedSellLinesForSaleSubmission(sellAllSummary.lines);
  assert.equal(payload.length, 1);
  assert.equal(payload[0].netWeightKg, 243);
  assert.equal(payload[0].lotAllocations?.length, 3);

  // Exceeding total crop stock (244 > 243) triggers overflow
  const tooMuchSummary = resolveSellCartSummary(
    [
      {
        rowId: 'r1',
        varietyId: 'var-wanni',
        selectionMode: 'ALL_FIFO',
        weightKg: 244,
        sellRatePerKg: 700,
      },
    ],
    catalog.items,
    'FULL_CASH',
    0
  );
  assert.equal(tooMuchSummary.hasOverflow, true);
});

test('Buy Stock accepts Rs. 0/kg buying rate, produces Rs. 0 cash outflow, and mixed bills allocate paid lines properly', () => {
  assert.equal(computeBuyLineTotal(25, 0), 0);

  // Single-item Rs. 0/kg purchase
  const zeroSummary = computeBuyBillSummary(
    [{ rowId: 'r-zero', itemName: 'Mango', varietyId: 'var-mango', weightKg: 25, ratePerKg: 0, bagsCount: 0 }],
    0,
    0,
    'FULL_CASH',
    0
  );
  assert.equal(zeroSummary.totalWeightKg, 25);
  assert.equal(zeroSummary.subtotalGross, 0);
  assert.equal(zeroSummary.netTotalPayable, 0);
  assert.equal(zeroSummary.actualCashPaid, 0);
  assert.equal(zeroSummary.unpaidPayable, 0);

  const zeroAllocated = allocateBuyBillAcrossItems(zeroSummary);
  assert.equal(zeroAllocated.length, 1);
  assert.equal(zeroAllocated[0].ratePerKg, 0);
  assert.equal(zeroAllocated[0].netWeightKg, 25);
  assert.equal(zeroAllocated[0].lineTotal, 0);
  assert.equal(zeroAllocated[0].netCashPaidToFarmer, 0);
  assert.equal(zeroAllocated[0].unpaidPayableToFarmer, 0);

  // Mixed-rate multi-item bill: paid item + Rs. 0/kg item (fees & cash stay on paid line)
  const mixedSummary = computeBuyBillSummary(
    [
      { rowId: 'r1', itemName: 'Wanni', varietyId: 'var-wanni', weightKg: 10, ratePerKg: 500, bagsCount: 0 },
      { rowId: 'r2', itemName: 'Mango', varietyId: 'var-mango', weightKg: 15, ratePerKg: 0, bagsCount: 0 },
    ],
    200,
    100,
    'FULL_CASH',
    0
  );
  assert.equal(mixedSummary.subtotalGross, 5000);
  assert.equal(mixedSummary.netTotalPayable, 4700);
  assert.equal(mixedSummary.actualCashPaid, 4700);

  const mixedAllocated = allocateBuyBillAcrossItems(mixedSummary);
  assert.equal(mixedAllocated.length, 2);
  assert.equal(mixedAllocated[0].netCashPaidToFarmer, 4700);
  assert.equal(mixedAllocated[0].unloadingLaborFee + mixedAllocated[0].weighScaleFee, 300);
  assert.equal(mixedAllocated[1].ratePerKg, 0);
  assert.equal(mixedAllocated[1].netWeightKg, 15);
  assert.equal(mixedAllocated[1].netCashPaidToFarmer, 0);
  assert.equal(mixedAllocated[1].unpaidPayableToFarmer, 0);

  // Selling from a Bought @ Rs. 0/kg stock batch yields full revenue as profit
  const zeroCostVarieties: ChiliVariety[] = [
    {
      id: 'var-mango',
      name: 'Mango',
      localName: 'Mango',
      grade: 'Commercial Green',
      bagsInStock: 0,
      netKgInStock: 25,
      avgCostPerKg: 0,
      benchmarkMarketRate: 0,
    },
  ];
  const zeroCostLots: StockLot[] = [
    {
      id: 'lot-mango-zero',
      invoiceNo: 'FP-200',
      date: '2026-12-02',
      farmerName: 'Market Supplier',
      varietyId: 'var-mango',
      varietyName: 'Mango',
      ratePerKg: 0,
      initialBags: 0,
      remainingBags: 0,
      initialWeightKg: 25,
      remainingWeightKg: 25,
    },
  ];
  const catalog = buildSellCatalog(zeroCostVarieties, zeroCostLots, false);
  const saleSummary = resolveSellCartSummary(
    [
      {
        rowId: 's1',
        varietyId: 'var-mango',
        selectionMode: 'PRICE_GROUP',
        selectedBuyRate: 0,
        weightKg: 10,
        sellRatePerKg: 300,
      },
    ],
    catalog.items,
    'FULL_CASH',
    0
  );
  assert.equal(saleSummary.hasOverflow, false);
  assert.equal(saleSummary.totalAmount, 3000);
  assert.equal(saleSummary.totalCost, 0);
  assert.equal(saleSummary.totalProfit, 3000);
  assert.equal(saleSummary.lines[0].buyRatePerKg, 0);
});

test('resolveSellCartSummary tracks depleted and partially used batches per row and excludes used stock from All Batches (FIFO)', () => {
  const varieties: ChiliVariety[] = [
    {
      id: 'var-wanni',
      name: 'Wanni',
      localName: 'Wanni',
      grade: 'Grade A (Fresh Green)',
      bagsInStock: 2,
      netKgInStock: 10,
      avgCostPerKg: 509,
      benchmarkMarketRate: 650,
    },
  ];
  const lots: StockLot[] = [
    {
      id: 'lot-a',
      invoiceNo: 'FP-201',
      date: '2026-12-01',
      farmerName: 'Farmer A',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 500,
      initialBags: 1,
      remainingBags: 1,
      initialWeightKg: 5.5,
      remainingWeightKg: 5.5,
    },
    {
      id: 'lot-b',
      invoiceNo: 'FP-202',
      date: '2026-12-02',
      farmerName: 'Farmer B',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      ratePerKg: 520,
      initialBags: 1,
      remainingBags: 1,
      initialWeightKg: 4.5,
      remainingWeightKg: 4.5,
    },
  ];
  const catalog = buildSellCatalog(varieties, lots, false);

  // Full depletion of lot-a (5.5 kg) in Row 1 -> Row 2 sees 0 kg on @500/kg and 4.5 kg FIFO @ 520/kg
  const depletedSummary = resolveSellCartSummary(
    [
      {
        rowId: 'r1',
        varietyId: 'var-wanni',
        selectionMode: 'PRICE_GROUP',
        selectedBuyRate: 500,
        weightKg: 5.5,
        sellRatePerKg: 650,
      },
      {
        rowId: 'r2',
        varietyId: 'var-wanni',
        selectionMode: 'ALL_FIFO',
        weightKg: 0,
        sellRatePerKg: 650,
      },
    ],
    catalog.items
  );

  assert.equal(depletedSummary.lines[0].availableCropKgOnLine, 10);
  assert.equal(depletedSummary.lines[1].availableCropKgOnLine, 4.5);
  assert.equal(depletedSummary.lines[1].lotRemainingMapForLine['lot-a'], 0);
  assert.equal(depletedSummary.lines[1].lotRemainingMapForLine['lot-b'], 4.5);
  assert.equal(depletedSummary.lines[1].priceGroupsForLine[0].totalWeightKg, 0);
  assert.equal(depletedSummary.lines[1].priceGroupsForLine[0].usedAboveKg, 5.5);
  assert.equal(depletedSummary.lines[1].priceGroupsForLine[1].totalWeightKg, 4.5);
  assert.equal(depletedSummary.lines[1].fifoAvgBuyRateForLine, 520);

  // Partial use of lot-a (2 kg out of 5.5 kg) in Row 1 -> Row 2 keeps 3.5 kg selectable on lot-a
  const partialSummary = resolveSellCartSummary(
    [
      {
        rowId: 'r1',
        varietyId: 'var-wanni',
        selectionMode: 'PRICE_GROUP',
        selectedBuyRate: 500,
        weightKg: 2,
        sellRatePerKg: 650,
      },
      {
        rowId: 'r2',
        varietyId: 'var-wanni',
        selectionMode: 'PRICE_GROUP',
        selectedBuyRate: 500,
        weightKg: 1.5,
        sellRatePerKg: 660,
      },
    ],
    catalog.items
  );

  assert.equal(partialSummary.lines[1].lotRemainingMapForLine['lot-a'], 3.5);
  assert.equal(partialSummary.lines[1].priceGroupsForLine[0].totalWeightKg, 3.5);
  assert.equal(partialSummary.lines[1].availableSelectedKgOnLine, 3.5);
  assert.equal(partialSummary.lines[1].availableCropKgOnLine, 8);
  assert.equal(partialSummary.hasOverflow, false);

  assert.equal(getExistingWarehouseStockKg({ varietyId: 'var-wanni', itemName: 'Wanni' }, varieties, lots), 10);
  assert.equal(getExistingWarehouseStockKg({ itemName: 'Unknown Crop' }, varieties, lots), 0);
});

test('two-way Line Total calculator updates dependent field cleanly without mid-typing target flip', () => {
  // 1. Editing Weight or Price computes Line Total
  const r1 = recalculateRowOnWeightChange('0.9', '500');
  assert.equal(r1.weightInput, '0.9');
  assert.equal(r1.lineTotalInput, '450');
  assert.equal(r1.lastEdited, 'weight');

  const r2 = recalculateRowOnRateChange('2.5', '610.9');
  assert.equal(r2.rateInput, '610.9');
  assert.equal(r2.lineTotalInput, '1527.25');
  assert.equal(r2.lastEdited, 'price');

  // 2. Editing Line Total when Price > 0 computes Weight = lineTotal / price
  const r3 = recalculateRowOnTotalChange('100', '', '500', 'weight', undefined);
  assert.equal(r3.weightInput, '0.2');
  assert.equal(r3.rateInput, '500');
  assert.equal(r3.lineTotalInput, '100');
  assert.equal(r3.lastEdited, 'total');
  assert.equal(r3.totalSolveTarget, 'weight');

  // Preserve partial trailing decimal while user is typing (e.g. "100.")
  const r3Typing = recalculateRowOnTotalChange('100.', '0.2', '500', 'total', 'weight');
  assert.equal(r3Typing.lineTotalInput, '100.');
  assert.equal(r3Typing.weightInput, '0.2');

  // 3. Editing Line Total when Weight > 0 and Price is empty calculates Price across multi-digit typing without changing Weight
  const step1 = recalculateRowOnTotalChange('5', '10', '', 'weight', undefined);
  assert.equal(step1.weightInput, '10');
  assert.equal(step1.rateInput, '0.5');
  assert.equal(step1.totalSolveTarget, 'price');
  assert.equal(step1.rateDerivedFromTotal, true);

  const step2 = recalculateRowOnTotalChange('50', step1.weightInput, step1.rateInput, step1.lastEdited, step1.totalSolveTarget);
  assert.equal(step2.weightInput, '10');
  assert.equal(step2.rateInput, '5');
  assert.equal(step2.totalSolveTarget, 'price');

  const step3 = recalculateRowOnTotalChange('5000', step2.weightInput, step2.rateInput, step2.lastEdited, step2.totalSolveTarget);
  assert.equal(step3.weightInput, '10');
  assert.equal(step3.rateInput, '500');
  assert.equal(step3.totalSolveTarget, 'price');
});


