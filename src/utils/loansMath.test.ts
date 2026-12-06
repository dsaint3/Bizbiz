import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCreateLoan,
  applySendLoanToLocation,
  applySettleLoan,
  applyUpdateLoan,
  applyDeleteLoan,
  applyUpdateLoanMovement,
  applyDeleteLoanMovement,
  LoanState,
} from './loansMath';
import {
  calculateDepositedBaseCapital,
  calculateRetainedProfitSummary,
} from './treasuryMath';

function makeInitialLoanState(): LoanState {
  return {
    balances: { DRAWER: 50000, BANK: 100000, WALLET: 10000 },
    loans: [],
    loanMovements: [],
    cashTransactions: [],
  };
}

test('create loan, send to Wallet/Drawer, settle/return, and verify Base Capital & Profit remain untouched', () => {
  const s0 = makeInitialLoanState();

  // 1. Create Loan of Rs. 200,000 (must NOT change cash locations yet)
  const createRes = applyCreateLoan(s0, {
    lenderName: 'HNB Working Loan',
    totalAmount: 200000,
    date: '2026-12-05',
    time: '09:00',
    notes: 'Harvest season loan',
    idSeed: 1001,
  });
  assert.equal(createRes.success, true);
  assert.ok(createRes.loan && createRes.nextState);
  assert.deepEqual(createRes.nextState.balances, s0.balances);
  assert.equal(createRes.loan.unallocatedBalance, 200000);
  assert.equal(createRes.loan.remainingBalance, 200000);
  assert.equal(createRes.loan.status, 'ACTIVE');

  // 2. Send Rs. 75,000.9 to Wallet
  const sendRes = applySendLoanToLocation(createRes.nextState, {
    loanId: createRes.loan.id,
    location: 'WALLET',
    amount: 75000.9,
    date: '2026-12-05',
    time: '10:30',
    notes: 'Wallet float from loan',
    idSeed: 1002,
  });
  assert.equal(sendRes.success, true);
  assert.ok(sendRes.nextState && sendRes.movement);
  assert.equal(sendRes.nextState.balances.WALLET, 85000.9);
  assert.equal(sendRes.movement.locationBefore, 10000);
  assert.equal(sendRes.movement.locationAfter, 85000.9);
  assert.equal(sendRes.loan?.unallocatedBalance, 124999.1);
  assert.equal(sendRes.loan?.allocatedAmount, 75000.9);
  assert.equal(sendRes.loan?.remainingBalance, 200000);

  // Over-unallocated allocation must fail
  const overAlloc = applySendLoanToLocation(sendRes.nextState, {
    loanId: createRes.loan.id,
    location: 'DRAWER',
    amount: 150000,
    date: '2026-12-05',
    time: '11:00',
  });
  assert.equal(overAlloc.success, false);

  // 3. Settle / Return Rs. 40,000 from Drawer
  const repayRes = applySettleLoan(sendRes.nextState, {
    loanId: createRes.loan.id,
    location: 'DRAWER',
    amount: 40000,
    date: '2026-12-06',
    time: '15:00',
    notes: 'First installment',
    idSeed: 1003,
  });
  assert.equal(repayRes.success, true);
  assert.ok(repayRes.nextState && repayRes.movement);
  assert.equal(repayRes.nextState.balances.DRAWER, 10000);
  assert.equal(repayRes.movement.locationBefore, 50000);
  assert.equal(repayRes.movement.locationAfter, 10000);
  assert.equal(repayRes.loan?.repaidAmount, 40000);
  assert.equal(repayRes.loan?.remainingBalance, 160000);
  assert.equal(repayRes.loan?.status, 'ACTIVE');

  // Verify Base Capital and Retained Profit are 100% isolated from Loans
  assert.equal(calculateDepositedBaseCapital(repayRes.nextState.cashTransactions), 0);
  const profit = calculateRetainedProfitSummary(
    [{ grossProfit: 50000 }],
    repayRes.nextState.cashTransactions,
    []
  );
  assert.equal(profit.totalEarnedNetProfit, 50000);
});

test('edit/delete loan and loan movements reverse cash & balances accurately', () => {
  const s0 = makeInitialLoanState();
  const c = applyCreateLoan(s0, {
    lenderName: 'K. Silva',
    totalAmount: 100000,
    date: '2026-12-01',
    time: '08:00',
    idSeed: 2001,
  });
  const a = applySendLoanToLocation(c.nextState!, {
    loanId: c.loan!.id,
    location: 'DRAWER',
    amount: 60000,
    date: '2026-12-01',
    time: '09:00',
    idSeed: 2002,
  });
  const r = applySettleLoan(a.nextState!, {
    loanId: c.loan!.id,
    location: 'BANK',
    amount: 100000,
    date: '2026-12-02',
    time: '14:00',
    idSeed: 2003,
  });
  assert.equal(r.loan!.status, 'SETTLED');
  assert.equal(r.nextState!.balances.DRAWER, 110000);
  assert.equal(r.nextState!.balances.BANK, 0);

  // Edit repayment from 100k Bank -> 50k Bank (should restore status to ACTIVE)
  const editMov = applyUpdateLoanMovement(r.nextState!, {
    id: r.movement!.id,
    location: 'BANK',
    amount: 50000,
    date: '2026-12-02',
    notes: 'Partial settlement',
  });
  assert.equal(editMov.success, true);
  assert.equal(editMov.nextState!.balances.BANK, 50000);
  assert.equal(editMov.loan!.remainingBalance, 50000);
  assert.equal(editMov.loan!.status, 'ACTIVE');

  // Edit loan total from 100k -> 120k
  const editLoan = applyUpdateLoan(editMov.nextState!, {
    id: c.loan!.id,
    lenderName: 'K. Silva Loan',
    totalAmount: 120000,
    date: '2026-12-01',
  });
  assert.equal(editLoan.success, true);
  assert.equal(editLoan.loan!.unallocatedBalance, 60000);
  assert.equal(editLoan.loan!.remainingBalance, 70000);

  // Delete allocation movement
  const delMov = applyDeleteLoanMovement(editLoan.nextState!, a.movement!.id);
  assert.equal(delMov.success, true);
  assert.equal(delMov.nextState!.balances.DRAWER, 50000);

  // Delete entire loan -> restores remaining Bank 50k back to 100k
  const delLoan = applyDeleteLoan(delMov.nextState!, c.loan!.id);
  assert.equal(delLoan.success, true);
  assert.deepEqual(delLoan.nextState!.balances, s0.balances);
  assert.equal(delLoan.nextState!.loans.length, 0);
  assert.equal(delLoan.nextState!.loanMovements.length, 0);
  assert.equal(delLoan.nextState!.cashTransactions.length, 0);
});
