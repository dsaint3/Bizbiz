import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDailyCashHistory } from './dailyCashHistory';
import { applyMoneyTransfer } from './treasuryMath';
import { CashTransaction } from '../types';

test('computeDailyCashHistory backfills historical days accurately backwards from live balances', () => {
  // Day 1 (2026-12-04): +100,000 Capital into Drawer -> Opening 0, Net +100,000, Closing 100,000
  // Day 2 (2026-12-05): Transfer 30,000 Drawer -> Wallet, Expense 5,000 Drawer -> Opening 100k/0, Net Drawer -35k Wallet +30k, Closing Drawer 65k Wallet 30k
  // Day 3 (2026-12-06 today): Cash Sale +20,000 Bank, Loan Allocation +40,000 Wallet -> Live balances: Drawer 65,000, Wallet 70,000, Bank 20,000 (Total 155,000)

  const t1 = applyMoneyTransfer(
    {
      balances: { DRAWER: 100000, WALLET: 0, BANK: 0 },
      moneyTransfers: [],
      cashTransactions: [],
    },
    {
      fromLocation: 'DRAWER',
      toLocation: 'WALLET',
      amount: 30000,
      date: '2026-12-05',
      time: '10:00',
      idSeed: 500,
    }
  );
  assert.equal(t1.success, true);
  const transfer = t1.transfer!;
  // Verify permanent before/after snapshots stored on transfer
  assert.equal(transfer.fromBefore, 100000);
  assert.equal(transfer.fromAfter, 70000);
  assert.equal(transfer.toBefore, 0);
  assert.equal(transfer.toAfter, 30000);

  const cashTransactions: CashTransaction[] = [
    {
      id: 'tx-cap',
      date: '2026-12-04',
      time: '08:00',
      type: 'CAPITAL_IN',
      category: 'Capital Addition',
      amount: 100000,
      description: 'Seed',
      paymentMode: 'CASH_DRAWER',
    },
    ...t1.nextState!.cashTransactions,
    {
      id: 'tx-exp',
      date: '2026-12-05',
      time: '14:00',
      type: 'OPERATING_EXPENSE',
      category: 'Food & Tea',
      amount: 5000,
      description: 'Lunch',
      paymentMode: 'CASH_DRAWER',
    },
    {
      id: 'tx-sale',
      date: '2026-12-06',
      time: '11:00',
      type: 'BUYER_CASH_SALE',
      category: 'Buyer Sale',
      amount: 20000,
      description: 'Walk-in Cash',
      paymentMode: 'BANK_UPI',
    },
    {
      id: 'tx-loan',
      date: '2026-12-06',
      time: '12:00',
      type: 'LOAN_ALLOCATION',
      category: 'Loan Received',
      amount: 40000,
      description: 'Loan -> Wallet',
      paymentMode: 'WALLET',
      toLocation: 'WALLET',
      relatedEntityId: 'lmov-1',
    },
  ];

  const history = computeDailyCashHistory({
    todayDate: '2026-12-06',
    drawerCash: 65000,
    walletBalance: 70000,
    bankBalance: 20000,
    cashTransactions,
    moneyTransfers: [transfer],
  });

  // Newest-first order
  assert.deepEqual(
    history.map((h) => h.date),
    ['2026-12-06', '2026-12-05', '2026-12-04']
  );

  const day3 = history[0];
  assert.equal(day3.isToday, true);
  assert.deepEqual(day3.closing, { DRAWER: 65000, WALLET: 70000, BANK: 20000, total: 155000 });
  assert.deepEqual(day3.netChange, { DRAWER: 0, WALLET: 40000, BANK: 20000, total: 60000 });
  assert.deepEqual(day3.opening, { DRAWER: 65000, WALLET: 30000, BANK: 0, total: 95000 });

  const day2 = history[1];
  assert.equal(day2.isToday, false);
  assert.deepEqual(day2.closing, { DRAWER: 65000, WALLET: 30000, BANK: 0, total: 95000 });
  assert.deepEqual(day2.netChange, { DRAWER: -35000, WALLET: 30000, BANK: 0, total: -5000 });
  assert.deepEqual(day2.opening, { DRAWER: 100000, WALLET: 0, BANK: 0, total: 100000 });

  const day1 = history[2];
  assert.deepEqual(day1.closing, { DRAWER: 100000, WALLET: 0, BANK: 0, total: 100000 });
  assert.deepEqual(day1.netChange, { DRAWER: 100000, WALLET: 0, BANK: 0, total: 100000 });
  assert.deepEqual(day1.opening, { DRAWER: 0, WALLET: 0, BANK: 0, total: 0 });
});
