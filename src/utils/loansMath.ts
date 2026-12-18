import {
  BuyerAdvanceCashByLocation,
  CashTransaction,
  LentLoanMovement,
  LentLoanRecord,
  LoanCashByLocation,
  LoanMovement,
  LoanRecord,
  MoneyLocation,
  MoneyTransfer,
} from '../types';
import {
  ALL_MONEY_LOCATIONS,
  EMPTY_LOAN_CASH_BY_LOCATION,
  MONEY_LOCATION_LABELS,
  MoneyBalances,
  channelToLocation,
  clampLoanCashByLocation,
  computeLoanCoveredPaymentSplit,
  formatRupees,
  getOwnCashAtLocation,
  locationToChannel,
  roundMoney,
} from './treasuryMath';

export interface LoanState {
  balances: MoneyBalances;
  loanCashByLocation?: LoanCashByLocation;
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
  loans: LoanRecord[];
  loanMovements: LoanMovement[];
  cashTransactions: CashTransaction[];
}

export interface LoanMutationResult {
  success: boolean;
  message: string;
  loan?: LoanRecord;
  movement?: LoanMovement;
  nextState?: LoanState;
}

function isValidMoneyLocation(loc: unknown): loc is MoneyLocation {
  return typeof loc === 'string' && ALL_MONEY_LOCATIONS.includes(loc as MoneyLocation);
}

export function applyCreateLoan(
  state: LoanState,
  input: {
    lenderName: string;
    totalAmount: number;
    date: string;
    time: string;
    initialLocation?: MoneyLocation;
    notes?: string;
    idSeed?: number;
  }
): LoanMutationResult {
  const lenderName = input.lenderName.trim();
  if (!lenderName) {
    return { success: false, message: 'Lender name is required.' };
  }

  const totalAmount = roundMoney(input.totalAmount);
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    return { success: false, message: 'Total loan amount must be greater than zero.' };
  }

  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Loan date is required.' };
  }

  if (input.initialLocation !== undefined && !isValidMoneyLocation(input.initialLocation)) {
    return { success: false, message: 'Please select a valid money location.' };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanNotes = input.notes?.trim() || undefined;
  const baseLoanCash = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation || EMPTY_LOAN_CASH_BY_LOCATION
  );

  if (input.initialLocation) {
    const loc = input.initialLocation;
    const locLabel = MONEY_LOCATION_LABELS[loc];
    const locationBefore = roundMoney(state.balances[loc] ?? 0);
    const locationAfter = roundMoney(locationBefore + totalAmount);
    const nextLoanCash: LoanCashByLocation = {
      ...baseLoanCash,
      [loc]: roundMoney(baseLoanCash[loc] + totalAmount),
    };

    const newLoan: LoanRecord = {
      id: `loan-${seed}`,
      date: cleanDate,
      time: input.time,
      createdAt,
      timestamp: seed,
      lenderName,
      totalAmount,
      unallocatedBalance: 0,
      allocatedAmount: totalAmount,
      repaidAmount: 0,
      remainingBalance: totalAmount,
      status: 'ACTIVE',
      notes: cleanNotes,
    };

    const movement: LoanMovement = {
      id: `lmov-${seed}`,
      loanId: newLoan.id,
      lenderName,
      kind: 'ALLOCATE_TO_LOCATION',
      date: cleanDate,
      time: input.time,
      createdAt,
      timestamp: seed,
      location: loc,
      amount: totalAmount,
      ownCashPortion: 0,
      loanMoneyPortion: totalAmount,
      locationBefore,
      locationAfter,
      notes: cleanNotes,
    };

    const tx: CashTransaction = {
      id: `tx-loan-${seed}`,
      date: cleanDate,
      time: input.time,
      createdAt,
      timestamp: seed,
      type: 'LOAN_ALLOCATION',
      category: 'Loan Received',
      amount: totalAmount,
      description: cleanNotes
        ? `Loan from ${lenderName} → ${locLabel}: ${cleanNotes}`
        : `Loan funds from ${lenderName} added to ${locLabel}`,
      paymentMode: locationToChannel(loc),
      relatedEntityId: movement.id,
      toLocation: loc,
      toBefore: locationBefore,
      toAfter: locationAfter,
      ownCashPortion: 0,
      loanMoneyPortion: totalAmount,
    };

    return {
      success: true,
      message: `Added loan from ${lenderName} (${formatRupees(totalAmount)}) into ${locLabel} Loan Money.`,
      loan: newLoan,
      movement,
      nextState: {
        balances: {
          ...state.balances,
          [loc]: locationAfter,
        },
        loanCashByLocation: nextLoanCash,
        loans: [newLoan, ...state.loans],
        loanMovements: [movement, ...state.loanMovements],
        cashTransactions: [tx, ...state.cashTransactions],
      },
    };
  }

  const newLoan: LoanRecord = {
    id: `loan-${seed}`,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    lenderName,
    totalAmount,
    unallocatedBalance: totalAmount,
    allocatedAmount: 0,
    repaidAmount: 0,
    remainingBalance: totalAmount,
    status: 'ACTIVE',
    notes: cleanNotes,
  };

  return {
    success: true,
    message: `Added loan from ${lenderName} (${formatRupees(totalAmount)}). Send funds to Drawer, Wallet, or Bank when ready.`,
    loan: newLoan,
    nextState: {
      ...state,
      loanCashByLocation: baseLoanCash,
      loans: [newLoan, ...state.loans],
    },
  };
}

export function applySendLoanToLocation(
  state: LoanState,
  input: {
    loanId: string;
    location: MoneyLocation;
    amount: number;
    date: string;
    time: string;
    notes?: string;
    idSeed?: number;
  }
): LoanMutationResult {
  if (!isValidMoneyLocation(input.location)) {
    return { success: false, message: 'Please select a destination location (Drawer, Bank Account, or Wallet).' };
  }
  const loan = state.loans.find((l) => l.id === input.loanId);
  if (!loan) {
    return { success: false, message: 'Loan record not found.' };
  }

  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: 'Amount to send must be greater than zero.' };
  }

  const unallocated = roundMoney(loan.unallocatedBalance);
  if (amount > unallocated + 0.0001) {
    return {
      success: false,
      message: `Amount exceeds unallocated loan balance (${formatRupees(unallocated)} remaining to send).`,
    };
  }

  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Please select a valid date.' };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanNotes = input.notes?.trim() || undefined;
  const locLabel = MONEY_LOCATION_LABELS[input.location];

  const locationBefore = roundMoney(state.balances[input.location] ?? 0);
  const locationAfter = roundMoney(locationBefore + amount);
  const baseLoanCash = clampLoanCashByLocation(state.balances, state.loanCashByLocation);
  const nextLoanCash: LoanCashByLocation = {
    ...baseLoanCash,
    [input.location]: roundMoney(baseLoanCash[input.location] + amount),
  };

  const nextUnallocated = Math.max(0, roundMoney(unallocated - amount));
  const nextAllocated = roundMoney((loan.allocatedAmount || 0) + amount);

  const updatedLoan: LoanRecord = {
    ...loan,
    unallocatedBalance: nextUnallocated,
    allocatedAmount: nextAllocated,
    updatedAt: createdAt,
  };

  const movement: LoanMovement = {
    id: `lmov-${seed}`,
    loanId: loan.id,
    lenderName: loan.lenderName,
    kind: 'ALLOCATE_TO_LOCATION',
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    location: input.location,
    amount,
    ownCashPortion: 0,
    loanMoneyPortion: amount,
    locationBefore,
    locationAfter,
    notes: cleanNotes,
  };

  const tx: CashTransaction = {
    id: `tx-loan-${seed}`,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    type: 'LOAN_ALLOCATION',
    category: 'Loan Received',
    amount,
    description: cleanNotes
      ? `Loan from ${loan.lenderName} → ${locLabel}: ${cleanNotes}`
      : `Loan funds from ${loan.lenderName} added to ${locLabel}`,
    paymentMode: locationToChannel(input.location),
    relatedEntityId: movement.id,
    toLocation: input.location,
    toBefore: locationBefore,
    toAfter: locationAfter,
    ownCashPortion: 0,
    loanMoneyPortion: amount,
  };

  return {
    success: true,
    message: `Sent ${formatRupees(amount)} from ${loan.lenderName} loan to ${locLabel} (Loan Money).`,
    loan: updatedLoan,
    movement,
    nextState: {
      balances: {
        ...state.balances,
        [input.location]: locationAfter,
      },
      loanCashByLocation: nextLoanCash,
      loans: state.loans.map((l) => (l.id === loan.id ? updatedLoan : l)),
      loanMovements: [movement, ...state.loanMovements],
      cashTransactions: [tx, ...state.cashTransactions],
    },
  };
}

export function applySettleLoan(
  state: LoanState,
  input: {
    loanId: string;
    location: MoneyLocation;
    amount: number;
    date: string;
    time: string;
    repaySource?: 'OWN_CASH' | 'LOAN_MONEY';
    coverShortfallFromLoan?: boolean;
    notes?: string;
    idSeed?: number;
  }
): LoanMutationResult {
  if (!isValidMoneyLocation(input.location)) {
    return { success: false, message: 'Please select a payment location (Drawer, Bank Account, or Wallet).' };
  }
  const loan = state.loans.find((l) => l.id === input.loanId);
  if (!loan) {
    return { success: false, message: 'Loan record not found.' };
  }

  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: 'Repayment amount must be greater than zero.' };
  }

  const remaining = roundMoney(loan.remainingBalance);
  if (amount > remaining + 0.0001) {
    return {
      success: false,
      message: `Repayment exceeds remaining loan balance (${formatRupees(remaining)} owed).`,
    };
  }

  const locLabel = MONEY_LOCATION_LABELS[input.location];
  const availableInLoc = roundMoney(state.balances[input.location] ?? 0);
  const baseLoanCash = clampLoanCashByLocation(state.balances, state.loanCashByLocation);
  const locLoanCash = baseLoanCash[input.location];
  const locAdvCash = state.buyerAdvanceCashByLocation?.[input.location] || 0;
  const locOwnCash = getOwnCashAtLocation(availableInLoc, locLoanCash, locAdvCash);

  const repaySource: 'OWN_CASH' | 'LOAN_MONEY' = input.repaySource || 'OWN_CASH';
  const split = computeLoanCoveredPaymentSplit({
    locationLabel: locLabel,
    ownCash: locOwnCash,
    loanCash: locLoanCash,
    amount,
    payFullyFromLoan: repaySource === 'LOAN_MONEY',
    coverShortfallFromLoan: Boolean(input.coverShortfallFromLoan),
  });

  if (!split.ok) {
    return {
      success: false,
      message: split.message || `Insufficient funds in ${locLabel}.`,
    };
  }

  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Please select a valid date.' };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanNotes = input.notes?.trim() || undefined;

  const locationBefore = availableInLoc;
  const locationAfter = roundMoney(locationBefore - amount);
  const nextLoanCash: LoanCashByLocation = {
    ...baseLoanCash,
    [input.location]: roundMoney(Math.max(0, locLoanCash - split.loanMoneyPaid)),
  };

  const nextRepaid = roundMoney((loan.repaidAmount || 0) + amount);
  const nextRemaining = Math.max(0, roundMoney(remaining - amount));
  const nextStatus = nextRemaining <= 0.001 ? 'SETTLED' : 'ACTIVE';

  const updatedLoan: LoanRecord = {
    ...loan,
    repaidAmount: nextRepaid,
    remainingBalance: nextRemaining,
    status: nextStatus,
    updatedAt: createdAt,
  };

  const effectiveSource: 'OWN_CASH' | 'LOAN_MONEY' =
    split.loanMoneyPaid > 0 && split.ownCashPaid === 0 ? 'LOAN_MONEY' : 'OWN_CASH';

  const movement: LoanMovement = {
    id: `lmov-${seed}`,
    loanId: loan.id,
    lenderName: loan.lenderName,
    kind: 'REPAY_FROM_LOCATION',
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    location: input.location,
    amount,
    ownCashPortion: split.ownCashPaid,
    loanMoneyPortion: split.loanMoneyPaid,
    loanRepaySource: effectiveSource,
    locationBefore,
    locationAfter,
    notes: cleanNotes,
  };

  const sourceDesc =
    split.loanMoneyPaid > 0 && split.ownCashPaid > 0
      ? ` (Own: ${formatRupees(split.ownCashPaid)} + Loan Money: ${formatRupees(split.loanMoneyPaid)})`
      : split.loanMoneyPaid > 0
      ? ' (Unused Loan Money)'
      : '';

  const tx: CashTransaction = {
    id: `tx-loan-${seed}`,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    type: 'LOAN_REPAYMENT',
    category: 'Loan Repayment',
    amount,
    description: cleanNotes
      ? `Repaid loan to ${loan.lenderName} from ${locLabel}${sourceDesc}: ${cleanNotes}`
      : `Repaid ${formatRupees(amount)} on ${loan.lenderName} loan from ${locLabel}${sourceDesc}`,
    paymentMode: locationToChannel(input.location),
    relatedEntityId: movement.id,
    fromLocation: input.location,
    fromBefore: locationBefore,
    fromAfter: locationAfter,
    ownCashPortion: split.ownCashPaid,
    loanMoneyPortion: split.loanMoneyPaid,
    loanRepaySource: effectiveSource,
  };

  return {
    success: true,
    message:
      nextStatus === 'SETTLED'
        ? `Settled ${loan.lenderName} loan in full from ${locLabel}.`
        : `Repaid ${formatRupees(amount)} to ${loan.lenderName} from ${locLabel}.`,
    loan: updatedLoan,
    movement,
    nextState: {
      balances: {
        ...state.balances,
        [input.location]: locationAfter,
      },
      loanCashByLocation: nextLoanCash,
      loans: state.loans.map((l) => (l.id === loan.id ? updatedLoan : l)),
      loanMovements: [movement, ...state.loanMovements],
      cashTransactions: [tx, ...state.cashTransactions],
    },
  };
}

export function applyUpdateLoan(
  state: LoanState,
  input: {
    id: string;
    lenderName: string;
    totalAmount: number;
    date: string;
    notes?: string;
  }
): LoanMutationResult {
  const existing = state.loans.find((l) => l.id === input.id);
  if (!existing) {
    return { success: false, message: 'Loan record not found.' };
  }

  const cleanLender = input.lenderName.trim();
  if (!cleanLender) {
    return { success: false, message: 'Lender name is required.' };
  }

  const newTotal = roundMoney(input.totalAmount);
  if (!Number.isFinite(newTotal) || newTotal <= 0) {
    return { success: false, message: 'Total loan amount must be greater than zero.' };
  }

  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Loan date is required.' };
  }

  const minRequiredByAllocated = roundMoney(existing.allocatedAmount || 0);
  const minRequiredByRepaid = roundMoney(existing.repaidAmount || 0);
  if (newTotal < minRequiredByAllocated - 0.001) {
    return {
      success: false,
      message: `Total loan cannot be less than ${formatRupees(minRequiredByAllocated)} already sent to locations.`,
    };
  }
  if (newTotal < minRequiredByRepaid - 0.001) {
    return {
      success: false,
      message: `Total loan cannot be less than ${formatRupees(minRequiredByRepaid)} already repaid.`,
    };
  }

  const nextUnallocated = Math.max(0, roundMoney(newTotal - minRequiredByAllocated));
  const nextRemaining = Math.max(0, roundMoney(newTotal - minRequiredByRepaid));
  const nextStatus = nextRemaining <= 0.001 ? 'SETTLED' : 'ACTIVE';

  const updatedLoan: LoanRecord = {
    ...existing,
    lenderName: cleanLender,
    totalAmount: newTotal,
    unallocatedBalance: nextUnallocated,
    remainingBalance: nextRemaining,
    status: nextStatus,
    date: cleanDate,
    notes: input.notes?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  };

  const nextMovements = state.loanMovements.map((m) =>
    m.loanId === existing.id ? { ...m, lenderName: cleanLender } : m
  );
  const movementIds = new Set(nextMovements.filter((m) => m.loanId === existing.id).map((m) => m.id));
  const nextTxs = state.cashTransactions.map((tx) => {
    if (!tx.relatedEntityId || !movementIds.has(tx.relatedEntityId)) return tx;
    const mov = nextMovements.find((m) => m.id === tx.relatedEntityId);
    if (!mov) return tx;
    const locLabel = MONEY_LOCATION_LABELS[mov.location];
    return {
      ...tx,
      description:
        mov.kind === 'ALLOCATE_TO_LOCATION'
          ? mov.notes
            ? `Loan from ${cleanLender} → ${locLabel}: ${mov.notes}`
            : `Loan funds from ${cleanLender} added to ${locLabel}`
          : mov.notes
          ? `Repaid loan to ${cleanLender} from ${locLabel}: ${mov.notes}`
          : `Repaid ${formatRupees(mov.amount)} on ${cleanLender} loan from ${locLabel}`,
    };
  });

  return {
    success: true,
    message: `Updated ${cleanLender} loan (${formatRupees(newTotal)}).`,
    loan: updatedLoan,
    nextState: {
      ...state,
      loans: state.loans.map((l) => (l.id === existing.id ? updatedLoan : l)),
      loanMovements: nextMovements,
      cashTransactions: nextTxs,
    },
  };
}

export function applyDeleteLoan(
  state: LoanState,
  loanId: string
): LoanMutationResult {
  const existing = state.loans.find((l) => l.id === loanId);
  if (!existing) {
    return { success: false, message: 'Loan record not found.' };
  }

  const relatedMovements = state.loanMovements.filter((m) => m.loanId === loanId);
  const relatedMovementIds = new Set(relatedMovements.map((m) => m.id));

  const nextBalances: MoneyBalances = { ...state.balances };
  const nextLoanCash: LoanCashByLocation = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation
  );
  for (const mov of relatedMovements) {
    if (mov.kind === 'ALLOCATE_TO_LOCATION') {
      nextBalances[mov.location] = roundMoney((nextBalances[mov.location] ?? 0) - mov.amount);
      const loanPortion =
        typeof mov.loanMoneyPortion === 'number' ? mov.loanMoneyPortion : mov.amount;
      nextLoanCash[mov.location] = roundMoney(Math.max(0, nextLoanCash[mov.location] - loanPortion));
    } else {
      nextBalances[mov.location] = roundMoney((nextBalances[mov.location] ?? 0) + mov.amount);
      const loanPortion =
        typeof mov.loanMoneyPortion === 'number'
          ? mov.loanMoneyPortion
          : mov.loanRepaySource === 'LOAN_MONEY'
          ? mov.amount
          : 0;
      if (loanPortion > 0) {
        nextLoanCash[mov.location] = roundMoney(nextLoanCash[mov.location] + loanPortion);
      }
    }
  }

  return {
    success: true,
    message: `Deleted ${existing.lenderName} loan and reversed all linked cash movements.`,
    loan: existing,
    nextState: {
      balances: nextBalances,
      loanCashByLocation: nextLoanCash,
      loans: state.loans.filter((l) => l.id !== loanId),
      loanMovements: state.loanMovements.filter((m) => m.loanId !== loanId),
      cashTransactions: state.cashTransactions.filter(
        (tx) => !(tx.relatedEntityId && relatedMovementIds.has(tx.relatedEntityId))
      ),
    },
  };
}

export function applyUpdateLoanMovement(
  state: LoanState,
  input: {
    id: string;
    location: MoneyLocation;
    amount: number;
    date: string;
    notes?: string;
  }
): LoanMutationResult {
  if (!isValidMoneyLocation(input.location)) {
    return { success: false, message: 'Please select a valid money location.' };
  }
  const txById = state.cashTransactions.find(
    (t) =>
      t.id === input.id &&
      (t.type === 'LOAN_ALLOCATION' || t.type === 'LOAN_REPAYMENT')
  );
  const resolvedMovId = txById?.relatedEntityId || input.id;
  const existingMov = state.loanMovements.find((m) => m.id === resolvedMovId);
  if (!existingMov) {
    return { success: false, message: 'Loan movement record not found.' };
  }

  const loan = state.loans.find((l) => l.id === existingMov.loanId);
  if (!loan) {
    return { success: false, message: 'Parent loan record not found.' };
  }

  const newAmount = roundMoney(input.amount);
  if (!Number.isFinite(newAmount) || newAmount <= 0) {
    return { success: false, message: 'Amount must be greater than zero.' };
  }

  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Date is required.' };
  }

  const nextBalances: MoneyBalances = { ...state.balances };
  const nextLoanCash: LoanCashByLocation = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation
  );
  let nextUnallocated = loan.unallocatedBalance;
  let nextAllocated = loan.allocatedAmount;
  let nextRepaid = loan.repaidAmount;
  let nextRemaining = loan.remainingBalance;

  let nextOwnPortion = existingMov.ownCashPortion;
  let nextLoanPortion = existingMov.loanMoneyPortion;

  if (existingMov.kind === 'ALLOCATE_TO_LOCATION') {
    const newTotalAllocated = roundMoney(loan.allocatedAmount - existingMov.amount + newAmount);
    if (newTotalAllocated > loan.totalAmount + 0.001) {
      return {
        success: false,
        message: `Total sent to locations cannot exceed total loan (${formatRupees(loan.totalAmount)}).`,
      };
    }
    nextAllocated = newTotalAllocated;
    nextUnallocated = Math.max(0, roundMoney(loan.totalAmount - nextAllocated));

    nextBalances[existingMov.location] = roundMoney(
      (nextBalances[existingMov.location] ?? 0) - existingMov.amount
    );
    const oldLoanPortion =
      typeof existingMov.loanMoneyPortion === 'number'
        ? existingMov.loanMoneyPortion
        : existingMov.amount;
    nextLoanCash[existingMov.location] = roundMoney(
      Math.max(0, nextLoanCash[existingMov.location] - oldLoanPortion)
    );

    nextBalances[input.location] = roundMoney(
      (nextBalances[input.location] ?? 0) + newAmount
    );
    nextLoanCash[input.location] = roundMoney(nextLoanCash[input.location] + newAmount);
    nextOwnPortion = 0;
    nextLoanPortion = newAmount;
  } else {
    const newTotalRepaid = roundMoney(loan.repaidAmount - existingMov.amount + newAmount);
    if (newTotalRepaid > loan.totalAmount + 0.001) {
      return {
        success: false,
        message: `Total repaid cannot exceed total loan (${formatRupees(loan.totalAmount)}).`,
      };
    }
    nextRepaid = newTotalRepaid;
    nextRemaining = Math.max(0, roundMoney(loan.totalAmount - nextRepaid));

    nextBalances[existingMov.location] = roundMoney(
      (nextBalances[existingMov.location] ?? 0) + existingMov.amount
    );
    const oldLoanPortion =
      typeof existingMov.loanMoneyPortion === 'number'
        ? existingMov.loanMoneyPortion
        : existingMov.loanRepaySource === 'LOAN_MONEY'
        ? existingMov.amount
        : 0;
    if (oldLoanPortion > 0) {
      nextLoanCash[existingMov.location] = roundMoney(
        nextLoanCash[existingMov.location] + oldLoanPortion
      );
    }

    nextBalances[input.location] = roundMoney(
      (nextBalances[input.location] ?? 0) - newAmount
    );
    if (existingMov.loanRepaySource === 'LOAN_MONEY') {
      const deductedLoan = Math.min(nextLoanCash[input.location], newAmount);
      nextLoanCash[input.location] = roundMoney(Math.max(0, nextLoanCash[input.location] - deductedLoan));
      nextLoanPortion = roundMoney(deductedLoan);
      nextOwnPortion = roundMoney(newAmount - deductedLoan);
    } else {
      nextOwnPortion = newAmount;
      nextLoanPortion = 0;
    }
  }

  const sameLoc = existingMov.location === input.location;
  const locationBefore =
    sameLoc && typeof existingMov.locationBefore === 'number'
      ? existingMov.locationBefore
      : existingMov.kind === 'ALLOCATE_TO_LOCATION'
      ? roundMoney(nextBalances[input.location] - newAmount)
      : roundMoney(nextBalances[input.location] + newAmount);
  const locationAfter =
    existingMov.kind === 'ALLOCATE_TO_LOCATION'
      ? roundMoney(locationBefore + newAmount)
      : roundMoney(locationBefore - newAmount);

  const cleanNotes = input.notes?.trim() || undefined;
  const locLabel = MONEY_LOCATION_LABELS[input.location];

  const updatedMov: LoanMovement = {
    ...existingMov,
    location: input.location,
    amount: newAmount,
    date: cleanDate,
    ownCashPortion: nextOwnPortion,
    loanMoneyPortion: nextLoanPortion,
    locationBefore,
    locationAfter,
    notes: cleanNotes,
  };

  const updatedLoan: LoanRecord = {
    ...loan,
    unallocatedBalance: nextUnallocated,
    allocatedAmount: nextAllocated,
    repaidAmount: nextRepaid,
    remainingBalance: nextRemaining,
    status: nextRemaining <= 0.001 ? 'SETTLED' : 'ACTIVE',
    updatedAt: new Date().toISOString(),
  };

  const nextTxs = state.cashTransactions.map((tx) => {
    if (
      tx.id === txById?.id ||
      ((tx.type === 'LOAN_ALLOCATION' || tx.type === 'LOAN_REPAYMENT') &&
        tx.relatedEntityId === existingMov.id)
    ) {
      return {
        ...tx,
        date: cleanDate,
        amount: newAmount,
        paymentMode: locationToChannel(input.location),
        ownCashPortion: nextOwnPortion,
        loanMoneyPortion: nextLoanPortion,
        description:
          existingMov.kind === 'ALLOCATE_TO_LOCATION'
            ? cleanNotes
              ? `Loan from ${loan.lenderName} → ${locLabel}: ${cleanNotes}`
              : `Loan funds from ${loan.lenderName} added to ${locLabel}`
            : cleanNotes
            ? `Repaid loan to ${loan.lenderName} from ${locLabel}: ${cleanNotes}`
            : `Repaid ${formatRupees(newAmount)} on ${loan.lenderName} loan from ${locLabel}`,
        ...(existingMov.kind === 'ALLOCATE_TO_LOCATION'
          ? {
              toLocation: input.location,
              toBefore: locationBefore,
              toAfter: locationAfter,
              fromLocation: undefined,
              fromBefore: undefined,
              fromAfter: undefined,
            }
          : {
              fromLocation: input.location,
              fromBefore: locationBefore,
              fromAfter: locationAfter,
              toLocation: undefined,
              toBefore: undefined,
              toAfter: undefined,
            }),
      };
    }
    return tx;
  });

  return {
    success: true,
    message: `Updated loan ${existingMov.kind === 'ALLOCATE_TO_LOCATION' ? 'allocation' : 'repayment'} to ${formatRupees(newAmount)} (${locLabel}).`,
    loan: updatedLoan,
    movement: updatedMov,
    nextState: {
      balances: nextBalances,
      loanCashByLocation: nextLoanCash,
      loans: state.loans.map((l) => (l.id === loan.id ? updatedLoan : l)),
      loanMovements: state.loanMovements.map((m) =>
        m.id === existingMov.id ? updatedMov : m
      ),
      cashTransactions: nextTxs,
    },
  };
}

export function applyDeleteLoanMovement(
  state: LoanState,
  idOrTxId: string
): LoanMutationResult {
  const txById = state.cashTransactions.find(
    (t) =>
      t.id === idOrTxId &&
      (t.type === 'LOAN_ALLOCATION' || t.type === 'LOAN_REPAYMENT')
  );
  const resolvedMovId = txById?.relatedEntityId || idOrTxId;
  const existingMov = state.loanMovements.find((m) => m.id === resolvedMovId);

  if (!existingMov && !txById) {
    return { success: false, message: 'Loan movement record not found.' };
  }

  const nextBalances: MoneyBalances = { ...state.balances };
  const nextLoanCash: LoanCashByLocation = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation
  );
  let nextLoans = [...state.loans];

  if (existingMov) {
    const loan = nextLoans.find((l) => l.id === existingMov.loanId);
    if (existingMov.kind === 'ALLOCATE_TO_LOCATION') {
      nextBalances[existingMov.location] = roundMoney(
        (nextBalances[existingMov.location] ?? 0) - existingMov.amount
      );
      const loanPortion =
        typeof existingMov.loanMoneyPortion === 'number'
          ? existingMov.loanMoneyPortion
          : existingMov.amount;
      nextLoanCash[existingMov.location] = roundMoney(
        Math.max(0, nextLoanCash[existingMov.location] - loanPortion)
      );
      if (loan) {
        const nextAllocated = Math.max(0, roundMoney(loan.allocatedAmount - existingMov.amount));
        const nextUnallocated = Math.max(0, roundMoney(loan.totalAmount - nextAllocated));
        nextLoans = nextLoans.map((l) =>
          l.id === loan.id
            ? {
                ...l,
                allocatedAmount: nextAllocated,
                unallocatedBalance: nextUnallocated,
                updatedAt: new Date().toISOString(),
              }
            : l
        );
      }
    } else {
      nextBalances[existingMov.location] = roundMoney(
        (nextBalances[existingMov.location] ?? 0) + existingMov.amount
      );
      const loanPortion =
        typeof existingMov.loanMoneyPortion === 'number'
          ? existingMov.loanMoneyPortion
          : existingMov.loanRepaySource === 'LOAN_MONEY'
          ? existingMov.amount
          : 0;
      if (loanPortion > 0) {
        nextLoanCash[existingMov.location] = roundMoney(
          nextLoanCash[existingMov.location] + loanPortion
        );
      }
      if (loan) {
        const nextRepaid = Math.max(0, roundMoney(loan.repaidAmount - existingMov.amount));
        const nextRemaining = Math.max(0, roundMoney(loan.totalAmount - nextRepaid));
        nextLoans = nextLoans.map((l) =>
          l.id === loan.id
            ? {
                ...l,
                repaidAmount: nextRepaid,
                remainingBalance: nextRemaining,
                status: nextRemaining <= 0.001 ? 'SETTLED' : 'ACTIVE',
                updatedAt: new Date().toISOString(),
              }
            : l
        );
      }
    }
  } else if (txById) {
    const loc =
      txById.type === 'LOAN_ALLOCATION'
        ? txById.toLocation || (txById.paymentMode ? channelToLocation(txById.paymentMode) : undefined)
        : txById.fromLocation || (txById.paymentMode ? channelToLocation(txById.paymentMode) : undefined);
    if (!loc) {
      return {
        success: false,
        message: 'Cannot reverse loan movement because source/destination location was not recorded.',
      };
    }
    if (txById.type === 'LOAN_ALLOCATION') {
      nextBalances[loc] = roundMoney((nextBalances[loc] ?? 0) - txById.amount);
      const loanPortion =
        typeof txById.loanMoneyPortion === 'number' ? txById.loanMoneyPortion : txById.amount;
      nextLoanCash[loc] = roundMoney(Math.max(0, nextLoanCash[loc] - loanPortion));
    } else {
      nextBalances[loc] = roundMoney((nextBalances[loc] ?? 0) + txById.amount);
      const loanPortion =
        typeof txById.loanMoneyPortion === 'number'
          ? txById.loanMoneyPortion
          : txById.loanRepaySource === 'LOAN_MONEY'
          ? txById.amount
          : 0;
      if (loanPortion > 0) {
        nextLoanCash[loc] = roundMoney(nextLoanCash[loc] + loanPortion);
      }
    }
  }

  return {
    success: true,
    message: `Deleted loan movement and updated ${existingMov ? existingMov.lenderName : 'loan'} balance.`,
    movement: existingMov,
    nextState: {
      balances: nextBalances,
      loanCashByLocation: nextLoanCash,
      loans: nextLoans,
      loanMovements: state.loanMovements.filter((m) => m.id !== resolvedMovId),
      cashTransactions: state.cashTransactions.filter(
        (tx) =>
          !(
            (tx.type === 'LOAN_ALLOCATION' || tx.type === 'LOAN_REPAYMENT') &&
            (tx.id === idOrTxId || tx.relatedEntityId === resolvedMovId)
          )
      ),
    },
  };
}

// -----------------------------------------------------------------------------
// Money Lent Out ("Held Up" 4th Money Location) Pure Functions
// -----------------------------------------------------------------------------

export interface LentLoanState {
  balances: MoneyBalances;
  loanCashByLocation?: LoanCashByLocation;
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
  heldUpBalance: number;
  lentLoans: LentLoanRecord[];
  lentLoanMovements: LentLoanMovement[];
  cashTransactions: CashTransaction[];
}

export interface LentLoanMutationResult {
  success: boolean;
  message: string;
  lentLoan?: LentLoanRecord;
  movement?: LentLoanMovement;
  nextState?: LentLoanState;
}

export function applyGiveLoanOut(
  state: LentLoanState,
  input: {
    borrowerName: string;
    amount: number;
    location: MoneyLocation;
    date: string;
    time: string;
    coverShortfallFromLoan?: boolean;
    payFullyFromLoan?: boolean;
    notes?: string;
    idSeed?: number;
  }
): LentLoanMutationResult {
  const borrowerName = input.borrowerName.trim();
  if (!borrowerName) {
    return { success: false, message: 'Borrower name is required.' };
  }
  if (!isValidMoneyLocation(input.location)) {
    return { success: false, message: 'Please select a source location (Drawer, Bank Account, or Wallet).' };
  }
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: 'Loan amount must be greater than zero.' };
  }
  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Please select a valid date.' };
  }

  const locLabel = MONEY_LOCATION_LABELS[input.location];
  const baseLoanCash = clampLoanCashByLocation(state.balances, state.loanCashByLocation);
  const locTotal = roundMoney(state.balances[input.location] ?? 0);
  const locLoan = baseLoanCash[input.location];
  const locAdv = state.buyerAdvanceCashByLocation?.[input.location] || 0;
  const locOwn = getOwnCashAtLocation(locTotal, locLoan, locAdv);

  const split = computeLoanCoveredPaymentSplit({
    locationLabel: locLabel,
    ownCash: locOwn,
    loanCash: locLoan,
    amount,
    coverShortfallFromLoan: Boolean(input.coverShortfallFromLoan),
    payFullyFromLoan: Boolean(input.payFullyFromLoan),
  });

  if (!split.ok) {
    return {
      success: false,
      message: split.message || `Insufficient funds in ${locLabel}.`,
    };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanNotes = input.notes?.trim() || undefined;

  const locationBefore = locTotal;
  const locationAfter = roundMoney(locationBefore - amount);
  const heldUpBefore = roundMoney(Math.max(0, state.heldUpBalance || 0));
  const heldUpAfter = roundMoney(heldUpBefore + amount);

  const nextLoanCash: LoanCashByLocation = {
    ...baseLoanCash,
    [input.location]: roundMoney(Math.max(0, locLoan - split.loanMoneyPaid)),
  };

  const lentLoan: LentLoanRecord = {
    id: `lent-${seed}`,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    borrowerName,
    totalAmount: amount,
    repaidAmount: 0,
    remainingBalance: amount,
    sourceLocation: input.location,
    sourceOwnCash: split.ownCashPaid,
    sourceLoanMoney: split.loanMoneyPaid,
    status: 'ACTIVE',
    notes: cleanNotes,
  };

  const movement: LentLoanMovement = {
    id: `lmov-out-${seed}`,
    lentLoanId: lentLoan.id,
    borrowerName,
    kind: 'GIVE_LOAN',
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    location: input.location,
    amount,
    ownCashPortion: split.ownCashPaid,
    loanMoneyPortion: split.loanMoneyPaid,
    locationBefore,
    locationAfter,
    heldUpBefore,
    heldUpAfter,
    notes: cleanNotes,
  };

  const tx: CashTransaction = {
    id: `tx-lent-${seed}`,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    type: 'LENT_OUT',
    category: 'Money Lent Out',
    amount,
    description: cleanNotes
      ? `Lent ${formatRupees(amount)} to ${borrowerName} from ${locLabel} (Held Up): ${cleanNotes}`
      : `Lent ${formatRupees(amount)} to ${borrowerName} from ${locLabel} (Held Up)`,
    paymentMode: locationToChannel(input.location),
    relatedEntityId: movement.id,
    fromLocation: input.location,
    fromBefore: locationBefore,
    fromAfter: locationAfter,
    ownCashPortion: split.ownCashPaid,
    loanMoneyPortion: split.loanMoneyPaid,
  };

  return {
    success: true,
    message: `Lent ${formatRupees(amount)} to ${borrowerName} from ${locLabel}. Moved to Held Up.`,
    lentLoan,
    movement,
    nextState: {
      balances: {
        ...state.balances,
        [input.location]: locationAfter,
      },
      loanCashByLocation: nextLoanCash,
      heldUpBalance: heldUpAfter,
      lentLoans: [lentLoan, ...state.lentLoans],
      lentLoanMovements: [movement, ...state.lentLoanMovements],
      cashTransactions: [tx, ...state.cashTransactions],
    },
  };
}

export function applySettleLentLoan(
  state: LentLoanState,
  input: {
    lentLoanId: string;
    location: MoneyLocation;
    amount: number;
    date: string;
    time: string;
    notes?: string;
    idSeed?: number;
  }
): LentLoanMutationResult {
  if (!isValidMoneyLocation(input.location)) {
    return { success: false, message: 'Please select a receiving location (Drawer, Bank Account, or Wallet).' };
  }
  const lentLoan = state.lentLoans.find((l) => l.id === input.lentLoanId);
  if (!lentLoan) {
    return { success: false, message: 'Lent loan record not found.' };
  }

  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: 'Recovery amount must be greater than zero.' };
  }
  const remaining = roundMoney(lentLoan.remainingBalance);
  if (amount > remaining + 0.0001) {
    return {
      success: false,
      message: `Amount exceeds remaining lent balance (${formatRupees(remaining)} outstanding).`,
    };
  }
  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Please select a valid date.' };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanNotes = input.notes?.trim() || undefined;
  const locLabel = MONEY_LOCATION_LABELS[input.location];

  const locationBefore = roundMoney(state.balances[input.location] ?? 0);
  const locationAfter = roundMoney(locationBefore + amount);
  const heldUpBefore = roundMoney(Math.max(0, state.heldUpBalance || 0));
  const heldUpAfter = roundMoney(Math.max(0, heldUpBefore - amount));

  const nextRepaid = roundMoney((lentLoan.repaidAmount || 0) + amount);
  const nextRemaining = Math.max(0, roundMoney(remaining - amount));
  const nextStatus = nextRemaining <= 0.001 ? 'SETTLED' : 'ACTIVE';

  const updatedLentLoan: LentLoanRecord = {
    ...lentLoan,
    repaidAmount: nextRepaid,
    remainingBalance: nextRemaining,
    status: nextStatus,
    updatedAt: createdAt,
  };

  const movement: LentLoanMovement = {
    id: `lmov-rec-${seed}`,
    lentLoanId: lentLoan.id,
    borrowerName: lentLoan.borrowerName,
    kind: 'RECOVER_LOAN',
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    location: input.location,
    amount,
    ownCashPortion: amount,
    loanMoneyPortion: 0,
    locationBefore,
    locationAfter,
    heldUpBefore,
    heldUpAfter,
    notes: cleanNotes,
  };

  const tx: CashTransaction = {
    id: `tx-lent-${seed}`,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    type: 'LENT_REPAYMENT',
    category: 'Lent Loan Recovered',
    amount,
    description: cleanNotes
      ? `Recovered ${formatRupees(amount)} from ${lentLoan.borrowerName} → ${locLabel}: ${cleanNotes}`
      : `Recovered ${formatRupees(amount)} lent to ${lentLoan.borrowerName} into ${locLabel}`,
    paymentMode: locationToChannel(input.location),
    relatedEntityId: movement.id,
    toLocation: input.location,
    toBefore: locationBefore,
    toAfter: locationAfter,
    ownCashPortion: amount,
    loanMoneyPortion: 0,
  };

  return {
    success: true,
    message:
      nextStatus === 'SETTLED'
        ? `${lentLoan.borrowerName} repaid in full (${formatRupees(amount)}) into ${locLabel}.`
        : `Recovered ${formatRupees(amount)} from ${lentLoan.borrowerName} into ${locLabel}.`,
    lentLoan: updatedLentLoan,
    movement,
    nextState: {
      balances: {
        ...state.balances,
        [input.location]: locationAfter,
      },
      loanCashByLocation: clampLoanCashByLocation(
        {
          ...state.balances,
          [input.location]: locationAfter,
        },
        state.loanCashByLocation
      ),
      heldUpBalance: heldUpAfter,
      lentLoans: state.lentLoans.map((l) => (l.id === lentLoan.id ? updatedLentLoan : l)),
      lentLoanMovements: [movement, ...state.lentLoanMovements],
      cashTransactions: [tx, ...state.cashTransactions],
    },
  };
}

export function applyWriteOffLentLoan(
  state: LentLoanState,
  input: {
    lentLoanId: string;
    amount?: number;
    date: string;
    time: string;
    reason?: string;
    idSeed?: number;
  }
): LentLoanMutationResult {
  const lentLoan = state.lentLoans.find((l) => l.id === input.lentLoanId);
  if (!lentLoan) {
    return { success: false, message: 'Lent loan record not found.' };
  }

  const remaining = roundMoney(Math.max(0, lentLoan.remainingBalance || 0));
  if (remaining <= 0.001) {
    return { success: false, message: 'This Held Up entry already has zero remaining balance.' };
  }

  const requestedAmount =
    input.amount !== undefined && input.amount !== null ? roundMoney(input.amount) : remaining;
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    return { success: false, message: 'Write-off amount must be greater than zero.' };
  }
  if (requestedAmount > remaining + 0.0001) {
    return {
      success: false,
      message: `Write-off amount exceeds remaining Held Up balance (${formatRupees(remaining)}).`,
    };
  }

  const amount = Math.min(remaining, requestedAmount);
  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Please select a valid date.' };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanReason = input.reason?.trim() || undefined;

  const heldUpBefore = roundMoney(Math.max(0, state.heldUpBalance || 0));
  const heldUpAfter = roundMoney(Math.max(0, heldUpBefore - amount));

  const nextWrittenOff = roundMoney((lentLoan.writtenOffAmount || 0) + amount);
  const nextRemaining = Math.max(0, roundMoney(remaining - amount));
  const nextStatus = nextRemaining <= 0.001 ? 'SETTLED' : 'ACTIVE';

  const combinedReason = cleanReason
    ? lentLoan.writeOffReason && lentLoan.writeOffReason !== cleanReason
      ? `${lentLoan.writeOffReason}; ${cleanReason}`
      : cleanReason
    : lentLoan.writeOffReason;

  const updatedLentLoan: LentLoanRecord = {
    ...lentLoan,
    writtenOffAmount: nextWrittenOff,
    writeOffDate: cleanDate,
    ...(combinedReason ? { writeOffReason: combinedReason } : {}),
    remainingBalance: nextRemaining,
    status: nextStatus,
    updatedAt: createdAt,
  };

  const movement: LentLoanMovement = {
    id: `lmov-wo-${seed}`,
    lentLoanId: lentLoan.id,
    borrowerName: lentLoan.borrowerName,
    kind: 'WRITE_OFF_LOAN',
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    location: lentLoan.sourceLocation,
    amount,
    ownCashPortion: 0,
    loanMoneyPortion: 0,
    heldUpBefore,
    heldUpAfter,
    notes: cleanReason,
  };

  return {
    success: true,
    message:
      nextStatus === 'SETTLED'
        ? `Marked ${lentLoan.borrowerName} (${formatRupees(amount)}) as Never Received. Held Up reduced with zero cash added.`
        : `Wrote off ${formatRupees(amount)} from ${lentLoan.borrowerName} as Never Received (${formatRupees(nextRemaining)} still Held Up).`,
    lentLoan: updatedLentLoan,
    movement,
    nextState: {
      balances: { ...state.balances },
      loanCashByLocation: clampLoanCashByLocation(state.balances, state.loanCashByLocation),
      heldUpBalance: heldUpAfter,
      lentLoans: state.lentLoans.map((l) => (l.id === lentLoan.id ? updatedLentLoan : l)),
      lentLoanMovements: [movement, ...state.lentLoanMovements],
      cashTransactions: state.cashTransactions,
    },
  };
}

export function applyDeleteLentLoan(
  state: LentLoanState,
  lentLoanId: string
): LentLoanMutationResult {
  const existing = state.lentLoans.find((l) => l.id === lentLoanId);
  if (!existing) {
    return { success: false, message: 'Lent loan record not found.' };
  }

  const relatedMovements = state.lentLoanMovements.filter((m) => m.lentLoanId === lentLoanId);
  const relatedMovementIds = new Set(relatedMovements.map((m) => m.id));

  const nextBalances: MoneyBalances = { ...state.balances };
  const nextLoanCash: LoanCashByLocation = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation
  );
  let nextHeldUp = roundMoney(state.heldUpBalance || 0);

  for (const mov of relatedMovements) {
    if (mov.kind === 'GIVE_LOAN') {
      nextBalances[mov.location] = roundMoney((nextBalances[mov.location] ?? 0) + mov.amount);
      if (mov.loanMoneyPortion && mov.loanMoneyPortion > 0) {
        nextLoanCash[mov.location] = roundMoney(nextLoanCash[mov.location] + mov.loanMoneyPortion);
      }
      nextHeldUp = roundMoney(Math.max(0, nextHeldUp - mov.amount));
    } else if (mov.kind === 'WRITE_OFF_LOAN') {
      nextHeldUp = roundMoney(nextHeldUp + mov.amount);
    } else {
      nextBalances[mov.location] = roundMoney((nextBalances[mov.location] ?? 0) - mov.amount);
      nextHeldUp = roundMoney(nextHeldUp + mov.amount);
    }
  }

  return {
    success: true,
    message: `Deleted lent loan (${existing.borrowerName}) and reversed all linked cash & Held Up movements.`,
    lentLoan: existing,
    nextState: {
      balances: nextBalances,
      loanCashByLocation: nextLoanCash,
      heldUpBalance: nextHeldUp,
      lentLoans: state.lentLoans.filter((l) => l.id !== lentLoanId),
      lentLoanMovements: state.lentLoanMovements.filter((m) => m.lentLoanId !== lentLoanId),
      cashTransactions: state.cashTransactions.filter(
        (tx) => !(tx.relatedEntityId && relatedMovementIds.has(tx.relatedEntityId))
      ),
    },
  };
}

// -----------------------------------------------------------------------------
// Per-Loan & Per-Location Usage Derivation (Where Sent, Used/Spent, Unused/Remaining)
// -----------------------------------------------------------------------------

export type LocationAmountMap = Record<MoneyLocation, number>;

export interface LoanUsageBreakdown {
  loanId: string;
  lenderName: string;
  totalAmount: number;
  unallocatedBalance: number;
  remainingOwed: number;
  sentByLocation: LocationAmountMap;
  totalSent: number;
  usedByLocation: LocationAmountMap;
  totalUsed: number;
  returnedFromLoanByLocation: LocationAmountMap;
  totalReturnedFromLoan: number;
  unusedByLocation: LocationAmountMap;
  totalUnused: number;
  transferredInByLocation: LocationAmountMap;
  transferredOutByLocation: LocationAmountMap;
}

export interface LoansPortfolioUsageSummary {
  byLoanId: Record<string, LoanUsageBreakdown>;
  portfolio: {
    totalLoanAmount: number;
    totalUnallocated: number;
    totalRemainingOwed: number;
    sentByLocation: LocationAmountMap;
    totalSent: number;
    usedByLocation: LocationAmountMap;
    totalUsed: number;
    returnedFromLoanByLocation: LocationAmountMap;
    totalReturnedFromLoan: number;
    unusedByLocation: LocationAmountMap;
    totalUnused: number;
  };
}

function createEmptyLocationMap(): LocationAmountMap {
  return { DRAWER: 0, WALLET: 0, BANK: 0 };
}

function getChronoTimestamp(record: {
  timestamp?: number;
  createdAt?: string;
  date?: string;
  time?: string;
}): number {
  if (typeof record.timestamp === 'number' && Number.isFinite(record.timestamp)) {
    return record.timestamp;
  }
  if (record.createdAt) {
    const parsed = Date.parse(record.createdAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (record.date) {
    const timePart = record.time && /^\d{2}:\d{2}/.test(record.time) ? record.time.slice(0, 5) : '00:00';
    const parsed = Date.parse(`${record.date}T${timePart}:00`);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function computeLoanLocationUsage(input: {
  loans: LoanRecord[];
  loanMovements: LoanMovement[];
  cashTransactions: CashTransaction[];
  moneyTransfers?: MoneyTransfer[];
  loanCashByLocation?: LoanCashByLocation;
  balances?: MoneyBalances;
}): LoansPortfolioUsageSummary {
  const safeLoans = Array.isArray(input.loans) ? input.loans : [];
  const safeMovements = Array.isArray(input.loanMovements) ? input.loanMovements : [];
  const safeTxs = Array.isArray(input.cashTransactions) ? input.cashTransactions : [];
  const safeTransfers = Array.isArray(input.moneyTransfers) ? input.moneyTransfers : [];

  const sortedLoansAsc = [...safeLoans].sort((a, b) => {
    const ta = getChronoTimestamp(a);
    const tb = getChronoTimestamp(b);
    if (ta !== tb) return ta - tb;
    return a.id.localeCompare(b.id);
  });

  const byLoanId: Record<string, LoanUsageBreakdown> = {};
  for (const loan of sortedLoansAsc) {
    byLoanId[loan.id] = {
      loanId: loan.id,
      lenderName: loan.lenderName,
      totalAmount: roundMoney(loan.totalAmount || 0),
      unallocatedBalance: roundMoney(loan.unallocatedBalance || 0),
      remainingOwed: roundMoney(loan.remainingBalance || 0),
      sentByLocation: createEmptyLocationMap(),
      totalSent: 0,
      usedByLocation: createEmptyLocationMap(),
      totalUsed: 0,
      returnedFromLoanByLocation: createEmptyLocationMap(),
      totalReturnedFromLoan: 0,
      unusedByLocation: createEmptyLocationMap(),
      totalUnused: 0,
      transferredInByLocation: createEmptyLocationMap(),
      transferredOutByLocation: createEmptyLocationMap(),
    };
  }

  type ChronoEvent =
    | {
        kind: 'ALLOCATE';
        ts: number;
        priority: 0;
        seq: number;
        loanId: string;
        loc: MoneyLocation;
        amount: number;
      }
    | {
        kind: 'TRANSFER';
        ts: number;
        priority: 1;
        seq: number;
        fromLoc: MoneyLocation;
        toLoc: MoneyLocation;
        amount: number;
      }
    | {
        kind: 'SPEND';
        ts: number;
        priority: 2;
        seq: number;
        loc: MoneyLocation;
        amount: number;
      }
    | {
        kind: 'RETURN_LOAN';
        ts: number;
        priority: 3;
        seq: number;
        loanId: string;
        loc: MoneyLocation;
        amount: number;
      };

  const events: ChronoEvent[] = [];
  let seq = 0;

  for (const mov of safeMovements) {
    if (!isValidMoneyLocation(mov.location)) continue;
    if (mov.kind === 'ALLOCATE_TO_LOCATION') {
      const amt = roundMoney(
        typeof mov.loanMoneyPortion === 'number' ? mov.loanMoneyPortion : mov.amount
      );
      if (amt > 0 && byLoanId[mov.loanId]) {
        events.push({
          kind: 'ALLOCATE',
          ts: getChronoTimestamp(mov),
          priority: 0,
          seq: seq++,
          loanId: mov.loanId,
          loc: mov.location,
          amount: amt,
        });
      }
    } else if (mov.kind === 'REPAY_FROM_LOCATION') {
      const loanPortion = roundMoney(
        typeof mov.loanMoneyPortion === 'number'
          ? mov.loanMoneyPortion
          : mov.loanRepaySource === 'LOAN_MONEY'
          ? mov.amount
          : 0
      );
      if (loanPortion > 0) {
        events.push({
          kind: 'RETURN_LOAN',
          ts: getChronoTimestamp(mov),
          priority: 3,
          seq: seq++,
          loanId: mov.loanId,
          loc: mov.location,
          amount: loanPortion,
        });
      }
    }
  }

  const seenTransferIds = new Set<string>();

  for (const tx of safeTxs) {
    if (tx.type === 'TRANSFER') {
      if (tx.relatedEntityId) seenTransferIds.add(tx.relatedEntityId);
      const movedLoan = roundMoney(tx.loanMoneyPortion || 0);
      if (
        movedLoan > 0 &&
        tx.fromLocation &&
        tx.toLocation &&
        isValidMoneyLocation(tx.fromLocation) &&
        isValidMoneyLocation(tx.toLocation)
      ) {
        events.push({
          kind: 'TRANSFER',
          ts: getChronoTimestamp(tx),
          priority: 1,
          seq: seq++,
          fromLoc: tx.fromLocation,
          toLoc: tx.toLocation,
          amount: movedLoan,
        });
      }
      continue;
    }

    if (
      tx.type === 'FARMER_PAYOUT' ||
      tx.type === 'OPERATING_EXPENSE' ||
      tx.type === 'LENT_OUT'
    ) {
      const loanPortion = roundMoney(tx.loanMoneyPortion || 0);
      if (loanPortion > 0) {
        const loc =
          tx.fromLocation && isValidMoneyLocation(tx.fromLocation)
            ? tx.fromLocation
            : channelToLocation(tx.paymentMode);
        events.push({
          kind: 'SPEND',
          ts: getChronoTimestamp(tx),
          priority: 2,
          seq: seq++,
          loc,
          amount: loanPortion,
        });
      }
    }
  }

  for (const trf of safeTransfers) {
    if (seenTransferIds.has(trf.id)) continue;
    const movedLoan = roundMoney(trf.loanMoneyMoved || 0);
    if (
      movedLoan > 0 &&
      isValidMoneyLocation(trf.fromLocation) &&
      isValidMoneyLocation(trf.toLocation)
    ) {
      events.push({
        kind: 'TRANSFER',
        ts: getChronoTimestamp(trf),
        priority: 1,
        seq: seq++,
        fromLoc: trf.fromLocation,
        toLoc: trf.toLocation,
        amount: movedLoan,
      });
    }
  }

  events.sort((a, b) => {
    if (a.ts !== b.ts) return a.ts - b.ts;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.seq - b.seq;
  });

  // FIFO queues per location tracking remaining unspent loan cash belonging to each loan
  const bucketQueues: Record<MoneyLocation, Array<{ loanId: string; remaining: number }>> = {
    DRAWER: [],
    WALLET: [],
    BANK: [],
  };

  const addToBucketQueue = (loc: MoneyLocation, loanId: string, amount: number) => {
    if (amount <= 0) return;
    bucketQueues[loc].push({ loanId, remaining: roundMoney(amount) });
  };

  const consumeFromBucketQueue = (
    loc: MoneyLocation,
    amountNeeded: number,
    preferredLoanId?: string
  ): Array<{ loanId: string; amount: number }> => {
    let remainingToTake = roundMoney(amountNeeded);
    const takes: Array<{ loanId: string; amount: number }> = [];
    if (remainingToTake <= 0) return takes;

    if (preferredLoanId) {
      for (const entry of bucketQueues[loc]) {
        if (remainingToTake <= 0) break;
        if (entry.loanId !== preferredLoanId || entry.remaining <= 0) continue;
        const take = roundMoney(Math.min(entry.remaining, remainingToTake));
        if (take > 0) {
          entry.remaining = roundMoney(entry.remaining - take);
          remainingToTake = roundMoney(remainingToTake - take);
          takes.push({ loanId: entry.loanId, amount: take });
        }
      }
    }

    for (const entry of bucketQueues[loc]) {
      if (remainingToTake <= 0) break;
      if (entry.remaining <= 0) continue;
      const take = roundMoney(Math.min(entry.remaining, remainingToTake));
      if (take > 0) {
        entry.remaining = roundMoney(entry.remaining - take);
        remainingToTake = roundMoney(remainingToTake - take);
        takes.push({ loanId: entry.loanId, amount: take });
      }
    }

    return takes;
  };

  for (const ev of events) {
    if (ev.kind === 'ALLOCATE') {
      const target = byLoanId[ev.loanId];
      if (!target) continue;
      target.sentByLocation[ev.loc] = roundMoney(target.sentByLocation[ev.loc] + ev.amount);
      target.unusedByLocation[ev.loc] = roundMoney(target.unusedByLocation[ev.loc] + ev.amount);
      addToBucketQueue(ev.loc, ev.loanId, ev.amount);
    } else if (ev.kind === 'TRANSFER') {
      const takes = consumeFromBucketQueue(ev.fromLoc, ev.amount);
      for (const t of takes) {
        const target = byLoanId[t.loanId];
        if (!target) continue;
        target.unusedByLocation[ev.fromLoc] = roundMoney(
          Math.max(0, target.unusedByLocation[ev.fromLoc] - t.amount)
        );
        target.transferredOutByLocation[ev.fromLoc] = roundMoney(
          target.transferredOutByLocation[ev.fromLoc] + t.amount
        );
        target.transferredInByLocation[ev.toLoc] = roundMoney(
          target.transferredInByLocation[ev.toLoc] + t.amount
        );
        target.unusedByLocation[ev.toLoc] = roundMoney(
          target.unusedByLocation[ev.toLoc] + t.amount
        );
        addToBucketQueue(ev.toLoc, t.loanId, t.amount);
      }
    } else if (ev.kind === 'SPEND') {
      const takes = consumeFromBucketQueue(ev.loc, ev.amount);
      for (const t of takes) {
        const target = byLoanId[t.loanId];
        if (!target) continue;
        target.unusedByLocation[ev.loc] = roundMoney(
          Math.max(0, target.unusedByLocation[ev.loc] - t.amount)
        );
        target.usedByLocation[ev.loc] = roundMoney(
          target.usedByLocation[ev.loc] + t.amount
        );
      }
    } else if (ev.kind === 'RETURN_LOAN') {
      const takes = consumeFromBucketQueue(ev.loc, ev.amount, ev.loanId);
      for (const t of takes) {
        const sourceLoan = byLoanId[t.loanId];
        if (sourceLoan) {
          sourceLoan.unusedByLocation[ev.loc] = roundMoney(
            Math.max(0, sourceLoan.unusedByLocation[ev.loc] - t.amount)
          );
        }
        const repaidLoan = byLoanId[ev.loanId] || sourceLoan;
        if (repaidLoan) {
          repaidLoan.returnedFromLoanByLocation[ev.loc] = roundMoney(
            repaidLoan.returnedFromLoanByLocation[ev.loc] + t.amount
          );
        }
      }
    }
  }

  // Reconcile unused balances against live loanCashByLocation if provided (e.g. payout clamp or manual developer override)
  const liveLoanCash = input.loanCashByLocation
    ? input.balances
      ? clampLoanCashByLocation(input.balances, input.loanCashByLocation)
      : {
          DRAWER: roundMoney(Math.max(0, input.loanCashByLocation.DRAWER || 0)),
          WALLET: roundMoney(Math.max(0, input.loanCashByLocation.WALLET || 0)),
          BANK: roundMoney(Math.max(0, input.loanCashByLocation.BANK || 0)),
        }
    : null;

  if (liveLoanCash) {
    for (const loc of ALL_MONEY_LOCATIONS) {
      const derivedTotalInLoc = roundMoney(
        Object.values(byLoanId).reduce((sum, b) => sum + b.unusedByLocation[loc], 0)
      );
      const liveInLoc = liveLoanCash[loc];
      if (derivedTotalInLoc > liveInLoc + 0.01 && derivedTotalInLoc > 0) {
        // Reduce oldest loans FIFO to match clamped live balance (records difference in usedByLocation if reduced externally)
        let excess = roundMoney(derivedTotalInLoc - liveInLoc);
        for (const loan of sortedLoansAsc) {
          if (excess <= 0) break;
          const b = byLoanId[loan.id];
          const take = roundMoney(Math.min(b.unusedByLocation[loc], excess));
          if (take > 0) {
            b.unusedByLocation[loc] = roundMoney(b.unusedByLocation[loc] - take);
            b.usedByLocation[loc] = roundMoney(b.usedByLocation[loc] + take);
            excess = roundMoney(excess - take);
          }
        }
      }
    }
  }

  const portfolioSent = createEmptyLocationMap();
  const portfolioUsed = createEmptyLocationMap();
  const portfolioReturned = createEmptyLocationMap();
  const portfolioUnused = createEmptyLocationMap();

  let totalLoanAmount = 0;
  let totalUnallocated = 0;
  let totalRemainingOwed = 0;

  for (const loan of sortedLoansAsc) {
    const b = byLoanId[loan.id];
    b.totalSent = roundMoney(
      b.sentByLocation.DRAWER + b.sentByLocation.WALLET + b.sentByLocation.BANK
    );
    b.totalUsed = roundMoney(
      b.usedByLocation.DRAWER + b.usedByLocation.WALLET + b.usedByLocation.BANK
    );
    b.totalReturnedFromLoan = roundMoney(
      b.returnedFromLoanByLocation.DRAWER +
        b.returnedFromLoanByLocation.WALLET +
        b.returnedFromLoanByLocation.BANK
    );
    b.totalUnused = roundMoney(
      b.unusedByLocation.DRAWER + b.unusedByLocation.WALLET + b.unusedByLocation.BANK
    );

    totalLoanAmount = roundMoney(totalLoanAmount + b.totalAmount);
    totalUnallocated = roundMoney(totalUnallocated + b.unallocatedBalance);
    totalRemainingOwed = roundMoney(totalRemainingOwed + b.remainingOwed);

    for (const loc of ALL_MONEY_LOCATIONS) {
      portfolioSent[loc] = roundMoney(portfolioSent[loc] + b.sentByLocation[loc]);
      portfolioUsed[loc] = roundMoney(portfolioUsed[loc] + b.usedByLocation[loc]);
      portfolioReturned[loc] = roundMoney(
        portfolioReturned[loc] + b.returnedFromLoanByLocation[loc]
      );
      portfolioUnused[loc] = roundMoney(portfolioUnused[loc] + b.unusedByLocation[loc]);
    }
  }

  // If liveLoanCash has extra unlinked loan cash (e.g., manual Developer Mode entry), reflect it in portfolio unused total
  if (liveLoanCash) {
    for (const loc of ALL_MONEY_LOCATIONS) {
      if (liveLoanCash[loc] > portfolioUnused[loc] + 0.01) {
        portfolioUnused[loc] = liveLoanCash[loc];
      }
    }
  }

  return {
    byLoanId,
    portfolio: {
      totalLoanAmount,
      totalUnallocated,
      totalRemainingOwed,
      sentByLocation: portfolioSent,
      totalSent: roundMoney(portfolioSent.DRAWER + portfolioSent.WALLET + portfolioSent.BANK),
      usedByLocation: portfolioUsed,
      totalUsed: roundMoney(portfolioUsed.DRAWER + portfolioUsed.WALLET + portfolioUsed.BANK),
      returnedFromLoanByLocation: portfolioReturned,
      totalReturnedFromLoan: roundMoney(
        portfolioReturned.DRAWER + portfolioReturned.WALLET + portfolioReturned.BANK
      ),
      unusedByLocation: portfolioUnused,
      totalUnused: roundMoney(
        portfolioUnused.DRAWER + portfolioUnused.WALLET + portfolioUnused.BANK
      ),
    },
  };
}


