import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPurchaseEdit, applySaleEdit, LedgerEditableState } from './ledgerEdit';
import {
  INITIAL_VARIETIES,
  INITIAL_STOCK_LOTS,
  INITIAL_PURCHASES,
  INITIAL_SALES,
  INITIAL_TRANSACTIONS,
  INITIAL_DRAWER_CASH,
} from '../data/seedData';
import { summarizeVarietyStockFromLots, getSalePaymentTotals } from './tradingMath';

function createSampleState(): LedgerEditableState {
  return {
    varieties: INITIAL_VARIETIES.map((v) => ({ ...v })),
    stockLots: INITIAL_STOCK_LOTS.map((l) => ({ ...l })),
    farmerPurchases: INITIAL_PURCHASES.map((p) => ({ ...p })),
    buyerSales: INITIAL_SALES.map((s) => ({
      ...s,
      items: s.items.map((it) => ({
        ...it,
        lotAllocations: it.lotAllocations ? it.lotAllocations.map((a) => ({ ...a })) : undefined,
      })),
      paymentHistory: s.paymentHistory.map((ph) => ({ ...ph })),
    })),
    cashTransactions: INITIAL_TRANSACTIONS.map((t) => ({ ...t })),
    drawerCash: INITIAL_DRAWER_CASH,
    bankBalance: 1250000,
    walletBalance: 600000,
  };
}

test('applyPurchaseEdit recalculates purchase totals, stock lot weight/WAC, cash drawer, and downstream sale profit', () => {
  const state = createSampleState();
  // pur-102: S. Premadasa MICH 800kg @ Rs. 540/kg, Paid Rs. 429,200 (labor 2000 + scale 800)
  // Linked to lot-mich-01, which has 0 remaining (600kg sold to sale-204 + 400kg? Wait: seedData has initialWeightKg 800, remainingWeightKg 800)
  // Actually pur-104 is M. Senanayake Wanni 1000kg @ 510, paid 506,500
  const res = applyPurchaseEdit(state, {
    id: 'pur-104',
    date: '2026-10-27',
    farmerName: 'M. Senanayake Updated',
    phone: '077-619-4022',
    village: 'Nochchiyagama',
    varietyId: 'var-wanni',
    bagsCount: 0, // optional sacks omitted
    netWeightKg: 1200, // +200 kg
    ratePerKg: 500, // changed from 510 to 500
    unloadingLaborFee: 2000,
    weighScaleFee: 1000,
    // Total gross = 600,000; Net payable = 597,000; cash delta = +90,500
    cashPaidTotal: 597000,
    paymentMode: 'CASH_DRAWER',
    notes: 'Corrected weight and rate without sacks',
  });

  assert.equal(res.success, true);
  assert.ok(res.nextState);
  const next = res.nextState!;

  const editedPur = next.farmerPurchases.find((p) => p.id === 'pur-104')!;
  assert.equal(editedPur.date, '2026-10-27');
  assert.equal(editedPur.bagsCount, 0);
  assert.equal(editedPur.tarePerBagKg, 0);
  assert.equal(editedPur.netWeightKg, 1200);
  assert.equal(editedPur.totalGrossAmount, 600000);
  assert.equal(editedPur.netCashPaidToFarmer, 597000);
  assert.equal(editedPur.unpaidPayableToFarmer, 0);
  assert.equal(editedPur.paymentStatus, 'PAID');

  // Stock lot updated (+200 kg -> Wanni stock goes from 4400 to 4600)
  const editedLot = next.stockLots.find((l) => l.purchaseId === 'pur-104')!;
  assert.equal(editedLot.initialWeightKg, 1200);
  assert.equal(editedLot.remainingWeightKg, 1200);
  assert.equal(editedLot.ratePerKg, 500);
  assert.equal(editedLot.initialBags, 0);

  const wanni = next.varieties.find((v) => v.id === 'var-wanni')!;
  assert.equal(wanni.netKgInStock, 4600);
  // WAC check: (1200*500 + 600*475 + 1200*480 + 1600*465) / 4600 = 2,205,000 / 4600 = 479.35
  assert.equal(wanni.avgCostPerKg, 479.35);

  // Drawer cash decreased by 597,000 - 506,500 = 90,500 => 425,000 - 90,500 = 334,500
  assert.equal(next.drawerCash, 334500);

  // Other purchases remain untouched
  assert.equal(next.farmerPurchases.length, INITIAL_PURCHASES.length);
  assert.equal(next.buyerSales.length, INITIAL_SALES.length);
});

test('applyPurchaseEdit updates linked buyer sale profit when purchase rate changes', () => {
  const state = createSampleState();
  // pur-102 is linked to lot-mich-01 (initial 800kg), which is referenced in sale-204 (600kg) & sale-205 (400kg)
  // First mark 600kg as sold on lot-mich-01 to simulate live depletion
  state.stockLots = state.stockLots.map((l) =>
    l.id === 'lot-mich-01' ? { ...l, remainingWeightKg: 200, remainingBags: 5 } : l
  );

  // Reducing weight below 600kg already sold must fail cleanly
  const failRes = applyPurchaseEdit(state, {
    id: 'pur-102',
    date: '2026-10-28',
    farmerName: 'S. Premadasa',
    phone: '071-884-3310',
    village: 'Thambuttegama',
    varietyId: 'var-mich',
    bagsCount: 20,
    netWeightKg: 500,
    ratePerKg: 560,
    unloadingLaborFee: 2000,
    weighScaleFee: 800,
    cashPaidTotal: 277200,
    paymentMode: 'CASH_DRAWER',
  });
  assert.equal(failRes.success, false);

  // Editing rate from 540 to 560 with valid weight 800kg updates sale-204 profit!
  const okRes = applyPurchaseEdit(state, {
    id: 'pur-102',
    date: '2026-10-28',
    farmerName: 'S. Premadasa',
    phone: '071-884-3310',
    village: 'Thambuttegama',
    varietyId: 'var-mich',
    bagsCount: 20,
    netWeightKg: 800,
    ratePerKg: 560,
    unloadingLaborFee: 2000,
    weighScaleFee: 800,
    cashPaidTotal: 445200,
    paymentMode: 'BANK_UPI',
  });
  assert.equal(okRes.success, true);
  const sale204 = okRes.nextState!.buyerSales.find((s) => s.id === 'sale-204')!;
  // 600 kg sold @ 660 = 396,000; new buy rate 560 * 600 = 336,000 => profit = 60,000
  assert.equal(sale204.grossProfit, 60000);
  assert.equal(sale204.costBasisPerKg, 560);
});

test('applySaleEdit recalculates invoice totals, profit, stock, credits, and cash drawer', () => {
  const state = createSampleState();
  // sale-204: MICH 600kg @ 660 = 396,000 (lot-mich-01 @ 540), Paid 396,000 via BANK_UPI
  const res = applySaleEdit(state, {
    id: 'sale-204',
    date: '2026-10-27',
    buyerName: 'Southern Fresh Produce Updated',
    buyerPhone: '071-224-6677',
    items: [
      {
        varietyId: 'var-mich',
        bagsCount: 0, // optional sacks
        netWeightKg: 500, // reduced by 100 kg
        ratePerKg: 680, // increased selling price
      },
    ],
    cashPaidTotal: 200000, // changed from 396,000 to partial 200,000
    paymentMode: 'BANK_UPI',
    dueDate: '2026-10-31',
    notes: 'Revised to 500 kg partial credit',
  });

  assert.equal(res.success, true);
  const next = res.nextState!;
  const editedSale = next.buyerSales.find((s) => s.id === 'sale-204')!;

  assert.equal(editedSale.date, '2026-10-27');
  assert.equal(editedSale.bagsCount, 0);
  assert.equal(editedSale.netWeightKg, 500);
  assert.equal(editedSale.totalAmount, 340000); // 500 * 680
  assert.equal(editedSale.creditAmount, 340000);
  assert.equal(editedSale.status, 'PARTIAL');

  const paymentTotals = getSalePaymentTotals(editedSale);
  assert.equal(paymentTotals.totalPaid, 200000);
  assert.equal(paymentTotals.remainingCredit, 140000);

  // Cost = 500 * 540 = 270,000 => Profit = 340,000 - 270,000 = 70,000
  assert.equal(editedSale.grossProfit, 70000);

  // Cash delta = 200,000 - 396,000 = -196,000 => bankBalance = 1,250,000 - 196,000 = 1,054,000
  assert.equal(next.bankBalance, 1054000);

  // Stock restored 600 kg on lot-mich-01 then deducted 500 kg => net +100 kg on lot-mich-01
  const lotMich01 = next.stockLots.find((l) => l.id === 'lot-mich-01')!;
  assert.equal(lotMich01.remainingWeightKg, 900);
});

test('applySaleEdit handles legacy sale without lotAllocations and rejects exceeding stock', () => {
  const state = createSampleState();
  // sale-201 has no lotAllocations: Wanni 1600kg @ 580 (cost 480)
  // Try increasing to 10,000kg (exceeds Wanni 4,400kg available) -> should fail cleanly
  const failRes = applySaleEdit(state, {
    id: 'sale-201',
    date: '2026-10-26',
    buyerName: 'Lanka Fresh Produce Wholesalers',
    buyerPhone: '077-991-2300',
    items: [{ varietyId: 'var-wanni', bagsCount: 250, netWeightKg: 10000, ratePerKg: 580 }],
    cashPaidTotal: 628000,
    paymentMode: 'BANK_UPI',
    dueDate: '2026-10-28',
  });
  assert.equal(failRes.success, false);

  // Reduce sale-201 from 1600kg to 1400kg -> 200kg returned to Wanni warehouse stock (4400 -> 4600)
  const okRes = applySaleEdit(state, {
    id: 'sale-201',
    date: '2026-10-26',
    buyerName: 'Lanka Fresh Produce Wholesalers',
    buyerPhone: '077-991-2300',
    items: [{ varietyId: 'var-wanni', bagsCount: 35, netWeightKg: 1400, ratePerKg: 580 }],
    cashPaidTotal: 628000,
    paymentMode: 'BANK_UPI',
    dueDate: '2026-10-28',
  });
  assert.equal(okRes.success, true);
  const next = okRes.nextState!;
  const wanni = next.varieties.find((v) => v.id === 'var-wanni')!;
  assert.equal(wanni.netKgInStock, 4600);
  const edited = next.buyerSales.find((s) => s.id === 'sale-201')!;
  assert.equal(edited.totalAmount, 812000); // 1400 * 580
  assert.equal(edited.grossProfit, 140000); // 1400 * (580 - 480)
});

test('applyPurchaseEdit supports WALLET payment mode and restores prior payment location when switched', () => {
  const state = createSampleState();
  // pur-104 originally paid Rs. 506,500 via CASH_DRAWER (tx-003). Switch it to WALLET with updated amount Rs. 520,000.
  const failRes = applyPurchaseEdit(state, {
    id: 'pur-104',
    date: '2026-10-27',
    farmerName: 'M. Senanayake',
    phone: '077-619-4022',
    village: 'Nochchiyagama',
    varietyId: 'var-wanni',
    bagsCount: 25,
    netWeightKg: 1500,
    ratePerKg: 500,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    cashPaidTotal: 750000, // exceeds walletBalance 600,000
    paymentMode: 'WALLET',
  });
  assert.equal(failRes.success, false);

  const okRes = applyPurchaseEdit(state, {
    id: 'pur-104',
    date: '2026-10-27',
    farmerName: 'M. Senanayake',
    phone: '077-619-4022',
    village: 'Nochchiyagama',
    varietyId: 'var-wanni',
    bagsCount: 25,
    netWeightKg: 1000,
    ratePerKg: 520,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    cashPaidTotal: 520000,
    paymentMode: 'WALLET',
  });
  assert.equal(okRes.success, true);
  const next = okRes.nextState!;
  // Drawer restored 506,500 (425,000 + 506,500 = 931,500)
  assert.equal(next.drawerCash, 931500);
  // Wallet deducted 520,000 (600,000 - 520,000 = 80,000)
  assert.equal(next.walletBalance, 80000);
  const tx = next.cashTransactions.find((t) => t.relatedEntityId === 'pur-104')!;
  assert.equal(tx.paymentMode, 'WALLET');
  assert.equal(tx.amount, 520000);
});
