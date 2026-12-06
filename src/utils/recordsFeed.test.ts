import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUnifiedRecordsFeed,
  filterUnifiedRecords,
  formatTime24h,
  sortRecordsNewestFirst,
} from './recordsFeed';
import {
  BuyerSale,
  CashTransaction,
  FarmerPurchase,
  MoneyTransfer,
  ProfitPayout,
  ShrinkageLog,
} from '../types';

test('formatTime24h converts timestamp, ISO createdAt, and 12h/24h strings into HH:MM', () => {
  const sampleDate = new Date(2026, 11, 6, 16, 8, 0, 0);
  assert.equal(formatTime24h({ timestamp: sampleDate.getTime() }), '16:08');
  assert.equal(formatTime24h({ createdAt: sampleDate.toISOString() }), '16:08');
  assert.equal(formatTime24h({ time: '04:08 PM' }), '16:08');
  assert.equal(formatTime24h({ time: '12:05 AM' }), '00:05');
  assert.equal(formatTime24h({ time: '9:05' }), '09:05');
  assert.equal(formatTime24h({}), '');
});

test('buildUnifiedRecordsFeed merges all record types without duplicating transfers and sorts strictly newest-first', () => {
  const farmerPurchases: FarmerPurchase[] = [
    {
      id: 'pur-1700000001000',
      invoiceNo: 'FP-2026-101',
      date: '2026-12-05',
      time: '09:15',
      timestamp: new Date(2026, 11, 5, 9, 15, 0).getTime(),
      farmerName: 'Market Supplier',
      phone: '',
      village: '',
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      bagsCount: 0,
      grossWeightKg: 50,
      tarePerBagKg: 0,
      netWeightKg: 50,
      ratePerKg: 500,
      totalGrossAmount: 25000,
      unloadingLaborFee: 0,
      weighScaleFee: 0,
      netCashPaidToFarmer: 25000,
      paymentStatus: 'PAID',
      unpaidPayableToFarmer: 0,
    },
  ];

  const buyerSales: BuyerSale[] = [
    {
      id: 'sale-1700000002000',
      invoiceNo: 'INV-2026-201',
      date: '2026-12-06',
      time: '16:08',
      timestamp: new Date(2026, 11, 6, 16, 8, 10).getTime(),
      buyerName: 'Walk-in Cash',
      buyerPhone: '',
      items: [],
      varietyId: 'var-mich',
      varietyName: 'MICH',
      bagsCount: 0,
      netWeightKg: 20,
      ratePerKg: 650,
      totalAmount: 13000,
      costBasisPerKg: 550,
      grossProfit: 2000,
      cashReceivedNow: 13000,
      creditAmount: 13000,
      dueDate: '2026-12-06',
      status: 'PAID',
      paymentHistory: [],
    },
  ];

  const trfTs = new Date(2026, 11, 6, 14, 30, 0).getTime();
  const moneyTransfers: MoneyTransfer[] = [
    {
      id: 'trf-501',
      date: '2026-12-06',
      time: '14:30',
      timestamp: trfTs,
      fromLocation: 'DRAWER',
      toLocation: 'BANK',
      amount: 10000,
      description: 'Bank deposit',
    },
  ];

  const cashTransactions: CashTransaction[] = [
    {
      id: 'tx-501',
      date: '2026-12-06',
      time: '14:30',
      timestamp: trfTs,
      type: 'TRANSFER',
      category: 'Internal Cash Transfer',
      amount: 10000,
      description: 'Drawer -> Bank',
      paymentMode: 'CASH_DRAWER',
      relatedEntityId: 'trf-501',
      fromLocation: 'DRAWER',
      toLocation: 'BANK',
    },
    {
      id: 'tx-exp-1',
      date: '2026-12-06',
      time: '11:20',
      timestamp: new Date(2026, 11, 6, 11, 20, 0).getTime(),
      type: 'OPERATING_EXPENSE',
      category: 'Food & Tea',
      amount: 1200,
      description: 'Lunch',
      paymentMode: 'CASH_DRAWER',
    },
    {
      id: 'tx-cap-1',
      date: '2026-12-04',
      time: '08:00',
      timestamp: new Date(2026, 11, 4, 8, 0, 0).getTime(),
      type: 'CAPITAL_IN',
      category: 'Capital Addition',
      amount: 100000,
      description: 'Opening float',
      paymentMode: 'CASH_DRAWER',
    },
  ];

  const shrinkageLogs: ShrinkageLog[] = [
    {
      id: 'sh-1',
      date: '2026-12-06',
      time: '16:08',
      timestamp: new Date(2026, 11, 6, 16, 8, 25).getTime(),
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      lostKg: 2,
      reason: 'DRYING_MOISTURE_LOSS',
      estimatedCostLoss: 1000,
    },
  ];

  const profitPayouts: ProfitPayout[] = [
    {
      id: 'pay-1',
      date: '2026-12-05',
      time: '18:00',
      timestamp: new Date(2026, 11, 5, 18, 0, 0).getTime(),
      location: 'DRAWER',
      amount: 5000,
      description: 'Owner payout',
    },
  ];

  const feed = buildUnifiedRecordsFeed({
    farmerPurchases,
    buyerSales,
    cashTransactions,
    shrinkageLogs,
    moneyTransfers,
    profitPayouts,
  });

  // 1 purchase + 1 sale + 1 expense + 1 shrinkage + 1 deduplicated transfer + 1 capital + 1 payout = 7
  assert.equal(feed.length, 7);

  // Strict newest-first order:
  // 1) 2026-12-06 16:08:25 (Moisture Loss)
  // 2) 2026-12-06 16:08:10 (Sale)
  // 3) 2026-12-06 14:30:00 (Transfer)
  // 4) 2026-12-06 11:20:00 (Expense)
  // 5) 2026-12-05 18:00:00 (Payout)
  // 6) 2026-12-05 09:15:00 (Purchase)
  // 7) 2026-12-04 08:00:00 (Capital)
  assert.deepEqual(
    feed.map((f) => f.kind),
    [
      'MOISTURE_LOSS',
      'SALE',
      'TRANSFER',
      'OPERATING_EXPENSE',
      'PROFIT_PAYOUT',
      'PURCHASE',
      'CAPITAL_IN',
    ]
  );
  assert.equal(feed[0].timeDisplay, '16:08');

  assert.equal(filterUnifiedRecords(feed, 'PURCHASES').length, 1);
  assert.equal(filterUnifiedRecords(feed, 'SALES').length, 1);
  assert.equal(filterUnifiedRecords(feed, 'EXPENSES').length, 1);
  assert.equal(filterUnifiedRecords(feed, 'MOISTURE_LOSS').length, 1);
  assert.equal(filterUnifiedRecords(feed, 'TRANSFERS').length, 1);
  assert.equal(filterUnifiedRecords(feed, 'CAPITAL').length, 1);
});

test('sortRecordsNewestFirst handles legacy entries without numeric timestamp using date, time, and trailing id', () => {
  const rows = [
    { id: 'pur-101', date: '2026-10-27', time: '09:00 AM' },
    { id: 'pur-102', date: '2026-10-27', time: '02:15 PM' },
    { id: 'pur-103', date: '2026-10-28', time: '' },
  ];
  const sorted = sortRecordsNewestFirst(rows);
  assert.deepEqual(
    sorted.map((r) => r.id),
    ['pur-103', 'pur-102', 'pur-101']
  );
});

test('buildUnifiedRecordsFeed formats permanent transfer snapshots and supports LOANS filter tab', () => {
  const feed = buildUnifiedRecordsFeed({
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    shrinkageLogs: [],
    moneyTransfers: [
      {
        id: 'trf-snap-1',
        date: '2026-12-06',
        time: '11:00',
        fromLocation: 'DRAWER',
        toLocation: 'WALLET',
        amount: 20000,
        fromBefore: 50000,
        fromAfter: 30000,
        toBefore: 15000,
        toAfter: 35000,
      },
    ],
    profitPayouts: [],
    loans: [
      {
        id: 'loan-1',
        date: '2026-12-06',
        time: '09:00',
        lenderName: 'Silva',
        totalAmount: 100000,
        unallocatedBalance: 60000,
        allocatedAmount: 40000,
        repaidAmount: 20000,
        remainingBalance: 80000,
        status: 'ACTIVE',
      },
    ],
    loanMovements: [
      {
        id: 'lmov-1',
        loanId: 'loan-1',
        lenderName: 'Silva',
        date: '2026-12-06',
        time: '09:30',
        kind: 'ALLOCATE_TO_LOCATION',
        location: 'WALLET',
        amount: 40000,
        locationBefore: 15000,
        locationAfter: 55000,
      },
      {
        id: 'lmov-2',
        loanId: 'loan-1',
        lenderName: 'Silva',
        date: '2026-12-06',
        time: '10:00',
        kind: 'REPAY_FROM_LOCATION',
        location: 'DRAWER',
        amount: 20000,
        locationBefore: 70000,
        locationAfter: 50000,
      },
    ],
  });

  const trfEntry = feed.find((e) => e.kind === 'TRANSFER');
  assert.ok(trfEntry);
  assert.equal(
    trfEntry.snapshotLine,
    'Drawer: Rs. 50,000 → Rs. 30,000 | Wallet: Rs. 15,000 → Rs. 35,000'
  );

  const loanEntries = filterUnifiedRecords(feed, 'LOANS');
  assert.equal(loanEntries.length, 3);
  assert.equal(
    loanEntries.find((e) => e.kind === 'LOAN_ALLOCATION')?.snapshotLine,
    'Wallet: Rs. 15,000 → Rs. 55,000'
  );
  assert.equal(
    loanEntries.find((e) => e.kind === 'LOAN_REPAYMENT')?.snapshotLine,
    'Drawer: Rs. 70,000 → Rs. 50,000'
  );
});

