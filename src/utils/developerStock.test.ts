import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteStockBatchSafely } from './developerStock';
import { BuyerSale, ChiliVariety, ShrinkageLog, StockLot } from '../types';
import { allocateFifoFromStockLots } from './tradingMath';
import { runFullLedgerMathAudit } from './ledgerAudit';

const baseVariety = (id: string, name: string, kg: number, bags: number, avgCost: number): ChiliVariety => ({
  id,
  name,
  localName: name,
  grade: 'Grade A (Fresh Green)',
  bagsInStock: bags,
  netKgInStock: kg,
  avgCostPerKg: avgCost,
  benchmarkMarketRate: avgCost + 80,
});

const makeLot = (overrides: Partial<StockLot> = {}): StockLot => ({
  id: 'lot-1',
  purchaseId: 'pur-1',
  invoiceNo: 'FP-001',
  date: '2026-12-10',
  farmerName: 'Farmer Silva',
  varietyId: 'var-wanni',
  varietyName: 'Wanni',
  ratePerKg: 500,
  initialBags: 2,
  remainingBags: 2,
  initialWeightKg: 100,
  remainingWeightKg: 100,
  ...overrides,
});

test('deleteStockBatchSafely completely removes an unused opening/regular batch and updates variety totals', () => {
  const lot1 = makeLot({ id: 'lot-1', remainingWeightKg: 100, initialWeightKg: 100, ratePerKg: 500 });
  const lot2 = makeLot({
    id: 'lot-open-2',
    purchaseId: '',
    invoiceNo: 'OPEN-002',
    date: '2026-12-12',
    farmerName: 'Opening Stock Baseline',
    ratePerKg: 600,
    initialBags: 1,
    remainingBags: 1,
    initialWeightKg: 50,
    remainingWeightKg: 50,
    isOpeningBaseline: true,
  });

  const varieties = [baseVariety('var-wanni', 'Wanni', 150, 3, 533.33)];

  const res = deleteStockBatchSafely({
    lotId: 'lot-open-2',
    stockLots: [lot1, lot2],
    varieties,
    buyerSales: [],
    shrinkageLogs: [],
  });

  assert.equal(res.success, true);
  assert.equal(res.deletedWeightKg, 50);
  assert.equal(res.hadPriorUsage, false);
  assert.equal(res.nextStockLots.length, 1);
  assert.equal(res.nextStockLots[0].id, 'lot-1');

  const updatedWanni = res.nextVarieties[0];
  assert.equal(updatedWanni.netKgInStock, 100);
  assert.equal(updatedWanni.bagsInStock, 2);
  assert.equal(updatedWanni.avgCostPerKg, 500);
});

test('deleteStockBatchSafely cleanly closes remaining FIFO slice of partially sold batch without breaking sales or audit math', () => {
  const lotPartial = makeLot({
    id: 'lot-partial',
    invoiceNo: 'FP-010',
    date: '2026-12-10',
    ratePerKg: 450,
    initialBags: 4,
    remainingBags: 2,
    initialWeightKg: 100,
    remainingWeightKg: 40, // 60 kg already sold
  });
  const lotNewer = makeLot({
    id: 'lot-newer',
    invoiceNo: 'FP-011',
    date: '2026-12-11',
    ratePerKg: 520,
    initialBags: 2,
    remainingBags: 2,
    initialWeightKg: 80,
    remainingWeightKg: 80,
  });

  const sale1: BuyerSale = {
    id: 'sale-1',
    invoiceNo: 'INV-100',
    date: '2026-12-11',
    buyerName: 'Colombo Buyer',
    buyerPhone: '0771234567',
    items: [
      {
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 2,
        netWeightKg: 60,
        ratePerKg: 580,
        costBasisPerKg: 450,
        lineTotal: 34800,
        lineGrossProfit: 7800,
        lotAllocations: [
          {
            lotId: 'lot-partial',
            lotLabel: 'FP-010 · Farmer Silva',
            purchaseRatePerKg: 450,
            weightKg: 60,
            bagsCount: 2,
          },
        ],
      },
    ],
    varietyId: 'var-wanni',
    varietyName: 'Wanni',
    bagsCount: 2,
    netWeightKg: 60,
    ratePerKg: 580,
    totalAmount: 34800,
    costBasisPerKg: 450,
    grossProfit: 7800,
    cashReceivedNow: 34800,
    creditAmount: 0,
    dueDate: '2026-12-11',
    status: 'PAID',
    paymentHistory: [],
  };

  const varieties = [baseVariety('var-wanni', 'Wanni', 120, 4, 496.67)];

  const res = deleteStockBatchSafely({
    lotId: 'lot-partial',
    stockLots: [lotPartial, lotNewer],
    varieties,
    buyerSales: [sale1],
    shrinkageLogs: [],
  });

  assert.equal(res.success, true);
  assert.equal(res.deletedWeightKg, 40);
  assert.equal(res.hadPriorUsage, true);

  // Remaining weight on partial lot is 0, initialWeightKg capped cleanly to sold 60 kg
  const closedLot = res.nextStockLots.find((l) => l.id === 'lot-partial')!;
  assert.equal(closedLot.remainingWeightKg, 0);
  assert.equal(closedLot.remainingBags, 0);
  assert.equal(closedLot.initialWeightKg, 60);
  assert.equal(closedLot.initialBags, 2);

  // Variety totals drop by exactly 40 kg and 2 bags, WAC shifts cleanly to lotNewer (Rs. 520)
  const updatedWanni = res.nextVarieties[0];
  assert.equal(updatedWanni.netKgInStock, 80);
  assert.equal(updatedWanni.bagsInStock, 2);
  assert.equal(updatedWanni.avgCostPerKg, 520);

  // Subsequent FIFO allocation skips deleted/closed lot-partial and allocates strictly from lot-newer
  const fifoNext = allocateFifoFromStockLots(res.nextStockLots, 'var-wanni', 50, 1);
  assert.equal(fifoNext.length, 1);
  assert.equal(fifoNext[0].lotId, 'lot-newer');
  assert.equal(fifoNext[0].weightKg, 50);

  // Full ledger math audit passes 100% with cash untouched
  const audit = runFullLedgerMathAudit({
    todayDate: '2026-12-12',
    drawerCash: 34800,
    bankBalance: 0,
    walletBalance: 0,
    loanCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
    heldUpBalance: 0,
    varieties: res.nextVarieties,
    stockLots: res.nextStockLots,
    farmerPurchases: [],
    buyerSales: [sale1],
    cashTransactions: [],
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    loans: [],
    loanMovements: [],
    lentLoans: [],
    lentLoanMovements: [],
  });
  assert.equal(audit.allPassed, true);
});

test('deleteStockBatchSafely handles shrinkage-referenced batch and missing lotId gracefully', () => {
  const lotShrunk = makeLot({
    id: 'lot-shrunk',
    initialWeightKg: 50,
    remainingWeightKg: 47, // 3 kg dried
    initialBags: 1,
    remainingBags: 1,
  });
  const shrinkLog: ShrinkageLog = {
    id: 'shr-1',
    date: '2026-12-11',
    varietyId: 'var-wanni',
    varietyName: 'Wanni',
    lostKg: 3,
    reason: 'DRYING_MOISTURE_LOSS',
    estimatedCostLoss: 1500,
    lotIds: ['lot-shrunk'],
  };

  const res = deleteStockBatchSafely({
    lotId: 'lot-shrunk',
    stockLots: [lotShrunk],
    varieties: [baseVariety('var-wanni', 'Wanni', 47, 1, 500)],
    buyerSales: [],
    shrinkageLogs: [shrinkLog],
  });
  assert.equal(res.success, true);
  assert.equal(res.deletedWeightKg, 47);
  assert.equal(res.hadPriorUsage, true);
  assert.equal(res.nextVarieties[0].netKgInStock, 0);
  assert.equal(res.nextVarieties[0].bagsInStock, 0);

  const missing = deleteStockBatchSafely({
    lotId: 'non-existent',
    stockLots: [lotShrunk],
    varieties: [baseVariety('var-wanni', 'Wanni', 47, 1, 500)],
    buyerSales: [],
    shrinkageLogs: [shrinkLog],
  });
  assert.equal(missing.success, false);
});
