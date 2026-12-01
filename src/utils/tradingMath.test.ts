import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNetWeight,
  calculateWeightedAverageCost,
  calculateWorkingCapital,
  calculateCreditAging,
  reconcileCashDrawer,
  formatCurrency,
  formatWeight,
  calculateLotSaleProfit,
  allocateFifoFromStockLots,
  allocateFromSpecificLotIds,
  deductFromStockLots,
  summarizeVarietyStockFromLots,
  calculateVarietyStockValue,
  calculateTotalInventoryValue,
  calculateManualDailyProfit,
  getSalePaymentTotals,
  calculateMultiPriceLotSale,
  getLocalDateString,
  shiftLocalDateString,
} from './tradingMath';
import { generateReceiptWhatsAppText } from './receiptGenerator';

test('calculateNetWeight subtracts tare weight per bag correctly', () => {
  // 50 bags with gross weight 2,050 kg, tare 1.0 kg/bag => 2,050 - 50 = 2,000 kg net
  const net = calculateNetWeight(2050, 50, 1.0);
  assert.equal(net, 2000);

  // 10 bags with gross weight 408 kg, tare 0.8 kg/bag => 408 - 8 = 400 kg
  const net2 = calculateNetWeight(408, 10, 0.8);
  assert.equal(net2, 400);

  // Negative weight edge case returns 0
  assert.equal(calculateNetWeight(-10, 5), 0);
});

test('calculateWeightedAverageCost computes weighted average cost across batches', () => {
  const wac = calculateWeightedAverageCost(1000, 180, 500, 210);
  assert.equal(wac, 190);

  const initialWac = calculateWeightedAverageCost(0, 0, 500, 205);
  assert.equal(initialWac, 205);
});

test('calculateWorkingCapital strictly enforces the 3-pillar formula', () => {
  const cash = 150000;
  const stockValue = 450000;
  const creditsDue = 200000;

  const result = calculateWorkingCapital(cash, stockValue, creditsDue);
  assert.equal(result.cashInRegister, 150000);
  assert.equal(result.inventoryValue, 450000);
  assert.equal(result.uncollectedCredits, 200000);
  assert.equal(result.totalWorkingCapital, 800000);
});

test('calculateCreditAging breaks down receivables into risk buckets', () => {
  const today = '2026-10-28';
  const creditItems = [
    { amountRemaining: 50000, dueDateStr: '2026-10-28' },
    { amountRemaining: 30000, dueDateStr: '2026-10-29' },
    { amountRemaining: 40000, dueDateStr: '2026-10-26' },
    { amountRemaining: 25000, dueDateStr: '2026-10-22' },
    { amountRemaining: 70000, dueDateStr: '2026-10-10' },
  ];

  const aging = calculateCreditAging(creditItems, today);
  assert.equal(aging.dueToday, 50000);
  assert.equal(aging.withinThreeDays, 70000);
  assert.equal(aging.fourToSevenDays, 25000);
  assert.equal(aging.severeOverdue, 70000);
  assert.equal(aging.totalOutstanding, 215000);
});

test('reconcileCashDrawer detects cash shortages or overages', () => {
  const opening = 50000;
  const inflows = 80000;
  const outflows = 45000;

  const match = reconcileCashDrawer(opening, inflows, outflows, 85000);
  assert.equal(match.isBalanced, true);
  assert.equal(match.discrepancy, 0);

  const short = reconcileCashDrawer(opening, inflows, outflows, 84500);
  assert.equal(short.isBalanced, false);
  assert.equal(short.discrepancy, -500);

  const over = reconcileCashDrawer(opening, inflows, outflows, 85200);
  assert.equal(over.isBalanced, false);
  assert.equal(over.discrepancy, 200);
});

test('formatCurrency and formatWeight format correctly for display', () => {
  assert.equal(formatCurrency(150000), 'Rs. 150,000');
  assert.equal(formatWeight(2500), '2,500 kg');
});

test('calculateLotSaleProfit computes exact profit across multi-price stock lots', () => {
  // Morning batch: 400 kg @ Rs. 475/kg (cost 190,000)
  // Afternoon batch: 200 kg @ Rs. 515/kg (cost 103,000)
  // Sold 600 kg @ Rs. 580/kg (revenue 348,000)
  // Exact Cost = 293,000 -> Exact Profit = 55,000
  const result = calculateLotSaleProfit(
    [
      { purchaseRatePerKg: 475, weightKg: 400 },
      { purchaseRatePerKg: 515, weightKg: 200 },
    ],
    580
  );
  assert.equal(result.totalWeightKg, 600);
  assert.equal(result.totalRevenue, 348000);
  assert.equal(result.totalCost, 293000);
  assert.equal(result.grossProfit, 55000);
  assert.equal(result.weightedCostPerKg, 488.33);
  assert.equal(result.avgProfitPerKg, 91.67);
});

test('allocateFifoFromStockLots and deductFromStockLots track remaining batch balances accurately', () => {
  const lots = [
    {
      id: 'lot-1',
      invoiceNo: 'FP-01',
      date: '2026-10-27',
      farmerName: 'K. Bandara',
      varietyId: 'var-wanni',
      ratePerKg: 480,
      remainingWeightKg: 400,
      remainingBags: 10,
    },
    {
      id: 'lot-2',
      invoiceNo: 'FP-02',
      date: '2026-10-28',
      farmerName: 'R. Karunaratne',
      varietyId: 'var-wanni',
      ratePerKg: 515,
      remainingWeightKg: 600,
      remainingBags: 15,
    },
  ];

  const allocations = allocateFifoFromStockLots(lots, 'var-wanni', 550, 14);
  assert.equal(allocations.length, 2);
  assert.equal(allocations[0].lotId, 'lot-1');
  assert.equal(allocations[0].weightKg, 400);
  assert.equal(allocations[1].lotId, 'lot-2');
  assert.equal(allocations[1].weightKg, 150);

  const updatedLots = deductFromStockLots(lots, allocations);
  assert.equal(updatedLots[0].remainingWeightKg, 0);
  assert.equal(updatedLots[0].remainingBags, 0);
  assert.equal(updatedLots[1].remainingWeightKg, 450);

  const variety = summarizeVarietyStockFromLots(
    { id: 'var-wanni', bagsInStock: 25, netKgInStock: 1000, avgCostPerKg: 501 },
    updatedLots
  );
  assert.equal(variety.netKgInStock, 450);
  assert.equal(variety.avgCostPerKg, 515);
});

test('calculateManualDailyProfit multiplies kg by manual profit per kilo and optionally deducts expenses', () => {
  const rows = [
    { weightKg: 600, profitPerKg: 85 }, // 51,000
    { weightKg: 400, profitPerKg: 110 }, // 44,000
  ];
  const withExpenses = calculateManualDailyProfit(rows, 7500, true);
  assert.equal(withExpenses.totalKg, 1000);
  assert.equal(withExpenses.grossManualProfit, 95000);
  assert.equal(withExpenses.netManualProfit, 87500);
  assert.equal(withExpenses.avgProfitPerKg, 95);

  const withoutExpenses = calculateManualDailyProfit(rows, 7500, false);
  assert.equal(withoutExpenses.grossManualProfit, 95000);
  assert.equal(withoutExpenses.netManualProfit, 95000);
});

test('getSalePaymentTotals avoids double-counting initial cash payment when paymentHistory exists', () => {
  const ledgerSale = {
    totalAmount: 928000,
    cashReceivedNow: 628000,
    paymentHistory: [{ amount: 628000 }],
  };
  const res1 = getSalePaymentTotals(ledgerSale);
  assert.equal(res1.totalPaid, 628000);
  assert.equal(res1.remainingCredit, 300000);
  assert.equal(res1.isPaidInFull, false);

  const customSale = {
    totalAmount: 500000,
    cashReceivedNow: 500000,
    paymentHistory: [],
  };
  const res2 = getSalePaymentTotals(customSale);
  assert.equal(res2.totalPaid, 500000);
  assert.equal(res2.remainingCredit, 0);
  assert.equal(res2.isPaidInFull, true);
});

test('generateReceiptWhatsAppText never exposes seller profit, margin, or purchase cost to buyers', () => {
  const receiptText = generateReceiptWhatsAppText({
    id: 'sale-test',
    invoiceNo: 'INV-2026-999',
    date: '2026-10-28',
    buyerName: 'Colombo Traders',
    buyerPhone: '077-123-4567',
    varietyId: 'var-wanni',
    varietyName: 'Wanni',
    items: [
      {
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 10,
        netWeightKg: 400,
        ratePerKg: 580,
        costBasisPerKg: 475,
        lineTotal: 232000,
        lineGrossProfit: 42000,
      },
    ],
    bagsCount: 10,
    netWeightKg: 400,
    ratePerKg: 580,
    totalAmount: 232000,
    costBasisPerKg: 475,
    grossProfit: 42000,
    cashReceivedNow: 232000,
    creditAmount: 232000,
    dueDate: '2026-10-28',
    status: 'PAID',
    paymentHistory: [{ id: 'cp-1', date: '2026-10-28', amount: 232000, paymentMode: 'CASH' }],
  });

  const lower = receiptText.toLowerCase();
  assert.equal(lower.includes('profit'), false);
  assert.equal(lower.includes('margin'), false);
  assert.equal(lower.includes('475'), false);
  assert.equal(lower.includes('42,000'), false);
  assert.equal(receiptText.includes('232,000'), true);
});

test('calculateMultiPriceLotSale calculates exact revenue and profit when batches sell at different prices', () => {
  // Batch 1: 100 kg bought @ 510, sold @ 600 => rev 60,000, cost 51,000, profit 9,000
  // Batch 2: 200 kg bought @ 475, sold @ 540 => rev 108,000, cost 95,000, profit 13,000
  const result = calculateMultiPriceLotSale([
    {
      lotId: 'lot-1',
      lotLabel: 'PUR-104 · Nimal',
      purchaseRatePerKg: 510,
      sellRatePerKg: 600,
      weightKg: 100,
      bagsCount: 3,
    },
    {
      lotId: 'lot-2',
      lotLabel: 'PUR-105 · Sunil',
      purchaseRatePerKg: 475,
      sellRatePerKg: 540,
      weightKg: 200,
      bagsCount: 5,
    },
  ]);

  assert.equal(result.lines.length, 2);
  assert.equal(result.lines[0].sellRatePerKg, 600);
  assert.equal(result.lines[0].totalRevenue, 60000);
  assert.equal(result.lines[0].grossProfit, 9000);
  assert.equal(result.lines[1].sellRatePerKg, 540);
  assert.equal(result.lines[1].totalRevenue, 108000);
  assert.equal(result.lines[1].grossProfit, 13000);

  assert.equal(result.totalWeightKg, 300);
  assert.equal(result.totalBags, 8);
  assert.equal(result.totalRevenue, 168000);
  assert.equal(result.totalCost, 146000);
  assert.equal(result.grossProfit, 22000);
  assert.equal(result.weightedSellRatePerKg, 560);
});

test('calculateMultiPriceLotSale handles splitting the same purchase stock batch across two selling prices', () => {
  // Same batch (bought @ 510): 100 kg @ 600 (+9,000) + 50 kg @ 550 (+2,000) => total rev 87,500, cost 76,500, profit 11,000
  const result = calculateMultiPriceLotSale([
    {
      lotId: 'lot-1',
      lotLabel: 'PUR-104 · Nimal',
      purchaseRatePerKg: 510,
      sellRatePerKg: 600,
      weightKg: 100,
      bagsCount: 3,
    },
    {
      lotId: 'lot-1',
      lotLabel: 'PUR-104 · Nimal',
      purchaseRatePerKg: 510,
      sellRatePerKg: 550,
      weightKg: 50,
      bagsCount: 1,
    },
  ]);

  assert.equal(result.lines.length, 2);
  assert.equal(result.totalWeightKg, 150);
  assert.equal(result.totalRevenue, 87500);
  assert.equal(result.totalCost, 76500);
  assert.equal(result.grossProfit, 11000);
});

test('getLocalDateString and shiftLocalDateString format local calendar dates without UTC drift', () => {
  const sample = new Date(2026, 10, 27, 23, 45, 0); // Nov 27, 2026 23:45 local time
  assert.equal(getLocalDateString(sample), '2026-11-27');
  assert.equal(shiftLocalDateString(3, sample), '2026-11-30');
  assert.equal(shiftLocalDateString(4, sample), '2026-12-01');
  assert.equal(shiftLocalDateString(-2, sample), '2026-11-25');
});

test('formatWeight preserves 3 decimal places for gram retail sales (100g, 250g, 500g)', () => {
  assert.equal(formatWeight(0.1), '0.1 kg');
  assert.equal(formatWeight(0.25), '0.25 kg');
  assert.equal(formatWeight(0.125), '0.125 kg');
  assert.equal(formatWeight(0.5), '0.5 kg');
});

test('allocateFromSpecificLotIds deducts strictly from the selected price batch without touching other price batches', () => {
  const lots = [
    {
      id: 'lot-cheap',
      invoiceNo: 'FP-10',
      date: '2026-11-20',
      farmerName: 'Old Batch',
      varietyId: 'var-mango',
      ratePerKg: 200,
      remainingWeightKg: 10,
      remainingBags: 1,
    },
    {
      id: 'lot-target',
      invoiceNo: 'FP-11',
      date: '2026-11-25',
      farmerName: 'Target Batch',
      varietyId: 'var-mango',
      ratePerKg: 260,
      remainingWeightKg: 5,
      remainingBags: 1,
    },
  ];

  const allocs = allocateFromSpecificLotIds(lots, ['lot-target'], 0.25, 0);
  assert.equal(allocs.length, 1);
  assert.equal(allocs[0].lotId, 'lot-target');
  assert.equal(allocs[0].purchaseRatePerKg, 260);
  assert.equal(allocs[0].weightKg, 0.25);

  const afterDeduct = deductFromStockLots(lots, allocs);
  assert.equal(afterDeduct[0].remainingWeightKg, 10);
  assert.equal(afterDeduct[1].remainingWeightKg, 4.75);
});

test('calculateTotalInventoryValue deducts exact FIFO cost on moisture shrinkage without WAC rounding drift', () => {
  const lots = [
    {
      id: 'lot-w1',
      invoiceNo: 'FP-01',
      date: '2026-10-25',
      farmerName: 'Farmer A',
      varietyId: 'var-wanni',
      ratePerKg: 465,
      remainingWeightKg: 1600,
      remainingBags: 40,
    },
    {
      id: 'lot-w2',
      invoiceNo: 'FP-02',
      date: '2026-10-28',
      farmerName: 'Farmer B',
      varietyId: 'var-wanni',
      ratePerKg: 510,
      remainingWeightKg: 1000,
      remainingBags: 25,
    },
  ];
  const baseVariety = {
    id: 'var-wanni',
    bagsInStock: 65,
    netKgInStock: 2600,
    avgCostPerKg: 482.31,
  };

  const vBefore = summarizeVarietyStockFromLots(baseVariety, lots);
  const valBefore = calculateTotalInventoryValue([vBefore], lots);
  assert.equal(valBefore, 1600 * 465 + 1000 * 510);

  // Log 10 kg moisture loss -> FIFO takes 10 kg from lot-w1 @ Rs. 465/kg = Rs. 4,650
  const allocs = allocateFifoFromStockLots(lots, 'var-wanni', 10, 0);
  const costLoss = Math.round(allocs.reduce((s, a) => s + a.weightKg * a.purchaseRatePerKg, 0));
  assert.equal(costLoss, 4650);

  const afterLots = deductFromStockLots(
    lots,
    allocs.map((a) => ({ lotId: a.lotId, weightKg: a.weightKg, bagsCount: 0 }))
  );
  const vAfter = summarizeVarietyStockFromLots(vBefore, afterLots);
  const valAfter = calculateTotalInventoryValue([vAfter], afterLots);

  assert.equal(vAfter.netKgInStock, 2590);
  assert.equal(valBefore - valAfter, 4650);
  assert.equal(calculateVarietyStockValue(vAfter, afterLots), valAfter);
});
