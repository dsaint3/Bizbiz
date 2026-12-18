import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCreateLoan,
  applySendLoanToLocation,
  applySettleLoan,
  applyDeleteLoan,
  applyDeleteLoanMovement,
  applyGiveLoanOut,
  applySettleLentLoan,
  applyWriteOffLentLoan,
  applyDeleteLentLoan,
  computeLoanLocationUsage,
  LoanState,
  LentLoanState,
} from './loansMath';
import {
  computeLoanCoveredPaymentSplit,
  calculateWorkingCapitalBreakdown,
  applyMoneyTransfer,
  getLocationSplitBreakdown,
  applyCreateExpense,
  applyUpdateExpense,
  applyDeleteExpense,
} from './treasuryMath';
import { applyPurchaseEdit, applyDeletePurchase, LedgerEditableState } from './ledgerEdit';
import { filterPreviousDaysProfitBreakdown } from './dateRanges';
import { runFullLedgerMathAudit } from './ledgerAudit';
import { parseBackupJson, normalizeLedgerSnapshot } from './ledgerStorage';
import { INITIAL_VARIETIES } from '../data/seedData';

test('applyCreateLoan with explicit Bank or Wallet updates ONLY that bucket Loan Money and never touches Drawer', () => {
  const initialState: LoanState = {
    balances: { DRAWER: 100000, BANK: 50000, WALLET: 20000 },
    loanCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
    loans: [],
    loanMovements: [],
    cashTransactions: [],
  };

  // Explicit BANK loan creation
  const bankLoanRes = applyCreateLoan(initialState, {
    lenderName: 'HNB Working Loan',
    totalAmount: 200000,
    date: '2026-12-08',
    time: '09:00',
    initialLocation: 'BANK',
    idSeed: 10001,
  });
  assert.equal(bankLoanRes.success, true);
  const s1 = bankLoanRes.nextState!;
  assert.equal(s1.balances.DRAWER, 100000); // Drawer untouched
  assert.equal(s1.balances.BANK, 250000);
  assert.equal(s1.balances.WALLET, 20000);
  assert.deepEqual(s1.loanCashByLocation, { DRAWER: 0, BANK: 200000, WALLET: 0 });
  const split1 = getLocationSplitBreakdown(s1.balances, s1.loanCashByLocation);
  assert.equal(split1.ownCash.BANK, 50000);
  assert.equal(split1.loanCash.BANK, 200000);

  // Unallocated loan -> send to WALLET
  const poolLoanRes = applyCreateLoan(s1, {
    lenderName: 'Uncle Sami',
    totalAmount: 75000,
    date: '2026-12-08',
    time: '09:30',
    idSeed: 10002,
  });
  assert.equal(poolLoanRes.success, true);
  assert.equal(poolLoanRes.loan!.unallocatedBalance, 75000);
  const s2 = poolLoanRes.nextState!;

  const sendWallet = applySendLoanToLocation(s2, {
    loanId: poolLoanRes.loan!.id,
    location: 'WALLET',
    amount: 75000,
    date: '2026-12-08',
    time: '09:35',
    idSeed: 10003,
  });
  assert.equal(sendWallet.success, true);
  const s3 = sendWallet.nextState!;
  assert.equal(s3.balances.DRAWER, 100000); // Drawer untouched
  assert.equal(s3.balances.WALLET, 95000);
  assert.deepEqual(s3.loanCashByLocation, { DRAWER: 0, BANK: 200000, WALLET: 75000 });
  const split3 = getLocationSplitBreakdown(s3.balances, s3.loanCashByLocation);
  assert.equal(split3.ownCash.WALLET, 20000);
  assert.equal(split3.loanCash.WALLET, 75000);
});

test('computeLoanCoveredPaymentSplit checks Own Cash first and requires explicit cover flag for Loan Money shortfall', () => {
  // Own Cash 30k, Loan Cash 70k -> Buying 50k fails until coverShortfallFromLoan is true
  const blocked = computeLoanCoveredPaymentSplit({
    locationLabel: 'Wallet',
    ownCash: 30000,
    loanCash: 70000,
    amount: 50000,
    coverShortfallFromLoan: false,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.needsLoanCoverPrompt, true);
  assert.equal(blocked.shortfall, 20000);

  const covered = computeLoanCoveredPaymentSplit({
    locationLabel: 'Wallet',
    ownCash: 30000,
    loanCash: 70000,
    amount: 50000,
    coverShortfallFromLoan: true,
  });
  assert.equal(covered.ok, true);
  assert.equal(covered.ownCashPaid, 30000);
  assert.equal(covered.loanMoneyPaid, 20000);

  const fullLoan = computeLoanCoveredPaymentSplit({
    locationLabel: 'Wallet',
    ownCash: 30000,
    loanCash: 70000,
    amount: 50000,
    payFullyFromLoan: true,
  });
  assert.equal(fullLoan.ok, true);
  assert.equal(fullLoan.ownCashPaid, 0);
  assert.equal(fullLoan.loanMoneyPaid, 50000);
});

test('applySettleLoan & applyDeleteLoan preserve Own Cash vs Loan Money splits without Drawer fallback', () => {
  const base: LoanState = {
    balances: { DRAWER: 40000, BANK: 120000, WALLET: 10000 },
    loanCashByLocation: { DRAWER: 0, BANK: 100000, WALLET: 0 },
    loans: [
      {
        id: 'loan-1',
        date: '2026-12-01',
        lenderName: 'A. Perera',
        totalAmount: 100000,
        unallocatedBalance: 0,
        allocatedAmount: 100000,
        repaidAmount: 0,
        remainingBalance: 100000,
        status: 'ACTIVE',
      },
    ],
    loanMovements: [
      {
        id: 'lmov-1',
        loanId: 'loan-1',
        lenderName: 'A. Perera',
        kind: 'ALLOCATE_TO_LOCATION',
        date: '2026-12-01',
        time: '10:00',
        location: 'BANK',
        amount: 100000,
        ownCashPortion: 0,
        loanMoneyPortion: 100000,
      },
    ],
    cashTransactions: [],
  };

  // Repay 35k from BANK: BANK has 20k Own Cash + 100k Loan Money. Without cover flag should reject!
  const blockedRepay = applySettleLoan(base, {
    loanId: 'loan-1',
    location: 'BANK',
    amount: 35000,
    date: '2026-12-08',
    time: '12:00',
    repaySource: 'OWN_CASH',
    coverShortfallFromLoan: false,
  });
  assert.equal(blockedRepay.success, false);

  // With LOAN_MONEY source selected -> repays cleanly from Unused Loan Money in BANK
  const repayFromLoan = applySettleLoan(base, {
    loanId: 'loan-1',
    location: 'BANK',
    amount: 35000,
    date: '2026-12-08',
    time: '12:00',
    repaySource: 'LOAN_MONEY',
    idSeed: 555,
  });
  assert.equal(repayFromLoan.success, true);
  const s1 = repayFromLoan.nextState!;
  assert.equal(s1.balances.DRAWER, 40000); // untouched
  assert.equal(s1.balances.BANK, 85000);
  assert.equal(s1.loanCashByLocation!.BANK, 65000); // 100k - 35k
  assert.equal(s1.loans[0].remainingBalance, 65000);

  // Deleting orphan tx missing location must fail safely instead of routing to Drawer
  const orphanDel = applyDeleteLoanMovement(
    {
      ...s1,
      loanMovements: [],
      cashTransactions: [
        {
          id: 'tx-orphan',
          date: '2026-12-08',
          time: '12:00',
          type: 'LOAN_REPAYMENT',
          category: 'Loan Repayment',
          amount: 5000,
          description: 'Corrupt',
          paymentMode: undefined as unknown as 'BANK_UPI',
        },
      ],
    },
    'tx-orphan'
  );
  assert.equal(orphanDel.success, false);
  assert.equal(s1.balances.DRAWER, 40000);

  // Deleting entire loan reverses net movements cleanly
  const delLoan = applyDeleteLoan(s1, 'loan-1');
  assert.equal(delLoan.success, true);
  assert.equal(delLoan.nextState!.balances.BANK, 20000);
  assert.equal(delLoan.nextState!.loanCashByLocation!.BANK, 0);
});

test('Held Up (Lent Out) loans deduct from explicit bucket, update Held Up, recover to chosen bucket, and preserve Working Capital', () => {
  const start: LentLoanState = {
    balances: { DRAWER: 80000, BANK: 100000, WALLET: 50000 },
    loanCashByLocation: { DRAWER: 0, BANK: 40000, WALLET: 0 },
    heldUpBalance: 0,
    lentLoans: [],
    lentLoanMovements: [],
    cashTransactions: [],
  };

  // Lending 75k from BANK (Own 60k + Loan 40k) requires coverShortfallFromLoan
  const blocked = applyGiveLoanOut(start, {
    borrowerName: 'Kamal Trader',
    amount: 75000,
    location: 'BANK',
    date: '2026-12-08',
    time: '11:00',
  });
  assert.equal(blocked.success, false);

  const gave = applyGiveLoanOut(start, {
    borrowerName: 'Kamal Trader',
    amount: 75000,
    location: 'BANK',
    date: '2026-12-08',
    time: '11:00',
    coverShortfallFromLoan: true,
    idSeed: 7001,
  });
  assert.equal(gave.success, true);
  const s1 = gave.nextState!;
  assert.equal(s1.balances.DRAWER, 80000); // untouched
  assert.equal(s1.balances.BANK, 25000);
  assert.equal(s1.loanCashByLocation!.BANK, 25000); // 40k - 15k shortfall
  assert.equal(s1.heldUpBalance, 75000);
  assert.equal(s1.lentLoans[0].remainingBalance, 75000);

  // Working capital conservation check: liquid cash + heldUpBalance remains 230,000
  const wcBefore = calculateWorkingCapitalBreakdown({
    todayDate: '2026-12-08',
    drawerCash: 80000,
    bankBalance: 100000,
    walletBalance: 50000,
    heldUpBalance: 0,
    inventoryValue: 0,
    uncollectedCredits: 0,
    totalFarmerPayables: 0,
    buyerSales: [],
    cashTransactions: [],
    profitPayouts: [],
  });
  const wcAfterLend = calculateWorkingCapitalBreakdown({
    todayDate: '2026-12-08',
    drawerCash: s1.balances.DRAWER,
    bankBalance: s1.balances.BANK,
    walletBalance: s1.balances.WALLET,
    heldUpBalance: s1.heldUpBalance,
    inventoryValue: 0,
    uncollectedCredits: 0,
    totalFarmerPayables: 0,
    buyerSales: [],
    cashTransactions: s1.cashTransactions,
    profitPayouts: [],
  });
  assert.equal(wcBefore.totalWorkingCapital, 230000);
  assert.equal(wcAfterLend.totalWorkingCapital, 230000);
  assert.equal(wcAfterLend.baseWorkingCapital, 230000);

  // Recover 30k into WALLET (borrower repays into Wallet, NOT Drawer!)
  const rec = applySettleLentLoan(s1, {
    lentLoanId: gave.lentLoan!.id,
    location: 'WALLET',
    amount: 30000,
    date: '2026-12-09',
    time: '10:00',
    idSeed: 7002,
  });
  assert.equal(rec.success, true);
  const s2 = rec.nextState!;
  assert.equal(s2.balances.DRAWER, 80000);
  assert.equal(s2.balances.WALLET, 80000);
  assert.equal(s2.heldUpBalance, 45000);
  assert.equal(s2.lentLoans[0].remainingBalance, 45000);

  // Reverse/Delete lent loan -> everything restores accurately
  const deleted = applyDeleteLentLoan(s2, gave.lentLoan!.id);
  assert.equal(deleted.success, true);
  assert.deepEqual(deleted.nextState!.balances, start.balances);
  assert.deepEqual(deleted.nextState!.loanCashByLocation, start.loanCashByLocation);
  assert.equal(deleted.nextState!.heldUpBalance, 0);
});

test('applyWriteOffLentLoan supports partial and full Never Received write-offs with zero cash added and full audit pass', () => {
  const start: LentLoanState = {
    balances: { DRAWER: 40000, BANK: 100000, WALLET: 15000 },
    loanCashByLocation: { DRAWER: 0, BANK: 20000, WALLET: 0 },
    heldUpBalance: 0,
    lentLoans: [],
    lentLoanMovements: [],
    cashTransactions: [],
  };

  const gave = applyGiveLoanOut(start, {
    borrowerName: 'Ruwan Transport',
    amount: 25000,
    location: 'BANK',
    date: '2026-12-10',
    time: '09:00',
    idSeed: 9101,
  });
  assert.equal(gave.success, true);
  const s1 = gave.nextState!;
  assert.equal(s1.balances.BANK, 75000);
  assert.equal(s1.heldUpBalance, 25000);

  // Reject over-limit write-off
  const over = applyWriteOffLentLoan(s1, {
    lentLoanId: gave.lentLoan!.id,
    amount: 30000,
    date: '2026-12-11',
    time: '10:00',
  });
  assert.equal(over.success, false);

  // Partial write-off Rs. 10,000
  const partial = applyWriteOffLentLoan(s1, {
    lentLoanId: gave.lentLoan!.id,
    amount: 10000,
    date: '2026-12-11',
    time: '11:00',
    reason: 'Shortage disputed',
    idSeed: 9102,
  });
  assert.equal(partial.success, true);
  const s2 = partial.nextState!;
  assert.deepEqual(s2.balances, s1.balances); // Drawer, Bank, Wallet completely untouched!
  assert.deepEqual(s2.loanCashByLocation, s1.loanCashByLocation);
  assert.equal(s2.heldUpBalance, 15000);
  assert.equal(s2.lentLoans[0].repaidAmount, 0);
  assert.equal(s2.lentLoans[0].writtenOffAmount, 10000);
  assert.equal(s2.lentLoans[0].remainingBalance, 15000);
  assert.equal(s2.lentLoans[0].status, 'ACTIVE');
  assert.equal(s2.cashTransactions.length, s1.cashTransactions.length); // No fake cash tx created

  // Remaining Rs. 15,000 written off in full
  const full = applyWriteOffLentLoan(s2, {
    lentLoanId: gave.lentLoan!.id,
    amount: 15000,
    date: '2026-12-12',
    time: '12:00',
    reason: 'Borrower absconded',
    idSeed: 9103,
  });
  assert.equal(full.success, true);
  const s3 = full.nextState!;
  assert.deepEqual(s3.balances, s1.balances);
  assert.equal(s3.heldUpBalance, 0);
  assert.equal(s3.lentLoans[0].writtenOffAmount, 25000);
  assert.equal(s3.lentLoans[0].remainingBalance, 0);
  assert.equal(s3.lentLoans[0].status, 'SETTLED');

  // Full math audit passes cleanly with write-offs recorded
  const audit = runFullLedgerMathAudit({
    todayDate: '2026-12-12',
    varieties: [],
    stockLots: [],
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: s3.cashTransactions,
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    loans: [],
    loanMovements: [],
    lentLoans: s3.lentLoans,
    lentLoanMovements: s3.lentLoanMovements,
    loanCashByLocation: s3.loanCashByLocation!,
    drawerCash: s3.balances.DRAWER,
    bankBalance: s3.balances.BANK,
    walletBalance: s3.balances.WALLET,
    heldUpBalance: s3.heldUpBalance,
  });
  assert.equal(audit.allPassed, true);

  // Deleting the written-off lent loan restores original cash & Held Up without phantom cash deduction
  const deleted = applyDeleteLentLoan(s3, gave.lentLoan!.id);
  assert.equal(deleted.success, true);
  assert.deepEqual(deleted.nextState!.balances, start.balances);
  assert.equal(deleted.nextState!.heldUpBalance, 0);
});

test('applyMoneyTransfer moves Loan Money portion alongside Own Cash when Own Cash is exceeded', () => {
  const res = applyMoneyTransfer(
    {
      balances: { DRAWER: 50000, BANK: 100000, WALLET: 0 },
      loanCashByLocation: { DRAWER: 0, BANK: 70000, WALLET: 0 }, // Bank Own = 30k, Loan = 70k
      moneyTransfers: [],
      cashTransactions: [],
    },
    {
      fromLocation: 'BANK',
      toLocation: 'WALLET',
      amount: 50000, // 30k Own + 20k Loan
      date: '2026-12-09',
      time: '10:00',
      idSeed: 8801,
    }
  );
  assert.equal(res.success, true);
  assert.equal(res.nextState!.balances.BANK, 50000);
  assert.equal(res.nextState!.balances.WALLET, 50000);
  assert.equal(res.nextState!.loanCashByLocation!.BANK, 50000);
  assert.equal(res.nextState!.loanCashByLocation!.WALLET, 20000);
  assert.equal(res.transfer!.loanMoneyMoved, 20000);
});

test('applyPurchaseEdit and applyDeletePurchase do not route paid purchases to Drawer when paymentMode missing and track loanCash splits', () => {
  const baseState: LedgerEditableState = {
    varieties: INITIAL_VARIETIES.map((v) => ({ ...v, bagsInStock: 0, netKgInStock: 0, avgCostPerKg: 0 })),
    stockLots: [
      {
        id: 'lot-1',
        purchaseId: 'pur-1',
        invoiceNo: 'PUR-001',
        date: '2026-12-08',
        farmerName: 'Test Farmer',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        ratePerKg: 500,
        initialBags: 0,
        remainingBags: 0,
        initialWeightKg: 100,
        remainingWeightKg: 100,
      },
    ],
    farmerPurchases: [
      {
        id: 'pur-1',
        invoiceNo: 'PUR-001',
        date: '2026-12-08',
        farmerName: 'Test Farmer',
        phone: '',
        village: '',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 0,
        grossWeightKg: 100,
        tarePerBagKg: 0,
        netWeightKg: 100,
        ratePerKg: 500,
        totalGrossAmount: 50000,
        unloadingLaborFee: 0,
        weighScaleFee: 0,
        netCashPaidToFarmer: 50000,
        paymentStatus: 'PAID',
        unpaidPayableToFarmer: 0,
        // Intentionally missing paymentMode + missing CashTransaction
      },
    ],
    buyerSales: [],
    cashTransactions: [],
    drawerCash: 25000,
    bankBalance: 100000,
    walletBalance: 80000,
    loanCashByLocation: { DRAWER: 0, BANK: 40000, WALLET: 0 },
  };

  // Should refuse phantom Drawer refund when paymentMode is missing
  const delBlocked = applyDeletePurchase(baseState, 'pur-1');
  assert.equal(delBlocked.success, false);
  assert.equal(baseState.drawerCash, 25000);

  // Now with explicit WALLET paymentMode recorded and loanMoneyPaid tracked:
  const walletState: LedgerEditableState = {
    ...baseState,
    farmerPurchases: [
      {
        ...baseState.farmerPurchases[0],
        paymentMode: 'WALLET',
        ownCashPaid: 30000,
        loanMoneyPaid: 20000,
      },
    ],
    loanCashByLocation: { DRAWER: 0, BANK: 40000, WALLET: 10000 },
  };

  const editSwitchToBank = applyPurchaseEdit(walletState, {
    id: 'pur-1',
    date: '2026-12-08',
    farmerName: 'Test Farmer',
    phone: '',
    village: '',
    varietyId: 'var-wanni',
    bagsCount: 0,
    netWeightKg: 150,
    ratePerKg: 500, // 75,000 -> Bank only has 60k Own + 40k Loan!
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    cashPaidTotal: 75000,
    paymentMode: 'BANK_UPI',
    coverShortfallFromLoan: true,
  });
  assert.equal(editSwitchToBank.success, true);
  const next = editSwitchToBank.nextState!;
  assert.equal(next.walletBalance, 130000); // 80k + 50k restored
  assert.equal(next.loanCashByLocation!.WALLET, 30000); // 10k + 20k restored
  assert.equal(next.bankBalance, 25000); // 100k - 75k
  assert.equal(next.loanCashByLocation!.BANK, 25000); // 40k - 15k shortfall
  assert.equal(next.drawerCash, 25000); // Drawer completely untouched!
});

test('filterPreviousDaysProfitBreakdown filters All Time, This Week, Last Week, This Month, Last Month, and Custom cleanly', () => {
  // Anchor date: Wednesday 2026-12-09
  // This Week (Mon-Sun): 2026-12-07 .. 2026-12-13
  // Last Week (Mon-Sun): 2026-11-30 .. 2026-12-06
  // This Month: 2026-12-01 .. 2026-12-31
  // Last Month: 2026-11-01 .. 2026-11-30
  const breakdown = [
    { date: '2026-12-08', netProfit: 10000 }, // This Week & This Month
    { date: '2026-12-07', netProfit: 5000 },  // This Week & This Month
    { date: '2026-12-05', netProfit: 8000 },  // Last Week & This Month
    { date: '2026-11-30', netProfit: 4000 },  // Last Week & Last Month
    { date: '2026-11-15', netProfit: 12000 }, // Last Month
  ];

  const allTime = filterPreviousDaysProfitBreakdown(breakdown, 'ALL_TIME', '2026-12-09');
  assert.equal(allTime.totalNetProfit, 39000);
  assert.equal(allTime.daysCount, 5);

  const thisWeek = filterPreviousDaysProfitBreakdown(breakdown, 'THIS_WEEK', '2026-12-09');
  assert.equal(thisWeek.totalNetProfit, 15000);
  assert.equal(thisWeek.daysCount, 2);

  const lastWeek = filterPreviousDaysProfitBreakdown(breakdown, 'LAST_WEEK', '2026-12-09');
  assert.equal(lastWeek.totalNetProfit, 12000);
  assert.equal(lastWeek.daysCount, 2);

  const thisMonth = filterPreviousDaysProfitBreakdown(breakdown, 'THIS_MONTH', '2026-12-09');
  assert.equal(thisMonth.totalNetProfit, 23000);
  assert.equal(thisMonth.daysCount, 3);

  const lastMonth = filterPreviousDaysProfitBreakdown(breakdown, 'LAST_MONTH', '2026-12-09');
  assert.equal(lastMonth.totalNetProfit, 16000);
  assert.equal(lastMonth.daysCount, 2);

  const custom = filterPreviousDaysProfitBreakdown(
    breakdown,
    'CUSTOM',
    '2026-12-09',
    '2026-12-01',
    '2026-12-07'
  );
  assert.equal(custom.totalNetProfit, 13000);
  assert.equal(custom.daysCount, 2);
});

test('runFullLedgerMathAudit verifies clean ledgers and flags mismatches; legacy backup normalizes cleanly', () => {
  const cleanAudit = runFullLedgerMathAudit({
    todayDate: '2026-12-09',
    drawerCash: 50000,
    bankBalance: 120000,
    walletBalance: 30000,
    loanCashByLocation: { DRAWER: 0, BANK: 70000, WALLET: 0 },
    heldUpBalance: 25000,
    varieties: [],
    stockLots: [],
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    loans: [],
    loanMovements: [],
    lentLoans: [
      {
        id: 'lent-1',
        date: '2026-12-08',
        borrowerName: 'Saman',
        totalAmount: 25000,
        repaidAmount: 0,
        remainingBalance: 25000,
        sourceLocation: 'DRAWER',
        sourceOwnCash: 25000,
        sourceLoanMoney: 0,
        status: 'ACTIVE',
      },
    ],
    lentLoanMovements: [
      {
        id: 'lmov-out-1',
        lentLoanId: 'lent-1',
        borrowerName: 'Saman',
        kind: 'GIVE_LOAN',
        date: '2026-12-08',
        time: '10:00',
        location: 'DRAWER',
        amount: 25000,
      },
    ],
  });
  assert.equal(cleanAudit.allPassed, true);
  assert.equal(cleanAudit.summary.bankOwn, 50000);
  assert.equal(cleanAudit.summary.bankLoan, 70000);

  // Broken bucket (loanCash > total) & Held Up mismatch flagged clearly
  const badAudit = runFullLedgerMathAudit({
    todayDate: '2026-12-09',
    drawerCash: 50000,
    bankBalance: 40000,
    walletBalance: 30000,
    loanCashByLocation: { DRAWER: 0, BANK: 70000, WALLET: 0 },
    heldUpBalance: 10000, // doesn't match 25k lent remaining
    varieties: [],
    stockLots: [],
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    loans: [],
    loanMovements: [],
    lentLoans: [
      {
        id: 'lent-1',
        date: '2026-12-08',
        borrowerName: 'Saman',
        totalAmount: 25000,
        repaidAmount: 0,
        remainingBalance: 25000,
        sourceLocation: 'DRAWER',
        sourceOwnCash: 25000,
        sourceLoanMoney: 0,
        status: 'ACTIVE',
      },
    ],
    lentLoanMovements: [],
  });
  assert.equal(badAudit.allPassed, false);
  assert.ok(badAudit.issues.length >= 2);

  // Legacy JSON backup missing all new fields imports cleanly with safe defaults
  const legacyJson = JSON.stringify({
    varieties: INITIAL_VARIETIES,
    stockLots: [],
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    shrinkageLogs: [],
    eodHistory: [],
    buyerContacts: [],
    drawerCash: 10000,
    bankBalance: 20000,
    walletBalance: 5000,
    manualDailyProfits: {},
  });
  const parsed = parseBackupJson(legacyJson);
  assert.equal(parsed.success, true);
  assert.deepEqual(parsed.data!.loanCashByLocation, { DRAWER: 0, BANK: 0, WALLET: 0 });
  assert.equal(parsed.data!.heldUpBalance, 0);
  assert.deepEqual(parsed.data!.lentLoans, []);
  assert.equal(parsed.data!.developerOverrides!.enabled, false);

  const norm = normalizeLedgerSnapshot({ drawerCash: 100, bankBalance: 200 });
  assert.deepEqual(norm.loanCashByLocation, { DRAWER: 0, BANK: 0, WALLET: 0 });
  assert.equal(norm.heldUpBalance, 0);
});

test('computeLoanLocationUsage tracks exact Where Sent, Used/Spent (purchases + expenses), transfers, repayments, and Unused/Remaining per loan & per location', () => {
  // Start with Rs. 10,000 Own Cash in Wallet and Rs. 0 in Drawer/Bank
  let state: LoanState = {
    balances: { DRAWER: 0, BANK: 0, WALLET: 10000 },
    loanCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
    loans: [],
    loanMovements: [],
    cashTransactions: [],
  };

  // 1. Create Loan A: Rs. 100,000 (pool first), send Rs. 50,000 to Wallet and Rs. 20,000 to Drawer
  const cRes = applyCreateLoan(state, {
    lenderName: 'Kamal Finance',
    totalAmount: 100000,
    date: '2026-12-08',
    time: '08:00',
    idSeed: 50001,
  });
  assert.equal(cRes.success, true);
  state = cRes.nextState!;

  const sWallet = applySendLoanToLocation(state, {
    loanId: cRes.loan!.id,
    location: 'WALLET',
    amount: 50000,
    date: '2026-12-08',
    time: '08:10',
    idSeed: 50002,
  });
  assert.equal(sWallet.success, true);
  state = sWallet.nextState!;

  const sDrawer = applySendLoanToLocation(state, {
    loanId: cRes.loan!.id,
    location: 'DRAWER',
    amount: 20000,
    date: '2026-12-08',
    time: '08:15',
    idSeed: 50003,
  });
  assert.equal(sDrawer.success, true);
  state = sDrawer.nextState!;

  const afterSend = computeLoanLocationUsage({
    loans: state.loans,
    loanMovements: state.loanMovements,
    cashTransactions: state.cashTransactions,
    loanCashByLocation: state.loanCashByLocation,
    balances: state.balances,
  });
  const loanA1 = afterSend.byLoanId[cRes.loan!.id];
  assert.deepEqual(loanA1.sentByLocation, { DRAWER: 20000, WALLET: 50000, BANK: 0 });
  assert.deepEqual(loanA1.usedByLocation, { DRAWER: 0, WALLET: 0, BANK: 0 });
  assert.deepEqual(loanA1.unusedByLocation, { DRAWER: 20000, WALLET: 50000, BANK: 0 });
  assert.equal(loanA1.totalSent, 70000);
  assert.equal(loanA1.totalUsed, 0);
  assert.equal(loanA1.totalUnused, 70000);
  assert.equal(loanA1.unallocatedBalance, 30000);
  assert.equal(loanA1.remainingOwed, 100000);

  // 2. Record a purchase payout from Wallet worth Rs. 35,000 (10k Own + 25k Loan shortfall)
  state = {
    ...state,
    balances: { ...state.balances, WALLET: 25000 }, // 60k - 35k
    loanCashByLocation: { ...state.loanCashByLocation!, WALLET: 25000 }, // 50k - 25k
    cashTransactions: [
      {
        id: 'tx-pur-50004',
        date: '2026-12-08',
        time: '09:00',
        timestamp: 50004,
        type: 'FARMER_PAYOUT',
        category: 'Farmer Cash Purchase',
        amount: 35000,
        description: 'Bought chilli using Wallet shortfall from Loan Money',
        paymentMode: 'WALLET',
        ownCashPortion: 10000,
        loanMoneyPortion: 25000,
      },
      ...state.cashTransactions,
    ],
  };

  // 3. Record an Operating Expense of Rs. 5,000 from Drawer (0 Own + 5k Loan)
  const expRes = applyCreateExpense(
    {
      balances: state.balances,
      loanCashByLocation: state.loanCashByLocation,
      cashTransactions: state.cashTransactions,
    },
    {
      category: 'Transport & Fuel',
      amount: 5000,
      location: 'DRAWER',
      date: '2026-12-08',
      time: '09:30',
      coverShortfallFromLoan: true,
      idSeed: 50005,
    }
  );
  assert.equal(expRes.success, true);
  assert.equal(expRes.expense!.loanMoneyPortion, 5000);
  assert.equal(expRes.nextState!.loanCashByLocation!.DRAWER, 15000);

  state = {
    ...state,
    balances: expRes.nextState!.balances,
    loanCashByLocation: expRes.nextState!.loanCashByLocation,
    cashTransactions: expRes.nextState!.cashTransactions,
  };

  // Update expense from 5k -> 8k Drawer, verify loanCashByLocation updates cleanly (20k - 8k = 12k)
  const expEdit = applyUpdateExpense(
    {
      balances: state.balances,
      loanCashByLocation: state.loanCashByLocation,
      cashTransactions: state.cashTransactions,
    },
    {
      id: expRes.expense!.id,
      category: 'Transport & Fuel',
      amount: 8000,
      location: 'DRAWER',
      date: '2026-12-08',
      coverShortfallFromLoan: true,
    }
  );
  assert.equal(expEdit.success, true);
  assert.equal(expEdit.nextState!.loanCashByLocation!.DRAWER, 12000);
  state = {
    ...state,
    balances: expEdit.nextState!.balances,
    loanCashByLocation: expEdit.nextState!.loanCashByLocation,
    cashTransactions: expEdit.nextState!.cashTransactions,
  };

  const afterSpend = computeLoanLocationUsage({
    loans: state.loans,
    loanMovements: state.loanMovements,
    cashTransactions: state.cashTransactions,
    loanCashByLocation: state.loanCashByLocation,
    balances: state.balances,
  });
  const loanA2 = afterSpend.byLoanId[cRes.loan!.id];
  assert.deepEqual(loanA2.sentByLocation, { DRAWER: 20000, WALLET: 50000, BANK: 0 });
  assert.deepEqual(loanA2.usedByLocation, { DRAWER: 8000, WALLET: 25000, BANK: 0 });
  assert.deepEqual(loanA2.unusedByLocation, { DRAWER: 12000, WALLET: 25000, BANK: 0 });
  assert.equal(loanA2.totalUsed, 33000);
  assert.equal(loanA2.totalUnused, 37000);

  // 4. Delete expense -> restores Drawer unused back to 20,000 & used back to 0
  const expDel = applyDeleteExpense(
    {
      balances: state.balances,
      loanCashByLocation: state.loanCashByLocation,
      cashTransactions: state.cashTransactions,
    },
    expRes.expense!.id
  );
  assert.equal(expDel.success, true);
  assert.equal(expDel.nextState!.loanCashByLocation!.DRAWER, 20000);
  state = {
    ...state,
    balances: expDel.nextState!.balances,
    loanCashByLocation: expDel.nextState!.loanCashByLocation,
    cashTransactions: expDel.nextState!.cashTransactions,
  };

  // 5. Transfer Rs. 10,000 of unused Loan Money from Wallet -> Bank, then return Rs. 5,000 unused loan money from Bank
  const trfRes = applyMoneyTransfer(
    {
      balances: state.balances,
      loanCashByLocation: state.loanCashByLocation,
      moneyTransfers: [],
      cashTransactions: state.cashTransactions,
    },
    {
      fromLocation: 'WALLET',
      toLocation: 'BANK',
      amount: 10000,
      date: '2026-12-08',
      time: '10:00',
      idSeed: 50006,
    }
  );
  assert.equal(trfRes.success, true);
  state = {
    ...state,
    balances: trfRes.nextState!.balances,
    loanCashByLocation: trfRes.nextState!.loanCashByLocation,
    cashTransactions: trfRes.nextState!.cashTransactions,
  };

  const repayRes = applySettleLoan(state, {
    loanId: cRes.loan!.id,
    location: 'BANK',
    amount: 5000,
    date: '2026-12-08',
    time: '11:00',
    repaySource: 'LOAN_MONEY',
    idSeed: 50007,
  });
  assert.equal(repayRes.success, true);
  state = repayRes.nextState!;

  const finalSummary = computeLoanLocationUsage({
    loans: state.loans,
    loanMovements: state.loanMovements,
    cashTransactions: state.cashTransactions,
    loanCashByLocation: state.loanCashByLocation,
    balances: state.balances,
  });
  const loanFinal = finalSummary.byLoanId[cRes.loan!.id];
  assert.deepEqual(loanFinal.sentByLocation, { DRAWER: 20000, WALLET: 50000, BANK: 0 });
  assert.deepEqual(loanFinal.usedByLocation, { DRAWER: 0, WALLET: 25000, BANK: 0 });
  assert.deepEqual(loanFinal.returnedFromLoanByLocation, { DRAWER: 0, WALLET: 0, BANK: 5000 });
  assert.deepEqual(loanFinal.unusedByLocation, { DRAWER: 20000, WALLET: 15000, BANK: 5000 });
  assert.equal(loanFinal.totalUnused, 40000);
  assert.equal(loanFinal.remainingOwed, 95000);
  assert.deepEqual(finalSummary.portfolio.unusedByLocation, state.loanCashByLocation);
});

test('computeLoanLocationUsage attributes spend FIFO across multiple loans funding the same location', () => {
  let state: LoanState = {
    balances: { DRAWER: 0, BANK: 0, WALLET: 0 },
    loanCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
    loans: [],
    loanMovements: [],
    cashTransactions: [],
  };

  const l1 = applyCreateLoan(state, {
    lenderName: 'Lender One',
    totalAmount: 30000,
    date: '2026-12-08',
    time: '08:00',
    initialLocation: 'WALLET',
    idSeed: 60001,
  });
  state = l1.nextState!;

  const l2 = applyCreateLoan(state, {
    lenderName: 'Lender Two',
    totalAmount: 40000,
    date: '2026-12-08',
    time: '08:30',
    initialLocation: 'WALLET',
    idSeed: 60002,
  });
  state = l2.nextState!;

  // Spend Rs. 45,000 from Wallet Loan Money -> consumes all 30k from Loan 1 + 15k from Loan 2
  state = {
    ...state,
    balances: { DRAWER: 0, BANK: 0, WALLET: 25000 },
    loanCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 25000 },
    cashTransactions: [
      {
        id: 'tx-pur-60003',
        date: '2026-12-08',
        time: '09:00',
        timestamp: 60003,
        type: 'FARMER_PAYOUT',
        category: 'Farmer Cash Purchase',
        amount: 45000,
        description: 'Purchase from Wallet Loan Money',
        paymentMode: 'WALLET',
        ownCashPortion: 0,
        loanMoneyPortion: 45000,
      },
      ...state.cashTransactions,
    ],
  };

  const usage = computeLoanLocationUsage({
    loans: state.loans,
    loanMovements: state.loanMovements,
    cashTransactions: state.cashTransactions,
    loanCashByLocation: state.loanCashByLocation,
    balances: state.balances,
  });

  assert.equal(usage.byLoanId[l1.loan!.id].usedByLocation.WALLET, 30000);
  assert.equal(usage.byLoanId[l1.loan!.id].unusedByLocation.WALLET, 0);
  assert.equal(usage.byLoanId[l2.loan!.id].usedByLocation.WALLET, 15000);
  assert.equal(usage.byLoanId[l2.loan!.id].unusedByLocation.WALLET, 25000);
  assert.equal(usage.portfolio.totalSent, 70000);
  assert.equal(usage.portfolio.totalUsed, 45000);
  assert.equal(usage.portfolio.totalUnused, 25000);
});

