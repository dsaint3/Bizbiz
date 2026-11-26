import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMoneyTransfer,
  applyCreatePayout,
  applyUpdatePayout,
  applyDeletePayout,
  calculateRetainedProfitSummary,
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
