import {
  BuyerAdvanceCashByLocation,
  BuyerSale,
  CashTransaction,
  FarmerPurchase,
  LoanCashByLocation,
} from '../types';
import { getLocalDateString, getSalePaymentTotals } from './tradingMath';
import {
  MONEY_LOCATION_LABELS,
  channelToLocation,
  clampLoanCashByLocation,
  roundMoney,
} from './treasuryMath';
import { clampBuyerAdvanceCashByLocation } from './buyerAdvanceMath';

function formatTime24(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function createOpeningBuyerCreditSale(input: {
  buyerName: string;
  amount: number;
  notes?: string;
  date?: string;
  now?: Date;
}): { success: boolean; message: string; sale?: BuyerSale } {
  const cleanName = (input.buyerName || '').trim();
  if (!cleanName) {
    return { success: false, message: 'Buyer name is required for an opening buyer credit.' };
  }

  const cleanAmount = roundMoney(Number(input.amount) || 0);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return { success: false, message: 'Amount owed (Rs.) must be greater than zero.' };
  }

  const nowDate = input.now || new Date();
  const baseTs = nowDate.getTime();
  const cleanDate = (input.date || '').trim() || getLocalDateString(nowDate);
  const timeLabel = formatTime24(nowDate);
  const cleanNotes = (input.notes || '').trim();
  const randSuffix = Math.floor(100 + Math.random() * 900);

  const sale: BuyerSale = {
    id: `sale-open-${baseTs}-${randSuffix}`,
    invoiceNo: `OBC-${cleanDate.replace(/-/g, '')}-${randSuffix}`,
    date: cleanDate,
    time: timeLabel,
    createdAt: nowDate.toISOString(),
    timestamp: baseTs,
    buyerName: cleanName,
    buyerPhone: 'Not provided',
    items: [],
    varietyId: '',
    varietyName: 'Opening Balance',
    bagsCount: 0,
    netWeightKg: 0,
    ratePerKg: 0,
    totalAmount: cleanAmount,
    costBasisPerKg: 0,
    grossProfit: 0,
    cashReceivedNow: 0,
    creditAmount: cleanAmount,
    dueDate: cleanDate,
    status: 'PENDING',
    paymentHistory: [],
    notes: cleanNotes || 'Opening buyer receivable balance (pre-reset)',
    isOpeningBaseline: true,
  };

  return {
    success: true,
    message: `Added opening buyer credit of Rs. ${cleanAmount.toLocaleString('en-LK')} for ${cleanName} (cash buckets untouched until collected).`,
    sale,
  };
}

export function createOpeningFarmerPayablePurchase(input: {
  farmerName: string;
  amount: number;
  notes?: string;
  date?: string;
  now?: Date;
}): { success: boolean; message: string; purchase?: FarmerPurchase } {
  const cleanName = (input.farmerName || '').trim();
  if (!cleanName) {
    return {
      success: false,
      message: 'Farmer / Supplier name is required for an opening payable.',
    };
  }

  const cleanAmount = roundMoney(Number(input.amount) || 0);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return { success: false, message: 'Amount owed (Rs.) must be greater than zero.' };
  }

  const nowDate = input.now || new Date();
  const baseTs = nowDate.getTime();
  const cleanDate = (input.date || '').trim() || getLocalDateString(nowDate);
  const timeLabel = formatTime24(nowDate);
  const cleanNotes = (input.notes || '').trim();
  const randSuffix = Math.floor(100 + Math.random() * 900);

  const purchase: FarmerPurchase = {
    id: `pur-open-${baseTs}-${randSuffix}`,
    invoiceNo: `OFP-${cleanDate.replace(/-/g, '')}-${randSuffix}`,
    date: cleanDate,
    time: timeLabel,
    createdAt: nowDate.toISOString(),
    timestamp: baseTs,
    farmerName: cleanName,
    phone: '',
    village: '',
    varietyId: '',
    varietyName: 'Opening Balance',
    bagsCount: 0,
    grossWeightKg: 0,
    tarePerBagKg: 0,
    netWeightKg: 0,
    ratePerKg: 0,
    totalGrossAmount: cleanAmount,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    netCashPaidToFarmer: 0,
    paymentStatus: 'PAY_LATER',
    unpaidPayableToFarmer: cleanAmount,
    paymentDueDate: cleanDate,
    notes: cleanNotes || 'Opening supplier payable balance (pre-reset)',
    isOpeningBaseline: true,
  };

  return {
    success: true,
    message: `Added opening farmer payable of Rs. ${cleanAmount.toLocaleString('en-LK')} owed to ${cleanName} (cash buckets untouched until settled).`,
    purchase,
  };
}

export function applyUpdateOpeningBuyerCredit(
  state: { buyerSales: BuyerSale[] },
  input: {
    id: string;
    buyerName: string;
    totalAmount: number;
    dueDate: string;
    notes?: string;
  }
): { success: boolean; message: string; buyerSales?: BuyerSale[]; sale?: BuyerSale } {
  const existing = state.buyerSales.find((s) => s.id === input.id && s.isOpeningBaseline);
  if (!existing) {
    return { success: false, message: 'Opening buyer receivable record was not found.' };
  }

  const cleanName = (input.buyerName || '').trim();
  if (!cleanName) {
    return { success: false, message: 'Buyer name is required.' };
  }

  const cleanTotal = roundMoney(Number(input.totalAmount) || 0);
  if (!Number.isFinite(cleanTotal) || cleanTotal <= 0) {
    return { success: false, message: 'Total opening amount (Rs.) must be greater than zero.' };
  }

  const cleanDueDate = (input.dueDate || '').trim();
  if (!cleanDueDate) {
    return { success: false, message: 'Due date is required.' };
  }

  const payTotals = getSalePaymentTotals(existing);
  const alreadyPaid = payTotals.totalPaid;
  const existingWriteOff = payTotals.writeOffAmount;
  const minRequiredTotal = roundMoney(alreadyPaid + existingWriteOff);
  if (cleanTotal < minRequiredTotal - 0.01) {
    return {
      success: false,
      message:
        existingWriteOff > 0
          ? `Total opening amount (Rs. ${cleanTotal.toLocaleString('en-LK')}) cannot be less than Rs. ${minRequiredTotal.toLocaleString('en-LK')} (Rs. ${alreadyPaid.toLocaleString('en-LK')} collected + Rs. ${existingWriteOff.toLocaleString('en-LK')} written off).`
          : `Total opening amount (Rs. ${cleanTotal.toLocaleString('en-LK')}) cannot be less than Rs. ${alreadyPaid.toLocaleString('en-LK')} already collected.`,
    };
  }

  const remaining = Math.max(0, roundMoney(cleanTotal - alreadyPaid - existingWriteOff));
  const nextStatus: BuyerSale['status'] =
    remaining <= 0.01 ? 'PAID' : alreadyPaid > 0 ? 'PARTIAL' : 'PENDING';

  const cleanNotes = (input.notes || '').trim();
  const updated: BuyerSale = {
    ...existing,
    buyerName: cleanName,
    totalAmount: cleanTotal,
    creditAmount: cleanTotal,
    dueDate: cleanDueDate,
    status: nextStatus,
    notes: cleanNotes || undefined,
  };

  return {
    success: true,
    message: `Updated opening buyer receivable for ${cleanName} (${existing.invoiceNo}) in place without altering cash buckets.`,
    buyerSales: state.buyerSales.map((s) => (s.id === existing.id ? updated : s)),
    sale: updated,
  };
}

export function applyDeleteOpeningBuyerCredit(
  state: {
    buyerSales: BuyerSale[];
    cashTransactions: CashTransaction[];
    drawerCash: number;
    bankBalance: number;
    walletBalance: number;
    loanCashByLocation?: LoanCashByLocation;
    buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
  },
  saleId: string
): {
  success: boolean;
  message: string;
  nextState?: {
    buyerSales: BuyerSale[];
    cashTransactions: CashTransaction[];
    drawerCash: number;
    bankBalance: number;
    walletBalance: number;
  };
} {
  const existing = state.buyerSales.find((s) => s.id === saleId && s.isOpeningBaseline);
  if (!existing) {
    return { success: false, message: 'Opening buyer receivable record was not found.' };
  }

  const alreadyPaid = getSalePaymentTotals(existing).totalPaid;
  let drawerCash = roundMoney(state.drawerCash);
  let bankBalance = roundMoney(state.bankBalance);
  let walletBalance = roundMoney(state.walletBalance);
  let nextCashTransactions = state.cashTransactions;

  if (alreadyPaid > 0.01) {
    const balances: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', number> = {
      CASH_DRAWER: drawerCash,
      BANK_UPI: bankBalance,
      WALLET: walletBalance,
    };

    const relatedTxs = state.cashTransactions.filter(
      (t) =>
        t.relatedEntityId === existing.id &&
        (t.type === 'CREDIT_COLLECTION' ||
          t.type === 'BUYER_CASH_SALE' ||
          t.type === 'CAPITAL_OUT')
    );

    if (relatedTxs.length > 0) {
      for (const tx of relatedTxs) {
        if (tx.type === 'CAPITAL_OUT') {
          balances[tx.paymentMode] = roundMoney(balances[tx.paymentMode] + tx.amount);
        } else {
          balances[tx.paymentMode] = roundMoney(balances[tx.paymentMode] - tx.amount);
        }
      }
    } else if ((existing.paymentHistory || []).length > 0) {
      for (const pay of existing.paymentHistory) {
        if (
          pay.paymentMode !== 'CASH' &&
          pay.paymentMode !== 'BANK_UPI' &&
          pay.paymentMode !== 'WALLET'
        ) {
          return {
            success: false,
            message: `Cannot delete ${existing.invoiceNo} because a collected settlement has no recorded money location.`,
          };
        }
        const channel =
          pay.paymentMode === 'CASH'
            ? 'CASH_DRAWER'
            : pay.paymentMode === 'WALLET'
            ? 'WALLET'
            : 'BANK_UPI';
        balances[channel] = roundMoney(balances[channel] - pay.amount);
      }
    } else {
      return {
        success: false,
        message: `Cannot delete ${existing.invoiceNo} safely because its Rs. ${alreadyPaid.toLocaleString('en-LK')} collected settlement has no recorded money location.`,
      };
    }

    const loanByLoc = clampLoanCashByLocation(
      { DRAWER: state.drawerCash, BANK: state.bankBalance, WALLET: state.walletBalance },
      state.loanCashByLocation
    );
    const advByLoc = clampBuyerAdvanceCashByLocation(
      { DRAWER: state.drawerCash, BANK: state.bankBalance, WALLET: state.walletBalance },
      loanByLoc,
      state.buyerAdvanceCashByLocation
    );

    for (const channel of ['CASH_DRAWER', 'BANK_UPI', 'WALLET'] as const) {
      const loc = channelToLocation(channel);
      const minRequired = roundMoney((loanByLoc[loc] || 0) + (advByLoc[loc] || 0));
      if (balances[channel] < -0.01 || balances[channel] < minRequired - 0.01) {
        return {
          success: false,
          message: `Cannot delete ${existing.invoiceNo} because ${MONEY_LOCATION_LABELS[loc]} does not have enough Own Cash remaining to reverse its collected settlements. Delete or adjust those collections first.`,
        };
      }
    }

    drawerCash = balances.CASH_DRAWER;
    bankBalance = balances.BANK_UPI;
    walletBalance = balances.WALLET;
    nextCashTransactions = state.cashTransactions.filter(
      (t) => t.relatedEntityId !== existing.id
    );
  }

  return {
    success: true,
    message:
      alreadyPaid > 0.01
        ? `Deleted opening buyer receivable ${existing.invoiceNo} and reversed its recorded settlement collections.`
        : `Deleted opening buyer receivable ${existing.invoiceNo} (cash buckets untouched).`,
    nextState: {
      buyerSales: state.buyerSales.filter((s) => s.id !== existing.id),
      cashTransactions: nextCashTransactions,
      drawerCash,
      bankBalance,
      walletBalance,
    },
  };
}

export function applyUpdateOpeningFarmerPayable(
  state: { farmerPurchases: FarmerPurchase[] },
  input: {
    id: string;
    farmerName: string;
    totalAmount: number;
    dueDate: string;
    notes?: string;
  }
): {
  success: boolean;
  message: string;
  farmerPurchases?: FarmerPurchase[];
  purchase?: FarmerPurchase;
} {
  const existing = state.farmerPurchases.find((p) => p.id === input.id && p.isOpeningBaseline);
  if (!existing) {
    return { success: false, message: 'Opening supplier payable record was not found.' };
  }

  const cleanName = (input.farmerName || '').trim();
  if (!cleanName) {
    return { success: false, message: 'Farmer / Supplier name is required.' };
  }

  const cleanTotal = roundMoney(Number(input.totalAmount) || 0);
  if (!Number.isFinite(cleanTotal) || cleanTotal <= 0) {
    return { success: false, message: 'Total opening payable (Rs.) must be greater than zero.' };
  }

  const cleanDueDate = (input.dueDate || '').trim();
  if (!cleanDueDate) {
    return { success: false, message: 'Due date is required.' };
  }

  const alreadyPaid = roundMoney(existing.netCashPaidToFarmer || 0);
  if (cleanTotal < alreadyPaid - 0.01) {
    return {
      success: false,
      message: `Total opening payable (Rs. ${cleanTotal.toLocaleString('en-LK')}) cannot be less than Rs. ${alreadyPaid.toLocaleString('en-LK')} already paid.`,
    };
  }

  const unpaidPayable = Math.max(0, roundMoney(cleanTotal - alreadyPaid));
  const nextStatus: FarmerPurchase['paymentStatus'] =
    unpaidPayable <= 0.01 ? 'PAID' : alreadyPaid > 0 ? 'PARTIAL' : 'PAY_LATER';

  const cleanNotes = (input.notes || '').trim();
  const updated: FarmerPurchase = {
    ...existing,
    farmerName: cleanName,
    totalGrossAmount: cleanTotal,
    unpaidPayableToFarmer: unpaidPayable,
    paymentDueDate: cleanDueDate,
    paymentStatus: nextStatus,
    notes: cleanNotes || undefined,
  };

  return {
    success: true,
    message: `Updated opening supplier payable for ${cleanName} (${existing.invoiceNo}) in place without altering cash buckets.`,
    farmerPurchases: state.farmerPurchases.map((p) => (p.id === existing.id ? updated : p)),
    purchase: updated,
  };
}

export function applyDeleteOpeningFarmerPayable(
  state: {
    farmerPurchases: FarmerPurchase[];
    cashTransactions: CashTransaction[];
    drawerCash: number;
    bankBalance: number;
    walletBalance: number;
    loanCashByLocation: LoanCashByLocation;
  },
  purchaseId: string
): {
  success: boolean;
  message: string;
  nextState?: {
    farmerPurchases: FarmerPurchase[];
    cashTransactions: CashTransaction[];
    drawerCash: number;
    bankBalance: number;
    walletBalance: number;
    loanCashByLocation: LoanCashByLocation;
  };
} {
  const existing = state.farmerPurchases.find((p) => p.id === purchaseId && p.isOpeningBaseline);
  if (!existing) {
    return { success: false, message: 'Opening supplier payable record was not found.' };
  }

  const alreadyPaid = roundMoney(existing.netCashPaidToFarmer || 0);
  const balances: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', number> = {
    CASH_DRAWER: roundMoney(state.drawerCash),
    BANK_UPI: roundMoney(state.bankBalance),
    WALLET: roundMoney(state.walletBalance),
  };
  let nextLoanCash: LoanCashByLocation = clampLoanCashByLocation(
    {
      DRAWER: balances.CASH_DRAWER,
      BANK: balances.BANK_UPI,
      WALLET: balances.WALLET,
    },
    state.loanCashByLocation
  );
  let nextCashTransactions = state.cashTransactions;

  if (alreadyPaid > 0.01) {
    const relatedTxs = state.cashTransactions.filter(
      (t) =>
        t.relatedEntityId === existing.id &&
        (t.type === 'FARMER_PAYOUT' || t.type === 'CAPITAL_IN')
    );

    if (relatedTxs.length > 0) {
      for (const tx of relatedTxs) {
        const loc = channelToLocation(tx.paymentMode);
        if (tx.type === 'FARMER_PAYOUT') {
          balances[tx.paymentMode] = roundMoney(balances[tx.paymentMode] + tx.amount);
          if (typeof tx.loanMoneyPortion === 'number' && tx.loanMoneyPortion > 0) {
            nextLoanCash[loc] = roundMoney(nextLoanCash[loc] + tx.loanMoneyPortion);
          }
        } else if (tx.type === 'CAPITAL_IN') {
          balances[tx.paymentMode] = roundMoney(balances[tx.paymentMode] - tx.amount);
        }
      }
      nextCashTransactions = state.cashTransactions.filter(
        (t) => t.relatedEntityId !== existing.id
      );
    } else if (existing.paymentMode) {
      balances[existing.paymentMode] = roundMoney(balances[existing.paymentMode] + alreadyPaid);
      if (existing.loanMoneyPaid && existing.loanMoneyPaid > 0) {
        const loc = channelToLocation(existing.paymentMode);
        nextLoanCash[loc] = roundMoney(nextLoanCash[loc] + existing.loanMoneyPaid);
      }
    } else {
      return {
        success: false,
        message: `Cannot delete ${existing.invoiceNo} safely because its Rs. ${alreadyPaid.toLocaleString('en-LK')} settlement has no recorded money location.`,
      };
    }

    for (const channel of ['CASH_DRAWER', 'BANK_UPI', 'WALLET'] as const) {
      if (balances[channel] < -0.01) {
        return {
          success: false,
          message: `Cannot delete ${existing.invoiceNo} because reversing its transactions would leave a negative balance.`,
        };
      }
    }
  }

  return {
    success: true,
    message:
      alreadyPaid > 0.01
        ? `Deleted opening supplier payable ${existing.invoiceNo} and restored its recorded settlement payouts.`
        : `Deleted opening supplier payable ${existing.invoiceNo} (cash buckets untouched).`,
    nextState: {
      farmerPurchases: state.farmerPurchases.filter((p) => p.id !== existing.id),
      cashTransactions: nextCashTransactions,
      drawerCash: balances.CASH_DRAWER,
      bankBalance: balances.BANK_UPI,
      walletBalance: balances.WALLET,
      loanCashByLocation: nextLoanCash,
    },
  };
}

/**
 * Safely writes off or discounts an unpaid buyer credit balance (regular OR opening credit)
 * without altering already-collected cash payments (`paymentHistory`, cash buckets, or cashTransactions).
 */
export function applyBuyerCreditWriteOff(
  state: { buyerSales: BuyerSale[] },
  input: {
    saleId: string;
    amount?: number;
    reason?: string;
    date?: string;
  }
): {
  success: boolean;
  message: string;
  buyerSales?: BuyerSale[];
  sale?: BuyerSale;
  writtenOffNow?: number;
} {
  const existing = state.buyerSales.find((s) => s.id === input.saleId);
  if (!existing) {
    return { success: false, message: 'Buyer credit record was not found.' };
  }

  const payTotals = getSalePaymentTotals(existing);
  const currentRemaining = payTotals.remainingCredit;
  if (currentRemaining <= 0.005) {
    return {
      success: false,
      message: `${existing.invoiceNo} is already fully settled (Rs. 0 remaining).`,
    };
  }

  const requestedAmount =
    input.amount === undefined ? currentRemaining : roundMoney(Number(input.amount) || 0);
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    return {
      success: false,
      message: 'Write-off / price adjustment amount must be greater than zero.',
    };
  }
  if (requestedAmount > currentRemaining + 0.01) {
    return {
      success: false,
      message: `Write-off amount (Rs. ${requestedAmount.toLocaleString('en-LK')}) cannot exceed the remaining unpaid balance of Rs. ${currentRemaining.toLocaleString('en-LK')}.`,
    };
  }

  const writeOffNow = Math.min(currentRemaining, requestedAmount);
  const nextWriteOffTotal = roundMoney((existing.writeOffAmount || 0) + writeOffNow);
  const cleanReason = (input.reason || '').trim();
  const combinedReason = cleanReason
    ? existing.writeOffReason
      ? `${existing.writeOffReason}; ${cleanReason}`
      : cleanReason
    : existing.writeOffReason || 'Buyer price adjustment / short-settlement write-off';
  const cleanDate = (input.date || '').trim() || getLocalDateString();

  const nextRemaining = Math.max(
    0,
    roundMoney(
      existing.totalAmount - payTotals.totalPaid - payTotals.advanceApplied - nextWriteOffTotal
    )
  );
  const nextStatus: BuyerSale['status'] =
    nextRemaining <= 0.01
      ? 'PAID'
      : payTotals.totalPaid + payTotals.advanceApplied > 0
      ? 'PARTIAL'
      : 'PENDING';

  const updated: BuyerSale = {
    ...existing,
    writeOffAmount: nextWriteOffTotal,
    writeOffDate: cleanDate,
    writeOffReason: combinedReason,
    status: nextStatus,
  };

  return {
    success: true,
    message:
      nextRemaining <= 0.01
        ? `Wrote off Rs. ${writeOffNow.toLocaleString('en-LK')} on ${existing.invoiceNo} for ${existing.buyerName} and marked settled (Paid Rs. ${payTotals.totalPaid.toLocaleString('en-LK')} kept untouched).`
        : `Applied Rs. ${writeOffNow.toLocaleString('en-LK')} price adjustment on ${existing.invoiceNo} (${formatCurrencyText(nextRemaining)} remaining; Paid Rs. ${payTotals.totalPaid.toLocaleString('en-LK')} kept untouched).`,
    buyerSales: state.buyerSales.map((s) => (s.id === existing.id ? updated : s)),
    sale: updated,
    writtenOffNow: writeOffNow,
  };
}

function formatCurrencyText(amount: number): string {
  return `Rs. ${roundMoney(amount).toLocaleString('en-LK')}`;
}


