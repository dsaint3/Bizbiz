import {
  CashTransaction,
  LoanMovement,
  LoanRecord,
  MoneyLocation,
} from '../types';
import {
  MONEY_LOCATION_LABELS,
  MoneyBalances,
  formatRupees,
  locationToChannel,
  roundMoney,
} from './treasuryMath';

export interface LoanState {
  balances: MoneyBalances;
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

export function applyCreateLoan(
  state: LoanState,
  input: {
    lenderName: string;
    totalAmount: number;
    date: string;
    time: string;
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

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanNotes = input.notes?.trim() || undefined;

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
  };

  return {
    success: true,
    message: `Sent ${formatRupees(amount)} from ${loan.lenderName} loan to ${locLabel}.`,
    loan: updatedLoan,
    movement,
    nextState: {
      balances: {
        ...state.balances,
        [input.location]: locationAfter,
      },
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
    notes?: string;
    idSeed?: number;
  }
): LoanMutationResult {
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

  const availableInLoc = roundMoney(state.balances[input.location] ?? 0);
  if (amount > availableInLoc + 0.0001) {
    return {
      success: false,
      message: `Insufficient balance in ${MONEY_LOCATION_LABELS[input.location]} (${formatRupees(availableInLoc)} available).`,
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

  const locationBefore = availableInLoc;
  const locationAfter = roundMoney(locationBefore - amount);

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
    type: 'LOAN_REPAYMENT',
    category: 'Loan Repayment',
    amount,
    description: cleanNotes
      ? `Repaid loan to ${loan.lenderName} from ${locLabel}: ${cleanNotes}`
      : `Repaid ${formatRupees(amount)} on ${loan.lenderName} loan from ${locLabel}`,
    paymentMode: locationToChannel(input.location),
    relatedEntityId: movement.id,
    fromLocation: input.location,
    fromBefore: locationBefore,
    fromAfter: locationAfter,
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
  for (const mov of relatedMovements) {
    if (mov.kind === 'ALLOCATE_TO_LOCATION') {
      nextBalances[mov.location] = roundMoney((nextBalances[mov.location] ?? 0) - mov.amount);
    } else {
      nextBalances[mov.location] = roundMoney((nextBalances[mov.location] ?? 0) + mov.amount);
    }
  }

  return {
    success: true,
    message: `Deleted ${existing.lenderName} loan and reversed all linked cash movements.`,
    loan: existing,
    nextState: {
      balances: nextBalances,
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
  let nextUnallocated = loan.unallocatedBalance;
  let nextAllocated = loan.allocatedAmount;
  let nextRepaid = loan.repaidAmount;
  let nextRemaining = loan.remainingBalance;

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
    nextBalances[input.location] = roundMoney(
      (nextBalances[input.location] ?? 0) + newAmount
    );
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
    nextBalances[input.location] = roundMoney(
      (nextBalances[input.location] ?? 0) - newAmount
    );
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
  let nextLoans = [...state.loans];

  if (existingMov) {
    const loan = nextLoans.find((l) => l.id === existingMov.loanId);
    if (existingMov.kind === 'ALLOCATE_TO_LOCATION') {
      nextBalances[existingMov.location] = roundMoney(
        (nextBalances[existingMov.location] ?? 0) - existingMov.amount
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
        ? txById.toLocation || 'DRAWER'
        : txById.fromLocation || 'DRAWER';
    if (txById.type === 'LOAN_ALLOCATION') {
      nextBalances[loc] = roundMoney((nextBalances[loc] ?? 0) - txById.amount);
    } else {
      nextBalances[loc] = roundMoney((nextBalances[loc] ?? 0) + txById.amount);
    }
  }

  return {
    success: true,
    message: `Deleted loan movement and updated ${existingMov ? existingMov.lenderName : 'loan'} balance.`,
    movement: existingMov,
    nextState: {
      balances: nextBalances,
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
