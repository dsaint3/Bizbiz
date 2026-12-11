import {
  BuyerAdvanceCashByLocation,
  BuyerAdvanceMovement,
  BuyerAdvanceRecord,
  CashTransaction,
  LoanCashByLocation,
  MoneyLocation,
} from '../types';
import {
  ALL_MONEY_LOCATIONS,
  EMPTY_LOAN_CASH_BY_LOCATION,
  MONEY_LOCATION_LABELS,
  MoneyBalances,
  clampLoanCashByLocation,
  formatRupees,
  locationToChannel,
  roundMoney,
} from './treasuryMath';

export const EMPTY_BUYER_ADVANCE_CASH_BY_LOCATION: BuyerAdvanceCashByLocation = {
  DRAWER: 0,
  BANK: 0,
  WALLET: 0,
};

function isValidMoneyLocation(loc: unknown): loc is MoneyLocation {
  return typeof loc === 'string' && ALL_MONEY_LOCATIONS.includes(loc as MoneyLocation);
}

export function clampBuyerAdvanceCashByLocation(
  balances: MoneyBalances,
  loanCashByLocation?: Partial<LoanCashByLocation>,
  advanceCash?: Partial<BuyerAdvanceCashByLocation>
): BuyerAdvanceCashByLocation {
  const clampedLoan = clampLoanCashByLocation(balances, loanCashByLocation);
  const src = advanceCash || {};
  const clamp = (val: unknown, loc: MoneyLocation) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const maxAvail = Math.max(0, roundMoney((balances[loc] ?? 0) - (clampedLoan[loc] ?? 0)));
    return roundMoney(Math.min(maxAvail, n));
  };
  return {
    DRAWER: clamp(src.DRAWER, 'DRAWER'),
    BANK: clamp(src.BANK, 'BANK'),
    WALLET: clamp(src.WALLET, 'WALLET'),
  };
}

export function getThreeWaySplitAtLocation(
  totalBalance: number,
  loanMoneyBalance: number,
  buyerAdvanceBalance: number
): {
  total: number;
  ownCash: number;
  loanCash: number;
  advanceCash: number;
} {
  const total = Math.max(0, roundMoney(totalBalance));
  const loanCash = Math.max(0, Math.min(total, roundMoney(loanMoneyBalance)));
  const maxAdv = Math.max(0, roundMoney(total - loanCash));
  const advanceCash = Math.max(0, Math.min(maxAdv, roundMoney(buyerAdvanceBalance)));
  const ownCash = roundMoney(Math.max(0, total - loanCash - advanceCash));
  return { total, ownCash, loanCash, advanceCash };
}

export function recomputeBuyerAdvanceBalances(
  adv: Pick<
    BuyerAdvanceRecord,
    'originalAmount' | 'cashSpentOnPurchases' | 'deliveredBilledAmount' | 'refundedAmount'
  >
): {
  remainingPurchaseCash: number;
  remainingDeliveryBalance: number;
  status: 'ACTIVE' | 'SETTLED';
} {
  const original = Math.max(0, roundMoney(adv.originalAmount));
  const spent = Math.max(0, roundMoney(adv.cashSpentOnPurchases));
  const delivered = Math.max(0, roundMoney(adv.deliveredBilledAmount));
  const refunded = Math.max(0, roundMoney(adv.refundedAmount));
  const remainingPurchaseCash = roundMoney(Math.max(0, original - spent - refunded));
  const remainingDeliveryBalance = roundMoney(Math.max(0, original - delivered - refunded));
  const status: 'ACTIVE' | 'SETTLED' =
    remainingDeliveryBalance <= 0.01 && remainingPurchaseCash <= 0.01 ? 'SETTLED' : 'ACTIVE';
  return { remainingPurchaseCash, remainingDeliveryBalance, status };
}

export function getTotalUnspentBuyerAdvanceObligation(
  advances: Pick<BuyerAdvanceRecord, 'remainingDeliveryBalance'>[]
): number {
  return roundMoney(
    advances.reduce(
      (sum, a) =>
        sum +
        (Number.isFinite(a.remainingDeliveryBalance) && a.remainingDeliveryBalance > 0
          ? a.remainingDeliveryBalance
          : 0),
      0
    )
  );
}

export interface BuyerAdvanceState {
  balances: MoneyBalances;
  loanCashByLocation?: LoanCashByLocation;
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
  buyerAdvances: BuyerAdvanceRecord[];
  buyerAdvanceMovements: BuyerAdvanceMovement[];
  cashTransactions: CashTransaction[];
}

export interface BuyerAdvanceMutationResult {
  success: boolean;
  message: string;
  advance?: BuyerAdvanceRecord;
  movement?: BuyerAdvanceMovement;
  nextState?: BuyerAdvanceState;
}

export function applyCreateBuyerAdvance(
  state: BuyerAdvanceState,
  input: {
    buyerName: string;
    buyerPhone?: string;
    amount: number;
    location: MoneyLocation;
    date: string;
    time: string;
    notes?: string;
    idSeed?: number;
  }
): BuyerAdvanceMutationResult {
  const buyerName = input.buyerName.trim();
  if (!buyerName) {
    return { success: false, message: 'Buyer name is required for Buyer Advance.' };
  }
  if (!isValidMoneyLocation(input.location)) {
    return {
      success: false,
      message: 'Please select a destination location (Drawer, Bank Account, or Wallet).',
    };
  }
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: 'Buyer Advance amount must be greater than zero.' };
  }
  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Date is required.' };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanPhone = (input.buyerPhone || '').trim();
  const cleanNotes = input.notes?.trim() || undefined;
  const loc = input.location;
  const locLabel = MONEY_LOCATION_LABELS[loc];

  const baseLoan = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation || EMPTY_LOAN_CASH_BY_LOCATION
  );
  const baseAdv = clampBuyerAdvanceCashByLocation(
    state.balances,
    baseLoan,
    state.buyerAdvanceCashByLocation
  );

  const locBefore = roundMoney(state.balances[loc] ?? 0);
  const locAfter = roundMoney(locBefore + amount);
  const nextBalances: MoneyBalances = {
    ...state.balances,
    [loc]: locAfter,
  };
  const nextAdvCash: BuyerAdvanceCashByLocation = {
    ...baseAdv,
    [loc]: roundMoney(baseAdv[loc] + amount),
  };

  const advance: BuyerAdvanceRecord = {
    id: `badv-${seed}`,
    buyerName,
    buyerPhone: cleanPhone,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    originalAmount: amount,
    location: loc,
    cashSpentOnPurchases: 0,
    deliveredBilledAmount: 0,
    refundedAmount: 0,
    remainingPurchaseCash: amount,
    remainingDeliveryBalance: amount,
    status: 'ACTIVE',
    notes: cleanNotes,
  };

  const movement: BuyerAdvanceMovement = {
    id: `bamov-${seed}`,
    advanceId: advance.id,
    buyerName,
    kind: 'ADVANCE_DEPOSIT',
    amount,
    location: loc,
    relatedEntityId: advance.id,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    notes: cleanNotes || `Advance deposit received into ${locLabel}`,
  };

  const tx: CashTransaction = {
    id: `tx-badv-${seed}`,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    type: 'BUYER_ADVANCE_IN',
    category: 'Buyer Advance Fund',
    amount,
    description: cleanNotes
      ? `Buyer Advance from ${buyerName} → ${locLabel}: ${cleanNotes}`
      : `Buyer Advance received from ${buyerName} into ${locLabel}`,
    paymentMode: locationToChannel(loc),
    relatedEntityId: advance.id,
    toLocation: loc,
    toBefore: locBefore,
    toAfter: locAfter,
    ownCashPortion: 0,
    loanMoneyPortion: 0,
    buyerAdvancePortion: amount,
  };

  return {
    success: true,
    message: `Recorded Buyer Advance of ${formatRupees(amount)} from ${buyerName} into ${locLabel}.`,
    advance,
    movement,
    nextState: {
      balances: nextBalances,
      loanCashByLocation: baseLoan,
      buyerAdvanceCashByLocation: nextAdvCash,
      buyerAdvances: [advance, ...state.buyerAdvances],
      buyerAdvanceMovements: [movement, ...state.buyerAdvanceMovements],
      cashTransactions: [tx, ...state.cashTransactions],
    },
  };
}

export function applySpendBuyerAdvanceOnPurchase(
  state: BuyerAdvanceState,
  input: {
    advanceId: string;
    amount: number;
    purchaseId: string;
    date: string;
    time: string;
    notes?: string;
    idSeed?: number;
  }
): BuyerAdvanceMutationResult {
  const adv = state.buyerAdvances.find((a) => a.id === input.advanceId);
  if (!adv) {
    return { success: false, message: 'Selected Buyer Advance fund was not found.' };
  }
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: 'Purchase amount covered by Buyer Advance must be greater than zero.' };
  }

  const baseLoan = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation || EMPTY_LOAN_CASH_BY_LOCATION
  );
  const baseAdv = clampBuyerAdvanceCashByLocation(
    state.balances,
    baseLoan,
    state.buyerAdvanceCashByLocation
  );
  const loc = adv.location;
  const locAdvCash = baseAdv[loc];
  const locTotal = roundMoney(state.balances[loc] ?? 0);

  if (amount > adv.remainingPurchaseCash + 0.01) {
    return {
      success: false,
      message: `${adv.buyerName}'s Buyer Advance only has ${formatRupees(adv.remainingPurchaseCash)} cash remaining for stock purchases (requested ${formatRupees(amount)}).`,
    };
  }
  if (amount > locAdvCash + 0.01 || amount > locTotal + 0.01) {
    return {
      success: false,
      message: `Insufficient Buyer Advance Cash in ${MONEY_LOCATION_LABELS[loc]} (${formatRupees(locAdvCash)} available, requested ${formatRupees(amount)}).`,
    };
  }

  const nextSpent = roundMoney(adv.cashSpentOnPurchases + amount);
  const computed = recomputeBuyerAdvanceBalances({
    originalAmount: adv.originalAmount,
    cashSpentOnPurchases: nextSpent,
    deliveredBilledAmount: adv.deliveredBilledAmount,
    refundedAmount: adv.refundedAmount,
  });

  const updatedAdv: BuyerAdvanceRecord = {
    ...adv,
    cashSpentOnPurchases: nextSpent,
    ...computed,
    updatedAt: new Date().toISOString(),
  };

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const movement: BuyerAdvanceMovement = {
    id: `bamov-pur-${seed}`,
    advanceId: adv.id,
    buyerName: adv.buyerName,
    kind: 'ADVANCE_PURCHASE',
    amount,
    location: loc,
    relatedEntityId: input.purchaseId,
    date: input.date,
    time: input.time,
    createdAt,
    timestamp: seed,
    notes: input.notes || 'Stock purchased using Buyer Advance cash',
  };

  return {
    success: true,
    message: `Paid ${formatRupees(amount)} from ${adv.buyerName}'s Buyer Advance Fund (${MONEY_LOCATION_LABELS[loc]}).`,
    advance: updatedAdv,
    movement,
    nextState: {
      balances: {
        ...state.balances,
        [loc]: roundMoney(Math.max(0, locTotal - amount)),
      },
      loanCashByLocation: baseLoan,
      buyerAdvanceCashByLocation: {
        ...baseAdv,
        [loc]: roundMoney(Math.max(0, locAdvCash - amount)),
      },
      buyerAdvances: state.buyerAdvances.map((a) => (a.id === adv.id ? updatedAdv : a)),
      buyerAdvanceMovements: [movement, ...state.buyerAdvanceMovements],
      cashTransactions: state.cashTransactions,
    },
  };
}

export function applyReversePurchaseBuyerAdvance(
  state: BuyerAdvanceState,
  input: {
    advanceId: string;
    amount: number;
    purchaseId: string;
  }
): BuyerAdvanceState {
  const adv = state.buyerAdvances.find((a) => a.id === input.advanceId);
  const amount = roundMoney(Math.max(0, input.amount));
  if (!adv || amount <= 0) return state;

  const loc = adv.location;
  const nextBalances: MoneyBalances = {
    ...state.balances,
    [loc]: roundMoney((state.balances[loc] ?? 0) + amount),
  };
  const baseLoan = clampLoanCashByLocation(
    nextBalances,
    state.loanCashByLocation || EMPTY_LOAN_CASH_BY_LOCATION
  );
  const prevAdvCash = state.buyerAdvanceCashByLocation || EMPTY_BUYER_ADVANCE_CASH_BY_LOCATION;
  const nextAdvCash = clampBuyerAdvanceCashByLocation(nextBalances, baseLoan, {
    ...prevAdvCash,
    [loc]: roundMoney((prevAdvCash[loc] || 0) + amount),
  });

  const nextSpent = roundMoney(Math.max(0, adv.cashSpentOnPurchases - amount));
  const computed = recomputeBuyerAdvanceBalances({
    originalAmount: adv.originalAmount,
    cashSpentOnPurchases: nextSpent,
    deliveredBilledAmount: adv.deliveredBilledAmount,
    refundedAmount: adv.refundedAmount,
  });

  return {
    balances: nextBalances,
    loanCashByLocation: baseLoan,
    buyerAdvanceCashByLocation: nextAdvCash,
    buyerAdvances: state.buyerAdvances.map((a) =>
      a.id === adv.id
        ? { ...a, cashSpentOnPurchases: nextSpent, ...computed, updatedAt: new Date().toISOString() }
        : a
    ),
    buyerAdvanceMovements: state.buyerAdvanceMovements.filter(
      (m) => !(m.advanceId === adv.id && m.kind === 'ADVANCE_PURCHASE' && m.relatedEntityId === input.purchaseId)
    ),
    cashTransactions: state.cashTransactions,
  };
}

export function applySaleDeliveryToBuyerAdvance(
  state: BuyerAdvanceState,
  input: {
    advanceId: string;
    amount: number;
    saleId: string;
    date: string;
    time: string;
    notes?: string;
    idSeed?: number;
  }
): BuyerAdvanceMutationResult {
  const adv = state.buyerAdvances.find((a) => a.id === input.advanceId);
  if (!adv) {
    return { success: false, message: 'Selected Buyer Advance fund was not found.' };
  }
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: 'Delivery amount applied against Buyer Advance must be greater than zero.' };
  }
  if (amount > adv.remainingDeliveryBalance + 0.01) {
    return {
      success: false,
      message: `Bill amount (${formatRupees(amount)}) exceeds ${adv.buyerName}'s remaining Buyer Advance balance (${formatRupees(adv.remainingDeliveryBalance)}).`,
    };
  }

  const nextDelivered = roundMoney(adv.deliveredBilledAmount + amount);
  const computed = recomputeBuyerAdvanceBalances({
    originalAmount: adv.originalAmount,
    cashSpentOnPurchases: adv.cashSpentOnPurchases,
    deliveredBilledAmount: nextDelivered,
    refundedAmount: adv.refundedAmount,
  });

  const updatedAdv: BuyerAdvanceRecord = {
    ...adv,
    deliveredBilledAmount: nextDelivered,
    ...computed,
    updatedAt: new Date().toISOString(),
  };

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const movement: BuyerAdvanceMovement = {
    id: `bamov-del-${seed}`,
    advanceId: adv.id,
    buyerName: adv.buyerName,
    kind: 'ADVANCE_DELIVERY',
    amount,
    location: adv.location,
    relatedEntityId: input.saleId,
    date: input.date,
    time: input.time,
    createdAt,
    timestamp: seed,
    notes: input.notes || 'Chilli billed against Buyer Advance (Rs. 0 Cash Due)',
  };

  return {
    success: true,
    message: `Applied ${formatRupees(amount)} against ${adv.buyerName}'s Buyer Advance. Remaining delivery value: ${formatRupees(computed.remainingDeliveryBalance)}.`,
    advance: updatedAdv,
    movement,
    nextState: {
      ...state,
      buyerAdvances: state.buyerAdvances.map((a) => (a.id === adv.id ? updatedAdv : a)),
      buyerAdvanceMovements: [movement, ...state.buyerAdvanceMovements],
    },
  };
}

export function applyReverseSaleBuyerAdvance(
  state: BuyerAdvanceState,
  input: {
    advanceId: string;
    amount: number;
    saleId: string;
  }
): BuyerAdvanceState {
  const adv = state.buyerAdvances.find((a) => a.id === input.advanceId);
  const amount = roundMoney(Math.max(0, input.amount));
  if (!adv || amount <= 0) return state;

  const nextDelivered = roundMoney(Math.max(0, adv.deliveredBilledAmount - amount));
  const computed = recomputeBuyerAdvanceBalances({
    originalAmount: adv.originalAmount,
    cashSpentOnPurchases: adv.cashSpentOnPurchases,
    deliveredBilledAmount: nextDelivered,
    refundedAmount: adv.refundedAmount,
  });

  return {
    ...state,
    buyerAdvances: state.buyerAdvances.map((a) =>
      a.id === adv.id
        ? { ...a, deliveredBilledAmount: nextDelivered, ...computed, updatedAt: new Date().toISOString() }
        : a
    ),
    buyerAdvanceMovements: state.buyerAdvanceMovements.filter(
      (m) => !(m.advanceId === adv.id && m.kind === 'ADVANCE_DELIVERY' && m.relatedEntityId === input.saleId)
    ),
  };
}

export function applyUpdateBuyerAdvance(
  state: BuyerAdvanceState,
  input: {
    id: string;
    buyerName: string;
    buyerPhone?: string;
    originalAmount: number;
    location: MoneyLocation;
    date: string;
    notes?: string;
  }
): BuyerAdvanceMutationResult {
  const existing = state.buyerAdvances.find((a) => a.id === input.id);
  if (!existing) {
    return { success: false, message: 'Buyer Advance record not found.' };
  }
  const cleanName = input.buyerName.trim();
  if (!cleanName) {
    return { success: false, message: 'Buyer name is required.' };
  }
  if (!isValidMoneyLocation(input.location)) {
    return { success: false, message: 'Please select a valid money location.' };
  }
  const newOriginal = roundMoney(input.originalAmount);
  if (!Number.isFinite(newOriginal) || newOriginal <= 0) {
    return { success: false, message: 'Advance amount must be greater than zero.' };
  }
  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Date is required.' };
  }

  const minRequired = roundMoney(
    Math.max(existing.cashSpentOnPurchases + existing.refundedAmount, existing.deliveredBilledAmount + existing.refundedAmount)
  );
  if (newOriginal + 0.001 < minRequired) {
    return {
      success: false,
      message: `Original advance cannot be reduced below ${formatRupees(minRequired)} (already used for purchases or worked off on deliveries).`,
    };
  }

  if (existing.location !== input.location && existing.cashSpentOnPurchases > 0.01) {
    return {
      success: false,
      message: `Cannot change location because ${formatRupees(existing.cashSpentOnPurchases)} was already spent from ${MONEY_LOCATION_LABELS[existing.location]} on stock purchases.`,
    };
  }

  const oldRemainingCash = roundMoney(
    Math.max(0, existing.originalAmount - existing.cashSpentOnPurchases - existing.refundedAmount)
  );
  const newRemainingCash = roundMoney(
    Math.max(0, newOriginal - existing.cashSpentOnPurchases - existing.refundedAmount)
  );

  const nextBalances: MoneyBalances = { ...state.balances };
  const baseLoan = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation || EMPTY_LOAN_CASH_BY_LOCATION
  );
  const nextAdvCash: BuyerAdvanceCashByLocation = clampBuyerAdvanceCashByLocation(
    state.balances,
    baseLoan,
    state.buyerAdvanceCashByLocation
  );

  if (existing.location === input.location) {
    const delta = roundMoney(newOriginal - existing.originalAmount);
    if (delta < 0 && Math.abs(delta) > Math.min(nextBalances[existing.location], nextAdvCash[existing.location]) + 0.01) {
      return {
        success: false,
        message: `Cannot reduce advance in ${MONEY_LOCATION_LABELS[existing.location]} by ${formatRupees(Math.abs(delta))} because only ${formatRupees(nextAdvCash[existing.location])} Buyer Advance Cash remains there.`,
      };
    }
    nextBalances[existing.location] = roundMoney(nextBalances[existing.location] + delta);
    nextAdvCash[existing.location] = roundMoney(Math.max(0, nextAdvCash[existing.location] + delta));
  } else {
    if (oldRemainingCash > nextBalances[existing.location] + 0.01 || oldRemainingCash > nextAdvCash[existing.location] + 0.01) {
      return {
        success: false,
        message: `Insufficient Buyer Advance Cash in ${MONEY_LOCATION_LABELS[existing.location]} to move ${formatRupees(oldRemainingCash)} to ${MONEY_LOCATION_LABELS[input.location]}.`,
      };
    }
    nextBalances[existing.location] = roundMoney(nextBalances[existing.location] - oldRemainingCash);
    nextAdvCash[existing.location] = roundMoney(Math.max(0, nextAdvCash[existing.location] - oldRemainingCash));
    nextBalances[input.location] = roundMoney(nextBalances[input.location] + newRemainingCash);
    nextAdvCash[input.location] = roundMoney(nextAdvCash[input.location] + newRemainingCash);
  }

  const computed = recomputeBuyerAdvanceBalances({
    originalAmount: newOriginal,
    cashSpentOnPurchases: existing.cashSpentOnPurchases,
    deliveredBilledAmount: existing.deliveredBilledAmount,
    refundedAmount: existing.refundedAmount,
  });

  const cleanPhone = (input.buyerPhone ?? existing.buyerPhone).trim();
  const cleanNotes = input.notes !== undefined ? input.notes.trim() || undefined : existing.notes;
  const updatedAdv: BuyerAdvanceRecord = {
    ...existing,
    buyerName: cleanName,
    buyerPhone: cleanPhone,
    date: cleanDate,
    originalAmount: newOriginal,
    location: input.location,
    ...computed,
    notes: cleanNotes,
    updatedAt: new Date().toISOString(),
  };

  const locLabel = MONEY_LOCATION_LABELS[input.location];
  const nextMovements = state.buyerAdvanceMovements.map((m) =>
    m.advanceId === existing.id
      ? m.kind === 'ADVANCE_DEPOSIT'
        ? {
            ...m,
            buyerName: cleanName,
            date: cleanDate,
            amount: newOriginal,
            location: input.location,
            notes: cleanNotes || `Advance deposit received into ${locLabel}`,
          }
        : { ...m, buyerName: cleanName }
      : m
  );

  const nextTxs = state.cashTransactions.map((t) =>
    t.type === 'BUYER_ADVANCE_IN' && t.relatedEntityId === existing.id
      ? {
          ...t,
          date: cleanDate,
          amount: newOriginal,
          paymentMode: locationToChannel(input.location),
          toLocation: input.location,
          buyerAdvancePortion: newOriginal,
          description: cleanNotes
            ? `Buyer Advance from ${cleanName} → ${locLabel}: ${cleanNotes}`
            : `Buyer Advance received from ${cleanName} into ${locLabel}`,
        }
      : t
  );

  return {
    success: true,
    message: `Updated ${cleanName}'s Buyer Advance to ${formatRupees(newOriginal)} (${locLabel}).`,
    advance: updatedAdv,
    nextState: {
      balances: nextBalances,
      loanCashByLocation: baseLoan,
      buyerAdvanceCashByLocation: nextAdvCash,
      buyerAdvances: state.buyerAdvances.map((a) => (a.id === existing.id ? updatedAdv : a)),
      buyerAdvanceMovements: nextMovements,
      cashTransactions: nextTxs,
    },
  };
}

export function applyDeleteBuyerAdvance(
  state: BuyerAdvanceState,
  advanceId: string
): BuyerAdvanceMutationResult {
  const existing = state.buyerAdvances.find((a) => a.id === advanceId);
  if (!existing) {
    return { success: false, message: 'Buyer Advance record not found.' };
  }
  if (existing.cashSpentOnPurchases > 0.01 || existing.deliveredBilledAmount > 0.01) {
    return {
      success: false,
      message: `Cannot delete ${existing.buyerName}'s Buyer Advance because ${
        existing.cashSpentOnPurchases > 0
          ? `${formatRupees(existing.cashSpentOnPurchases)} was already spent on purchases`
          : `${formatRupees(existing.deliveredBilledAmount)} was already worked off on sales bills`
      }. Delete or edit those linked transactions first.`,
    };
  }

  const loc = existing.location;
  const remainingCash = roundMoney(Math.max(0, existing.originalAmount - existing.refundedAmount));
  const baseLoan = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation || EMPTY_LOAN_CASH_BY_LOCATION
  );
  const baseAdv = clampBuyerAdvanceCashByLocation(
    state.balances,
    baseLoan,
    state.buyerAdvanceCashByLocation
  );

  if (remainingCash > (state.balances[loc] ?? 0) + 0.01 || remainingCash > baseAdv[loc] + 0.01) {
    return {
      success: false,
      message: `Cannot delete Buyer Advance because ${formatRupees(remainingCash)} is no longer available in ${MONEY_LOCATION_LABELS[loc]} Buyer Advance Cash.`,
    };
  }

  return {
    success: true,
    message: `Deleted ${existing.buyerName}'s Buyer Advance (${formatRupees(existing.originalAmount)}) from ${MONEY_LOCATION_LABELS[loc]}.`,
    advance: existing,
    nextState: {
      balances: {
        ...state.balances,
        [loc]: roundMoney(Math.max(0, (state.balances[loc] ?? 0) - remainingCash)),
      },
      loanCashByLocation: baseLoan,
      buyerAdvanceCashByLocation: {
        ...baseAdv,
        [loc]: roundMoney(Math.max(0, baseAdv[loc] - remainingCash)),
      },
      buyerAdvances: state.buyerAdvances.filter((a) => a.id !== advanceId),
      buyerAdvanceMovements: state.buyerAdvanceMovements.filter((m) => m.advanceId !== advanceId),
      cashTransactions: state.cashTransactions.filter(
        (t) => !(t.relatedEntityId === advanceId && (t.type === 'BUYER_ADVANCE_IN' || t.type === 'BUYER_ADVANCE_REFUND'))
      ),
    },
  };
}
