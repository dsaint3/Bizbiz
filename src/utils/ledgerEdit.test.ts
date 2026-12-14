import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPurchaseEdit,
  applySaleEdit,
  applyDeletePurchase,
  applyDeleteSale,
  applyUpdateShrinkageLog,
  applyDeleteShrinkageLog,
  applyRecordMultiShrinkage,
  splitPurchasePayments,
  splitSalePayments,
  LedgerEditableState,
} from './ledgerEdit';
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

test('applySaleEdit supports WALLET payment mode and switches deposit location cleanly', () => {
  const state = createSampleState();
  // sale-204 originally received Rs. 396,000 via BANK_UPI (bankBalance = 1,250,000, walletBalance = 600,000).
  // Switch sale-204 deposit to WALLET and adjust paid amount to Rs. 400,000.
  const okRes = applySaleEdit(state, {
    id: 'sale-204',
    date: '2026-10-28',
    buyerName: 'Southern Fresh Produce',
    buyerPhone: '071-224-6677',
    items: [
      {
        varietyId: 'var-mich',
        bagsCount: 15,
        netWeightKg: 600,
        ratePerKg: 700, // total 420,000
      },
    ],
    cashPaidTotal: 400000,
    paymentMode: 'WALLET',
    dueDate: '2026-10-30',
    notes: 'Moved sale collection into Wallet',
  });

  assert.equal(okRes.success, true);
  const next = okRes.nextState!;
  // Bank reversed Rs. 396,000 => 1,250,000 - 396,000 = 854,000
  assert.equal(next.bankBalance, 854000);
  // Wallet received Rs. 400,000 => 600,000 + 400,000 = 1,000,000
  assert.equal(next.walletBalance, 1000000);

  const editedSale = next.buyerSales.find((s) => s.id === 'sale-204')!;
  assert.equal(editedSale.paymentHistory[0].paymentMode, 'WALLET');
  assert.equal(editedSale.paymentHistory[0].amount, 400000);

  const tx = next.cashTransactions.find((t) => t.relatedEntityId === 'sale-204' && t.type === 'BUYER_CASH_SALE')!;
  assert.equal(tx.paymentMode, 'WALLET');
  assert.equal(tx.amount, 400000);

  // Attempting to switch back from WALLET (if wallet only had 100,000 left) must fail safely
  const lowWalletState: LedgerEditableState = {
    ...next,
    walletBalance: 100000,
  };
  const failSwitch = applySaleEdit(lowWalletState, {
    id: 'sale-204',
    date: '2026-10-28',
    buyerName: 'Southern Fresh Produce',
    buyerPhone: '071-224-6677',
    items: [{ varietyId: 'var-mich', bagsCount: 15, netWeightKg: 600, ratePerKg: 700 }],
    cashPaidTotal: 400000,
    paymentMode: 'CASH',
    dueDate: '2026-10-30',
  });
  assert.equal(failSwitch.success, false);
});

test('applyPurchaseEdit reconciles multi-payout farmer settlements across Drawer and Wallet accurately', () => {
  const base = createSampleState();
  // Simulate pur-103 (net payable 282,900) paid in 2 steps: 100,000 from CASH_DRAWER + 182,900 from WALLET
  const state: LedgerEditableState = {
    ...base,
    farmerPurchases: base.farmerPurchases.map((p) =>
      p.id === 'pur-103'
        ? {
            ...p,
            netCashPaidToFarmer: 282900,
            unpaidPayableToFarmer: 0,
            paymentStatus: 'PAID' as const,
          }
        : p
    ),
    cashTransactions: [
      {
        id: 'tx-settle-wallet',
        date: '2026-10-28',
        time: '11:00 AM',
        type: 'FARMER_PAYOUT',
        category: 'Farmer Pay-Later Settlement',
        amount: 182900,
        description: 'Settled via Wallet',
        paymentMode: 'WALLET',
        relatedEntityId: 'pur-103',
      },
      {
        id: 'tx-advance-drawer',
        date: '2026-10-27',
        time: '09:00 AM',
        type: 'FARMER_PAYOUT',
        category: 'Farmer Cash Purchase',
        amount: 100000,
        description: 'Advance via Drawer',
        paymentMode: 'CASH_DRAWER',
        relatedEntityId: 'pur-103',
      },
      ...base.cashTransactions,
    ],
  };

  // Now edit pur-103 to 282,900 paid entirely from BANK_UPI
  const pur103 = state.farmerPurchases.find((p) => p.id === 'pur-103')!;
  const res = applyPurchaseEdit(state, {
    id: 'pur-103',
    date: pur103.date,
    farmerName: pur103.farmerName,
    phone: pur103.phone,
    village: pur103.village,
    varietyId: pur103.varietyId,
    bagsCount: pur103.bagsCount,
    netWeightKg: pur103.netWeightKg,
    ratePerKg: pur103.ratePerKg,
    unloadingLaborFee: pur103.unloadingLaborFee,
    weighScaleFee: pur103.weighScaleFee,
    cashPaidTotal: 282900,
    paymentMode: 'BANK_UPI',
  });

  assert.equal(res.success, true);
  const next = res.nextState!;
  assert.equal(next.drawerCash, state.drawerCash + 100000);
  assert.equal(next.walletBalance, state.walletBalance + 182900);
  assert.equal(next.bankBalance, state.bankBalance - 282900);
  const txs = next.cashTransactions.filter((t) => t.relatedEntityId === 'pur-103' && t.type === 'FARMER_PAYOUT');
  assert.equal(txs.length, 1);
  assert.equal(txs[0].paymentMode, 'BANK_UPI');
  assert.equal(txs[0].amount, 282900);
});

test('applyPurchaseEdit supports Rs. 0/kg purchase rate without creating Rs. 0 cash outflow', () => {
  const state = createSampleState();
  const pur104 = state.farmerPurchases.find((p) => p.id === 'pur-104')!;
  const res = applyPurchaseEdit(state, {
    id: 'pur-104',
    date: pur104.date,
    farmerName: pur104.farmerName,
    phone: pur104.phone,
    village: pur104.village,
    varietyId: pur104.varietyId,
    bagsCount: pur104.bagsCount,
    netWeightKg: 50,
    ratePerKg: 0,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    cashPaidTotal: 0,
    paymentMode: 'CASH_DRAWER',
  });

  assert.equal(res.success, true);
  const next = res.nextState!;
  const editedPur = next.farmerPurchases.find((p) => p.id === 'pur-104')!;
  const editedLot = next.stockLots.find((l) => l.purchaseId === 'pur-104')!;
  assert.equal(editedPur.ratePerKg, 0);
  assert.equal(editedPur.totalGrossAmount, 0);
  assert.equal(editedLot.ratePerKg, 0);
  assert.equal(editedLot.remainingWeightKg, 50);
  const purTxs = next.cashTransactions.filter(
    (t) => t.relatedEntityId === 'pur-104' && t.type === 'FARMER_PAYOUT'
  );
  assert.equal(purTxs.length, 0);
  assert.equal(next.drawerCash, state.drawerCash + pur104.netCashPaidToFarmer);
});

test('applyDeletePurchase blocks deleting batches with sold stock and cleanly deletes unsold purchases', () => {
  const state = createSampleState();
  // Simulate partial sale on lot-mich-01 linked to pur-102
  const partiallySoldState: LedgerEditableState = {
    ...state,
    stockLots: state.stockLots.map((l) =>
      l.id === 'lot-mich-01' ? { ...l, remainingWeightKg: 200 } : l
    ),
  };
  const blocked = applyDeletePurchase(partiallySoldState, 'pur-102');
  assert.equal(blocked.success, false);

  // pur-104 is untouched/unsold (1000 kg @ 510, cash paid 506,500)
  const deleted = applyDeletePurchase(state, 'pur-104');
  assert.equal(deleted.success, true);
  const next = deleted.nextState!;
  assert.equal(next.farmerPurchases.some((p) => p.id === 'pur-104'), false);
  assert.equal(next.stockLots.some((l) => l.purchaseId === 'pur-104'), false);
  assert.equal(next.drawerCash, state.drawerCash + 506500);
  const wanni = next.varieties.find((v) => v.id === 'var-wanni')!;
  assert.equal(wanni.netKgInStock, 3400); // 4400 - 1000
});

test('applyDeleteSale restores lot stock and reverses cash collected from Bank/Drawer/Wallet', () => {
  const state = createSampleState();
  // sale-204: MICH 600 kg sold from lot-mich-01, collected 396,000 into BANK_UPI
  const deleted = applyDeleteSale(state, 'sale-204');
  assert.equal(deleted.success, true);
  const next = deleted.nextState!;
  assert.equal(next.buyerSales.some((s) => s.id === 'sale-204'), false);
  assert.equal(next.bankBalance, state.bankBalance - 396000);
  const lotMich = next.stockLots.find((l) => l.id === 'lot-mich-01')!;
  assert.equal(lotMich.remainingWeightKg, 1400); // 800 + 600 restored
});

test('applyUpdateShrinkageLog and applyDeleteShrinkageLog update/restore stock and cost loss without affecting cash', () => {
  const state = createSampleState();
  const shrinkageLogs = [
    {
      id: 'sh-1',
      date: '2026-10-28',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      lostKg: 10,
      reason: 'DRYING_MOISTURE_LOSS' as const,
      estimatedCostLoss: 4750,
      lotIds: ['lot-wanni-01'],
      ratePerKg: 475,
    },
  ];
  // Deduct 10kg from lot-wanni-01 (remaining 600 -> 590, rate 475)
  const initialRemaining = state.stockLots.find((l) => l.id === 'lot-wanni-01')!.remainingWeightKg;
  const lotsAfterLoss = state.stockLots.map((l) =>
    l.id === 'lot-wanni-01' ? { ...l, remainingWeightKg: initialRemaining - 10 } : l
  );
  const varietiesAfterLoss = state.varieties.map((v) =>
    summarizeVarietyStockFromLots(v, lotsAfterLoss)
  );

  // Edit shrinkage from 10 kg -> 4 kg (6 kg restored to lot-wanni-01)
  const edited = applyUpdateShrinkageLog(
    {
      varieties: varietiesAfterLoss,
      stockLots: lotsAfterLoss,
      shrinkageLogs,
    },
    {
      id: 'sh-1',
      date: '2026-10-28',
      lostKg: 4,
      reason: 'DRYING_MOISTURE_LOSS',
      notes: 'Re-weighed',
    }
  );
  assert.equal(edited.success, true);
  assert.equal(edited.nextState!.shrinkageLogs[0].lostKg, 4);
  assert.equal(edited.nextState!.shrinkageLogs[0].estimatedCostLoss, 1900); // 4 * 475
  assert.equal(
    edited.nextState!.stockLots.find((l) => l.id === 'lot-wanni-01')!.remainingWeightKg,
    initialRemaining - 4
  );

  // Delete shrinkage -> all 4 kg restored
  const deleted = applyDeleteShrinkageLog(edited.nextState!, 'sh-1');
  assert.equal(deleted.success, true);
  assert.equal(deleted.nextState!.shrinkageLogs.length, 0);
  assert.equal(
    deleted.nextState!.stockLots.find((l) => l.id === 'lot-wanni-01')!.remainingWeightKg,
    initialRemaining
  );
});

test('applyPurchaseEdit defaults blank farmerName to Market Supplier', () => {
  const state = createSampleState();
  const pur104 = state.farmerPurchases.find((p) => p.id === 'pur-104')!;
  const res = applyPurchaseEdit(state, {
    id: 'pur-104',
    date: pur104.date,
    farmerName: '   ',
    phone: '',
    village: '',
    varietyId: pur104.varietyId,
    bagsCount: 0,
    netWeightKg: pur104.netWeightKg,
    ratePerKg: pur104.ratePerKg,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    cashPaidTotal: pur104.netCashPaidToFarmer,
    paymentMode: 'CASH_DRAWER',
  });
  assert.equal(res.success, true);
  assert.equal(res.nextState!.farmerPurchases.find((p) => p.id === 'pur-104')!.farmerName, 'Market Supplier');
});

test('applyRecordMultiShrinkage logs multiple crops in one submission with FIFO cost deduction and cumulative validation', () => {
  const state = createSampleState();
  const initialWanniKg = state.varieties.find((v) => v.id === 'var-wanni')!.netKgInStock;
  const initialMichKg = state.varieties.find((v) => v.id === 'var-mich')!.netKgInStock;

  // Should reject cumulative over-stock for the same crop across two lines
  const overRes = applyRecordMultiShrinkage(
    {
      varieties: state.varieties,
      stockLots: state.stockLots,
      shrinkageLogs: [],
    },
    {
      items: [
        { varietyId: 'var-wanni', lostKg: initialWanniKg - 1, reason: 'DRYING_MOISTURE_LOSS' },
        { varietyId: 'var-wanni', lostKg: 5, reason: 'HANDLING_DAMAGE' },
      ],
      date: '2026-12-06',
    }
  );
  assert.equal(overRes.success, false);

  // Valid multi-crop moisture loss with .9 decimal kg
  const okRes = applyRecordMultiShrinkage(
    {
      varieties: state.varieties,
      stockLots: state.stockLots,
      shrinkageLogs: [],
    },
    {
      items: [
        { varietyId: 'var-wanni', lostKg: 0.9, reason: 'DRYING_MOISTURE_LOSS', notes: 'Sun drying' },
        { varietyId: 'var-mich', lostKg: 1.9, reason: 'SPOILAGE_LOSS', notes: 'Wet pods' },
      ],
      date: '2026-12-06',
      time: '15:20',
      idSeed: 9001,
    }
  );
  assert.equal(okRes.success, true);
  assert.equal(okRes.logs?.length, 2);
  assert.equal(okRes.nextState!.shrinkageLogs.length, 2);
  const afterWanniKg = okRes.nextState!.varieties.find((v) => v.id === 'var-wanni')!.netKgInStock;
  const afterMichKg = okRes.nextState!.varieties.find((v) => v.id === 'var-mich')!.netKgInStock;
  assert.equal(Math.round((initialWanniKg - afterWanniKg) * 1000) / 1000, 0.9);
  assert.equal(Math.round((initialMichKg - afterMichKg) * 1000) / 1000, 1.9);
});

test('applyPurchaseEdit and applySaleEdit preserve .9 decimal weights and rates cleanly', () => {
  const state = createSampleState();
  const pur104 = state.farmerPurchases.find((p) => p.id === 'pur-104')!;
  const pRes = applyPurchaseEdit(state, {
    id: 'pur-104',
    date: pur104.date,
    farmerName: pur104.farmerName,
    phone: pur104.phone,
    village: pur104.village,
    varietyId: pur104.varietyId,
    bagsCount: 0,
    netWeightKg: 10.9,
    ratePerKg: 500,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    cashPaidTotal: 5450,
    paymentMode: 'CASH_DRAWER',
  });
  assert.equal(pRes.success, true);
  const editedPur = pRes.nextState!.farmerPurchases.find((p) => p.id === 'pur-104')!;
  assert.equal(editedPur.netWeightKg, 10.9);
  assert.equal(editedPur.totalGrossAmount, 5450);

  const sale204 = pRes.nextState!.buyerSales.find((s) => s.id === 'sale-204')!;
  const sRes = applySaleEdit(pRes.nextState!, {
    id: 'sale-204',
    date: sale204.date,
    buyerName: sale204.buyerName,
    buyerPhone: sale204.buyerPhone,
    items: [
      {
        varietyId: sale204.varietyId,
        bagsCount: 0,
        netWeightKg: 0.9,
        ratePerKg: 650.5,
      },
    ],
    cashPaidTotal: 585.45,
    paymentMode: 'BANK_UPI',
    dueDate: sale204.dueDate,
  });
  assert.equal(sRes.success, true);
  const editedSale = sRes.nextState!.buyerSales.find((s) => s.id === 'sale-204')!;
  assert.equal(editedSale.netWeightKg, 0.9);
  assert.equal(editedSale.totalAmount, 585.45);
  assert.equal(editedSale.cashReceivedNow, 585.45);
});

test('applySaleEdit with upfrontCashPaid preserves subsequent CREDIT_COLLECTION settlements, updates Credit balance in place, and auto-marks PAID when remaining <= 0', () => {
  const base = createSampleState();
  // Create a credit sale with Rs. 10,000 upfront in WALLET and Rs. 15,000 subsequent CREDIT_COLLECTION in BANK_UPI
  // Total = 600kg @ 650 = 390,000 => Remaining = 365,000
  const saleId = 'sale-credit-sync';
  const creditSale = {
    ...base.buyerSales.find((s) => s.id === 'sale-204')!,
    id: saleId,
    invoiceNo: 'INV-2026-901',
    date: '2026-10-28',
    buyerName: 'Matale Mart',
    items: [
      {
        varietyId: 'var-mich',
        varietyName: 'MICH',
        bagsCount: 15,
        netWeightKg: 600,
        ratePerKg: 650,
        costBasisPerKg: 540,
        lineTotal: 390000,
        lineGrossProfit: 66000,
        lotAllocations: [
          {
            lotId: 'lot-mich-01',
            lotLabel: 'FP-102 · S. Premadasa',
            purchaseRatePerKg: 540,
            weightKg: 600,
            bagsCount: 15,
          },
        ],
      },
    ],
    totalAmount: 390000,
    creditAmount: 390000,
    cashReceivedNow: 10000,
    status: 'PARTIAL' as const,
    paymentHistory: [
      { id: 'cp-upfront', date: '2026-10-28', amount: 10000, paymentMode: 'WALLET' as const, notes: 'Upfront' },
      { id: 'cp-later', date: '2026-10-29', amount: 15000, paymentMode: 'BANK_UPI' as const, notes: 'Subsequent' },
    ],
  };

  const state: LedgerEditableState = {
    ...base,
    buyerSales: [creditSale, ...base.buyerSales],
    cashTransactions: [
      {
        id: 'tx-upfront-901',
        date: '2026-10-28',
        time: '09:00',
        type: 'BUYER_CASH_SALE',
        category: 'Sale Cash Receipt',
        amount: 10000,
        description: 'Upfront wallet',
        paymentMode: 'WALLET',
        relatedEntityId: saleId,
      },
      {
        id: 'tx-coll-901',
        date: '2026-10-29',
        time: '14:00',
        type: 'CREDIT_COLLECTION',
        category: 'Buyer Credit Collection',
        amount: 15000,
        description: 'Subsequent collection',
        paymentMode: 'BANK_UPI',
        relatedEntityId: saleId,
      },
      ...base.cashTransactions,
    ],
  };

  const splitBefore = splitSalePayments(creditSale, state.cashTransactions);
  assert.equal(splitBefore.upfrontPaid, 10000);
  assert.equal(splitBefore.subsequentPaid, 15000);

  // 1. Reject reducing bill below already-collected Rs. 15,000 subsequent credit
  const blockedTooLow = applySaleEdit(state, {
    id: saleId,
    date: '2026-10-28',
    buyerName: 'Matale Mart',
    buyerPhone: creditSale.buyerPhone,
    items: [{ varietyId: 'var-mich', bagsCount: 0, netWeightKg: 20, ratePerKg: 500 }], // total 10,000 < 15,000
    cashPaidTotal: 0,
    upfrontCashPaid: 0,
    paymentMode: 'WALLET',
    dueDate: '2026-11-05',
  });
  assert.equal(blockedTooLow.success, false);

  // 2. Edit rate to Rs. 700/kg (total 420,000) & increase upfront from 10,000 -> 20,000 in WALLET
  const editedRes = applySaleEdit(state, {
    id: saleId,
    date: '2026-10-28',
    buyerName: 'Matale Mart',
    buyerPhone: creditSale.buyerPhone,
    items: [{ varietyId: 'var-mich', bagsCount: 15, netWeightKg: 600, ratePerKg: 700 }],
    cashPaidTotal: 35000,
    upfrontCashPaid: 20000,
    paymentMode: 'WALLET',
    dueDate: '2026-11-05',
  });
  assert.equal(editedRes.success, true);
  const next = editedRes.nextState!;
  assert.equal(next.walletBalance, state.walletBalance + 10000); // only upfront +10,000 delta
  assert.equal(next.bankBalance, state.bankBalance); // BANK untouched!
  assert.equal(next.drawerCash, state.drawerCash); // DRAWER untouched!
  const editedSale = next.buyerSales.find((s) => s.id === saleId)!;
  assert.equal(editedSale.cashReceivedNow, 20000);
  assert.equal(getSalePaymentTotals(editedSale).totalPaid, 35000); // 20,000 upfront + 15,000 subsequent
  assert.equal(getSalePaymentTotals(editedSale).remainingCredit, 385000); // 420,000 - 35,000
  assert.equal(next.cashTransactions.filter((t) => t.relatedEntityId === saleId && t.type === 'CREDIT_COLLECTION').length, 1);

  // 3. Edit qty/rate down so New Bill Total = 35,000 (= 20,000 upfront + 15,000 collected) -> auto PAID
  const settledByEdit = applySaleEdit(next, {
    id: saleId,
    date: '2026-10-28',
    buyerName: 'Matale Mart',
    buyerPhone: creditSale.buyerPhone,
    items: [{ varietyId: 'var-mich', bagsCount: 0, netWeightKg: 50, ratePerKg: 700 }], // total 35,000
    cashPaidTotal: 35000,
    upfrontCashPaid: 20000,
    paymentMode: 'WALLET',
    dueDate: '2026-11-05',
  });
  assert.equal(settledByEdit.success, true);
  const paidSale = settledByEdit.nextState!.buyerSales.find((s) => s.id === saleId)!;
  assert.equal(paidSale.status, 'PAID');
  assert.equal(getSalePaymentTotals(paidSale).remainingCredit, 0);

  // 4. Delete sale from Records -> removes linked Credit & reverses both WALLET (20,000) and BANK (15,000)
  const deleted = applyDeleteSale(settledByEdit.nextState!, saleId);
  assert.equal(deleted.success, true);
  assert.equal(deleted.nextState!.buyerSales.some((s) => s.id === saleId), false);
  assert.equal(deleted.nextState!.walletBalance, settledByEdit.nextState!.walletBalance - 20000);
  assert.equal(deleted.nextState!.bankBalance, settledByEdit.nextState!.bankBalance - 15000);
  assert.equal(deleted.nextState!.cashTransactions.some((t) => t.relatedEntityId === saleId), false);
});

test('applyPurchaseEdit with upfrontCashPaid preserves subsequent Farmer Pay-Later Settlements and syncs payable cleanly', () => {
  const base = createSampleState();
  const pur104 = base.farmerPurchases.find((p) => p.id === 'pur-104')!;
  // Convert pur-104 into partial purchase: total 510,000, upfront 100,000 from CASH_DRAWER, subsequent 50,000 from BANK_UPI => unpaid 360,000
  const partialPur = {
    ...pur104,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    totalGrossAmount: 510000,
    netCashPaidToFarmer: 150000,
    unpaidPayableToFarmer: 360000,
    paymentStatus: 'PARTIAL' as const,
    ownCashPaid: 150000,
    loanMoneyPaid: 0,
    paymentMode: 'CASH_DRAWER' as const,
  };
  const state: LedgerEditableState = {
    ...base,
    farmerPurchases: base.farmerPurchases.map((p) => (p.id === 'pur-104' ? partialPur : p)),
    cashTransactions: [
      {
        id: 'tx-settle-104',
        date: '2026-10-28',
        time: '11:00',
        type: 'FARMER_PAYOUT',
        category: 'Farmer Pay-Later Settlement',
        amount: 50000,
        description: 'Subsequent bank settlement',
        paymentMode: 'BANK_UPI',
        relatedEntityId: 'pur-104',
        ownCashPortion: 50000,
        loanMoneyPortion: 0,
      },
      {
        id: 'tx-upfront-104',
        date: partialPur.date,
        time: '10:00',
        type: 'FARMER_PAYOUT',
        category: 'Farmer Cash Purchase',
        amount: 100000,
        description: 'Upfront cash paid on pur-104',
        paymentMode: 'CASH_DRAWER',
        relatedEntityId: 'pur-104',
        ownCashPortion: 100000,
        loanMoneyPortion: 0,
      },
      ...base.cashTransactions,
    ],
  };

  const splitBefore = splitPurchasePayments(partialPur, state.cashTransactions);
  assert.equal(splitBefore.upfrontPaid, 100000);
  assert.equal(splitBefore.subsequentPaid, 50000);

  // Edit purchase weight/rate so net payable = 200,000 (1,000 kg -> 400 kg @ 500), upfront stays 100,000 -> unpaid becomes 50,000
  const res = applyPurchaseEdit(state, {
    id: 'pur-104',
    date: partialPur.date,
    farmerName: partialPur.farmerName,
    phone: partialPur.phone,
    village: partialPur.village,
    varietyId: partialPur.varietyId,
    bagsCount: 10,
    netWeightKg: 400,
    ratePerKg: 500,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    cashPaidTotal: 150000,
    upfrontCashPaid: 100000,
    paymentMode: 'CASH_DRAWER',
  });
  assert.equal(res.success, true);
  const next = res.nextState!;
  assert.equal(next.drawerCash, state.drawerCash);
  assert.equal(next.bankBalance, state.bankBalance); // BANK settlement untouched
  const editedPur = next.farmerPurchases.find((p) => p.id === 'pur-104')!;
  assert.equal(editedPur.netCashPaidToFarmer, 150000);
  assert.equal(editedPur.unpaidPayableToFarmer, 50000);
  assert.equal(editedPur.paymentStatus, 'PARTIAL');
  assert.equal(
    next.cashTransactions.filter(
      (t) => t.relatedEntityId === 'pur-104' && t.category === 'Farmer Pay-Later Settlement'
    ).length,
    1
  );

  // Delete purchase -> restores BOTH upfront CASH_DRAWER (100,000) and subsequent BANK_UPI (50,000)
  const delRes = applyDeletePurchase(next, 'pur-104');
  assert.equal(delRes.success, true);
  assert.equal(delRes.nextState!.drawerCash, next.drawerCash + 100000);
  assert.equal(delRes.nextState!.bankBalance, next.bankBalance + 50000);
  assert.equal(delRes.nextState!.farmerPurchases.some((p) => p.id === 'pur-104'), false);
});



