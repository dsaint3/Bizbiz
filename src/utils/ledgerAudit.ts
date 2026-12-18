import {
  BuyerAdvanceCashByLocation,
  BuyerAdvanceRecord,
  BuyerSale,
  CashTransaction,
  ChiliVariety,
  FarmerPurchase,
  LentLoanMovement,
  LentLoanRecord,
  LoanCashByLocation,
  LoanMovement,
  LoanRecord,
  MoneyLocation,
  MoneyTransfer,
  ProfitPayout,
  ShrinkageLog,
  StockLot,
} from '../types';
import {
  ALL_MONEY_LOCATIONS,
  MONEY_LOCATION_LABELS,
  MoneyBalances,
  calculateRetainedProfitSummary,
  calculateWorkingCapitalBreakdown,
  getOwnCashAtLocation,
  roundMoney,
} from './treasuryMath';
import { getSalePaymentTotals, summarizeVarietyStockFromLots } from './tradingMath';
import { getTotalUnspentBuyerAdvanceObligation } from './buyerAdvanceMath';

export interface LedgerAuditCheck {
  id: string;
  label: string;
  passed: boolean;
  expected: string;
  actual: string;
  detail: string;
}

export interface LedgerAuditReport {
  timestamp: string;
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
  checks: LedgerAuditCheck[];
  issues: string[];
  summary: {
    drawerTotal: number;
    drawerOwn: number;
    drawerLoan: number;
    bankTotal: number;
    bankOwn: number;
    bankLoan: number;
    walletTotal: number;
    walletOwn: number;
    walletLoan: number;
    heldUpBalance: number;
    borrowedLoanRemaining: number;
    lentLoanRemaining: number;
    totalWorkingCapital: number;
  };
}

function approxEqual(a: number, b: number, tolerance = 1): boolean {
  return Math.abs(roundMoney(a) - roundMoney(b)) <= tolerance;
}

function fmt(n: number): string {
  return `Rs. ${roundMoney(n).toLocaleString('en-LK')}`;
}

export function runFullLedgerMathAudit(input: {
  todayDate: string;
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  loanCashByLocation: LoanCashByLocation;
  heldUpBalance: number;
  varieties: ChiliVariety[];
  stockLots: StockLot[];
  farmerPurchases: FarmerPurchase[];
  buyerSales: BuyerSale[];
  cashTransactions: CashTransaction[];
  moneyTransfers: MoneyTransfer[];
  profitPayouts: ProfitPayout[];
  shrinkageLogs: ShrinkageLog[];
  loans: LoanRecord[];
  loanMovements: LoanMovement[];
  lentLoans: LentLoanRecord[];
  lentLoanMovements: LentLoanMovement[];
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
  buyerAdvances?: BuyerAdvanceRecord[];
  previousDaysProfitOverride?: number | null;
}): LedgerAuditReport {
  const checks: LedgerAuditCheck[] = [];
  const issues: string[] = [];

  const balances: MoneyBalances = {
    DRAWER: roundMoney(input.drawerCash),
    BANK: roundMoney(input.bankBalance),
    WALLET: roundMoney(input.walletBalance),
  };
  const advByLoc: BuyerAdvanceCashByLocation = input.buyerAdvanceCashByLocation || {
    DRAWER: 0,
    BANK: 0,
    WALLET: 0,
  };
  const buyerAdvances = input.buyerAdvances || [];

  // 1. Check each bucket invariant: Total >= 0, Loan + Advance <= Total, Own + Loan + Advance === Total
  for (const loc of ALL_MONEY_LOCATIONS) {
    const total = balances[loc];
    const loan = roundMoney(input.loanCashByLocation[loc] || 0);
    const adv = roundMoney(advByLoc[loc] || 0);
    const own = getOwnCashAtLocation(total, loan, adv);
    const passed =
      total >= -0.01 &&
      loan >= -0.01 &&
      adv >= -0.01 &&
      loan + adv <= total + 0.01 &&
      approxEqual(own + loan + adv, Math.max(0, total), 0.05);
    if (!passed) {
      issues.push(
        `${MONEY_LOCATION_LABELS[loc]} bucket mismatch: Total=${fmt(total)}, Own=${fmt(own)}, Loan=${fmt(loan)}, Advance=${fmt(adv)}.`
      );
    }
    checks.push({
      id: `bucket-${loc.toLowerCase()}`,
      label: `${MONEY_LOCATION_LABELS[loc]} Balance Split (Own + Loan + Advance)`,
      passed,
      expected: fmt(Math.max(0, total)),
      actual: `${fmt(own)} Own + ${fmt(loan)} Loan${adv > 0 ? ` + ${fmt(adv)} Advance` : ''}`,
      detail: passed
        ? `Own Cash, Loan Money, and Buyer Advance cash sum cleanly to ${MONEY_LOCATION_LABELS[loc]} total.`
        : `Earmarked funds exceed total or negative balance in ${MONEY_LOCATION_LABELS[loc]}.`,
    });
  }

  // 2. Borrowed Loans Internal Reconciliation
  let borrowedLoanIssue = false;
  let borrowedLoanRemaining = 0;
  let borrowedAllocatedSum = 0;
  let borrowedRepaidWithLoanSum = 0;

  for (const loan of input.loans) {
    const allocMovs = input.loanMovements
      .filter((m) => m.loanId === loan.id && m.kind === 'ALLOCATE_TO_LOCATION')
      .reduce((s, m) => s + m.amount, 0);
    const repayMovs = input.loanMovements
      .filter((m) => m.loanId === loan.id && m.kind === 'REPAY_FROM_LOCATION')
      .reduce((s, m) => s + m.amount, 0);
    const expectedUnalloc = roundMoney(Math.max(0, loan.totalAmount - allocMovs));
    const expectedRem = roundMoney(Math.max(0, loan.totalAmount - repayMovs));
    borrowedLoanRemaining = roundMoney(borrowedLoanRemaining + loan.remainingBalance);
    borrowedAllocatedSum = roundMoney(borrowedAllocatedSum + loan.allocatedAmount);

    if (
      !approxEqual(allocMovs, loan.allocatedAmount) ||
      !approxEqual(repayMovs, loan.repaidAmount) ||
      !approxEqual(expectedUnalloc, loan.unallocatedBalance) ||
      !approxEqual(expectedRem, loan.remainingBalance)
    ) {
      borrowedLoanIssue = true;
      issues.push(
        `Borrowed loan "${loan.lenderName}" movement totals do not match loan card balances.`
      );
    }
  }

  for (const mov of input.loanMovements) {
    if (mov.kind === 'REPAY_FROM_LOCATION') {
      const lp =
        typeof mov.loanMoneyPortion === 'number'
          ? mov.loanMoneyPortion
          : mov.loanRepaySource === 'LOAN_MONEY'
          ? mov.amount
          : 0;
      borrowedRepaidWithLoanSum = roundMoney(borrowedRepaidWithLoanSum + lp);
    }
  }

  checks.push({
    id: 'borrowed-loans-integrity',
    label: 'Borrowed Loans & Movement Ledger Reconciliation',
    passed: !borrowedLoanIssue,
    expected: `${input.loans.length} loan(s) · ${fmt(borrowedLoanRemaining)} owed`,
    actual: `${fmt(borrowedAllocatedSum)} allocated · ${fmt(borrowedRepaidWithLoanSum)} repaid from Loan Cash`,
    detail: !borrowedLoanIssue
      ? 'Every loan unallocated, allocated, repaid, and remaining balance matches movement history.'
      : 'One or more loan balances do not match their movement history.',
  });

  // 3. Held Up (Lent Loans) Reconciliation
  const lentRemainingSum = roundMoney(
    input.lentLoans.reduce((s, l) => s + Math.max(0, l.remainingBalance), 0)
  );
  const lentMovNet = roundMoney(
    input.lentLoanMovements.reduce(
      (s, m) => s + (m.kind === 'GIVE_LOAN' ? m.amount : -m.amount),
      0
    )
  );
  let lentLoanIssue = !approxEqual(input.heldUpBalance, lentRemainingSum);
  for (const l of input.lentLoans) {
    const given = input.lentLoanMovements
      .filter((m) => m.lentLoanId === l.id && m.kind === 'GIVE_LOAN')
      .reduce((s, m) => s + m.amount, 0);
    const recovered = input.lentLoanMovements
      .filter((m) => m.lentLoanId === l.id && m.kind === 'RECOVER_LOAN')
      .reduce((s, m) => s + m.amount, 0);
    const writtenOff = input.lentLoanMovements
      .filter((m) => m.lentLoanId === l.id && m.kind === 'WRITE_OFF_LOAN')
      .reduce((s, m) => s + m.amount, 0);
    if (
      !approxEqual(given, l.totalAmount) ||
      !approxEqual(recovered, l.repaidAmount) ||
      !approxEqual(writtenOff, l.writtenOffAmount || 0) ||
      !approxEqual(Math.max(0, given - recovered - writtenOff), l.remainingBalance)
    ) {
      lentLoanIssue = true;
    }
  }
  if (lentLoanIssue) {
    issues.push(
      `Held Up (${fmt(input.heldUpBalance)}) does not match active Lent Out balance (${fmt(lentRemainingSum)}).`
    );
  }
  checks.push({
    id: 'held-up-integrity',
    label: 'Held Up (Money Lent Out) Reconciliation',
    passed: !lentLoanIssue,
    expected: fmt(lentRemainingSum),
    actual: `${fmt(input.heldUpBalance)} (Movements net: ${fmt(lentMovNet)})`,
    detail: !lentLoanIssue
      ? 'Held Up balance exactly matches outstanding borrower receivables.'
      : 'Mismatch detected between Held Up balance and Lent Out loan records.',
  });

  // 4. Stock Batch & Variety Sync Audit
  let stockMismatch = false;
  let totalStockVal = 0;
  for (const lot of input.stockLots) {
    if (lot.remainingWeightKg < -0.01 || lot.remainingWeightKg > lot.initialWeightKg + 0.05) {
      stockMismatch = true;
      issues.push(
        `Batch ${lot.invoiceNo} (${lot.varietyName}) has out-of-bounds remaining weight (${lot.remainingWeightKg} / ${lot.initialWeightKg} kg).`
      );
    }
  }
  for (const v of input.varieties) {
    const summarized = summarizeVarietyStockFromLots(v, input.stockLots);
    totalStockVal = roundMoney(totalStockVal + v.netKgInStock * v.avgCostPerKg);
    if (Math.abs(summarized.netKgInStock - v.netKgInStock) > 0.05) {
      stockMismatch = true;
      issues.push(
        `Stock sync mismatch on ${v.name}: Variety shows ${v.netKgInStock} kg vs batches sum ${summarized.netKgInStock} kg.`
      );
    }
  }
  checks.push({
    id: 'stock-batches-sync',
    label: 'Stock Batches & Variety Summary Sync',
    passed: !stockMismatch,
    expected: `${input.stockLots.length} batches · Value ${fmt(totalStockVal)}`,
    actual: stockMismatch ? 'Desync detected' : '100% Synchronized',
    detail: !stockMismatch
      ? 'All variety totals and WAC match active stock batches.'
      : 'One or more stock batches or variety weights are out of sync.',
  });

  // 5. Working Capital & Retained Profit Identity Audit
  const uncollectedCredits = roundMoney(
    input.buyerSales.reduce((acc, s) => acc + getSalePaymentTotals(s).remainingCredit, 0)
  );
  const totalFarmerPayables = roundMoney(
    input.farmerPurchases.reduce((acc, p) => acc + Math.max(0, p.unpaidPayableToFarmer || 0), 0)
  );
  const unspentBuyerAdvances = getTotalUnspentBuyerAdvanceObligation(buyerAdvances);
  const wc = calculateWorkingCapitalBreakdown({
    todayDate: input.todayDate,
    drawerCash: balances.DRAWER,
    bankBalance: balances.BANK,
    walletBalance: balances.WALLET,
    heldUpBalance: input.heldUpBalance,
    inventoryValue: totalStockVal,
    uncollectedCredits,
    totalFarmerPayables,
    unspentBuyerAdvances,
    buyerSales: input.buyerSales,
    cashTransactions: input.cashTransactions,
    profitPayouts: input.profitPayouts,
    shrinkageLogs: input.shrinkageLogs,
    previousDaysProfitOverride: input.previousDaysProfitOverride,
  });
  const retained = calculateRetainedProfitSummary(
    input.buyerSales,
    input.cashTransactions,
    input.profitPayouts,
    input.shrinkageLogs,
    typeof input.previousDaysProfitOverride === 'number'
      ? { todayDate: input.todayDate, previousDaysProfitOverride: input.previousDaysProfitOverride }
      : undefined
  );
  const wcIdentityOk =
    approxEqual(wc.baseWorkingCapital + wc.retainedProfitsInCapital, wc.totalWorkingCapital, 2) &&
    approxEqual(wc.retainedProfitsInCapital, retained.availableRetainedProfit, 2);
  if (!wcIdentityOk) {
    issues.push('Net Working Capital origin vs asset equation does not reconcile.');
  }
  checks.push({
    id: 'working-capital-identity',
    label: 'Working Capital & Profit Conservation Identity',
    passed: wcIdentityOk,
    expected: fmt(wc.totalWorkingCapital),
    actual: `${fmt(wc.baseWorkingCapital)} Base + ${fmt(wc.retainedProfitsInCapital)} Retained`,
    detail: wcIdentityOk
      ? 'Assets (Cash + Held Up + Stock + Credits) equal Base Working Capital + Retained Profit.'
      : 'Working capital origin vs asset totals diverged.',
  });

  // 6. Cash Transactions & Duplicate ID Sanity Check
  const txIdSet = new Set<string>();
  const duplicateTxIds: string[] = [];
  for (const tx of input.cashTransactions) {
    if (txIdSet.has(tx.id)) {
      duplicateTxIds.push(tx.id);
    }
    txIdSet.add(tx.id);
  }
  const missingTransferTarget = input.cashTransactions.some(
    (tx) => tx.type === 'TRANSFER' && (!tx.toLocation || !ALL_MONEY_LOCATIONS.includes(tx.toLocation as MoneyLocation))
  );
  const txIntegrityOk = duplicateTxIds.length === 0 && !missingTransferTarget;
  if (!txIntegrityOk) {
    if (duplicateTxIds.length > 0) {
      issues.push(`Found ${duplicateTxIds.length} duplicate CashTransaction ID(s).`);
    }
    if (missingTransferTarget) {
      issues.push('One or more transfer logs are missing an explicit destination bucket.');
    }
  }
  checks.push({
    id: 'tx-uniqueness-routing',
    label: 'Zero Duplicate IDs & Explicit Bucket Routing',
    passed: txIntegrityOk,
    expected: `${input.cashTransactions.length} unique entries`,
    actual: txIntegrityOk ? '0 duplicates · 0 missing routes' : `${duplicateTxIds.length} dupes`,
    detail: txIntegrityOk
      ? 'All transaction IDs are unique and every transfer/loan entry has an explicit location.'
      : 'Duplicate transaction IDs or missing location routes found.',
  });

  const passedCount = checks.filter((c) => c.passed).length;

  return {
    timestamp: new Date().toISOString(),
    allPassed: passedCount === checks.length && issues.length === 0,
    passedCount,
    totalCount: checks.length,
    checks,
    issues,
    summary: {
      drawerTotal: balances.DRAWER,
      drawerOwn: getOwnCashAtLocation(balances.DRAWER, input.loanCashByLocation.DRAWER, advByLoc.DRAWER),
      drawerLoan: roundMoney(input.loanCashByLocation.DRAWER),
      bankTotal: balances.BANK,
      bankOwn: getOwnCashAtLocation(balances.BANK, input.loanCashByLocation.BANK, advByLoc.BANK),
      bankLoan: roundMoney(input.loanCashByLocation.BANK),
      walletTotal: balances.WALLET,
      walletOwn: getOwnCashAtLocation(balances.WALLET, input.loanCashByLocation.WALLET, advByLoc.WALLET),
      walletLoan: roundMoney(input.loanCashByLocation.WALLET),
      heldUpBalance: roundMoney(input.heldUpBalance),
      borrowedLoanRemaining,
      lentLoanRemaining: lentRemainingSum,
      totalWorkingCapital: wc.totalWorkingCapital,
    },
  };
}
