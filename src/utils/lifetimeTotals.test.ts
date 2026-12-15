import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LIFETIME_TOTALS,
  captureLifetimeTotalsForReset,
  combineLifetimeTotals,
  computeActiveLifetimeStats,
  hasAnyPreservedLifetimeTotals,
  normalizeLifetimeTotals,
} from './lifetimeTotals';
import { BuyerSale, CashTransaction, FarmerPurchase, ShrinkageLog } from '../types';

const samplePurchase = (kg: number): FarmerPurchase => ({
  id: `pur-${kg}`,
  invoiceNo: 'FP-1',
  date: '2026-04-10',
  time: '09:00',
  farmerName: 'Farmer A',
  phone: '0770000000',
  village: 'Dambulla',
  varietyId: 'var-wanni',
  varietyName: 'Wanni',
  bagsCount: 2,
  grossWeightKg: kg,
  tarePerBagKg: 0,
  netWeightKg: kg,
  ratePerKg: 500,
  totalGrossAmount: kg * 500,
  unloadingLaborFee: 0,
  weighScaleFee: 0,
  netCashPaidToFarmer: kg * 500,
  paymentStatus: 'PAID',
  unpaidPayableToFarmer: 0,
});

const sampleSale = (kg: number, totalAmount: number, grossProfit: number): BuyerSale => ({
  id: `sal-${kg}-${totalAmount}`,
  invoiceNo: 'INV-1',
  date: '2026-04-10',
  time: '14:00',
  buyerName: 'Buyer A',
  buyerPhone: '0771111111',
  items: [],
  varietyId: 'var-wanni',
  varietyName: 'Wanni',
  bagsCount: 1,
  netWeightKg: kg,
  ratePerKg: kg > 0 ? totalAmount / kg : 0,
  totalAmount,
  costBasisPerKg: kg > 0 ? (totalAmount - grossProfit) / kg : 0,
  grossProfit,
  cashReceivedNow: totalAmount,
  creditAmount: 0,
  dueDate: '2026-04-10',
  status: 'PAID',
  paymentHistory: [],
});

const sampleExpense = (amount: number): CashTransaction => ({
  id: `exp-${amount}`,
  date: '2026-04-10',
  time: '16:00',
  type: 'OPERATING_EXPENSE',
  category: 'Transport',
  paymentMode: 'CASH_DRAWER',
  amount,
  description: 'Transport',
});

const sampleShrinkage = (lostKg: number, estimatedCostLoss: number): ShrinkageLog => ({
  id: `shr-${lostKg}`,
  date: '2026-04-10',
  varietyId: 'var-wanni',
  varietyName: 'Wanni',
  lostKg,
  reason: 'DRYING_MOISTURE_LOSS',
  estimatedCostLoss,
});

test('captureLifetimeTotalsForReset captures active profit, bought kg, sold kg, and expenses across resets', () => {
  const active = {
    farmerPurchases: [samplePurchase(100.5), samplePurchase(24.5)],
    buyerSales: [sampleSale(80.25, 52000, 12000)],
    cashTransactions: [sampleExpense(1500)],
    shrinkageLogs: [sampleShrinkage(1.5, 750)],
  };

  const reset1 = captureLifetimeTotalsForReset(
    DEFAULT_LIFETIME_TOTALS,
    active,
    '2026-04-10T18:00:00.000Z'
  );

  assert.equal(reset1.kgBought, 125);
  assert.equal(reset1.kgSold, 80.25);
  assert.equal(reset1.salesRevenue, 52000);
  assert.equal(reset1.grossProfit, 12000);
  assert.equal(reset1.cashExpenses, 1500);
  assert.equal(reset1.shrinkageKg, 1.5);
  assert.equal(reset1.shrinkageLossValue, 750);
  assert.equal(reset1.netProfit, 9750); // 12000 - (1500 + 750)
  assert.equal(reset1.resetCount, 1);
  assert.equal(reset1.lastResetAt, '2026-04-10T18:00:00.000Z');

  // After reset, active ledger is empty; combined lifetime totals remain preserved
  const afterResetActive = computeActiveLifetimeStats({
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    shrinkageLogs: [],
  });
  const combinedImmediate = combineLifetimeTotals(reset1, afterResetActive);
  assert.equal(combinedImmediate.netProfit, 9750);
  assert.equal(combinedImmediate.kgBought, 125);
  assert.equal(combinedImmediate.kgSold, 80.25);

  // New trades after reset add cleanly onto preserved baseline
  const secondCycle = {
    farmerPurchases: [samplePurchase(50)],
    buyerSales: [sampleSale(40, 28000, 6000)],
    cashTransactions: [sampleExpense(500)],
    shrinkageLogs: [],
  };
  const secondActiveStats = computeActiveLifetimeStats(secondCycle);
  const combinedMidCycle = combineLifetimeTotals(reset1, secondActiveStats);
  assert.equal(combinedMidCycle.kgBought, 175);
  assert.equal(combinedMidCycle.kgSold, 120.25);
  assert.equal(combinedMidCycle.grossProfit, 18000);
  assert.equal(combinedMidCycle.netProfit, 15250); // 9750 + (6000 - 500)

  // Second reset accumulates onto first preserved baseline
  const reset2 = captureLifetimeTotalsForReset(reset1, secondCycle, '2026-04-20T18:00:00.000Z');
  assert.equal(reset2.kgBought, 175);
  assert.equal(reset2.kgSold, 120.25);
  assert.equal(reset2.netProfit, 15250);
  assert.equal(reset2.resetCount, 2);
});

test('normalizeLifetimeTotals safely handles older backups or invalid values', () => {
  const normalizedEmpty = normalizeLifetimeTotals(undefined);
  assert.deepEqual(normalizedEmpty, DEFAULT_LIFETIME_TOTALS);
  assert.equal(hasAnyPreservedLifetimeTotals(normalizedEmpty), false);

  const normalizedLoss = normalizeLifetimeTotals({
    netProfit: -2500.4,
    grossProfit: -1000,
    kgBought: -5,
    kgSold: 42.345,
    resetCount: 2.9,
  });
  assert.equal(normalizedLoss.netProfit, -2500);
  assert.equal(normalizedLoss.grossProfit, -1000);
  assert.equal(normalizedLoss.kgBought, 0);
  assert.equal(normalizedLoss.kgSold, 42.35);
  assert.equal(normalizedLoss.resetCount, 2);
  assert.equal(hasAnyPreservedLifetimeTotals(normalizedLoss), true);
});

test('computeActiveLifetimeStats and captureLifetimeTotalsForReset respect cumulativeKgBoughtOverride and ignore opening credit placeholders', () => {
  const activeWithOpening = {
    farmerPurchases: [
      samplePurchase(150),
      {
        ...samplePurchase(0),
        id: 'pur-open-1',
        netWeightKg: 0,
        totalGrossAmount: 18000,
        unpaidPayableToFarmer: 18000,
        netCashPaidToFarmer: 0,
        isOpeningBaseline: true,
      },
    ],
    buyerSales: [
      sampleSale(90, 60000, 14000),
      {
        ...sampleSale(0, 25000, 0),
        id: 'sale-open-1',
        netWeightKg: 0,
        totalAmount: 25000,
        creditAmount: 25000,
        cashReceivedNow: 0,
        grossProfit: 0,
        isOpeningBaseline: true,
      },
    ],
    cashTransactions: [sampleExpense(2000)],
    shrinkageLogs: [],
    todayDate: '2026-04-10',
    developerOverrides: {
      enabled: true,
      previousDaysProfitOverride: 50000,
      baseCapitalOverride: null,
      cumulativeKgSoldOverride: 1000,
      cumulativeKgBoughtOverride: 1200,
    },
  };

  const stats = computeActiveLifetimeStats(activeWithOpening);
  assert.equal(stats.kgBought, 1200);
  assert.equal(stats.kgSold, 1000);
  assert.equal(stats.salesRevenue, 60000);
  // prev override (50000) + today gross (14000) - today exp (2000) = 62000
  assert.equal(stats.netProfit, 62000);

  const preserved = captureLifetimeTotalsForReset(
    DEFAULT_LIFETIME_TOTALS,
    activeWithOpening,
    '2026-04-10T20:00:00.000Z'
  );
  assert.equal(preserved.kgBought, 1200);
  assert.equal(preserved.kgSold, 1000);
  assert.equal(preserved.netProfit, 62000);
  assert.equal(preserved.resetCount, 1);

  // When overrides are disabled, opening baseline 0-kg records do not alter bought/sold/profit
  const statsNoOverride = computeActiveLifetimeStats({
    ...activeWithOpening,
    developerOverrides: {
      enabled: false,
      previousDaysProfitOverride: 50000,
      baseCapitalOverride: null,
      cumulativeKgSoldOverride: 1000,
      cumulativeKgBoughtOverride: 1200,
    },
  });
  assert.equal(statsNoOverride.kgBought, 150);
  assert.equal(statsNoOverride.kgSold, 90);
  assert.equal(statsNoOverride.salesRevenue, 60000);
  assert.equal(statsNoOverride.netProfit, 12000);
});

test('computeActiveLifetimeStats adds previousDaysProfitOverride onto live prior-day and today transactions and deducts credit write-offs', () => {
  const yesterdaySale: BuyerSale = {
    ...sampleSale(100, 60000, 15000),
    id: 'sal-yesterday',
    date: '2026-04-09',
  };
  const todaySale: BuyerSale = {
    ...sampleSale(50, 35000, 8000),
    id: 'sal-today',
    date: '2026-04-10',
    writeOffAmount: 380,
    writeOffDate: '2026-04-10',
  };
  const yesterdayExpense: CashTransaction = {
    ...sampleExpense(3000),
    id: 'exp-yesterday',
    date: '2026-04-09',
  };
  const todayExpense: CashTransaction = {
    ...sampleExpense(1000),
    id: 'exp-today',
    date: '2026-04-10',
  };

  const stats = computeActiveLifetimeStats({
    farmerPurchases: [samplePurchase(150)],
    buyerSales: [yesterdaySale, todaySale],
    cashTransactions: [yesterdayExpense, todayExpense],
    shrinkageLogs: [],
    todayDate: '2026-04-10',
    developerOverrides: {
      enabled: true,
      previousDaysProfitOverride: 50000,
      baseCapitalOverride: null,
      cumulativeKgSoldOverride: null,
      cumulativeKgBoughtOverride: null,
    },
  });

  // Yesterday live net = 15,000 - 3,000 = 12,000
  // Today live net = 8,000 - 1,000 - 380 = 6,620
  // Baseline = 50,000 -> Total = 68,620
  assert.equal(stats.baselineProfitOverride, 50000);
  assert.equal(stats.writeOffLossValue, 380);
  assert.equal(stats.liveNetProfit, 18620);
  assert.equal(stats.netProfit, 68620);
});
