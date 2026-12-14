import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOpeningBuyerCreditSale,
  createOpeningFarmerPayablePurchase,
  applyUpdateOpeningBuyerCredit,
  applyDeleteOpeningBuyerCredit,
  applyUpdateOpeningFarmerPayable,
  applyDeleteOpeningFarmerPayable,
} from './openingCredits';
import { computeDayActivitySummary } from './todayDashboard';
import { calculateWorkingCapitalBreakdown } from './treasuryMath';
import { runFullLedgerMathAudit } from './ledgerAudit';
import { DEFAULT_LOAN_CASH_BY_LOCATION } from './ledgerStorage';
import { INITIAL_VARIETIES } from '../data/seedData';
import { buildUnifiedRecordsFeed } from './recordsFeed';

test('createOpeningBuyerCreditSale and createOpeningFarmerPayablePurchase validate inputs and produce zero-kg zero-profit baselines', () => {
  assert.equal(
    createOpeningBuyerCreditSale({ buyerName: '   ', amount: 5000 }).success,
    false
  );
  assert.equal(
    createOpeningBuyerCreditSale({ buyerName: 'Buyer X', amount: 0 }).success,
    false
  );
  assert.equal(
    createOpeningFarmerPayablePurchase({ farmerName: '', amount: 5000 }).success,
    false
  );
  assert.equal(
    createOpeningFarmerPayablePurchase({ farmerName: 'Farmer Y', amount: -100 }).success,
    false
  );

  const fixedNow = new Date('2026-04-12T10:15:00.000Z');
  const buyerRes = createOpeningBuyerCreditSale({
    buyerName: 'Kandy Trader',
    amount: 25000,
    notes: 'Pre-reset balance',
    date: '2026-04-12',
    now: fixedNow,
  });
  assert.equal(buyerRes.success, true);
  assert.ok(buyerRes.sale);
  assert.equal(buyerRes.sale.isOpeningBaseline, true);
  assert.equal(buyerRes.sale.totalAmount, 25000);
  assert.equal(buyerRes.sale.creditAmount, 25000);
  assert.equal(buyerRes.sale.cashReceivedNow, 0);
  assert.equal(buyerRes.sale.grossProfit, 0);
  assert.equal(buyerRes.sale.netWeightKg, 0);
  assert.equal(buyerRes.sale.status, 'PENDING');

  const farmerRes = createOpeningFarmerPayablePurchase({
    farmerName: 'Rathnayake Farms',
    amount: 12000,
    notes: 'Old supplier due',
    date: '2026-04-12',
    now: fixedNow,
  });
  assert.equal(farmerRes.success, true);
  assert.ok(farmerRes.purchase);
  assert.equal(farmerRes.purchase.isOpeningBaseline, true);
  assert.equal(farmerRes.purchase.totalGrossAmount, 12000);
  assert.equal(farmerRes.purchase.unpaidPayableToFarmer, 12000);
  assert.equal(farmerRes.purchase.netCashPaidToFarmer, 0);
  assert.equal(farmerRes.purchase.netWeightKg, 0);
  assert.equal(farmerRes.purchase.paymentStatus, 'PAY_LATER');
});

test('opening buyer credits and farmer payables do not create fake today sales/purchases and reconcile cleanly in ledger audit', () => {
  const dateStr = '2026-04-12';
  const buyerRes = createOpeningBuyerCreditSale({
    buyerName: 'Kandy Trader',
    amount: 25000,
    date: dateStr,
    now: new Date('2026-04-12T08:00:00.000Z'),
  });
  const farmerRes = createOpeningFarmerPayablePurchase({
    farmerName: 'Rathnayake Farms',
    amount: 12000,
    date: dateStr,
    now: new Date('2026-04-12T08:05:00.000Z'),
  });
  assert.ok(buyerRes.sale && farmerRes.purchase);

  const daySummary = computeDayActivitySummary(
    dateStr,
    [farmerRes.purchase],
    [buyerRes.sale],
    [],
    []
  );
  assert.equal(daySummary.boughtCount, 0);
  assert.equal(daySummary.boughtKg, 0);
  assert.equal(daySummary.boughtTotal, 0);
  assert.equal(daySummary.soldCount, 0);
  assert.equal(daySummary.soldKg, 0);
  assert.equal(daySummary.soldRevenue, 0);
  assert.equal(daySummary.grossProfit, 0);
  assert.equal(daySummary.netProfit, 0);

  const wc = calculateWorkingCapitalBreakdown({
    todayDate: dateStr,
    drawerCash: 0,
    bankBalance: 0,
    walletBalance: 0,
    heldUpBalance: 0,
    inventoryValue: 0,
    uncollectedCredits: 25000,
    totalFarmerPayables: 12000,
    buyerSales: [buyerRes.sale],
    cashTransactions: [],
    profitPayouts: [],
    shrinkageLogs: [],
  });
  assert.equal(wc.previousDaysCount, 0);
  assert.equal(wc.todayGrossProfit, 0);
  assert.equal(wc.totalEarnedNetProfit, 0);
  assert.equal(wc.totalWorkingCapital, 25000);
  assert.equal(wc.baseWorkingCapital, 25000);

  const auditBeforeSettlement = runFullLedgerMathAudit({
    todayDate: dateStr,
    drawerCash: 0,
    bankBalance: 0,
    walletBalance: 0,
    loanCashByLocation: { ...DEFAULT_LOAN_CASH_BY_LOCATION },
    heldUpBalance: 0,
    varieties: INITIAL_VARIETIES.map((v) => ({ ...v, bagsInStock: 0, netKgInStock: 0 })),
    stockLots: [],
    farmerPurchases: [farmerRes.purchase],
    buyerSales: [buyerRes.sale],
    cashTransactions: [],
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    loans: [],
    loanMovements: [],
    lentLoans: [],
    lentLoanMovements: [],
  });
  assert.equal(auditBeforeSettlement.allPassed, true);

  // Verify unified records feed displays clear Opening Credit / Opening Payable badges
  const feed = buildUnifiedRecordsFeed({
    farmerPurchases: [farmerRes.purchase],
    buyerSales: [buyerRes.sale],
    cashTransactions: [],
    shrinkageLogs: [],
    moneyTransfers: [],
    profitPayouts: [],
  });
  assert.equal(feed.length, 2);
  assert.equal(feed.find((r) => r.entityId === buyerRes.sale!.id)?.badgeLabel, 'Opening Credit');
  assert.equal(feed.find((r) => r.entityId === farmerRes.purchase!.id)?.badgeLabel, 'Opening Payable');
});
