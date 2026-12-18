import test from 'node:test';
import assert from 'node:assert/strict';
import {
  captureBucketSnapshot,
  diffBucketSnapshotsToHistoryEntries,
  exportLocationHistoryJsonString,
  filterLocationHistory,
  formatLocationHistoryAsText,
  formatSignedRupees,
  getAuditLocationSplit,
  summarizeLocationHistoryStats,
} from './locationHistory';
import { createEmptyLedgerSnapshot, normalizeLedgerSnapshot } from './ledgerStorage';
import { ChiliVariety } from '../types';

const SAMPLE_VARIETIES: ChiliVariety[] = [
  {
    id: 'v-1',
    name: 'Guntur Teja',
    localName: 'Teja',
    grade: 'Grade A (Fresh Green)',
    bagsInStock: 0,
    netKgInStock: 0,
    avgCostPerKg: 0,
    benchmarkMarketRate: 200,
  },
];

test('captureBucketSnapshot & getAuditLocationSplit separate Own Cash, Loan Money, Buyer Advance, and Held Up', () => {
  const snap = captureBucketSnapshot({
    drawerCash: 50000,
    bankBalance: 120000,
    walletBalance: 15000,
    heldUpBalance: 30000,
    loanCashByLocation: { DRAWER: 10000, BANK: 0, WALLET: 15000 },
    buyerAdvanceCashByLocation: { DRAWER: 5000, BANK: 20000, WALLET: 0 },
  });

  const drawerSplit = getAuditLocationSplit(snap, 'DRAWER');
  assert.equal(drawerSplit.total, 50000);
  assert.equal(drawerSplit.loanMoney, 10000);
  assert.equal(drawerSplit.buyerAdvance, 5000);
  assert.equal(drawerSplit.ownCash, 35000);

  const bankSplit = getAuditLocationSplit(snap, 'BANK');
  assert.equal(bankSplit.total, 120000);
  assert.equal(bankSplit.buyerAdvance, 20000);
  assert.equal(bankSplit.ownCash, 100000);

  const heldSplit = getAuditLocationSplit(snap, 'HELD_UP');
  assert.equal(heldSplit.total, 30000);
  assert.equal(heldSplit.ownCash, 0);
  assert.equal(heldSplit.loanMoney, 0);
});

test('diffBucketSnapshotsToHistoryEntries records Own Cash + Loan Money shortfall spend on expense', () => {
  const before = captureBucketSnapshot({
    drawerCash: 15000,
    bankBalance: 50000,
    walletBalance: 0,
    heldUpBalance: 0,
    loanCashByLocation: { DRAWER: 10000, BANK: 0, WALLET: 0 },
  });

  // Expense of Rs. 8,000 spends Rs. 5,000 Own Cash + Rs. 3,000 Loan Money
  const after = captureBucketSnapshot({
    drawerCash: 7000,
    bankBalance: 50000,
    walletBalance: 0,
    heldUpBalance: 0,
    loanCashByLocation: { DRAWER: 7000, BANK: 0, WALLET: 0 },
  });

  const entries = diffBucketSnapshotsToHistoryEntries(before, after, {
    actionType: 'EXPENSE',
    actionLabel: 'Expense · Labour',
    linkedId: 'exp-1',
    linkedLabel: 'Labour',
    description: 'Daily hamali wages',
    timestamp: 1700000000000,
    date: '2026-12-17',
    time: '10:30',
  });

  assert.equal(entries.length, 1);
  const e = entries[0];
  assert.equal(e.location, 'DRAWER');
  assert.equal(e.amountDelta, -8000);
  assert.equal(e.balanceBefore, 15000);
  assert.equal(e.balanceAfter, 7000);
  assert.equal(e.ownCashDelta, -5000);
  assert.equal(e.loanMoneyDelta, -3000);
  assert.equal(e.ownCashBefore, 5000);
  assert.equal(e.ownCashAfter, 0);
  assert.equal(e.loanMoneyBefore, 10000);
  assert.equal(e.loanMoneyAfter, 7000);
  assert.match(e.cashSplitSummary || '', /Own Cash: -Rs\. 5,000/);
  assert.match(e.cashSplitSummary || '', /Loan Money: -Rs\. 3,000/);
});

test('diffBucketSnapshotsToHistoryEntries labels transfers cleanly and tracks Held Up lent loan out + recovery', () => {
  const beforeTransfer = captureBucketSnapshot({
    drawerCash: 40000,
    bankBalance: 20000,
    walletBalance: 0,
    heldUpBalance: 0,
    loanCashByLocation: { DRAWER: 10000, BANK: 0, WALLET: 0 },
  });
  const afterTransfer = captureBucketSnapshot({
    drawerCash: 25000,
    bankBalance: 20000,
    walletBalance: 15000,
    heldUpBalance: 0,
    loanCashByLocation: { DRAWER: 5000, BANK: 0, WALLET: 5000 },
  });

  const transferEntries = diffBucketSnapshotsToHistoryEntries(beforeTransfer, afterTransfer, {
    actionType: 'TRANSFER_OUT',
    actionLabel: 'Internal Transfer',
    linkedId: 'trf-1',
    linkedLabel: 'Drawer → Wallet',
    description: 'Moved float to wallet',
    isTransfer: true,
    timestamp: 1700000001000,
    date: '2026-12-17',
    time: '11:00',
  });

  assert.equal(transferEntries.length, 2);
  const outEntry = transferEntries.find((e) => e.location === 'DRAWER');
  const inEntry = transferEntries.find((e) => e.location === 'WALLET');
  assert.ok(outEntry && inEntry);
  assert.equal(outEntry.actionType, 'TRANSFER_OUT');
  assert.equal(outEntry.actionLabel, 'Transfer Sent');
  assert.equal(outEntry.amountDelta, -15000);
  assert.equal(outEntry.loanMoneyDelta, -5000);
  assert.equal(inEntry.actionType, 'TRANSFER_IN');
  assert.equal(inEntry.actionLabel, 'Transfer Received');
  assert.equal(inEntry.amountDelta, 15000);
  assert.equal(inEntry.loanMoneyDelta, 5000);

  // Give loan out from Wallet (Rs. 12,000) -> Wallet drops, Held Up rises
  const afterLent = captureBucketSnapshot({
    drawerCash: 25000,
    bankBalance: 20000,
    walletBalance: 3000,
    heldUpBalance: 12000,
    loanCashByLocation: { DRAWER: 5000, BANK: 0, WALLET: 3000 },
  });
  const lentEntries = diffBucketSnapshotsToHistoryEntries(afterTransfer, afterLent, {
    actionType: 'LENT_OUT',
    actionLabel: 'Lent Loan Given',
    linkedId: 'lent-1',
    linkedLabel: 'Ramesh Trader',
    description: 'Lent Rs. 12,000 to Ramesh Trader',
    timestamp: 1700000002000,
    date: '2026-12-17',
    time: '11:15',
  });
  assert.equal(lentEntries.length, 2);
  const walletOut = lentEntries.find((e) => e.location === 'WALLET');
  const heldIn = lentEntries.find((e) => e.location === 'HELD_UP');
  assert.ok(walletOut && heldIn);
  assert.equal(walletOut.amountDelta, -12000);
  assert.equal(heldIn.amountDelta, 12000);
  assert.equal(heldIn.balanceBefore, 0);
  assert.equal(heldIn.balanceAfter, 12000);
});

test('diffBucketSnapshotsToHistoryEntries detects Edit Reversal and suppresses zero-change entries', () => {
  const before = captureBucketSnapshot({
    drawerCash: 20000,
    bankBalance: 30000,
    walletBalance: 0,
    heldUpBalance: 0,
  });
  // Sale was edited from Drawer (+5000) to Bank (+5000)
  const after = captureBucketSnapshot({
    drawerCash: 15000,
    bankBalance: 35000,
    walletBalance: 0,
    heldUpBalance: 0,
  });

  const editEntries = diffBucketSnapshotsToHistoryEntries(before, after, {
    actionType: 'SALE_EDIT',
    actionLabel: 'Sale Edit',
    linkedId: 'sale-1',
    linkedLabel: 'Kiran Spice',
    description: 'Switched payment to Bank',
    isEdit: true,
    normalDirection: 'INFLOW',
    timestamp: 1700000003000,
    date: '2026-12-17',
    time: '12:00',
  });

  assert.equal(editEntries.length, 2);
  const drawerReversal = editEntries.find((e) => e.location === 'DRAWER');
  const bankInflow = editEntries.find((e) => e.location === 'BANK');
  assert.ok(drawerReversal && bankInflow);
  assert.equal(drawerReversal.actionLabel, 'Edit Reversal · Sale Edit');
  assert.equal(bankInflow.actionLabel, 'Sale Edit');

  // Zero delta returns []
  const noChange = diffBucketSnapshotsToHistoryEntries(after, after, {
    actionType: 'SALE_EDIT',
    actionLabel: 'Sale Edit',
    description: 'Note only',
  });
  assert.equal(noChange.length, 0);
});

test('filterLocationHistory, stats, and text/json export work deterministically', () => {
  const entries = [
    ...diffBucketSnapshotsToHistoryEntries(
      captureBucketSnapshot({ drawerCash: 0, bankBalance: 0, walletBalance: 0, heldUpBalance: 0 }),
      captureBucketSnapshot({ drawerCash: 50000, bankBalance: 0, walletBalance: 0, heldUpBalance: 0 }),
      {
        actionType: 'CAPITAL_IN',
        actionLabel: 'Capital Deposit',
        description: 'Opening float',
        timestamp: 1000,
        date: '2026-12-16',
        time: '09:00',
      }
    ),
    ...diffBucketSnapshotsToHistoryEntries(
      captureBucketSnapshot({ drawerCash: 50000, bankBalance: 0, walletBalance: 0, heldUpBalance: 0 }),
      captureBucketSnapshot({ drawerCash: 45000, bankBalance: 5000, walletBalance: 0, heldUpBalance: 0 }),
      {
        actionType: 'TRANSFER_OUT',
        actionLabel: 'Internal Transfer',
        description: 'Bank deposit',
        isTransfer: true,
        timestamp: 2000,
        date: '2026-12-17',
        time: '10:00',
      }
    ),
  ];

  const drawerOnly = filterLocationHistory(entries, { location: 'DRAWER' });
  assert.equal(drawerOnly.length, 2);
  assert.equal(drawerOnly[0].timestamp, 2000); // Newest first

  const drawerOutflows = filterLocationHistory(entries, {
    location: 'DRAWER',
    direction: 'OUTFLOW',
    category: 'TRANSFERS',
  });
  assert.equal(drawerOutflows.length, 1);
  assert.equal(drawerOutflows[0].amountDelta, -5000);

  const stats = summarizeLocationHistoryStats(drawerOnly);
  assert.equal(stats.count, 2);
  assert.equal(stats.totalInflow, 50000);
  assert.equal(stats.totalOutflow, 5000);
  assert.equal(stats.netDelta, 45000);
  assert.equal(formatSignedRupees(-5000), '-Rs. 5,000');

  const text = formatLocationHistoryAsText(drawerOnly, 'Drawer');
  assert.match(text, /CHILLI LEDGER — MONEY LOCATION HISTORY \(DRAWER\)/);
  assert.match(text, /Rs\. 50,000 -> Rs\. 45,000/);

  const parsedJson = JSON.parse(exportLocationHistoryJsonString(drawerOnly, 'DRAWER'));
  assert.equal(parsedJson.locationScope, 'DRAWER');
  assert.equal(parsedJson.count, 2);
  assert.equal(parsedJson.summary.netDelta, 45000);
});

test('ledgerStorage normalizeLedgerSnapshot & createEmptyLedgerSnapshot handle moneyLocationHistory', () => {
  const empty = createEmptyLedgerSnapshot(SAMPLE_VARIETIES);
  assert.deepEqual(empty.moneyLocationHistory, []);

  // Legacy backup missing moneyLocationHistory normalizes safely to []
  const legacyNormalized = normalizeLedgerSnapshot({
    version: 6,
    updatedAt: 123,
    varieties: SAMPLE_VARIETIES,
    stockLots: [],
    manualDailyProfits: {},
    drawerCash: 1000,
    bankBalance: 2000,
    walletBalance: 500,
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    eodHistory: [],
    buyerContacts: [],
  });
  assert.ok(legacyNormalized);
  assert.deepEqual(legacyNormalized.moneyLocationHistory, []);

  const roundTrip = normalizeLedgerSnapshot({
    ...legacyNormalized,
    moneyLocationHistory: [
      {
        id: 'mlh-1',
        timestamp: 1000,
        createdAt: '2026-12-17T00:00:00.000Z',
        date: '2026-12-17',
        time: '09:00',
        location: 'DRAWER',
        actionType: 'CAPITAL_IN',
        actionLabel: 'Capital Deposit',
        description: 'Float',
        amountDelta: 1000,
        balanceBefore: 0,
        balanceAfter: 1000,
        cashSplitSummary: 'Own Cash: +Rs. 1,000',
      },
    ],
  });
  assert.ok(roundTrip);
  assert.equal(roundTrip.moneyLocationHistory?.length, 1);
  assert.equal(roundTrip.moneyLocationHistory?.[0].id, 'mlh-1');
});

test('diffBucketSnapshotsToHistoryEntries logs Held-Up Write-Off on HELD_UP only with zero cash bucket changes', () => {
  const before = captureBucketSnapshot({
    drawerCash: 25000,
    bankBalance: 60000,
    walletBalance: 10000,
    heldUpBalance: 20000,
  });
  const after = captureBucketSnapshot({
    drawerCash: 25000,
    bankBalance: 60000,
    walletBalance: 10000,
    heldUpBalance: 12000,
  });

  const entries = diffBucketSnapshotsToHistoryEntries(before, after, {
    actionType: 'HELD_UP_WRITE_OFF',
    actionLabel: 'Held-Up Write-Off',
    perLocationActionLabel: { HELD_UP: 'Held-Up Write-Off' },
    linkedId: 'lent-1',
    linkedLabel: 'Kamal Trader',
    description: 'Never Received from Kamal Trader: Disputed (No cash added)',
    timestamp: 1700000009000,
    date: '2026-12-18',
    time: '09:30',
  });

  assert.equal(entries.length, 1);
  assert.equal(entries[0].location, 'HELD_UP');
  assert.equal(entries[0].actionType, 'HELD_UP_WRITE_OFF');
  assert.equal(entries[0].actionLabel, 'Held-Up Write-Off');
  assert.equal(entries[0].amountDelta, -8000);
  assert.equal(entries[0].balanceBefore, 20000);
  assert.equal(entries[0].balanceAfter, 12000);
  assert.equal(entries[0].cashSplitSummary, 'Held-Up Write-Off · No Cash Added');
});
