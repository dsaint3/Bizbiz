import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMoneyTransfer,
  applyUpdateMoneyTransfer,
  applyDeleteMoneyTransfer,
  applyCreatePayout,
  applyUpdatePayout,
  applyDeletePayout,
  calculateRetainedProfitSummary,
  applyCreateExpense,
  applyUpdateExpense,
  applyDeleteExpense,
  applyUpdateCapitalDeposit,
  applyDeleteCapitalDeposit,
  calculateWorkingCapitalBreakdown,
  calculateDepositedBaseCapital,
} from './treasuryMath';
import { CashTransaction, MoneyTransfer, ProfitPayout } from '../types';

test('bidirectional Send & Fill transfers update exact balances, write ONE transaction, and prevent self/overdraft transfers', () => {
  const baseState = {
    balances: { DRAWER: 425000, BANK: 1250000, WALLET: 0 },
    moneyTransfers: [] as MoneyTransfer[],
    cashTransactions: [] as CashTransaction[],
  };

  // Prevent self-transfer
  const selfRes = applyMoneyTransfer(baseState, {
    fromLocation: 'DRAWER',
    toLocation: 'DRAWER',
    amount: 5000,
    date: '2026-10-28',
    time: '09:00 AM',
  });
  assert.equal(selfRes.success, false);

  // Prevent over-balance transfer
  const overdraftRes = applyMoneyTransfer(baseState, {
    fromLocation: 'WALLET',
    toLocation: 'DRAWER',
    amount: 1000,
    date: '2026-10-28',
    time: '09:05 AM',
  });
  assert.equal(overdraftRes.success, false);

  // Valid transfer: Drawer -> Wallet Rs. 25,000
  const sendRes = applyMoneyTransfer(baseState, {
    fromLocation: 'DRAWER',
    toLocation: 'WALLET',
    amount: 25000,
    description: 'Pocket float for morning errands',
    date: '2026-10-28',
    time: '09:15 AM',
    idSeed: 101,
  });
  assert.equal(sendRes.success, true);
  assert.ok(sendRes.nextState);
  assert.deepEqual(sendRes.nextState.balances, {
    DRAWER: 400000,
    BANK: 1250000,
    WALLET: 25000,
  });

  // Recorded as ONE transfer and ONE CashTransaction (not two independent rows)
  assert.equal(sendRes.nextState.moneyTransfers.length, 1);
  assert.equal(sendRes.nextState.cashTransactions.length, 1);
  const tx = sendRes.nextState.cashTransactions[0];
  assert.equal(tx.type, 'TRANSFER');
  assert.equal(tx.fromLocation, 'DRAWER');
  assert.equal(tx.toLocation, 'WALLET');
  assert.equal(tx.amount, 25000);
  assert.equal(tx.date, '2026-10-28');
  assert.equal(tx.time, '09:15 AM');

  // Transfer Bank -> Wallet Rs. 50,000 and Wallet -> Drawer Rs. 15,000
  const fillWalletFromBank = applyMoneyTransfer(sendRes.nextState, {
    fromLocation: 'BANK',
    toLocation: 'WALLET',
    amount: 50000,
    date: '2026-10-28',
    time: '10:00 AM',
    idSeed: 102,
  });
  assert.equal(fillWalletFromBank.success, true);
  assert.deepEqual(fillWalletFromBank.nextState?.balances, {
    DRAWER: 400000,
    BANK: 1200000,
    WALLET: 75000,
  });

  // Total cash across all 3 locations remains identical (1,675,000)
  const b = fillWalletFromBank.nextState!.balances;
  assert.equal(b.DRAWER + b.BANK + b.WALLET, 1675000);

  // Earned profit & operating expenses remain untouched
  const profit = calculateRetainedProfitSummary(
    [{ grossProfit: 100000 }],
    fillWalletFromBank.nextState!.cashTransactions,
    []
  );
  assert.equal(profit.totalEarnedNetProfit, 100000);
  assert.equal(profit.availableRetainedProfit, 100000);
});

test('payout enforces BOTH available retained profit AND cash location balance independently', () => {
  // Scenario A: Lots of cash in Bank (1,250,000), but earned net profit is only Rs. 40,000
  const stateHighCashLowProfit = {
    balances: { DRAWER: 425000, BANK: 1250000, WALLET: 10000 },
    profitPayouts: [] as ProfitPayout[],
    cashTransactions: [{ id: 'exp-1', date: '2026-10-28', time: '08:00 AM', type: 'OPERATING_EXPENSE', category: 'Rent', amount: 10000, description: 'Rent', paymentMode: 'CASH_DRAWER' }] as CashTransaction[],
    buyerSales: [{ grossProfit: 50000 }], // net earned profit = 50,000 - 10,000 = 40,000
  };

  // Trying to withdraw Rs. 60,000 from Bank must FAIL because retained profit is Rs. 40,000
  const blockedByProfit = applyCreatePayout(stateHighCashLowProfit, {
    location: 'BANK',
    amount: 60000,
    date: '2026-10-28',
    time: '11:00 AM',
    description: 'Too high for profit',
  });
  assert.equal(blockedByProfit.success, false);
  assert.match(blockedByProfit.message, /available earned profit/i);

  // Scenario B: High earned profit (200,000), but Wallet only holds Rs. 10,000
  const stateHighProfitLowWallet = {
    ...stateHighCashLowProfit,
    buyerSales: [{ grossProfit: 210000 }], // net earned profit = 200,000
  };

  const blockedByWalletCash = applyCreatePayout(stateHighProfitLowWallet, {
    location: 'WALLET',
    amount: 25000,
    date: '2026-10-28',
    time: '11:05 AM',
    description: 'Wallet cash shortage',
  });
  assert.equal(blockedByWalletCash.success, false);
  assert.match(blockedByWalletCash.message, /Insufficient cash in Wallet/i);
});

test('create, edit (exact Rs. 10k Drawer -> Rs. 15k Wallet example), and delete payout cleanly reverse & apply balances without affecting earned profit', () => {
  const initialState = {
    balances: { DRAWER: 425000, BANK: 1250000, WALLET: 20000 },
    profitPayouts: [] as ProfitPayout[],
    cashTransactions: [
      {
        id: 'exp-1',
        date: '2026-10-28',
        time: '08:00 AM',
        type: 'OPERATING_EXPENSE',
        category: 'Labor',
        amount: 5000,
        description: 'Unloading',
        paymentMode: 'CASH_DRAWER',
      },
    ] as CashTransaction[],
    buyerSales: [{ grossProfit: 105000 }], // Total earned net profit = Rs. 100,000
  };

  // 1. Create Rs. 10,000 payout from Drawer
  const created = applyCreatePayout(initialState, {
    location: 'DRAWER',
    amount: 10000,
    date: '2026-10-28',
    time: '02:00 PM',
    description: 'Home expenses',
    idSeed: 201,
  });
  assert.equal(created.success, true);
  assert.ok(created.payout && created.nextState);
  assert.equal(created.nextState.balances.DRAWER, 415000);

  const afterCreateSummary = calculateRetainedProfitSummary(
    initialState.buyerSales,
    created.nextState.cashTransactions,
    created.nextState.profitPayouts
  );
  // Historical earned profit stays Rs. 100,000; retained profit drops by 10,000 -> Rs. 90,000
  assert.equal(afterCreateSummary.totalEarnedNetProfit, 100000);
  assert.equal(afterCreateSummary.totalPaidOut, 10000);
  assert.equal(afterCreateSummary.availableRetainedProfit, 90000);

  // 2. Edit payout: change from Rs. 10,000 Drawer -> Rs. 15,000 Wallet
  const edited = applyUpdatePayout(
    {
      ...created.nextState,
      buyerSales: initialState.buyerSales,
    },
    {
      id: created.payout.id,
      location: 'WALLET',
      amount: 15000,
      date: '2026-10-28',
      description: 'Updated take-home from Wallet',
    }
  );
  assert.equal(edited.success, true);
  assert.ok(edited.nextState);

  // Drawer gets Rs. 10,000 back (425,000); Wallet loses Rs. 15,000 (5,000)
  assert.equal(edited.nextState.balances.DRAWER, 425000);
  assert.equal(edited.nextState.balances.WALLET, 5000);
  assert.equal(edited.nextState.balances.BANK, 1250000);

  const afterEditSummary = calculateRetainedProfitSummary(
    initialState.buyerSales,
    edited.nextState.cashTransactions,
    edited.nextState.profitPayouts
  );
  assert.equal(afterEditSummary.totalEarnedNetProfit, 100000);
  assert.equal(afterEditSummary.totalPaidOut, 15000);
  assert.equal(afterEditSummary.availableRetainedProfit, 85000);

  // Linked transaction updated to PROFIT_PAYOUT in WALLET for 15,000
  const payoutTxs = edited.nextState.cashTransactions.filter((t) => t.type === 'PROFIT_PAYOUT');
  assert.equal(payoutTxs.length, 1);
  assert.equal(payoutTxs[0].amount, 15000);
  assert.equal(payoutTxs[0].paymentMode, 'WALLET');

  // 3. Delete payout -> restores Wallet (+15,000 -> 20,000) & retained profit (100,000)
  const deleted = applyDeletePayout(edited.nextState, created.payout.id);
  assert.equal(deleted.success, true);
  assert.ok(deleted.nextState);
  assert.equal(deleted.nextState.balances.WALLET, 20000);
  assert.equal(deleted.nextState.balances.DRAWER, 425000);
  assert.equal(deleted.nextState.profitPayouts.length, 0);
  assert.equal(
    deleted.nextState.cashTransactions.filter((t) => t.type === 'PROFIT_PAYOUT').length,
    0
  );

  const afterDeleteSummary = calculateRetainedProfitSummary(
    initialState.buyerSales,
    deleted.nextState.cashTransactions,
    deleted.nextState.profitPayouts
  );
  assert.equal(afterDeleteSummary.totalEarnedNetProfit, 100000);
  assert.equal(afterDeleteSummary.totalPaidOut, 0);
  assert.equal(afterDeleteSummary.availableRetainedProfit, 100000);
});

test('daily expenses (Food, Transport, etc.) deduct cash balances & profits, and cleanly reverse on edit/delete', () => {
  const initialState = {
    balances: { DRAWER: 100000, BANK: 200000, WALLET: 15000 },
    cashTransactions: [] as CashTransaction[],
  };
  const sales = [{ grossProfit: 50000 }];

  // 1. Reject overdraft expense exceeding Wallet balance
  const overdraftRes = applyCreateExpense(initialState, {
    category: 'Transport & Fuel',
    amount: 20000,
    description: 'Lorry hire',
    location: 'WALLET',
    date: '2026-10-28',
    time: '09:00 AM',
  });
  assert.equal(overdraftRes.success, false);
  assert.match(overdraftRes.message, /Insufficient funds in Wallet/i);

  // 2. Record Food & Tea expense of Rs. 1,500 from Drawer
  const foodRes = applyCreateExpense(initialState, {
    category: 'Food & Tea',
    amount: 1500,
    description: 'Worker lunch & afternoon tea',
    location: 'DRAWER',
    date: '2026-10-28',
    time: '01:00 PM',
    idSeed: 301,
  });
  assert.equal(foodRes.success, true);
  assert.ok(foodRes.expense && foodRes.nextState);
  assert.equal(foodRes.nextState.balances.DRAWER, 98500);

  // 3. Record Transport & Fuel expense of Rs. 4,000 from Wallet
  const transportRes = applyCreateExpense(foodRes.nextState, {
    category: 'Transport & Fuel',
    amount: 4000,
    description: 'Three-wheeler & diesel to market',
    location: 'WALLET',
    date: '2026-10-28',
    time: '03:00 PM',
    idSeed: 302,
  });
  assert.equal(transportRes.success, true);
  assert.ok(transportRes.expense && transportRes.nextState);
  assert.equal(transportRes.nextState.balances.WALLET, 11000);

  // Total earned net profit drops by 1,500 + 4,000 = 5,500 -> 44,500
  const profitAfterCreate = calculateRetainedProfitSummary(
    sales,
    transportRes.nextState.cashTransactions,
    []
  );
  assert.equal(profitAfterCreate.totalEarnedNetProfit, 44500);
  assert.equal(profitAfterCreate.availableRetainedProfit, 44500);

  // 4. Edit Food expense: Rs. 1,500 Drawer -> Rs. 2,500 Wallet
  const editRes = applyUpdateExpense(transportRes.nextState, {
    id: foodRes.expense.id,
    category: 'Food & Tea',
    amount: 2500,
    description: 'Updated worker meals',
    location: 'WALLET',
    date: '2026-10-28',
  });
  assert.equal(editRes.success, true);
  assert.ok(editRes.nextState);
  // Drawer refunded 1,500 -> 100,000; Wallet charged 2,500 (11,000 - 2,500 = 8,500)
  assert.equal(editRes.nextState.balances.DRAWER, 100000);
  assert.equal(editRes.nextState.balances.WALLET, 8500);

  const profitAfterEdit = calculateRetainedProfitSummary(
    sales,
    editRes.nextState.cashTransactions,
    []
  );
  assert.equal(profitAfterEdit.totalEarnedNetProfit, 43500); // 50,000 - (2,500 + 4,000)

  // 5. Delete Transport expense (Rs. 4,000 from Wallet) -> Wallet +4,000 (12,500), profit +4,000 (47,500)
  const deleteRes = applyDeleteExpense(editRes.nextState, transportRes.expense.id);
  assert.equal(deleteRes.success, true);
  assert.ok(deleteRes.nextState);
  assert.equal(deleteRes.nextState.balances.WALLET, 12500);
  assert.equal(deleteRes.nextState.cashTransactions.length, 1);

  const profitAfterDelete = calculateRetainedProfitSummary(
    sales,
    deleteRes.nextState.cashTransactions,
    []
  );
  assert.equal(profitAfterDelete.totalEarnedNetProfit, 47500);
});

test('calculateWorkingCapitalBreakdown splits assets and reconciles previous days profits vs today vs payouts vs base capital', () => {
  const breakdown = calculateWorkingCapitalBreakdown({
    todayDate: '2026-11-27',
    drawerCash: 300000,
    bankBalance: 1200000,
    walletBalance: 50000,
    inventoryValue: 500000,
    uncollectedCredits: 250000,
    totalFarmerPayables: 80000,
    buyerSales: [
      { date: '2026-11-25', totalAmount: 400000, grossProfit: 60000 },
      { date: '2026-11-26', totalAmount: 500000, grossProfit: 90000 },
      { date: '2026-11-27', totalAmount: 200000, grossProfit: 35000 },
    ],
    cashTransactions: [
      { date: '2026-11-25', type: 'OPERATING_EXPENSE', amount: 10000 },
      { date: '2026-11-27', type: 'OPERATING_EXPENSE', amount: 5000 },
      { date: '2026-11-27', type: 'TRANSFER', amount: 50000 },
    ],
    profitPayouts: [{ amount: 20000 }],
  });

  // Assets side: (300k + 1.2M + 50k = 1.55M) + 500k stock + 250k credits = 2,300,000
  assert.equal(breakdown.totalLiquidCash, 1550000);
  assert.equal(breakdown.totalWorkingCapital, 2300000);

  // Previous days net profit: (60k - 10k) + 90k = 140,000 across 2 days
  assert.equal(breakdown.previousDaysCount, 2);
  assert.equal(breakdown.previousDaysNetProfit, 140000);
  assert.equal(breakdown.previousDaysBreakdown[0].date, '2026-11-26');
  assert.equal(breakdown.previousDaysBreakdown[0].netProfit, 90000);
  assert.equal(breakdown.previousDaysBreakdown[1].date, '2026-11-25');
  assert.equal(breakdown.previousDaysBreakdown[1].netProfit, 50000);

  // Today net profit: 35k - 5k = 30,000
  assert.equal(breakdown.todayNetProfit, 30000);
  assert.equal(breakdown.totalEarnedNetProfit, 170000);
  assert.equal(breakdown.totalPaidOut, 20000);

  // Retained profit in capital = 170,000 - 20,000 = 150,000
  assert.equal(breakdown.retainedProfitsInCapital, 150000);

  // Base Working Capital = 2,300,000 - 150,000 = 2,150,000
  assert.equal(breakdown.baseWorkingCapital, 2150000);
  assert.equal(breakdown.baseWorkingCapital + breakdown.retainedProfitsInCapital, breakdown.totalWorkingCapital);
});

test('moisture loss, shrinkage, and spoilage all reduce retained net profit, payout limit, and working capital equally without touching Base Capital', () => {
  const sales = [{ date: '2026-11-27', totalAmount: 100000, grossProfit: 20000 }];
  const txs: CashTransaction[] = [
    {
      id: 'tx-cap-deposit',
      date: '2026-11-25',
      time: '08:00 AM',
      type: 'CAPITAL_IN',
      category: 'Capital Addition',
      amount: 250000,
      description: 'Owner capital deposit',
      paymentMode: 'CASH_DRAWER',
    },
  ];
  const shrinkageLogs = [
    { date: '2026-11-27', reason: 'SPOILAGE_LOSS' as const, estimatedCostLoss: 3500 },
    { date: '2026-11-27', reason: 'DRYING_MOISTURE_LOSS' as const, estimatedCostLoss: 1200 },
    { date: '2026-11-26', reason: 'STORAGE_INSPECTION' as const, estimatedCostLoss: 800 },
    { date: '2026-11-26', reason: 'HANDLING_DAMAGE' as const, estimatedCostLoss: 500 },
  ];
  const totalShrinkageCost = 3500 + 1200 + 800 + 500; // 6,000

  // Retained profit subtracts ALL shrinkage & moisture losses (6,000) -> 14,000
  const retained = calculateRetainedProfitSummary(sales, txs, [], shrinkageLogs);
  assert.equal(retained.totalEarnedNetProfit, 14000);
  assert.equal(retained.availableRetainedProfit, 14000);

  // Base Capital (total deposited via Capital Addition) is NEVER reduced by moisture loss / shrinkage
  assert.equal(calculateDepositedBaseCapital(txs), 250000);

  // Payout exceeding net profit after moisture/shrinkage loss is blocked
  const payoutBlocked = applyCreatePayout(
    {
      balances: { DRAWER: 100000, BANK: 100000, WALLET: 0 },
      profitPayouts: [],
      cashTransactions: txs,
      buyerSales: sales,
      shrinkageLogs,
    },
    {
      location: 'DRAWER',
      amount: 15000,
      date: '2026-11-27',
      time: '04:00 PM',
    }
  );
  assert.equal(payoutBlocked.success, false);

  // Working capital breakdown reflects drop in both inventoryValue and retained profit so baseWorkingCapital stays invariant
  const beforeLoss = calculateWorkingCapitalBreakdown({
    todayDate: '2026-11-27',
    drawerCash: 200000,
    bankBalance: 0,
    walletBalance: 0,
    inventoryValue: 50000,
    uncollectedCredits: 0,
    totalFarmerPayables: 0,
    buyerSales: sales,
    cashTransactions: txs,
    profitPayouts: [],
    shrinkageLogs: [],
  });
  const afterLoss = calculateWorkingCapitalBreakdown({
    todayDate: '2026-11-27',
    drawerCash: 200000,
    bankBalance: 0,
    walletBalance: 0,
    inventoryValue: 50000 - totalShrinkageCost,
    uncollectedCredits: 0,
    totalFarmerPayables: 0,
    buyerSales: sales,
    cashTransactions: txs,
    profitPayouts: [],
    shrinkageLogs,
  });

  assert.equal(afterLoss.totalWorkingCapital, beforeLoss.totalWorkingCapital - totalShrinkageCost);
  assert.equal(afterLoss.todayNetProfit, 20000 - (3500 + 1200)); // 15,300
  assert.equal(afterLoss.previousDaysNetProfit, -(800 + 500)); // -1,300
  assert.equal(afterLoss.retainedProfitsInCapital, 14000);
  assert.equal(afterLoss.baseWorkingCapital, beforeLoss.baseWorkingCapital);
  assert.equal(calculateDepositedBaseCapital(txs), 250000);
});

test('calculateDepositedBaseCapital sums only Capital Addition deposits and ignores Opening Cash, refunds, expenses, and payouts', () => {
  const txs: CashTransaction[] = [
    {
      id: 'tx-open',
      date: '2026-10-28',
      time: '08:00 AM',
      type: 'CAPITAL_IN',
      category: 'Opening Cash',
      amount: 350000,
      description: 'Opening cash seed',
      paymentMode: 'CASH_DRAWER',
    },
    {
      id: 'tx-cap-1',
      date: '2026-10-29',
      time: '09:00 AM',
      type: 'CAPITAL_IN',
      category: 'Capital Addition',
      amount: 150000,
      description: 'Bank capital deposit',
      paymentMode: 'BANK_UPI',
    },
    {
      id: 'tx-cap-2',
      date: '2026-10-30',
      time: '10:30 AM',
      type: 'CAPITAL_IN',
      category: 'Capital Addition',
      amount: 82826,
      description: 'Drawer capital top-up',
      paymentMode: 'CASH_DRAWER',
    },
    {
      id: 'tx-refund',
      date: '2026-10-30',
      time: '11:00 AM',
      type: 'CAPITAL_IN',
      category: 'Purchase Edit Refund',
      amount: 25000,
      description: 'Edited farmer purchase',
      paymentMode: 'CASH_DRAWER',
    },
    {
      id: 'tx-exp',
      date: '2026-10-30',
      time: '01:00 PM',
      type: 'OPERATING_EXPENSE',
      category: 'Transport',
      amount: 5000,
      description: 'Transport',
      paymentMode: 'CASH_DRAWER',
    },
    {
      id: 'tx-pay',
      date: '2026-10-30',
      time: '05:00 PM',
      type: 'PROFIT_PAYOUT',
      category: 'Owner Profit Payout',
      amount: 20000,
      description: 'Payout',
      paymentMode: 'DRAWER' as unknown as CashTransaction['paymentMode'],
    },
  ];

  assert.equal(calculateDepositedBaseCapital(txs), 232826);
  assert.equal(calculateDepositedBaseCapital([]), 0);
});

test('applyUpdateCapitalDeposit and applyDeleteCapitalDeposit update affected cash location & Base Capital by exact delta', () => {
  const initial = {
    balances: { DRAWER: 100000, BANK: 50000, WALLET: 10000 },
    cashTransactions: [
      {
        id: 'tx-cap-1',
        date: '2026-12-01',
        time: '08:00',
        type: 'CAPITAL_IN' as const,
        category: 'Capital Addition',
        amount: 50000,
        description: 'Owner capital deposit',
        paymentMode: 'CASH_DRAWER' as const,
      },
    ],
  };

  // Same-location delta edit: 50,000 -> 65,000 (+15,000 to Drawer, Base Capital +15,000)
  const editedSameLoc = applyUpdateCapitalDeposit(initial, {
    id: 'tx-cap-1',
    amount: 65000,
    location: 'DRAWER',
    date: '2026-12-01',
    description: 'Updated deposit',
  });
  assert.equal(editedSameLoc.success, true);
  assert.equal(editedSameLoc.nextState!.balances.DRAWER, 115000);
  assert.equal(editedSameLoc.nextState!.balances.BANK, 50000);
  assert.equal(calculateDepositedBaseCapital(editedSameLoc.nextState!.cashTransactions), 65000);

  // Switch location: Drawer -> Bank, 65,000 -> 40,000 (Drawer -65k => 50k, Bank +40k => 90k)
  const editedSwitch = applyUpdateCapitalDeposit(editedSameLoc.nextState!, {
    id: 'tx-cap-1',
    amount: 40000,
    location: 'BANK',
    date: '2026-12-02',
    description: 'Moved to Bank',
  });
  assert.equal(editedSwitch.success, true);
  assert.equal(editedSwitch.nextState!.balances.DRAWER, 50000);
  assert.equal(editedSwitch.nextState!.balances.BANK, 90000);
  assert.equal(calculateDepositedBaseCapital(editedSwitch.nextState!.cashTransactions), 40000);

  // Delete deposit -> Bank -40k (50k), Base Capital 0
  const deleted = applyDeleteCapitalDeposit(editedSwitch.nextState!, 'tx-cap-1');
  assert.equal(deleted.success, true);
  assert.equal(deleted.nextState!.balances.BANK, 50000);
  assert.equal(calculateDepositedBaseCapital(deleted.nextState!.cashTransactions), 0);
});

test('applyUpdateMoneyTransfer and applyDeleteMoneyTransfer apply delta math across both moneyTransfers & CashTransactions without blocking intermediate balances', () => {
  const created = applyMoneyTransfer(
    {
      balances: { DRAWER: 100000, BANK: 200000, WALLET: 0 },
      moneyTransfers: [],
      cashTransactions: [],
    },
    {
      fromLocation: 'DRAWER',
      toLocation: 'BANK',
      amount: 40000,
      date: '2026-12-01',
      time: '09:00',
      idSeed: 901,
    }
  );
  assert.equal(created.success, true);
  // Simulate drawer later being low (e.g. 5,000 left after buying stock)
  const lowDrawerState = {
    ...created.nextState!,
    balances: { ...created.nextState!.balances, DRAWER: 5000 },
  };

  // Historical edit from 40,000 -> 30,000 (delta = -10,000 -> Drawer +10,000 = 15,000; Bank -10,000 = 230,000)
  const updated = applyUpdateMoneyTransfer(lowDrawerState, {
    id: 'tx-901', // Also works when edited via CashTransaction id
    fromLocation: 'DRAWER',
    toLocation: 'BANK',
    amount: 30000,
    description: 'Corrected transfer amount',
    date: '2026-12-01',
  });
  assert.equal(updated.success, true);
  assert.equal(updated.nextState!.balances.DRAWER, 15000);
  assert.equal(updated.nextState!.balances.BANK, 230000);
  assert.equal(updated.nextState!.moneyTransfers[0].amount, 30000);
  assert.equal(updated.nextState!.cashTransactions[0].amount, 30000);

  // Delete transfer -> reverses 30,000 back to Drawer (45,000) and out of Bank (200,000)
  const deleted = applyDeleteMoneyTransfer(updated.nextState!, 'trf-901');
  assert.equal(deleted.success, true);
  assert.equal(deleted.nextState!.balances.DRAWER, 45000);
  assert.equal(deleted.nextState!.balances.BANK, 200000);
  assert.equal(deleted.nextState!.moneyTransfers.length, 0);
  assert.equal(deleted.nextState!.cashTransactions.length, 0);
});

test('historical edits of expenses and payouts never block on intermediate low cash or profit balances', () => {
  const expenseRes = applyUpdateExpense(
    {
      balances: { DRAWER: 500, BANK: 0, WALLET: 0 },
      cashTransactions: [
        {
          id: 'tx-exp-1',
          date: '2026-12-01',
          time: '10:00',
          type: 'OPERATING_EXPENSE',
          category: 'Transport & Fuel',
          amount: 2000,
          description: 'Fuel',
          paymentMode: 'CASH_DRAWER',
        },
      ],
    },
    {
      id: 'tx-exp-1',
      category: 'Transport & Fuel',
      amount: 3000, // delta +1000 even though Drawer is only 500 now
      description: 'Fuel updated',
      location: 'DRAWER',
      date: '2026-12-01',
    }
  );
  assert.equal(expenseRes.success, true);
  assert.equal(expenseRes.nextState!.balances.DRAWER, -500);

  const payoutRes = applyUpdatePayout(
    {
      balances: { DRAWER: 1000, BANK: 0, WALLET: 0 },
      profitPayouts: [
        {
          id: 'pay-1',
          date: '2026-12-01',
          time: '17:00',
          location: 'DRAWER',
          amount: 10000,
        },
      ],
      cashTransactions: [
        {
          id: 'tx-pay-1',
          date: '2026-12-01',
          time: '17:00',
          type: 'PROFIT_PAYOUT',
          category: 'Owner Profit Payout',
          amount: 10000,
          description: 'Payout',
          paymentMode: 'CASH_DRAWER',
          relatedEntityId: 'pay-1',
        },
      ],
      buyerSales: [{ grossProfit: 8000 }], // Lower than 12,000 due to later loss/refund
    },
    {
      id: 'pay-1',
      location: 'DRAWER',
      amount: 12000, // delta +2000
      date: '2026-12-01',
    }
  );
  assert.equal(payoutRes.success, true);
  assert.equal(payoutRes.nextState!.balances.DRAWER, -1000);
});

test('previousDaysProfitOverride accumulates alongside live recorded prior-day and today profits + credit write-offs', () => {
  const sales = [
    { date: '2026-12-10', totalAmount: 100000, grossProfit: 14000 }, // yesterday live profit
    { date: '2026-12-11', totalAmount: 80000, grossProfit: 10000, writeOffAmount: 380, writeOffDate: '2026-12-11' }, // today live + price adj write-off
  ];
  const txs: CashTransaction[] = [
    {
      id: 'exp-yesterday',
      date: '2026-12-10',
      time: '12:00',
      type: 'OPERATING_EXPENSE',
      category: 'Transport',
      amount: 2000,
      description: 'Yesterday fuel',
      paymentMode: 'CASH_DRAWER',
    },
    {
      id: 'exp-today',
      date: '2026-12-11',
      time: '12:00',
      type: 'OPERATING_EXPENSE',
      category: 'Meals',
      amount: 2000,
      description: 'Today meals',
      paymentMode: 'CASH_DRAWER',
    },
  ];
  const payouts = [{ amount: 5000 }];

  // Live yesterday net = 14,000 - 2,000 = 12,000
  // Live today net = 10,000 - 2,000 - 380 = 7,620
  // Baseline override = 50,000 -> Total Earned = 50,000 + 12,000 + 7,620 = 69,620
  const retained = calculateRetainedProfitSummary(
    sales,
    txs,
    payouts,
    [],
    { todayDate: '2026-12-11', previousDaysProfitOverride: 50000 }
  );
  assert.equal(retained.baselineProfitOverride, 50000);
  assert.equal(retained.liveRecordedNetProfit, 19620);
  assert.equal(retained.totalWriteOffLosses, 380);
  assert.equal(retained.totalEarnedNetProfit, 69620);
  assert.equal(retained.availableRetainedProfit, 64620);

  const wc = calculateWorkingCapitalBreakdown({
    todayDate: '2026-12-11',
    drawerCash: 200000,
    bankBalance: 100000,
    walletBalance: 0,
    inventoryValue: 0,
    uncollectedCredits: 0,
    totalFarmerPayables: 0,
    buyerSales: sales,
    cashTransactions: txs,
    profitPayouts: payouts,
    previousDaysProfitOverride: 50000,
  });

  assert.equal(wc.baselineProfitOverride, 50000);
  assert.equal(wc.livePreviousDaysNetProfit, 12000);
  assert.equal(wc.previousDaysNetProfit, 62000);
  assert.equal(wc.todayNetProfit, 7620);
  assert.equal(wc.todayWriteOffLosses, 380);
  assert.equal(wc.totalEarnedNetProfit, 69620);
  assert.equal(wc.retainedProfitsInCapital, 64620);
  assert.equal(wc.baseWorkingCapital + wc.retainedProfitsInCapital, wc.totalWorkingCapital);
});
