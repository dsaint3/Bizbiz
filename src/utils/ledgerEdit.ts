import {
  BuyerAdvanceCashByLocation,
  BuyerAdvanceMovement,
  BuyerAdvanceRecord,
  BuyerSale,
  CashTransaction,
  ChiliVariety,
  CreditPaymentRecord,
  FarmerPurchase,
  LoanCashByLocation,
  LotAllocation,
  MoneyLocation,
  SaleItem,
  ShrinkageLog,
  StockLot,
} from '../types';
import {
  allocateFifoFromStockLots,
  allocateFromSpecificLotIds,
  calculateLotSaleProfit,
  deductFromStockLots,
  getSalePaymentTotals,
  summarizeVarietyStockFromLots,
} from './tradingMath';
import {
  MONEY_LOCATION_LABELS,
  channelToLocation,
  clampLoanCashByLocation,
  computeLoanCoveredPaymentSplit,
  getOwnCashAtLocation,
  locationToChannel,
  roundMoney,
} from './treasuryMath';
import {
  applyReversePurchaseBuyerAdvance,
  applyReverseSaleBuyerAdvance,
  applySaleDeliveryToBuyerAdvance,
  applySpendBuyerAdvanceOnPurchase,
  clampBuyerAdvanceCashByLocation,
} from './buyerAdvanceMath';

export interface LedgerEditableState {
  varieties: ChiliVariety[];
  stockLots: StockLot[];
  farmerPurchases: FarmerPurchase[];
  buyerSales: BuyerSale[];
  cashTransactions: CashTransaction[];
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  loanCashByLocation?: LoanCashByLocation;
  buyerAdvances?: BuyerAdvanceRecord[];
  buyerAdvanceMovements?: BuyerAdvanceMovement[];
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
}

export interface PurchaseEditInput {
  id: string;
  date: string;
  farmerName: string;
  phone: string;
  village: string;
  varietyId: string;
  bagsCount: number;
  netWeightKg: number;
  ratePerKg: number;
  unloadingLaborFee: number;
  weighScaleFee: number;
  cashPaidTotal: number;
  upfrontCashPaid?: number;
  paymentMode?: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET';
  coverShortfallFromLoan?: boolean;
  payFullyFromLoan?: boolean;
  buyerAdvanceId?: string;
  paymentDueDate?: string;
  notes?: string;
}

export interface SaleEditLineInput {
  varietyId: string;
  bagsCount: number;
  netWeightKg: number;
  ratePerKg: number;
}

export interface SaleEditInput {
  id: string;
  date: string;
  buyerName: string;
  buyerPhone: string;
  items: SaleEditLineInput[];
  cashPaidTotal: number;
  upfrontCashPaid?: number;
  paymentMode?: 'CASH' | 'BANK_UPI' | 'WALLET';
  applyBuyerAdvanceId?: string;
  dueDate: string;
  notes?: string;
}

export interface LedgerEditResult {
  success: boolean;
  message: string;
  nextState?: LedgerEditableState;
}

export function splitPurchasePayments(
  purchase: FarmerPurchase,
  cashTransactions: CashTransaction[]
): {
  upfrontPaid: number;
  subsequentPaid: number;
  upfrontPayoutTxs: CashTransaction[];
  subsequentSettlementTxs: CashTransaction[];
  upfrontPaymentMode?: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET';
} {
  const allPayoutTxs = cashTransactions.filter(
    (t) => t.relatedEntityId === purchase.id && t.type === 'FARMER_PAYOUT'
  );
  const subsequentSettlementTxs = allPayoutTxs.filter(
    (t) => t.category === 'Farmer Pay-Later Settlement'
  );
  const upfrontPayoutTxs = allPayoutTxs.filter(
    (t) => t.category !== 'Farmer Pay-Later Settlement'
  );
  const subsequentPaid = roundMoney(
    subsequentSettlementTxs.reduce((sum, t) => sum + t.amount, 0)
  );
  const upfrontPaid = roundMoney(
    Math.max(0, (purchase.netCashPaidToFarmer || 0) - subsequentPaid)
  );
  const upfrontPaymentMode =
    upfrontPayoutTxs.length > 0
      ? upfrontPayoutTxs[0].paymentMode
      : upfrontPaid > 0
      ? purchase.paymentMode
      : undefined;

  return {
    upfrontPaid,
    subsequentPaid,
    upfrontPayoutTxs,
    subsequentSettlementTxs,
    upfrontPaymentMode,
  };
}

export function splitSalePayments(
  sale: BuyerSale,
  cashTransactions: CashTransaction[]
): {
  upfrontPaid: number;
  subsequentPaid: number;
  upfrontHistoryEntry?: CreditPaymentRecord;
  subsequentHistoryEntries: CreditPaymentRecord[];
  upfrontCashSaleTxs: CashTransaction[];
  subsequentCollectionTxs: CashTransaction[];
  upfrontPaymentMode?: 'CASH' | 'BANK_UPI' | 'WALLET';
} {
  const upfrontCashSaleTxs = cashTransactions.filter(
    (t) => t.relatedEntityId === sale.id && t.type === 'BUYER_CASH_SALE'
  );
  const subsequentCollectionTxs = cashTransactions.filter(
    (t) => t.relatedEntityId === sale.id && t.type === 'CREDIT_COLLECTION'
  );
  const history = sale.paymentHistory || [];
  const sumCollTxs = roundMoney(
    subsequentCollectionTxs.reduce((sum, t) => sum + t.amount, 0)
  );
  const sumHistory = roundMoney(
    history.reduce((sum, p) => sum + p.amount, 0)
  );

  let upfrontPaid = 0;
  let subsequentPaid = 0;
  let upfrontHistoryEntry: CreditPaymentRecord | undefined = undefined;
  let subsequentHistoryEntries: CreditPaymentRecord[] = [];

  if (subsequentCollectionTxs.length > 0) {
    if (
      upfrontCashSaleTxs.length === 0 &&
      roundMoney(sale.cashReceivedNow || 0) <= 0.001 &&
      Math.abs(sumHistory - sumCollTxs) <= 0.05
    ) {
      upfrontPaid = 0;
      subsequentHistoryEntries = [...history];
      subsequentPaid = sumHistory;
    } else if (history.length >= 1) {
      upfrontHistoryEntry = history[0];
      upfrontPaid = roundMoney(history[0].amount);
      subsequentHistoryEntries = history.slice(1);
      subsequentPaid = roundMoney(
        subsequentHistoryEntries.reduce((sum, p) => sum + p.amount, 0)
      );
    } else {
      upfrontPaid = roundMoney(sale.cashReceivedNow || 0);
      subsequentPaid = sumCollTxs;
    }
  } else if (
    history.length > 1 &&
    roundMoney(sale.cashReceivedNow || 0) <= roundMoney(history[0].amount) + 0.05
  ) {
    upfrontHistoryEntry = history[0];
    upfrontPaid = roundMoney(history[0].amount);
    subsequentHistoryEntries = history.slice(1);
    subsequentPaid = roundMoney(
      subsequentHistoryEntries.reduce((sum, p) => sum + p.amount, 0)
    );
  } else {
    upfrontPaid = getSalePaymentTotals(sale).totalPaid;
    upfrontHistoryEntry = history[0];
    subsequentHistoryEntries = [];
    subsequentPaid = 0;
  }

  let upfrontPaymentMode: 'CASH' | 'BANK_UPI' | 'WALLET' | undefined =
    upfrontHistoryEntry?.paymentMode;
  if (!upfrontPaymentMode && upfrontCashSaleTxs.length > 0) {
    const ch = upfrontCashSaleTxs[0].paymentMode;
    upfrontPaymentMode = ch === 'WALLET' ? 'WALLET' : ch === 'BANK_UPI' ? 'BANK_UPI' : 'CASH';
  }

  return {
    upfrontPaid,
    subsequentPaid,
    upfrontHistoryEntry,
    subsequentHistoryEntries,
    upfrontCashSaleTxs,
    subsequentCollectionTxs,
    upfrontPaymentMode,
  };
}

function makeTimeLabel(): string {
  return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

function addBackToStockLots(
  stockLots: StockLot[],
  allocations: Array<{ lotId: string; weightKg: number; bagsCount?: number }>
): StockLot[] {
  const restoreMap = new Map<string, { weightKg: number; bagsCount: number }>();
  for (const alloc of allocations) {
    const prev = restoreMap.get(alloc.lotId) || { weightKg: 0, bagsCount: 0 };
    restoreMap.set(alloc.lotId, {
      weightKg: prev.weightKg + Math.max(0, alloc.weightKg),
      bagsCount: prev.bagsCount + Math.max(0, alloc.bagsCount || 0),
    });
  }

  return stockLots.map((lot) => {
    const add = restoreMap.get(lot.id);
    if (!add) return lot;
    const nextWeight = Math.round((lot.remainingWeightKg + add.weightKg) * 100) / 100;
    const nextBags = Math.max(0, lot.remainingBags + add.bagsCount);
    return {
      ...lot,
      remainingWeightKg: nextWeight,
      remainingBags: nextBags,
      initialWeightKg: Math.max(lot.initialWeightKg, nextWeight),
      initialBags: Math.max(lot.initialBags, nextBags),
    };
  });
}

function recalculateSalesForEditedLot(
  buyerSales: BuyerSale[],
  editedLot: StockLot
): BuyerSale[] {
  return buyerSales.map((sale) => {
    const items = sale.items || [];
    let touched = false;

    const nextItems = items.map((item) => {
      if (!item.lotAllocations || item.lotAllocations.length === 0) return item;
      const hasLot = item.lotAllocations.some((a) => a.lotId === editedLot.id);
      if (!hasLot) return item;

      touched = true;
      const nextAllocs = item.lotAllocations.map((a) =>
        a.lotId === editedLot.id
          ? {
              ...a,
              purchaseRatePerKg: editedLot.ratePerKg,
              lotLabel: `${editedLot.invoiceNo} · ${editedLot.farmerName}`,
            }
          : a
      );

      const calc = calculateLotSaleProfit(nextAllocs, item.ratePerKg);
      return {
        ...item,
        costBasisPerKg: calc.weightedCostPerKg,
        lineTotal: calc.totalRevenue,
        lineGrossProfit: calc.grossProfit,
        lotAllocations: nextAllocs,
      };
    });

    if (!touched) return sale;

    const totalAmount = nextItems.reduce((acc, it) => acc + it.lineTotal, 0);
    const grossProfit = nextItems.reduce((acc, it) => acc + it.lineGrossProfit, 0);
    const totalKg = nextItems.reduce((acc, it) => acc + it.netWeightKg, 0);
    const effectiveCostBasis =
      totalKg > 0 ? Math.round(((totalAmount - grossProfit) / totalKg) * 100) / 100 : sale.costBasisPerKg;

    return {
      ...sale,
      items: nextItems,
      totalAmount,
      creditAmount: sale.buyerAdvanceId && (sale.buyerAdvanceAppliedAmount || 0) > 0 ? 0 : totalAmount,
      grossProfit,
      costBasisPerKg: effectiveCostBasis,
    };
  });
}

/**
 * Pure state-transition function for editing an existing FarmerPurchase.
 * Recalculates purchase totals, payables, linked StockLot, variety WAC/stock,
 * drawer/bank cash balances, cash transactions, and downstream lot-linked sales profit.
 */
export function applyPurchaseEdit(
  state: LedgerEditableState,
  input: PurchaseEditInput
): LedgerEditResult {
  const oldPurchase = state.farmerPurchases.find((p) => p.id === input.id);
  if (!oldPurchase) {
    return { success: false, message: 'Purchase record not found.' };
  }

  const cleanFarmerName = input.farmerName.trim() || 'Market Supplier';
  if (!input.date.trim()) {
    return { success: false, message: 'Purchase date is required.' };
  }

  const targetVariety = state.varieties.find((v) => v.id === input.varietyId);
  if (!targetVariety) {
    return { success: false, message: 'Selected chilli variety was not found.' };
  }

  const cleanWeightKg = Math.round(Math.max(0, input.netWeightKg) * 1000) / 1000;
  const cleanRate = Math.max(0, input.ratePerKg);
  const cleanBags = Math.max(0, Math.round(input.bagsCount || 0));
  const cleanLabor = Math.max(0, Math.round((input.unloadingLaborFee || 0) * 100) / 100);
  const cleanScale = Math.max(0, Math.round((input.weighScaleFee || 0) * 100) / 100);

  if (cleanWeightKg <= 0) {
    return { success: false, message: 'Weight (kg) must be greater than zero.' };
  }
  if (!Number.isFinite(input.ratePerKg) || input.ratePerKg < 0) {
    return { success: false, message: 'Rate per kg must be 0 or greater.' };
  }

  const totalGrossAmount = Math.round(cleanWeightKg * cleanRate * 100) / 100;
  const netTotalPayable = Math.max(0, Math.round((totalGrossAmount - cleanLabor - cleanScale) * 100) / 100);
  const hasExplicitUpfront = typeof input.upfrontCashPaid === 'number' && !input.buyerAdvanceId;
  const purPaymentSplit = hasExplicitUpfront
    ? splitPurchasePayments(oldPurchase, state.cashTransactions)
    : null;
  const subsequentPaidForUpfrontMode = purPaymentSplit ? purPaymentSplit.subsequentPaid : 0;

  if (hasExplicitUpfront && netTotalPayable < subsequentPaidForUpfrontMode - 0.01) {
    return {
      success: false,
      message: `New net payable (Rs. ${netTotalPayable.toLocaleString('en-LK')}) cannot be less than Rs. ${subsequentPaidForUpfrontMode.toLocaleString('en-LK')} in pay-later settlements already paid.`,
    };
  }

  const requestedUpfrontOrTotal = hasExplicitUpfront
    ? roundMoney(Math.max(0, input.upfrontCashPaid!))
    : Math.min(netTotalPayable, Math.max(0, Math.round((input.cashPaidTotal || 0) * 100) / 100));

  if (
    hasExplicitUpfront &&
    roundMoney(requestedUpfrontOrTotal + subsequentPaidForUpfrontMode) > netTotalPayable + 0.01
  ) {
    return {
      success: false,
      message: `Upfront cash paid (Rs. ${requestedUpfrontOrTotal.toLocaleString('en-LK')}) plus Rs. ${subsequentPaidForUpfrontMode.toLocaleString('en-LK')} in subsequent settlements exceeds net payable (Rs. ${netTotalPayable.toLocaleString('en-LK')}).`,
    };
  }

  const actualCashPaid = requestedUpfrontOrTotal;
  const combinedTotalPaid = hasExplicitUpfront
    ? roundMoney(actualCashPaid + subsequentPaidForUpfrontMode)
    : actualCashPaid;
  const unpaidPayable = Math.max(0, roundMoney(netTotalPayable - combinedTotalPaid));
  const paymentStatus: FarmerPurchase['paymentStatus'] =
    unpaidPayable <= 0.01 ? 'PAID' : combinedTotalPaid > 0 ? 'PARTIAL' : 'PAY_LATER';

  // Check linked StockLot
  const linkedLot = state.stockLots.find((l) => l.purchaseId === oldPurchase.id);
  let nextStockLots = [...state.stockLots];
  let nextBuyerSales = [...state.buyerSales];

  if (linkedLot) {
    const soldWeight = Math.max(
      0,
      Math.round((linkedLot.initialWeightKg - linkedLot.remainingWeightKg) * 100) / 100
    );
    const soldBags = Math.max(0, linkedLot.initialBags - linkedLot.remainingBags);

    if (linkedLot.varietyId !== targetVariety.id && soldWeight > 0.01) {
      return {
        success: false,
        message: `Cannot change variety because ${soldWeight} kg from this batch has already been sold.`,
      };
    }

    if (cleanWeightKg < soldWeight - 0.01) {
      return {
        success: false,
        message: `Weight cannot be less than ${soldWeight} kg already sold from this batch.`,
      };
    }

    const nextRemainingWeight = Math.max(
      0,
      Math.round((cleanWeightKg - soldWeight) * 100) / 100
    );
    const nextRemainingBags =
      nextRemainingWeight <= 0 ? 0 : Math.max(0, cleanBags - soldBags);

    const updatedLot: StockLot = {
      ...linkedLot,
      date: input.date,
      farmerName: cleanFarmerName,
      varietyId: targetVariety.id,
      varietyName: targetVariety.name,
      ratePerKg: cleanRate,
      initialBags: cleanBags,
      remainingBags: nextRemainingBags,
      initialWeightKg: cleanWeightKg,
      remainingWeightKg: nextRemainingWeight,
    };

    nextStockLots = nextStockLots.map((l) => (l.id === linkedLot.id ? updatedLot : l));

    if (
      linkedLot.ratePerKg !== updatedLot.ratePerKg ||
      linkedLot.farmerName !== updatedLot.farmerName
    ) {
      nextBuyerSales = recalculateSalesForEditedLot(nextBuyerSales, updatedLot);
    }
  } else {
    // Legacy/unlinked purchase without a StockLot: adjust stock lots by weight delta
    const sameVariety = oldPurchase.varietyId === targetVariety.id;
    const oldBags = Math.max(0, oldPurchase.bagsCount || 0);
    if (sameVariety) {
      const deltaKg = Math.round((cleanWeightKg - oldPurchase.netWeightKg) * 100) / 100;
      const deltaBags = cleanBags - oldBags;
      if (deltaKg > 0) {
        const extraLot: StockLot = {
          id: `lot-edit-${Date.now()}`,
          purchaseId: oldPurchase.id,
          invoiceNo: oldPurchase.invoiceNo,
          date: input.date,
          time: makeTimeLabel(),
          farmerName: cleanFarmerName,
          varietyId: targetVariety.id,
          varietyName: targetVariety.name,
          ratePerKg: cleanRate,
          initialBags: Math.max(0, deltaBags),
          remainingBags: Math.max(0, deltaBags),
          initialWeightKg: deltaKg,
          remainingWeightKg: deltaKg,
        };
        nextStockLots = [extraLot, ...nextStockLots];
      } else if (deltaKg < 0) {
        const reduceKg = Math.abs(deltaKg);
        const availKg = nextStockLots
          .filter((l) => l.varietyId === targetVariety.id && l.remainingWeightKg > 0)
          .reduce((acc, l) => acc + l.remainingWeightKg, 0);
        if (availKg < reduceKg - 0.01) {
          return {
            success: false,
            message: `Cannot reduce weight by ${reduceKg} kg because only ${availKg} kg remains in ${targetVariety.name} warehouse stock.`,
          };
        }
        const allocs = allocateFifoFromStockLots(
          nextStockLots,
          targetVariety.id,
          reduceKg,
          Math.max(0, -deltaBags)
        );
        nextStockLots = deductFromStockLots(nextStockLots, allocs);
      }
    } else {
      // Deduct old variety weight, add new variety lot
      const availOld = nextStockLots
        .filter((l) => l.varietyId === oldPurchase.varietyId && l.remainingWeightKg > 0)
        .reduce((acc, l) => acc + l.remainingWeightKg, 0);
      if (availOld < oldPurchase.netWeightKg - 0.01) {
        return {
          success: false,
          message: `Cannot change variety because part of the previous ${oldPurchase.varietyName} stock has already been sold.`,
        };
      }
      const dedOld = allocateFifoFromStockLots(
        nextStockLots,
        oldPurchase.varietyId,
        oldPurchase.netWeightKg,
        oldBags
      );
      nextStockLots = deductFromStockLots(nextStockLots, dedOld);
      nextStockLots = [
        {
          id: `lot-edit-${Date.now()}`,
          purchaseId: oldPurchase.id,
          invoiceNo: oldPurchase.invoiceNo,
          date: input.date,
          time: makeTimeLabel(),
          farmerName: cleanFarmerName,
          varietyId: targetVariety.id,
          varietyName: targetVariety.name,
          ratePerKg: cleanRate,
          initialBags: cleanBags,
          remainingBags: cleanBags,
          initialWeightKg: cleanWeightKg,
          remainingWeightKg: cleanWeightKg,
        },
        ...nextStockLots,
      ];
    }
  }

  // Related CashTransaction lookup (in upfront mode, only reconcile upfront payouts & preserve subsequent pay-later settlements)
  const subsequentSettlementTxs = purPaymentSplit ? purPaymentSplit.subsequentSettlementTxs : [];
  const relatedTxs = purPaymentSplit
    ? purPaymentSplit.upfrontPayoutTxs
    : state.cashTransactions.filter(
        (t) => t.relatedEntityId === oldPurchase.id && t.type === 'FARMER_PAYOUT'
      );

  // Cash, Bank & Wallet adjustments (supports switching location, Loan Money split, and Buyer Advance Fund)
  let nextBuyerAdvances = state.buyerAdvances ? [...state.buyerAdvances] : undefined;
  let nextBuyerAdvanceMovements = state.buyerAdvanceMovements
    ? [...state.buyerAdvanceMovements]
    : undefined;
  let nextBuyerAdvanceCash = state.buyerAdvanceCashByLocation
    ? { ...state.buyerAdvanceCashByLocation }
    : undefined;

  let restoredDrawer = roundMoney(state.drawerCash);
  let restoredBank = roundMoney(state.bankBalance);
  let restoredWallet = roundMoney(state.walletBalance);
  let workingLoanCash: LoanCashByLocation = clampLoanCashByLocation(
    { DRAWER: restoredDrawer, BANK: restoredBank, WALLET: restoredWallet },
    state.loanCashByLocation
  );

  // If the prior purchase was paid from a Buyer Advance Fund, reverse that advance deduction cleanly first
  const oldBuyerAdvPaid = roundMoney(oldPurchase.buyerAdvancePaid || 0);
  const wasOldBuyerAdv = Boolean(oldPurchase.buyerAdvanceId && oldBuyerAdvPaid > 0);
  if (wasOldBuyerAdv && nextBuyerAdvances && nextBuyerAdvanceMovements) {
    const rev = applyReversePurchaseBuyerAdvance(
      {
        balances: { DRAWER: restoredDrawer, BANK: restoredBank, WALLET: restoredWallet },
        loanCashByLocation: workingLoanCash,
        buyerAdvanceCashByLocation: nextBuyerAdvanceCash,
        buyerAdvances: nextBuyerAdvances,
        buyerAdvanceMovements: nextBuyerAdvanceMovements,
        cashTransactions: state.cashTransactions,
      },
      {
        advanceId: oldPurchase.buyerAdvanceId!,
        amount: oldBuyerAdvPaid,
        purchaseId: oldPurchase.id,
      }
    );
    restoredDrawer = rev.balances.DRAWER;
    restoredBank = rev.balances.BANK;
    restoredWallet = rev.balances.WALLET;
    workingLoanCash = rev.loanCashByLocation || workingLoanCash;
    nextBuyerAdvanceCash = rev.buyerAdvanceCashByLocation;
    nextBuyerAdvances = rev.buyerAdvances;
    nextBuyerAdvanceMovements = rev.buyerAdvanceMovements;
  }

  const balances: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', number> = {
    CASH_DRAWER: restoredDrawer,
    BANK_UPI: restoredBank,
    WALLET: restoredWallet,
  };
  const nextLoanCash = workingLoanCash;
  const locationLabels: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', string> = {
    CASH_DRAWER: 'Drawer',
    BANK_UPI: 'Bank Account',
    WALLET: 'Wallet',
  };

  const oldPaid = wasOldBuyerAdv
    ? 0
    : purPaymentSplit
    ? purPaymentSplit.upfrontPaid
    : roundMoney(oldPurchase.netCashPaidToFarmer || 0);
  const recordedOldMode =
    relatedTxs.length >= 1
      ? relatedTxs[0].paymentMode
      : oldPaid > 0
      ? oldPurchase.paymentMode
      : undefined;

  if (oldPaid > 0 && !recordedOldMode) {
    return {
      success: false,
      message: `Cannot edit cash payout on ${oldPurchase.invoiceNo} because the original payment location was not recorded.`,
    };
  }

  let nextCashTransactions = wasOldBuyerAdv
    ? state.cashTransactions.filter(
        (t) => !(t.relatedEntityId === oldPurchase.id && t.type === 'FARMER_PAYOUT')
      )
    : [...state.cashTransactions];

  let nextOwnCashPaid = 0;
  let nextLoanMoneyPaid = 0;
  let nextBuyerAdvanceId: string | undefined = undefined;
  let nextBuyerAdvancePaid = 0;
  let finalPayMode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | undefined = input.paymentMode;

  const bagsNote = cleanBags > 0 ? `${cleanBags} sacks / ` : '';
  const updatedDesc = `Farmer purchase payout to ${cleanFarmerName} (${bagsNote}${cleanWeightKg} kg ${targetVariety.name} · ${oldPurchase.invoiceNo})`;

  if (input.buyerAdvanceId && actualCashPaid > 0) {
    // Refund any old non-advance cash payouts on this purchase first
    if (oldPaid > 0) {
      if (relatedTxs.length > 0) {
        for (const tx of relatedTxs) {
          balances[tx.paymentMode] = roundMoney(balances[tx.paymentMode] + tx.amount);
          const txLoc = channelToLocation(tx.paymentMode);
          if (typeof tx.loanMoneyPortion === 'number' && tx.loanMoneyPortion > 0) {
            nextLoanCash[txLoc] = roundMoney(nextLoanCash[txLoc] + tx.loanMoneyPortion);
          }
        }
      } else if (recordedOldMode) {
        balances[recordedOldMode] = roundMoney(balances[recordedOldMode] + oldPaid);
        if (oldPurchase.loanMoneyPaid && oldPurchase.loanMoneyPaid > 0) {
          const oldLoc = channelToLocation(recordedOldMode);
          nextLoanCash[oldLoc] = roundMoney(nextLoanCash[oldLoc] + oldPurchase.loanMoneyPaid);
        }
      }
      nextCashTransactions = nextCashTransactions.filter(
        (t) => !(t.relatedEntityId === oldPurchase.id && t.type === 'FARMER_PAYOUT')
      );
    }

    const spendRes = applySpendBuyerAdvanceOnPurchase(
      {
        balances: {
          DRAWER: balances.CASH_DRAWER,
          BANK: balances.BANK_UPI,
          WALLET: balances.WALLET,
        },
        loanCashByLocation: nextLoanCash,
        buyerAdvanceCashByLocation: nextBuyerAdvanceCash,
        buyerAdvances: nextBuyerAdvances || [],
        buyerAdvanceMovements: nextBuyerAdvanceMovements || [],
        cashTransactions: nextCashTransactions,
      },
      {
        advanceId: input.buyerAdvanceId,
        amount: actualCashPaid,
        purchaseId: oldPurchase.id,
        date: input.date,
        time: makeTimeLabel(),
        notes: `${cleanFarmerName} · ${cleanWeightKg} kg ${targetVariety.name} (${oldPurchase.invoiceNo})`,
      }
    );
    if (!spendRes.success || !spendRes.nextState || !spendRes.advance) {
      return {
        success: false,
        message: spendRes.message || 'Could not apply Buyer Advance Fund to this purchase.',
      };
    }

    balances.CASH_DRAWER = spendRes.nextState.balances.DRAWER;
    balances.BANK_UPI = spendRes.nextState.balances.BANK;
    balances.WALLET = spendRes.nextState.balances.WALLET;
    nextBuyerAdvanceCash = spendRes.nextState.buyerAdvanceCashByLocation;
    nextBuyerAdvances = spendRes.nextState.buyerAdvances;
    nextBuyerAdvanceMovements = spendRes.nextState.buyerAdvanceMovements;
    nextBuyerAdvanceId = spendRes.advance.id;
    nextBuyerAdvancePaid = actualCashPaid;
    finalPayMode = locationToChannel(spendRes.advance.location);

    nextCashTransactions = [
      {
        id: `tx-edit-${Date.now()}`,
        date: input.date,
        time: makeTimeLabel(),
        type: 'FARMER_PAYOUT',
        category: 'Farmer Cash Purchase (Buyer Advance)',
        amount: actualCashPaid,
        description: `${updatedDesc} · Buyer Advance: ${spendRes.advance.buyerName}`,
        paymentMode: finalPayMode,
        relatedEntityId: oldPurchase.id,
        ownCashPortion: 0,
        loanMoneyPortion: 0,
        buyerAdvancePortion: actualCashPaid,
      },
      ...nextCashTransactions.filter(
        (t) => !(t.relatedEntityId === oldPurchase.id && t.type === 'FARMER_PAYOUT')
      ),
    ];
  } else {
    if (actualCashPaid > 0 && !input.paymentMode) {
      return {
        success: false,
        message: 'Please select a payment location (Drawer, Bank Account, or Wallet).',
      };
    }

    const targetPayMode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | undefined =
      input.paymentMode || recordedOldMode;
    const oldMode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | undefined =
      recordedOldMode || targetPayMode;
    const cashDelta = roundMoney(actualCashPaid - oldPaid);
    const totalRelatedPaid = wasOldBuyerAdv
      ? 0
      : roundMoney(relatedTxs.reduce((acc, t) => acc + t.amount, 0));

    if (!wasOldBuyerAdv && relatedTxs.length > 1 && Math.abs(totalRelatedPaid - oldPaid) <= 0.05) {
      const needsReconcile = cashDelta !== 0 || (actualCashPaid > 0 && oldMode !== targetPayMode);
      if (needsReconcile) {
        for (const tx of relatedTxs) {
          balances[tx.paymentMode] = roundMoney(balances[tx.paymentMode] + tx.amount);
          const txLoc = channelToLocation(tx.paymentMode);
          if (typeof tx.loanMoneyPortion === 'number' && tx.loanMoneyPortion > 0) {
            nextLoanCash[txLoc] = roundMoney(nextLoanCash[txLoc] + tx.loanMoneyPortion);
          }
        }
        if (actualCashPaid > 0 && targetPayMode) {
          const targetLoc = channelToLocation(targetPayMode);
          const targetLoan = nextLoanCash[targetLoc];
          const targetAdv = roundMoney(nextBuyerAdvanceCash?.[targetLoc] ?? 0);
          const targetOwn = getOwnCashAtLocation(balances[targetPayMode], targetLoan, targetAdv);
          const split = computeLoanCoveredPaymentSplit({
            locationLabel: locationLabels[targetPayMode],
            ownCash: targetOwn,
            loanCash: targetLoan,
            amount: actualCashPaid,
            coverShortfallFromLoan: Boolean(input.coverShortfallFromLoan),
            payFullyFromLoan: Boolean(input.payFullyFromLoan),
          });
          if (!split.ok) {
            return {
              success: false,
              message: split.message || `Insufficient ${locationLabels[targetPayMode]} balance.`,
            };
          }
          nextOwnCashPaid = split.ownCashPaid;
          nextLoanMoneyPaid = split.loanMoneyPaid;
          balances[targetPayMode] = roundMoney(Math.max(0, balances[targetPayMode] - actualCashPaid));
          nextLoanCash[targetLoc] = roundMoney(Math.max(0, nextLoanCash[targetLoc] - split.loanMoneyPaid));
        }

        nextCashTransactions = purPaymentSplit
          ? nextCashTransactions.filter(
              (t) =>
                !(
                  t.relatedEntityId === oldPurchase.id &&
                  t.type === 'FARMER_PAYOUT' &&
                  t.category !== 'Farmer Pay-Later Settlement'
                )
            )
          : nextCashTransactions.filter(
              (t) => !(t.relatedEntityId === oldPurchase.id && t.type === 'FARMER_PAYOUT')
            );
        if (actualCashPaid > 0 && targetPayMode) {
          nextCashTransactions = [
            {
              id: `tx-edit-${Date.now()}`,
              date: input.date,
              time: makeTimeLabel(),
              type: 'FARMER_PAYOUT',
              category: 'Farmer Cash Purchase',
              amount: actualCashPaid,
              description: updatedDesc,
              paymentMode: targetPayMode,
              relatedEntityId: oldPurchase.id,
              ownCashPortion: nextOwnCashPaid,
              loanMoneyPortion: nextLoanMoneyPaid,
            },
            ...nextCashTransactions,
          ];
        }
      } else {
        nextLoanMoneyPaid = roundMoney(
          relatedTxs.reduce((s, t) => s + (t.loanMoneyPortion || 0), 0)
        );
        nextOwnCashPaid = roundMoney(Math.max(0, actualCashPaid - nextLoanMoneyPaid));
      }
    } else {
      const oldLoanFromTx =
        !wasOldBuyerAdv && relatedTxs.length === 1 && typeof relatedTxs[0].loanMoneyPortion === 'number'
          ? roundMoney(relatedTxs[0].loanMoneyPortion)
          : !wasOldBuyerAdv && !purPaymentSplit && typeof oldPurchase.loanMoneyPaid === 'number'
          ? roundMoney(oldPurchase.loanMoneyPaid)
          : !wasOldBuyerAdv && purPaymentSplit && relatedTxs.length === 0
          ? roundMoney(
              Math.max(
                0,
                (oldPurchase.loanMoneyPaid || 0) -
                  subsequentSettlementTxs.reduce((s, t) => s + (t.loanMoneyPortion || 0), 0)
              )
            )
          : 0;
      const oldOwnFromTx = roundMoney(Math.max(0, oldPaid - oldLoanFromTx));

      if (oldPaid > 0 && oldMode && relatedTxs.length <= 1 && (actualCashPaid === 0 || oldMode !== targetPayMode)) {
        const oldLoc = channelToLocation(oldMode);
        balances[oldMode] = roundMoney(balances[oldMode] + oldPaid);
        if (oldLoanFromTx > 0) {
          nextLoanCash[oldLoc] = roundMoney(nextLoanCash[oldLoc] + oldLoanFromTx);
        }
        if (actualCashPaid > 0 && targetPayMode) {
          const targetLoc = channelToLocation(targetPayMode);
          const targetLoan = nextLoanCash[targetLoc];
          const targetAdv = roundMoney(nextBuyerAdvanceCash?.[targetLoc] ?? 0);
          const targetOwn = getOwnCashAtLocation(balances[targetPayMode], targetLoan, targetAdv);
          const split = computeLoanCoveredPaymentSplit({
            locationLabel: locationLabels[targetPayMode],
            ownCash: targetOwn,
            loanCash: targetLoan,
            amount: actualCashPaid,
            coverShortfallFromLoan: Boolean(input.coverShortfallFromLoan),
            payFullyFromLoan: Boolean(input.payFullyFromLoan),
          });
          if (!split.ok) {
            return {
              success: false,
              message: split.message || `Insufficient ${locationLabels[targetPayMode]} balance.`,
            };
          }
          nextOwnCashPaid = split.ownCashPaid;
          nextLoanMoneyPaid = split.loanMoneyPaid;
          balances[targetPayMode] = roundMoney(Math.max(0, balances[targetPayMode] - actualCashPaid));
          nextLoanCash[targetLoc] = roundMoney(Math.max(0, nextLoanCash[targetLoc] - split.loanMoneyPaid));
        }
      } else if (cashDelta > 0 && targetPayMode) {
        const targetLoc = channelToLocation(targetPayMode);
        const targetLoan = nextLoanCash[targetLoc];
        const targetAdv = roundMoney(nextBuyerAdvanceCash?.[targetLoc] ?? 0);
        const targetOwn = getOwnCashAtLocation(balances[targetPayMode], targetLoan, targetAdv);
        const split = computeLoanCoveredPaymentSplit({
          locationLabel: locationLabels[targetPayMode],
          ownCash: targetOwn,
          loanCash: targetLoan,
          amount: cashDelta,
          coverShortfallFromLoan: Boolean(input.coverShortfallFromLoan),
          payFullyFromLoan: Boolean(input.payFullyFromLoan),
        });
        if (!split.ok) {
          return {
            success: false,
            message: split.message || `Insufficient ${locationLabels[targetPayMode]} balance.`,
          };
        }
        nextOwnCashPaid = roundMoney(oldOwnFromTx + split.ownCashPaid);
        nextLoanMoneyPaid = roundMoney(oldLoanFromTx + split.loanMoneyPaid);
        balances[targetPayMode] = roundMoney(balances[targetPayMode] - cashDelta);
        nextLoanCash[targetLoc] = roundMoney(Math.max(0, nextLoanCash[targetLoc] - split.loanMoneyPaid));
      } else if (cashDelta < 0 && targetPayMode) {
        const refund = roundMoney(Math.abs(cashDelta));
        const targetLoc = channelToLocation(targetPayMode);
        const refundToLoan = roundMoney(Math.min(oldLoanFromTx, refund));
        balances[targetPayMode] = roundMoney(balances[targetPayMode] + refund);
        if (refundToLoan > 0) {
          nextLoanCash[targetLoc] = roundMoney(nextLoanCash[targetLoc] + refundToLoan);
        }
        nextLoanMoneyPaid = roundMoney(Math.max(0, oldLoanFromTx - refundToLoan));
        nextOwnCashPaid = roundMoney(Math.max(0, actualCashPaid - nextLoanMoneyPaid));
      } else {
        nextOwnCashPaid = oldOwnFromTx;
        nextLoanMoneyPaid = oldLoanFromTx;
      }

      if (actualCashPaid === 0) {
        nextOwnCashPaid = 0;
        nextLoanMoneyPaid = 0;
        nextCashTransactions = purPaymentSplit
          ? nextCashTransactions.filter(
              (t) =>
                !(
                  t.relatedEntityId === oldPurchase.id &&
                  (t.category !== 'Farmer Pay-Later Settlement' || t.type !== 'FARMER_PAYOUT') &&
                  t.type !== 'FARMER_PAYOUT'
                )
            )
          : nextCashTransactions.filter((t) => t.relatedEntityId !== oldPurchase.id);
        if (purPaymentSplit) {
          // Keep Farmer Pay-Later Settlement transactions intact; remove only upfront payout / edit refund txs
          nextCashTransactions = state.cashTransactions.filter(
            (t) =>
              t.relatedEntityId !== oldPurchase.id ||
              (t.type === 'FARMER_PAYOUT' && t.category === 'Farmer Pay-Later Settlement')
          );
        }
      } else if (!wasOldBuyerAdv && relatedTxs.length === 1 && targetPayMode) {
        const targetTxId = relatedTxs[0].id;
        nextCashTransactions = nextCashTransactions.map((t) =>
          t.id === targetTxId
            ? {
                ...t,
                date: input.date,
                amount: actualCashPaid,
                paymentMode: targetPayMode,
                description: updatedDesc,
                ownCashPortion: nextOwnCashPaid,
                loanMoneyPortion: nextLoanMoneyPaid,
              }
            : t
        );
      } else if (targetPayMode && (wasOldBuyerAdv || (relatedTxs.length === 0 && (oldPaid === 0 || oldMode !== targetPayMode)))) {
        nextCashTransactions = [
          {
            id: `tx-edit-${Date.now()}`,
            date: input.date,
            time: makeTimeLabel(),
            type: 'FARMER_PAYOUT',
            category: 'Farmer Cash Purchase',
            amount: actualCashPaid,
            description: updatedDesc,
            paymentMode: targetPayMode,
            relatedEntityId: oldPurchase.id,
            ownCashPortion: nextOwnCashPaid,
            loanMoneyPortion: nextLoanMoneyPaid,
          },
          ...nextCashTransactions,
        ];
      } else if (cashDelta !== 0 && targetPayMode) {
        nextCashTransactions = [
          {
            id: `tx-edit-${Date.now()}`,
            date: input.date,
            time: makeTimeLabel(),
            type: cashDelta > 0 ? 'FARMER_PAYOUT' : 'CAPITAL_IN',
            category: cashDelta > 0 ? 'Purchase Edit Payout' : 'Purchase Edit Refund',
            amount: Math.abs(cashDelta),
            description: `${cashDelta > 0 ? 'Additional payout' : 'Refund'} on editing ${oldPurchase.invoiceNo} (${cleanFarmerName})`,
            paymentMode: targetPayMode,
            relatedEntityId: oldPurchase.id,
          },
          ...nextCashTransactions,
        ];
      }
    }
    finalPayMode = targetPayMode;
  }

  const nextDrawerCash = balances.CASH_DRAWER;
  const nextBankBalance = balances.BANK_UPI;
  const nextWalletBalance = balances.WALLET;

  const subsequentLoanPaidTotal = purPaymentSplit
    ? roundMoney(
        subsequentSettlementTxs.reduce((sum, t) => sum + (t.loanMoneyPortion || 0), 0)
      )
    : 0;
  const subsequentOwnPaidTotal = purPaymentSplit
    ? roundMoney(Math.max(0, subsequentPaidForUpfrontMode - subsequentLoanPaidTotal))
    : 0;

  const updatedPurchase: FarmerPurchase = {
    ...oldPurchase,
    date: input.date,
    farmerName: cleanFarmerName,
    phone: input.phone.trim(),
    village: input.village.trim(),
    varietyId: targetVariety.id,
    varietyName: targetVariety.name,
    bagsCount: cleanBags,
    grossWeightKg: cleanWeightKg,
    tarePerBagKg: 0,
    netWeightKg: cleanWeightKg,
    ratePerKg: cleanRate,
    totalGrossAmount,
    unloadingLaborFee: cleanLabor,
    weighScaleFee: cleanScale,
    netCashPaidToFarmer: combinedTotalPaid,
    paymentStatus,
    unpaidPayableToFarmer: unpaidPayable,
    paymentDueDate: unpaidPayable > 0 ? (input.paymentDueDate || input.date) : input.date,
    paymentSettledDate:
      unpaidPayable <= 0.01 ? (oldPurchase.paymentSettledDate || input.date) : undefined,
    paymentMode:
      actualCashPaid > 0
        ? finalPayMode
        : subsequentSettlementTxs[0]?.paymentMode || undefined,
    ownCashPaid: roundMoney(nextOwnCashPaid + subsequentOwnPaidTotal),
    loanMoneyPaid: roundMoney(nextLoanMoneyPaid + subsequentLoanPaidTotal),
    buyerAdvanceId: nextBuyerAdvanceId,
    buyerAdvancePaid: nextBuyerAdvancePaid > 0 ? nextBuyerAdvancePaid : undefined,
    notes: input.notes?.trim() || undefined,
  };

  const nextFarmerPurchases = state.farmerPurchases.map((p) =>
    p.id === oldPurchase.id ? updatedPurchase : p
  );

  const nextVarieties = state.varieties.map((v) =>
    summarizeVarietyStockFromLots(v, nextStockLots)
  );

  return {
    success: true,
    message: `Updated purchase ${oldPurchase.invoiceNo} and recalculated stock & balances.`,
    nextState: {
      varieties: nextVarieties,
      stockLots: nextStockLots,
      farmerPurchases: nextFarmerPurchases,
      buyerSales: nextBuyerSales,
      cashTransactions: nextCashTransactions,
      drawerCash: nextDrawerCash,
      bankBalance: nextBankBalance,
      walletBalance: nextWalletBalance,
      loanCashByLocation: nextLoanCash,
      ...(nextBuyerAdvances ? { buyerAdvances: nextBuyerAdvances } : {}),
      ...(nextBuyerAdvanceMovements ? { buyerAdvanceMovements: nextBuyerAdvanceMovements } : {}),
      ...(nextBuyerAdvanceCash ? { buyerAdvanceCashByLocation: nextBuyerAdvanceCash } : {}),
    },
  };
}

/**
 * Pure state-transition function for editing an existing BuyerSale.
 * Restores/re-allocates stock lots, recalculates line totals, exact gross profit,
 * buyer receivables, payment history, cash/bank balances, and variety inventory.
 */
export function applySaleEdit(
  state: LedgerEditableState,
  input: SaleEditInput
): LedgerEditResult {
  const oldSale = state.buyerSales.find((s) => s.id === input.id);
  if (!oldSale) {
    return { success: false, message: 'Sale record not found.' };
  }

  if (!input.buyerName.trim()) {
    return { success: false, message: 'Buyer name is required.' };
  }
  if (!input.date.trim()) {
    return { success: false, message: 'Sale date is required.' };
  }
  if (!input.items || input.items.length === 0) {
    return { success: false, message: 'At least one chilli item is required.' };
  }

  for (const item of input.items) {
    const v = state.varieties.find((varObj) => varObj.id === item.varietyId);
    if (!v) {
      return { success: false, message: 'Selected chilli variety was not found.' };
    }
    if (!(item.netWeightKg > 0)) {
      return { success: false, message: `Weight (kg) for ${v.name} must be greater than zero.` };
    }
    if (!(item.ratePerKg > 0)) {
      return { success: false, message: `Selling rate (Rs./kg) for ${v.name} must be greater than zero.` };
    }
  }

  const oldItems: SaleItem[] =
    oldSale.items && oldSale.items.length > 0
      ? oldSale.items
      : [
          {
            varietyId: oldSale.varietyId,
            varietyName: oldSale.varietyName,
            bagsCount: oldSale.bagsCount,
            netWeightKg: oldSale.netWeightKg,
            ratePerKg: oldSale.ratePerKg,
            costBasisPerKg: oldSale.costBasisPerKg,
            lineTotal: oldSale.totalAmount,
            lineGrossProfit: oldSale.grossProfit,
          },
        ];

  let workingLots = [...state.stockLots];

  // 1. Restore any lot-allocated quantities from oldSale back into workingLots
  const oldAllocationsToRestore: Array<{ lotId: string; weightKg: number; bagsCount: number }> = [];
  const legacyPoolByVariety = new Map<
    string,
    { remainingKg: number; remainingBags: number; weightedCostSum: number }
  >();

  for (const oldItem of oldItems) {
    if (oldItem.lotAllocations && oldItem.lotAllocations.length > 0) {
      for (const alloc of oldItem.lotAllocations) {
        oldAllocationsToRestore.push({
          lotId: alloc.lotId,
          weightKg: alloc.weightKg,
          bagsCount: alloc.bagsCount || 0,
        });
      }
    } else {
      const prev = legacyPoolByVariety.get(oldItem.varietyId) || {
        remainingKg: 0,
        remainingBags: 0,
        weightedCostSum: 0,
      };
      legacyPoolByVariety.set(oldItem.varietyId, {
        remainingKg: prev.remainingKg + oldItem.netWeightKg,
        remainingBags: prev.remainingBags + Math.max(0, oldItem.bagsCount || 0),
        weightedCostSum: prev.weightedCostSum + oldItem.netWeightKg * oldItem.costBasisPerKg,
      });
    }
  }

  if (oldAllocationsToRestore.length > 0) {
    workingLots = addBackToStockLots(workingLots, oldAllocationsToRestore);
  }

  // 2. Process each new line item against legacy pool + workingLots
  const computedItems: SaleItem[] = [];

  for (const rawItem of input.items) {
    const v = state.varieties.find((varObj) => varObj.id === rawItem.varietyId)!;
    const reqKg = Math.round(rawItem.netWeightKg * 1000) / 1000;
    const reqBags = Math.max(0, Math.round(rawItem.bagsCount || 0));
    const reqRate = rawItem.ratePerKg;

    const legacyPool = legacyPoolByVariety.get(v.id);
    if (legacyPool && legacyPool.remainingKg > 0) {
      // Legacy seed sale line: absorb up to legacyPool.remainingKg at original costBasis
      const legacyAvgCost =
        legacyPool.remainingKg > 0
          ? legacyPool.weightedCostSum / legacyPool.remainingKg
          : v.avgCostPerKg;
      const usedLegacyKg = Math.min(legacyPool.remainingKg, reqKg);
      const usedLegacyBags = Math.min(legacyPool.remainingBags, reqBags);
      legacyPool.remainingKg = Math.round((legacyPool.remainingKg - usedLegacyKg) * 1000) / 1000;
      legacyPool.remainingBags = Math.max(0, legacyPool.remainingBags - usedLegacyBags);
      legacyPool.weightedCostSum = Math.max(
        0,
        legacyPool.weightedCostSum - usedLegacyKg * legacyAvgCost
      );

      const extraKg = Math.round((reqKg - usedLegacyKg) * 1000) / 1000;
      const extraBags = Math.max(0, reqBags - usedLegacyBags);

      let extraCost = 0;
      let extraAllocs: LotAllocation[] = [];

      if (extraKg > 0) {
        const availInLots = workingLots
          .filter((l) => l.varietyId === v.id && l.remainingWeightKg > 0)
          .reduce((acc, l) => acc + l.remainingWeightKg, 0);
        if (availInLots < extraKg - 0.001) {
          return {
            success: false,
            message: `Insufficient ${v.name} stock: need ${extraKg} additional kg, only ${availInLots} kg available.`,
          };
        }
        extraAllocs = allocateFifoFromStockLots(workingLots, v.id, extraKg, extraBags);
        workingLots = deductFromStockLots(workingLots, extraAllocs);
        extraCost = extraAllocs.reduce((acc, a) => acc + a.weightKg * a.purchaseRatePerKg, 0);
      }

      const lineTotal = Math.round(reqKg * reqRate * 100) / 100;
      const totalLineCost = Math.round((usedLegacyKg * legacyAvgCost + extraCost) * 100) / 100;
      const lineGrossProfit = Math.round((lineTotal - totalLineCost) * 100) / 100;
      const costBasisPerKg =
        reqKg > 0 ? Math.round((totalLineCost / reqKg) * 100) / 100 : legacyAvgCost;

      computedItems.push({
        varietyId: v.id,
        varietyName: v.name,
        bagsCount: reqBags,
        netWeightKg: reqKg,
        ratePerKg: reqRate,
        costBasisPerKg,
        lineTotal,
        lineGrossProfit,
        ...(extraAllocs.length > 0 ? { lotAllocations: extraAllocs } : {}),
      });
    } else {
      // Standard lot-tracked allocation
      const availInLots = workingLots
        .filter((l) => l.varietyId === v.id && l.remainingWeightKg > 0)
        .reduce((acc, l) => acc + l.remainingWeightKg, 0);

      if (availInLots < reqKg - 0.01) {
        return {
          success: false,
          message: `Insufficient ${v.name} stock: requested ${reqKg} kg, available ${availInLots} kg.`,
        };
      }

      // Prefer previously allocated lots for this sale if they belong to the same variety
      const preferredIds = Array.from(
        new Set(
          oldItems
            .flatMap((it) => it.lotAllocations || [])
            .map((a) => a.lotId)
        )
      );

      let remainingToPick = reqKg;
      let remainingBagsToPick = reqBags;
      const chosenAllocs: LotAllocation[] = [];

      for (const lotId of preferredIds) {
        if (remainingToPick <= 0) break;
        const lot = workingLots.find((l) => l.id === lotId && l.varietyId === v.id);
        if (!lot || lot.remainingWeightKg <= 0) continue;
        const takeKg = Math.min(lot.remainingWeightKg, remainingToPick);
        const takeBags =
          reqBags > 0
            ? Math.min(lot.remainingBags, remainingBagsToPick)
            : 0;
        chosenAllocs.push({
          lotId: lot.id,
          lotLabel: `${lot.invoiceNo} · ${lot.farmerName}`,
          purchaseRatePerKg: lot.ratePerKg,
          weightKg: Math.round(takeKg * 100) / 100,
          bagsCount: takeBags,
        });
        workingLots = deductFromStockLots(workingLots, [
          { lotId: lot.id, weightKg: takeKg, bagsCount: takeBags },
        ]);
        remainingToPick = Math.round((remainingToPick - takeKg) * 100) / 100;
        remainingBagsToPick = Math.max(0, remainingBagsToPick - takeBags);
      }

      if (remainingToPick > 0) {
        const fifoAllocs = allocateFifoFromStockLots(
          workingLots,
          v.id,
          remainingToPick,
          remainingBagsToPick
        );
        workingLots = deductFromStockLots(workingLots, fifoAllocs);
        chosenAllocs.push(...fifoAllocs);
      }

      const breakdown = calculateLotSaleProfit(chosenAllocs, reqRate);
      computedItems.push({
        varietyId: v.id,
        varietyName: v.name,
        bagsCount: reqBags,
        netWeightKg: breakdown.totalWeightKg,
        ratePerKg: reqRate,
        costBasisPerKg: breakdown.weightedCostPerKg,
        lineTotal: breakdown.totalRevenue,
        lineGrossProfit: breakdown.grossProfit,
        lotAllocations: chosenAllocs,
      });
    }
  }

  // 3. Return any leftover unallocated legacy pool weight back to warehouse lots
  for (const [varId, leftover] of legacyPoolByVariety.entries()) {
    if (leftover.remainingKg > 0.01) {
      const variety = state.varieties.find((v) => v.id === varId);
      const existingLotIdx = workingLots.findIndex((l) => l.varietyId === varId);
      const returnCost =
        leftover.remainingKg > 0
          ? Math.round((leftover.weightedCostSum / leftover.remainingKg) * 100) / 100
          : variety?.avgCostPerKg || 0;

      if (existingLotIdx >= 0) {
        workingLots = workingLots.map((lot, idx) =>
          idx === existingLotIdx
            ? {
                ...lot,
                remainingWeightKg:
                  Math.round((lot.remainingWeightKg + leftover.remainingKg) * 100) / 100,
                remainingBags: lot.remainingBags + leftover.remainingBags,
                initialWeightKg: Math.max(
                  lot.initialWeightKg,
                  Math.round((lot.remainingWeightKg + leftover.remainingKg) * 100) / 100
                ),
                initialBags: Math.max(lot.initialBags, lot.remainingBags + leftover.remainingBags),
              }
            : lot
        );
      } else if (variety) {
        workingLots = [
          {
            id: `lot-restored-${Date.now()}-${varId}`,
            invoiceNo: `RESTORED-${oldSale.invoiceNo}`,
            date: input.date,
            time: makeTimeLabel(),
            farmerName: 'Returned from Edited Sale',
            varietyId: variety.id,
            varietyName: variety.name,
            ratePerKg: returnCost,
            initialBags: leftover.remainingBags,
            remainingBags: leftover.remainingBags,
            initialWeightKg: leftover.remainingKg,
            remainingWeightKg: leftover.remainingKg,
          },
          ...workingLots,
        ];
      }
    }
  }

  // 4. Aggregate sale totals
  const totalAmount = Math.round(computedItems.reduce((acc, it) => acc + it.lineTotal, 0) * 100) / 100;
  const grossProfit = Math.round(computedItems.reduce((acc, it) => acc + it.lineGrossProfit, 0) * 100) / 100;
  const totalBags = computedItems.reduce((acc, it) => acc + it.bagsCount, 0);
  const totalNetKg = Math.round(computedItems.reduce((acc, it) => acc + it.netWeightKg, 0) * 1000) / 1000;

  const uniqueNames = Array.from(new Set(computedItems.map((it) => it.varietyName)));
  const uniqueIds = Array.from(new Set(computedItems.map((it) => it.varietyId)));
  const varietyName =
    uniqueNames.length === 1 ? uniqueNames[0] : `${uniqueNames.join(' & ')} (Both)`;
  const varietyId = uniqueIds.length === 1 ? uniqueIds[0] : 'var-multi';
  const effectiveRate = totalNetKg > 0 ? Math.round((totalAmount / totalNetKg) * 100) / 100 : 0;
  const effectiveCostBasis =
    totalNetKg > 0 ? Math.round(((totalAmount - grossProfit) / totalNetKg) * 100) / 100 : 0;

  // 5. Payment & cash/bank/wallet reconciliation (zero silent Drawer fallback + Buyer Advance support)
  let nextBuyerAdvances = state.buyerAdvances ? [...state.buyerAdvances] : undefined;
  let nextBuyerAdvanceMovements = state.buyerAdvanceMovements
    ? [...state.buyerAdvanceMovements]
    : undefined;

  if (oldSale.buyerAdvanceId && (oldSale.buyerAdvanceAppliedAmount || 0) > 0 && nextBuyerAdvances && nextBuyerAdvanceMovements) {
    const rev = applyReverseSaleBuyerAdvance(
      {
        balances: {
          DRAWER: state.drawerCash,
          BANK: state.bankBalance,
          WALLET: state.walletBalance,
        },
        loanCashByLocation: state.loanCashByLocation,
        buyerAdvanceCashByLocation: state.buyerAdvanceCashByLocation,
        buyerAdvances: nextBuyerAdvances,
        buyerAdvanceMovements: nextBuyerAdvanceMovements,
        cashTransactions: state.cashTransactions,
      },
      {
        advanceId: oldSale.buyerAdvanceId,
        amount: oldSale.buyerAdvanceAppliedAmount!,
        saleId: oldSale.id,
      }
    );
    nextBuyerAdvances = rev.buyerAdvances;
    nextBuyerAdvanceMovements = rev.buyerAdvanceMovements;
  }

  let appliedBuyerAdvanceId: string | undefined = undefined;
  let appliedBuyerAdvanceAmount = 0;

  const isAppliedToAdvance = Boolean(input.applyBuyerAdvanceId);
  const useExplicitSaleUpfront = !isAppliedToAdvance && typeof input.upfrontCashPaid === 'number';
  const saleSplit = useExplicitSaleUpfront
    ? splitSalePayments(oldSale, state.cashTransactions)
    : null;
  const subsequentCollected = saleSplit ? saleSplit.subsequentPaid : 0;

  const existingWriteOff = roundMoney(oldSale.writeOffAmount || 0);

  if (useExplicitSaleUpfront && totalAmount < subsequentCollected + existingWriteOff - 0.01) {
    return {
      success: false,
      message:
        existingWriteOff > 0
          ? `New bill total (Rs. ${totalAmount.toLocaleString('en-LK')}) cannot be less than Rs. ${roundMoney(subsequentCollected + existingWriteOff).toLocaleString('en-LK')} (subsequent credit collections + price adjustments).`
          : `New bill total (Rs. ${totalAmount.toLocaleString('en-LK')}) cannot be less than Rs. ${subsequentCollected.toLocaleString('en-LK')} in subsequent credit payments already collected. Adjust or delete those credit collections first.`,
    };
  }

  const oldPaidTotal = saleSplit ? saleSplit.upfrontPaid : getSalePaymentTotals(oldSale).totalPaid;
  const newPaidTotal = isAppliedToAdvance
    ? 0
    : useExplicitSaleUpfront
    ? roundMoney(Math.max(0, input.upfrontCashPaid!))
    : Math.min(totalAmount, Math.max(0, Math.round((input.cashPaidTotal || 0) * 100) / 100));

  if (
    useExplicitSaleUpfront &&
    roundMoney(newPaidTotal + subsequentCollected + existingWriteOff) > totalAmount + 0.01
  ) {
    const maxAllowed = Math.max(0, roundMoney(totalAmount - subsequentCollected - existingWriteOff));
    return {
      success: false,
      message: `Upfront cash received (Rs. ${newPaidTotal.toLocaleString('en-LK')}) plus Rs. ${roundMoney(subsequentCollected + existingWriteOff).toLocaleString('en-LK')} collected/adjusted later exceeds the new bill total (Rs. ${totalAmount.toLocaleString('en-LK')}). Reduce upfront paid to Rs. ${maxAllowed.toLocaleString('en-LK')} or less.`,
    };
  }

  const cashDelta = Math.round((newPaidTotal - oldPaidTotal) * 100) / 100;

  if (isAppliedToAdvance) {
    const advRes = applySaleDeliveryToBuyerAdvance(
      {
        balances: {
          DRAWER: state.drawerCash,
          BANK: state.bankBalance,
          WALLET: state.walletBalance,
        },
        loanCashByLocation: state.loanCashByLocation,
        buyerAdvanceCashByLocation: state.buyerAdvanceCashByLocation,
        buyerAdvances: nextBuyerAdvances || [],
        buyerAdvanceMovements: nextBuyerAdvanceMovements || [],
        cashTransactions: state.cashTransactions,
      },
      {
        advanceId: input.applyBuyerAdvanceId!,
        amount: totalAmount,
        saleId: oldSale.id,
        date: input.date,
        time: makeTimeLabel(),
        notes: `${oldSale.invoiceNo} · ${totalNetKg} kg ${varietyName}`,
      }
    );
    if (!advRes.success || !advRes.nextState || !advRes.advance) {
      return {
        success: false,
        message: advRes.message || 'Could not apply Buyer Advance balance to this bill.',
      };
    }
    nextBuyerAdvances = advRes.nextState.buyerAdvances;
    nextBuyerAdvanceMovements = advRes.nextState.buyerAdvanceMovements;
    appliedBuyerAdvanceId = advRes.advance.id;
    appliedBuyerAdvanceAmount = totalAmount;
  }

  const balances: Record<'CASH' | 'BANK_UPI' | 'WALLET', number> = {
    CASH: state.drawerCash,
    BANK_UPI: state.bankBalance,
    WALLET: state.walletBalance,
  };
  const locationLabels: Record<'CASH' | 'BANK_UPI' | 'WALLET', string> = {
    CASH: 'cash drawer',
    BANK_UPI: 'bank account',
    WALLET: 'wallet',
  };
  const modeToLoc: Record<'CASH' | 'BANK_UPI' | 'WALLET', MoneyLocation> = {
    CASH: 'DRAWER',
    BANK_UPI: 'BANK',
    WALLET: 'WALLET',
  };
  const clampedLoanCash = clampLoanCashByLocation(
    { DRAWER: state.drawerCash, BANK: state.bankBalance, WALLET: state.walletBalance },
    state.loanCashByLocation
  );
  const clampedAdvCash = clampBuyerAdvanceCashByLocation(
    { DRAWER: state.drawerCash, BANK: state.bankBalance, WALLET: state.walletBalance },
    clampedLoanCash,
    state.buyerAdvanceCashByLocation
  );

  const relatedCashSaleTxsForOld = state.cashTransactions.filter(
    (t) => t.relatedEntityId === oldSale.id && t.type === 'BUYER_CASH_SALE'
  );
  const oldModeFromTx: 'CASH' | 'BANK_UPI' | 'WALLET' | null =
    relatedCashSaleTxsForOld.length === 1
      ? relatedCashSaleTxsForOld[0].paymentMode === 'WALLET'
        ? 'WALLET'
        : relatedCashSaleTxsForOld[0].paymentMode === 'BANK_UPI'
        ? 'BANK_UPI'
        : relatedCashSaleTxsForOld[0].paymentMode === 'CASH_DRAWER'
        ? 'CASH'
        : null
      : null;

  if (
    oldPaidTotal > 0 &&
    !(saleSplit ? saleSplit.upfrontPaymentMode : oldSale.paymentHistory && oldSale.paymentHistory.length >= 1) &&
    !oldModeFromTx
  ) {
    return {
      success: false,
      message: `Cannot reverse prior cash receipt on ${oldSale.invoiceNo} because its payment location was not recorded.`,
    };
  }

  if (newPaidTotal > 0 && !input.paymentMode) {
    return {
      success: false,
      message: 'Please select which money location received this payment.',
    };
  }

  const resolvedOldMode: 'CASH' | 'BANK_UPI' | 'WALLET' | undefined = saleSplit
    ? saleSplit.upfrontPaymentMode || oldModeFromTx || undefined
    : oldSale.paymentHistory && oldSale.paymentHistory.length >= 1
    ? oldSale.paymentHistory[0].paymentMode
    : oldModeFromTx || undefined;

  const targetSalePayMode: 'CASH' | 'BANK_UPI' | 'WALLET' | undefined =
    input.paymentMode || resolvedOldMode;
  const oldMode: 'CASH' | 'BANK_UPI' | 'WALLET' | undefined = resolvedOldMode || targetSalePayMode;

  if (
    oldPaidTotal > 0 &&
    oldMode &&
    (saleSplit || (oldSale.paymentHistory?.length || 0) <= 1) &&
    (newPaidTotal === 0 || oldMode !== targetSalePayMode)
  ) {
    const oldLoc = modeToLoc[oldMode];
    const minReq = roundMoney((clampedLoanCash[oldLoc] || 0) + (clampedAdvCash[oldLoc] || 0));
    if (oldPaidTotal > balances[oldMode] || balances[oldMode] - oldPaidTotal < minReq - 0.01) {
      return {
        success: false,
        message: `Cannot reverse or switch deposit from ${locationLabels[oldMode]} because insufficient Own Cash remains in ${locationLabels[oldMode]}.`,
      };
    }
    balances[oldMode] = roundMoney(balances[oldMode] - oldPaidTotal);
    if (newPaidTotal > 0 && targetSalePayMode) {
      balances[targetSalePayMode] = roundMoney(balances[targetSalePayMode] + newPaidTotal);
    }
  } else if (cashDelta !== 0 && targetSalePayMode) {
    if (cashDelta < 0) {
      const targetLoc = modeToLoc[targetSalePayMode];
      const minReq = roundMoney((clampedLoanCash[targetLoc] || 0) + (clampedAdvCash[targetLoc] || 0));
      if (
        saleSplit &&
        balances[targetSalePayMode] + cashDelta < minReq - 0.01
      ) {
        return {
          success: false,
          message: `Cannot reduce upfront receipt on ${oldSale.invoiceNo} because insufficient Own Cash remains in ${locationLabels[targetSalePayMode]}.`,
        };
      }
    }
    balances[targetSalePayMode] = roundMoney(Math.max(0, balances[targetSalePayMode] + cashDelta));
  }

  const nextDrawerCash = balances.CASH;
  const nextBankBalance = balances.BANK_UPI;
  const nextWalletBalance = balances.WALLET;

  let nextPaymentHistory: CreditPaymentRecord[] = [...(oldSale.paymentHistory || [])];
  if (saleSplit) {
    const keptSubsequent = [...saleSplit.subsequentHistoryEntries];
    if (newPaidTotal === 0) {
      nextPaymentHistory = keptSubsequent;
    } else if (targetSalePayMode) {
      const upfrontRec: CreditPaymentRecord = saleSplit.upfrontHistoryEntry
        ? {
            ...saleSplit.upfrontHistoryEntry,
            date: input.date,
            amount: newPaidTotal,
            paymentMode: targetSalePayMode,
          }
        : {
            id: `cp-${Date.now()}`,
            date: input.date,
            amount: newPaidTotal,
            paymentMode: targetSalePayMode,
            notes: 'Advance deposit on pickup / dispatch',
          };
      nextPaymentHistory = [upfrontRec, ...keptSubsequent];
    }
  } else {
    if (newPaidTotal === 0) {
      nextPaymentHistory = [];
    } else if (nextPaymentHistory.length === 0 && targetSalePayMode) {
      nextPaymentHistory = [
        {
          id: `cp-${Date.now()}`,
          date: input.date,
          amount: newPaidTotal,
          paymentMode: targetSalePayMode,
          notes: 'Payment recorded on sale edit',
        },
      ];
    } else if (nextPaymentHistory.length === 1 && targetSalePayMode) {
      nextPaymentHistory = [
        {
          ...nextPaymentHistory[0],
          date: input.date,
          amount: newPaidTotal,
          paymentMode: targetSalePayMode,
        },
      ];
    } else if (cashDelta > 0 && targetSalePayMode) {
      nextPaymentHistory.push({
        id: `cp-edit-${Date.now()}`,
        date: input.date,
        amount: cashDelta,
        paymentMode: targetSalePayMode,
        notes: 'Additional payment on sale edit',
      });
    } else if (cashDelta < 0) {
      let toReduce = Math.abs(cashDelta);
      const trimmed: CreditPaymentRecord[] = [];
      for (let i = nextPaymentHistory.length - 1; i >= 0; i--) {
        const rec = nextPaymentHistory[i];
        if (toReduce <= 0) {
          trimmed.unshift(rec);
        } else if (rec.amount <= toReduce) {
          toReduce -= rec.amount;
        } else {
          trimmed.unshift({ ...rec, amount: rec.amount - toReduce });
          toReduce = 0;
        }
      }
      nextPaymentHistory = trimmed;
    }
  }

  const totalCollectedAfterEdit = roundMoney(
    newPaidTotal + subsequentCollected + appliedBuyerAdvanceAmount + existingWriteOff
  );
  const remainingCredit = Math.max(0, roundMoney(totalAmount - totalCollectedAfterEdit));
  const nextStatus: BuyerSale['status'] =
    remainingCredit <= 0.01
      ? 'PAID'
      : roundMoney(newPaidTotal + subsequentCollected) > 0
      ? 'PARTIAL'
      : 'PENDING';

  // Sync cashTransactions (in explicit upfront mode, preserve all CREDIT_COLLECTION records intact)
  let nextCashTransactions = [...state.cashTransactions];
  const relatedCashSaleTxs = nextCashTransactions.filter(
    (t) => t.relatedEntityId === oldSale.id && t.type === 'BUYER_CASH_SALE'
  );
  const txChannel: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | undefined = targetSalePayMode
    ? targetSalePayMode === 'CASH'
      ? 'CASH_DRAWER'
      : targetSalePayMode === 'WALLET'
      ? 'WALLET'
      : 'BANK_UPI'
    : undefined;

  if (saleSplit) {
    if (newPaidTotal === 0) {
      nextCashTransactions = nextCashTransactions.filter(
        (t) =>
          !(
            t.relatedEntityId === oldSale.id &&
            (t.type === 'BUYER_CASH_SALE' || t.type === 'CAPITAL_OUT')
          )
      );
    } else if (relatedCashSaleTxs.length === 1 && txChannel) {
      const targetTxId = relatedCashSaleTxs[0].id;
      nextCashTransactions = nextCashTransactions.map((t) =>
        t.id === targetTxId
          ? {
              ...t,
              date: input.date,
              amount: newPaidTotal,
              paymentMode: txChannel,
              description: `Sale receipt from ${input.buyerName.trim()} (${totalNetKg} kg ${varietyName} · ${oldSale.invoiceNo})`,
            }
          : t
      );
    } else if (txChannel) {
      const withoutOldUpfront = nextCashTransactions.filter(
        (t) =>
          !(
            t.relatedEntityId === oldSale.id &&
            (t.type === 'BUYER_CASH_SALE' || t.type === 'CAPITAL_OUT')
          )
      );
      nextCashTransactions = [
        {
          id: `tx-sale-edit-${Date.now()}`,
          date: input.date,
          time: makeTimeLabel(),
          type: 'BUYER_CASH_SALE',
          category: 'Sale Cash Receipt',
          amount: newPaidTotal,
          description: `Sale receipt from ${input.buyerName.trim()} (${totalNetKg} kg ${varietyName} · ${oldSale.invoiceNo})`,
          paymentMode: txChannel,
          relatedEntityId: oldSale.id,
        },
        ...withoutOldUpfront,
      ];
    }
  } else {
    if (newPaidTotal === 0) {
      nextCashTransactions = nextCashTransactions.filter((t) => t.relatedEntityId !== oldSale.id);
    } else if (relatedCashSaleTxs.length === 1 && nextPaymentHistory.length <= 1 && txChannel) {
      const targetTxId = relatedCashSaleTxs[0].id;
      nextCashTransactions = nextCashTransactions.map((t) =>
        t.id === targetTxId
          ? {
              ...t,
              date: input.date,
              amount: newPaidTotal,
              paymentMode: txChannel,
              description: `Sale receipt from ${input.buyerName.trim()} (${totalNetKg} kg ${varietyName} · ${oldSale.invoiceNo})`,
            }
          : t
      );
    } else if (relatedCashSaleTxs.length === 0 && oldMode !== targetSalePayMode && txChannel) {
      nextCashTransactions = [
        {
          id: `tx-sale-edit-${Date.now()}`,
          date: input.date,
          time: makeTimeLabel(),
          type: 'BUYER_CASH_SALE',
          category: 'Sale Cash Receipt',
          amount: newPaidTotal,
          description: `Sale receipt from ${input.buyerName.trim()} (${totalNetKg} kg ${varietyName} · ${oldSale.invoiceNo})`,
          paymentMode: txChannel,
          relatedEntityId: oldSale.id,
        },
        ...nextCashTransactions,
      ];
    } else if (cashDelta !== 0 && txChannel) {
      nextCashTransactions = [
        {
          id: `tx-sale-edit-${Date.now()}`,
          date: input.date,
          time: makeTimeLabel(),
          type: cashDelta > 0 ? 'BUYER_CASH_SALE' : 'CAPITAL_OUT',
          category: cashDelta > 0 ? 'Sale Edit Receipt' : 'Sale Edit Adjustment',
          amount: Math.abs(cashDelta),
          description: `${cashDelta > 0 ? 'Additional receipt' : 'Refund/adjustment'} on editing ${oldSale.invoiceNo} (${input.buyerName.trim()})`,
          paymentMode: txChannel,
          relatedEntityId: oldSale.id,
        },
        ...nextCashTransactions,
      ];
    }
  }

  const updatedSale: BuyerSale = {
    ...oldSale,
    date: input.date,
    buyerName: input.buyerName.trim(),
    buyerPhone: input.buyerPhone.trim(),
    items: computedItems,
    varietyId,
    varietyName,
    bagsCount: totalBags,
    netWeightKg: totalNetKg,
    ratePerKg: effectiveRate,
    totalAmount,
    costBasisPerKg: effectiveCostBasis,
    grossProfit,
    cashReceivedNow: saleSplit ? newPaidTotal : nextPaymentHistory[0]?.amount ?? 0,
    creditAmount: isAppliedToAdvance ? 0 : totalAmount,
    dueDate: remainingCredit > 0 ? (input.dueDate || input.date) : input.date,
    status: nextStatus,
    paymentHistory: nextPaymentHistory,
    buyerAdvanceId: appliedBuyerAdvanceId,
    buyerAdvanceAppliedAmount: appliedBuyerAdvanceAmount > 0 ? appliedBuyerAdvanceAmount : undefined,
    notes: input.notes?.trim() || undefined,
  };

  const nextBuyerSales = state.buyerSales.map((s) => (s.id === oldSale.id ? updatedSale : s));
  const nextVarieties = state.varieties.map((v) =>
    summarizeVarietyStockFromLots(v, workingLots)
  );

  return {
    success: true,
    message: `Updated sale ${oldSale.invoiceNo} and recalculated profits, stock & credits.`,
    nextState: {
      varieties: nextVarieties,
      stockLots: workingLots,
      farmerPurchases: state.farmerPurchases,
      buyerSales: nextBuyerSales,
      cashTransactions: nextCashTransactions,
      drawerCash: nextDrawerCash,
      bankBalance: nextBankBalance,
      walletBalance: nextWalletBalance,
      loanCashByLocation: clampLoanCashByLocation(
        { DRAWER: nextDrawerCash, BANK: nextBankBalance, WALLET: nextWalletBalance },
        state.loanCashByLocation
      ),
      ...(nextBuyerAdvances ? { buyerAdvances: nextBuyerAdvances } : {}),
      ...(nextBuyerAdvanceMovements ? { buyerAdvanceMovements: nextBuyerAdvanceMovements } : {}),
      ...(state.buyerAdvanceCashByLocation
        ? {
            buyerAdvanceCashByLocation: clampBuyerAdvanceCashByLocation(
              { DRAWER: nextDrawerCash, BANK: nextBankBalance, WALLET: nextWalletBalance },
              clampLoanCashByLocation(
                { DRAWER: nextDrawerCash, BANK: nextBankBalance, WALLET: nextWalletBalance },
                state.loanCashByLocation
              ),
              state.buyerAdvanceCashByLocation
            ),
          }
        : {}),
    },
  };
}

export function applyDeletePurchase(
  state: LedgerEditableState,
  purchaseId: string
): LedgerEditResult {
  const existing = state.farmerPurchases.find((p) => p.id === purchaseId);
  if (!existing) {
    return { success: false, message: 'Purchase record not found.' };
  }

  const linkedLot = state.stockLots.find((l) => l.purchaseId === existing.id);
  let nextStockLots = [...state.stockLots];

  if (linkedLot) {
    const soldWeight =
      Math.round((linkedLot.initialWeightKg - linkedLot.remainingWeightKg) * 100) / 100;
    if (soldWeight > 0.01) {
      return {
        success: false,
        message: `Cannot delete ${existing.invoiceNo} because ${soldWeight} kg from this batch has already been sold or deducted.`,
      };
    }
    nextStockLots = nextStockLots.filter((l) => l.id !== linkedLot.id);
  } else if (existing.netWeightKg > 0) {
    const availKg = nextStockLots
      .filter((l) => l.varietyId === existing.varietyId && l.remainingWeightKg > 0)
      .reduce((sum, l) => sum + l.remainingWeightKg, 0);
    if (availKg < existing.netWeightKg - 0.01) {
      return {
        success: false,
        message: `Cannot delete ${existing.invoiceNo} because only ${availKg} kg of ${existing.varietyName} remains in stock.`,
      };
    }
    const allocs = allocateFifoFromStockLots(
      nextStockLots,
      existing.varietyId,
      existing.netWeightKg,
      existing.bagsCount || 0
    );
    nextStockLots = deductFromStockLots(nextStockLots, allocs);
  }

  let nextBuyerAdvances = state.buyerAdvances ? [...state.buyerAdvances] : undefined;
  let nextBuyerAdvanceMovements = state.buyerAdvanceMovements
    ? [...state.buyerAdvanceMovements]
    : undefined;
  let nextBuyerAdvanceCash = state.buyerAdvanceCashByLocation
    ? { ...state.buyerAdvanceCashByLocation }
    : undefined;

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

  const wasBuyerAdv = Boolean(existing.buyerAdvanceId && (existing.buyerAdvancePaid || 0) > 0);
  if (wasBuyerAdv && nextBuyerAdvances && nextBuyerAdvanceMovements) {
    const rev = applyReversePurchaseBuyerAdvance(
      {
        balances: {
          DRAWER: balances.CASH_DRAWER,
          BANK: balances.BANK_UPI,
          WALLET: balances.WALLET,
        },
        loanCashByLocation: nextLoanCash,
        buyerAdvanceCashByLocation: nextBuyerAdvanceCash,
        buyerAdvances: nextBuyerAdvances,
        buyerAdvanceMovements: nextBuyerAdvanceMovements,
        cashTransactions: state.cashTransactions,
      },
      {
        advanceId: existing.buyerAdvanceId!,
        amount: existing.buyerAdvancePaid!,
        purchaseId: existing.id,
      }
    );
    balances.CASH_DRAWER = rev.balances.DRAWER;
    balances.BANK_UPI = rev.balances.BANK;
    balances.WALLET = rev.balances.WALLET;
    nextLoanCash = rev.loanCashByLocation || nextLoanCash;
    nextBuyerAdvanceCash = rev.buyerAdvanceCashByLocation;
    nextBuyerAdvances = rev.buyerAdvances;
    nextBuyerAdvanceMovements = rev.buyerAdvanceMovements;
  } else {
    const relatedPayoutTxs = state.cashTransactions.filter(
      (t) =>
        t.relatedEntityId === existing.id &&
        (t.type === 'FARMER_PAYOUT' || t.type === 'CAPITAL_IN')
    );

    let netRefundApplied = 0;
    for (const tx of relatedPayoutTxs) {
      const loc = channelToLocation(tx.paymentMode);
      if (tx.type === 'FARMER_PAYOUT') {
        const cashToRestore = roundMoney(Math.max(0, tx.amount - (tx.buyerAdvancePortion || 0)));
        balances[tx.paymentMode] = roundMoney(balances[tx.paymentMode] + cashToRestore);
        netRefundApplied = roundMoney(netRefundApplied + cashToRestore);
        if (typeof tx.loanMoneyPortion === 'number' && tx.loanMoneyPortion > 0) {
          nextLoanCash[loc] = roundMoney(nextLoanCash[loc] + tx.loanMoneyPortion);
        }
      } else if (tx.type === 'CAPITAL_IN') {
        balances[tx.paymentMode] = roundMoney(balances[tx.paymentMode] - tx.amount);
        netRefundApplied = roundMoney(netRefundApplied - tx.amount);
      }
    }

    const upfrontPayoutTxs = relatedPayoutTxs.filter(
      (t) => t.type === 'FARMER_PAYOUT' && t.category !== 'Farmer Pay-Later Settlement'
    );
    const residualPaid = roundMoney((existing.netCashPaidToFarmer || 0) - netRefundApplied);
    if (residualPaid > 0.001 && upfrontPayoutTxs.length === 0) {
      if (!existing.paymentMode) {
        return {
          success: false,
          message: `Cannot delete ${existing.invoiceNo} safely because its Rs. ${residualPaid.toLocaleString('en-LK')} cash payout has no recorded payment location.`,
        };
      }
      balances[existing.paymentMode] = roundMoney(balances[existing.paymentMode] + residualPaid);
      if (existing.loanMoneyPaid && existing.loanMoneyPaid > 0) {
        const subsequentLoanPaid = roundMoney(
          relatedPayoutTxs.reduce((s, t) => s + (t.loanMoneyPortion || 0), 0)
        );
        const residualLoan = roundMoney(Math.max(0, existing.loanMoneyPaid - subsequentLoanPaid));
        if (residualLoan > 0) {
          const loc = channelToLocation(existing.paymentMode);
          nextLoanCash[loc] = roundMoney(nextLoanCash[loc] + residualLoan);
        }
      }
    }
  }

  const nextCashTransactions = state.cashTransactions.filter(
    (t) => t.relatedEntityId !== existing.id
  );
  const nextFarmerPurchases = state.farmerPurchases.filter(
    (p) => p.id !== existing.id
  );
  const nextVarieties = state.varieties.map((v) =>
    summarizeVarietyStockFromLots(v, nextStockLots)
  );

  return {
    success: true,
    message: `Deleted purchase ${existing.invoiceNo} and restored stock & cash balances.`,
    nextState: {
      varieties: nextVarieties,
      stockLots: nextStockLots,
      farmerPurchases: nextFarmerPurchases,
      buyerSales: state.buyerSales,
      cashTransactions: nextCashTransactions,
      drawerCash: balances.CASH_DRAWER,
      bankBalance: balances.BANK_UPI,
      walletBalance: balances.WALLET,
      loanCashByLocation: nextLoanCash,
      ...(nextBuyerAdvances ? { buyerAdvances: nextBuyerAdvances } : {}),
      ...(nextBuyerAdvanceMovements ? { buyerAdvanceMovements: nextBuyerAdvanceMovements } : {}),
      ...(nextBuyerAdvanceCash ? { buyerAdvanceCashByLocation: nextBuyerAdvanceCash } : {}),
    },
  };
}

export function applyDeleteSale(
  state: LedgerEditableState,
  saleId: string
): LedgerEditResult {
  const existing = state.buyerSales.find((s) => s.id === saleId);
  if (!existing) {
    return { success: false, message: 'Sale record not found.' };
  }

  const saleItems: SaleItem[] =
    existing.items && existing.items.length > 0
      ? existing.items
      : [
          {
            varietyId: existing.varietyId,
            varietyName: existing.varietyName,
            bagsCount: existing.bagsCount,
            netWeightKg: existing.netWeightKg,
            ratePerKg: existing.ratePerKg,
            costBasisPerKg: existing.costBasisPerKg,
            lineTotal: existing.totalAmount,
            lineGrossProfit: existing.grossProfit,
          },
        ];

  let nextStockLots = [...state.stockLots];
  const allocationsToRestore: Array<{
    lotId: string;
    weightKg: number;
    bagsCount: number;
  }> = [];

  for (const item of saleItems) {
    if (item.lotAllocations && item.lotAllocations.length > 0) {
      for (const alloc of item.lotAllocations) {
        allocationsToRestore.push({
          lotId: alloc.lotId,
          weightKg: alloc.weightKg,
          bagsCount: alloc.bagsCount || 0,
        });
      }
    } else if (item.netWeightKg > 0) {
      const existingLot = nextStockLots.find(
        (l) => l.varietyId === item.varietyId
      );
      if (existingLot) {
        allocationsToRestore.push({
          lotId: existingLot.id,
          weightKg: item.netWeightKg,
          bagsCount: item.bagsCount || 0,
        });
      } else {
        const variety = state.varieties.find((v) => v.id === item.varietyId);
        nextStockLots = [
          {
            id: `lot-restored-${Date.now()}-${item.varietyId}`,
            invoiceNo: `RESTORED-${existing.invoiceNo}`,
            date: existing.date,
            time: makeTimeLabel(),
            farmerName: 'Returned from Deleted Sale',
            varietyId: item.varietyId,
            varietyName: variety?.name || item.varietyName,
            ratePerKg: item.costBasisPerKg || variety?.avgCostPerKg || 0,
            initialBags: item.bagsCount || 0,
            remainingBags: item.bagsCount || 0,
            initialWeightKg: item.netWeightKg,
            remainingWeightKg: item.netWeightKg,
          },
          ...nextStockLots,
        ];
      }
    }
  }

  if (allocationsToRestore.length > 0) {
    nextStockLots = addBackToStockLots(nextStockLots, allocationsToRestore);
  }

  const balances: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', number> = {
    CASH_DRAWER: state.drawerCash,
    BANK_UPI: state.bankBalance,
    WALLET: state.walletBalance,
  };

  const relatedTxs = state.cashTransactions.filter(
    (t) =>
      t.relatedEntityId === existing.id &&
      (t.type === 'BUYER_CASH_SALE' ||
        t.type === 'CREDIT_COLLECTION' ||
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
  } else {
    for (const pay of existing.paymentHistory || []) {
      if (
        pay.paymentMode !== 'CASH' &&
        pay.paymentMode !== 'BANK_UPI' &&
        pay.paymentMode !== 'WALLET'
      ) {
        return {
          success: false,
          message: `Cannot delete ${existing.invoiceNo} safely because a recorded payment is missing its money location.`,
        };
      }
      const mode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' =
        pay.paymentMode === 'CASH'
          ? 'CASH_DRAWER'
          : pay.paymentMode === 'WALLET'
          ? 'WALLET'
          : 'BANK_UPI';
      balances[mode] = roundMoney(balances[mode] - pay.amount);
    }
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
        message: `Cannot delete ${existing.invoiceNo} because ${MONEY_LOCATION_LABELS[loc]} does not have enough Own Cash remaining to reverse its collected receipts.`,
      };
    }
  }

  let nextBuyerAdvances = state.buyerAdvances ? [...state.buyerAdvances] : undefined;
  let nextBuyerAdvanceMovements = state.buyerAdvanceMovements
    ? [...state.buyerAdvanceMovements]
    : undefined;
  if (
    existing.buyerAdvanceId &&
    (existing.buyerAdvanceAppliedAmount || 0) > 0 &&
    nextBuyerAdvances &&
    nextBuyerAdvanceMovements
  ) {
    const rev = applyReverseSaleBuyerAdvance(
      {
        balances: {
          DRAWER: balances.CASH_DRAWER,
          BANK: balances.BANK_UPI,
          WALLET: balances.WALLET,
        },
        loanCashByLocation: state.loanCashByLocation,
        buyerAdvanceCashByLocation: state.buyerAdvanceCashByLocation,
        buyerAdvances: nextBuyerAdvances,
        buyerAdvanceMovements: nextBuyerAdvanceMovements,
        cashTransactions: state.cashTransactions,
      },
      {
        advanceId: existing.buyerAdvanceId,
        amount: existing.buyerAdvanceAppliedAmount!,
        saleId: existing.id,
      }
    );
    nextBuyerAdvances = rev.buyerAdvances;
    nextBuyerAdvanceMovements = rev.buyerAdvanceMovements;
  }

  const nextCashTransactions = state.cashTransactions.filter(
    (t) => t.relatedEntityId !== existing.id
  );
  const nextBuyerSales = state.buyerSales.filter((s) => s.id !== existing.id);
  const nextVarieties = state.varieties.map((v) =>
    summarizeVarietyStockFromLots(v, nextStockLots)
  );

  return {
    success: true,
    message: `Deleted sale ${existing.invoiceNo} and restored stock & cash balances.`,
    nextState: {
      varieties: nextVarieties,
      stockLots: nextStockLots,
      farmerPurchases: state.farmerPurchases,
      buyerSales: nextBuyerSales,
      cashTransactions: nextCashTransactions,
      drawerCash: balances.CASH_DRAWER,
      bankBalance: balances.BANK_UPI,
      walletBalance: balances.WALLET,
      loanCashByLocation: clampLoanCashByLocation(
        {
          DRAWER: balances.CASH_DRAWER,
          BANK: balances.BANK_UPI,
          WALLET: balances.WALLET,
        },
        state.loanCashByLocation
      ),
      ...(nextBuyerAdvances ? { buyerAdvances: nextBuyerAdvances } : {}),
      ...(nextBuyerAdvanceMovements ? { buyerAdvanceMovements: nextBuyerAdvanceMovements } : {}),
      ...(state.buyerAdvanceCashByLocation
        ? {
            buyerAdvanceCashByLocation: clampBuyerAdvanceCashByLocation(
              {
                DRAWER: balances.CASH_DRAWER,
                BANK: balances.BANK_UPI,
                WALLET: balances.WALLET,
              },
              state.loanCashByLocation,
              state.buyerAdvanceCashByLocation
            ),
          }
        : {}),
    },
  };
}

export interface ShrinkageEditableState {
  varieties: ChiliVariety[];
  stockLots: StockLot[];
  shrinkageLogs: ShrinkageLog[];
}

export interface ShrinkageEditResult {
  success: boolean;
  message: string;
  nextState?: ShrinkageEditableState;
}

function restoreShrinkageWeight(
  varieties: ChiliVariety[],
  stockLots: StockLot[],
  log: ShrinkageLog
): { varieties: ChiliVariety[]; stockLots: StockLot[] } {
  const lostKg = Math.max(0, Math.round((log.lostKg || 0) * 1000) / 1000);
  if (lostKg <= 0) return { varieties, stockLots };

  let nextStockLots = [...stockLots];
  const targetLotIds = log.lotIds || [];
  const hasMatchingLots =
    targetLotIds.length > 0 &&
    nextStockLots.some((l) => targetLotIds.includes(l.id));

  if (hasMatchingLots) {
    let remainingToRestore = lostKg;
    // First pass: restore back into lots up to each lot's depleted capacity (initialWeightKg - remainingWeightKg)
    nextStockLots = nextStockLots.map((lot) => {
      if (!targetLotIds.includes(lot.id) || remainingToRestore <= 0) return lot;
      const capacity = Math.max(
        0,
        Math.round((lot.initialWeightKg - lot.remainingWeightKg) * 1000) / 1000
      );
      if (capacity <= 0) return lot;
      const addKg = Math.min(capacity, remainingToRestore);
      remainingToRestore =
        Math.round((remainingToRestore - addKg) * 1000) / 1000;
      return {
        ...lot,
        remainingWeightKg:
          Math.round((lot.remainingWeightKg + addKg) * 1000) / 1000,
      };
    });

    // Second pass: if any weight still remains, add onto the first matching lot
    if (remainingToRestore > 0.0005) {
      let applied = false;
      nextStockLots = nextStockLots.map((lot) => {
        if (!applied && targetLotIds.includes(lot.id)) {
          applied = true;
          const nextRem =
            Math.round((lot.remainingWeightKg + remainingToRestore) * 1000) /
            1000;
          return {
            ...lot,
            remainingWeightKg: nextRem,
            initialWeightKg: Math.max(lot.initialWeightKg, nextRem),
          };
        }
        return lot;
      });
    }

    const nextVarieties = varieties.map((v) =>
      summarizeVarietyStockFromLots(v, nextStockLots)
    );
    return { varieties: nextVarieties, stockLots: nextStockLots };
  }

  // Fallback: restore onto most recent lot of that variety, or variety stock directly
  const matchingVarietyLot = nextStockLots.find(
    (l) => l.varietyId === log.varietyId
  );
  if (matchingVarietyLot) {
    nextStockLots = nextStockLots.map((lot) => {
      if (lot.id !== matchingVarietyLot.id) return lot;
      const nextRem =
        Math.round((lot.remainingWeightKg + lostKg) * 1000) / 1000;
      return {
        ...lot,
        remainingWeightKg: nextRem,
        initialWeightKg: Math.max(lot.initialWeightKg, nextRem),
      };
    });
    const nextVarieties = varieties.map((v) =>
      summarizeVarietyStockFromLots(v, nextStockLots)
    );
    return { varieties: nextVarieties, stockLots: nextStockLots };
  }

  const nextVarieties = varieties.map((v) =>
    v.id === log.varietyId
      ? {
          ...v,
          netKgInStock: Math.round((v.netKgInStock + lostKg) * 1000) / 1000,
        }
      : v
  );
  return { varieties: nextVarieties, stockLots: nextStockLots };
}

export function applyUpdateShrinkageLog(
  state: ShrinkageEditableState,
  input: {
    id: string;
    date: string;
    lostKg: number;
    reason: ShrinkageLog['reason'];
    notes?: string;
  }
): ShrinkageEditResult {
  const existing = state.shrinkageLogs.find((s) => s.id === input.id);
  if (!existing) {
    return { success: false, message: 'Moisture loss / shrinkage record not found.' };
  }

  const cleanLostKg = Math.round(input.lostKg * 1000) / 1000;
  if (!Number.isFinite(cleanLostKg) || cleanLostKg <= 0) {
    return { success: false, message: 'Weight lost (kg) must be greater than zero.' };
  }
  if (!input.date.trim()) {
    return { success: false, message: 'Date is required.' };
  }

  // 1. Restore old lostKg back to stock lots / variety
  const restored = restoreShrinkageWeight(
    state.varieties,
    state.stockLots,
    existing
  );
  const targetVariety = restored.varieties.find(
    (v) => v.id === existing.varietyId
  );
  let nextStockLots = restored.stockLots;
  let nextVarieties = restored.varieties;

  const matchingLotIds = (existing.lotIds || []).filter((id) =>
    nextStockLots.some((l) => l.id === id && l.remainingWeightKg > 0)
  );
  const availVarietyKg = nextStockLots
    .filter((l) => l.varietyId === existing.varietyId && l.remainingWeightKg > 0)
    .reduce((sum, l) => sum + l.remainingWeightKg, 0);

  let updatedCostLoss = 0;
  let updatedLotIds: string[] | undefined = existing.lotIds;

  if (matchingLotIds.length > 0 || availVarietyKg > 0) {
    const totalAvailableForDeduction =
      matchingLotIds.length > 0
        ? Math.max(
            availVarietyKg,
            nextStockLots
              .filter((l) => matchingLotIds.includes(l.id))
              .reduce((s, l) => s + l.remainingWeightKg, 0)
          )
        : availVarietyKg;

    if (cleanLostKg > totalAvailableForDeduction + 0.0005) {
      return {
        success: false,
        message: `Updated loss (${cleanLostKg} kg) exceeds available ${existing.varietyName} stock (${Math.round(totalAvailableForDeduction * 100) / 100} kg).`,
      };
    }

    const specificAllocs =
      matchingLotIds.length > 0
        ? allocateFromSpecificLotIds(nextStockLots, matchingLotIds, cleanLostKg, 0)
        : [];
    const allocatedFromSpecificKg = specificAllocs.reduce(
      (s, a) => s + a.weightKg,
      0
    );
    const remainingNeededKg =
      Math.round((cleanLostKg - allocatedFromSpecificKg) * 1000) / 1000;

    nextStockLots = deductFromStockLots(
      nextStockLots,
      specificAllocs.map((a) => ({
        lotId: a.lotId,
        weightKg: a.weightKg,
        bagsCount: 0,
      }))
    );

    const fifoAllocs =
      remainingNeededKg > 0.0005
        ? allocateFifoFromStockLots(
            nextStockLots,
            existing.varietyId,
            remainingNeededKg,
            0
          )
        : [];
    nextStockLots = deductFromStockLots(
      nextStockLots,
      fifoAllocs.map((a) => ({
        lotId: a.lotId,
        weightKg: a.weightKg,
        bagsCount: 0,
      }))
    );

    const allAllocs = [...specificAllocs, ...fifoAllocs];
    updatedCostLoss = Math.round(
      allAllocs.reduce((sum, a) => sum + a.weightKg * a.purchaseRatePerKg, 0) * 100
    ) / 100;
    updatedLotIds =
      allAllocs.length > 0
        ? Array.from(new Set(allAllocs.map((a) => a.lotId)))
        : undefined;
    nextVarieties = nextVarieties.map((v) =>
      v.id === existing.varietyId
        ? summarizeVarietyStockFromLots(v, nextStockLots)
        : v
    );
  } else if (targetVariety) {
    if (cleanLostKg > targetVariety.netKgInStock + 0.0005) {
      return {
        success: false,
        message: `Updated loss (${cleanLostKg} kg) exceeds available ${existing.varietyName} stock (${targetVariety.netKgInStock} kg).`,
      };
    }
    const rate =
      typeof existing.ratePerKg === 'number' && existing.ratePerKg >= 0
        ? existing.ratePerKg
        : targetVariety.avgCostPerKg;
    updatedCostLoss = Math.round(cleanLostKg * rate * 100) / 100;
    const nextKg = Math.max(
      0,
      Math.round((targetVariety.netKgInStock - cleanLostKg) * 1000) / 1000
    );
    nextVarieties = nextVarieties.map((v) =>
      v.id === targetVariety.id
        ? {
            ...v,
            netKgInStock: nextKg,
            bagsInStock: nextKg <= 0 ? 0 : v.bagsInStock,
          }
        : v
    );
  } else {
    const unitRate =
      existing.lostKg > 0
        ? existing.estimatedCostLoss / existing.lostKg
        : existing.ratePerKg || 0;
    updatedCostLoss = Math.round(cleanLostKg * unitRate * 100) / 100;
  }

  const updatedLog: ShrinkageLog = {
    ...existing,
    date: input.date.trim(),
    lostKg: cleanLostKg,
    reason: input.reason,
    estimatedCostLoss: updatedCostLoss,
    lotIds: updatedLotIds,
    notes: input.notes?.trim() || undefined,
  };

  return {
    success: true,
    message: `Updated ${existing.varietyName} loss to ${cleanLostKg} kg (Rs. ${updatedCostLoss.toLocaleString('en-LK')}).`,
    nextState: {
      varieties: nextVarieties,
      stockLots: nextStockLots,
      shrinkageLogs: state.shrinkageLogs.map((s) =>
        s.id === existing.id ? updatedLog : s
      ),
    },
  };
}

export function applyDeleteShrinkageLog(
  state: ShrinkageEditableState,
  logId: string
): ShrinkageEditResult {
  const existing = state.shrinkageLogs.find((s) => s.id === logId);
  if (!existing) {
    return { success: false, message: 'Moisture loss / shrinkage record not found.' };
  }

  const restored = restoreShrinkageWeight(
    state.varieties,
    state.stockLots,
    existing
  );

  return {
    success: true,
    message: `Deleted ${existing.varietyName} loss (${existing.lostKg} kg) and restored stock & net profit.`,
    nextState: {
      varieties: restored.varieties,
      stockLots: restored.stockLots,
      shrinkageLogs: state.shrinkageLogs.filter((s) => s.id !== logId),
    },
  };
}

export interface MultiShrinkageItemInput {
  varietyId: string;
  lostKg: number;
  reason: ShrinkageLog['reason'];
  notes?: string;
}

export interface MultiShrinkageResult {
  success: boolean;
  message: string;
  logs?: ShrinkageLog[];
  nextState?: ShrinkageEditableState;
}

/**
 * Atomically logs moisture loss / shrinkage across multiple crops in a single submission.
 * Validates cumulative kg per variety, deducts FIFO from stock lots, and preserves exact cost loss
 * without touching Drawer cash or Base Capital.
 */
export function applyRecordMultiShrinkage(
  state: ShrinkageEditableState,
  input: {
    items: MultiShrinkageItemInput[];
    date: string;
    time?: string;
    idSeed?: number;
  }
): MultiShrinkageResult {
  const rawItems = (input.items || []).filter(
    (it) => it.varietyId && Number.isFinite(it.lostKg) && it.lostKg > 0
  );
  if (rawItems.length === 0) {
    return { success: false, message: 'Please add at least one crop with weight lost greater than zero.' };
  }

  const cleanDate = (input.date || '').trim();
  if (!cleanDate) {
    return { success: false, message: 'Date is required.' };
  }

  // Validate cumulative requested loss per variety against live available stock
  const requestedByVariety = new Map<string, number>();
  for (const item of rawItems) {
    const v = state.varieties.find((varObj) => varObj.id === item.varietyId);
    if (!v) {
      return { success: false, message: 'Selected produce variety was not found.' };
    }
    const cleanKg = Math.round(item.lostKg * 1000) / 1000;
    if (!(cleanKg > 0)) {
      return { success: false, message: `Weight lost (kg) for ${v.name} must be greater than zero.` };
    }
    requestedByVariety.set(v.id, roundKg3((requestedByVariety.get(v.id) || 0) + cleanKg));
  }

  for (const [varId, totalReqKg] of requestedByVariety.entries()) {
    const v = state.varieties.find((varObj) => varObj.id === varId)!;
    const lotAvail = state.stockLots
      .filter((l) => l.varietyId === varId && l.remainingWeightKg > 0)
      .reduce((acc, l) => acc + l.remainingWeightKg, 0);
    const maxAvail = lotAvail > 0 ? lotAvail : v.netKgInStock;
    if (totalReqKg > maxAvail + 0.0005) {
      return {
        success: false,
        message: `Total loss for ${v.name} (${totalReqKg} kg) exceeds available stock (${Math.round(maxAvail * 1000) / 1000} kg).`,
      };
    }
  }

  const seed = input.idSeed ?? Date.now();
  const baseCreatedIso = new Date(seed).toISOString();
  const timeLabel = input.time || makeTimeLabel();

  let workingLots = [...state.stockLots];
  let workingVarieties = [...state.varieties];
  const createdLogs: ShrinkageLog[] = [];

  for (let idx = 0; idx < rawItems.length; idx++) {
    const item = rawItems[idx];
    const v = workingVarieties.find((varObj) => varObj.id === item.varietyId)!;
    const cleanKg = Math.round(item.lostKg * 1000) / 1000;

    const varLotsAvail = workingLots
      .filter((l) => l.varietyId === v.id && l.remainingWeightKg > 0)
      .reduce((acc, l) => acc + l.remainingWeightKg, 0);

    let costLoss = 0;
    let lotIds: string[] | undefined;
    let weightedRate = v.avgCostPerKg;

    if (varLotsAvail > 0) {
      const fifoAllocs = allocateFifoFromStockLots(workingLots, v.id, cleanKg, 0);
      workingLots = deductFromStockLots(
        workingLots,
        fifoAllocs.map((a) => ({ lotId: a.lotId, weightKg: a.weightKg, bagsCount: 0 }))
      );
      costLoss =
        Math.round(
          fifoAllocs.reduce((sum, a) => sum + a.weightKg * a.purchaseRatePerKg, 0) * 100
        ) / 100;
      weightedRate =
        cleanKg > 0 ? Math.round((costLoss / cleanKg) * 100) / 100 : v.avgCostPerKg;
      lotIds = fifoAllocs.length > 0 ? Array.from(new Set(fifoAllocs.map((a) => a.lotId))) : undefined;
      workingVarieties = workingVarieties.map((varObj) =>
        varObj.id === v.id ? summarizeVarietyStockFromLots(varObj, workingLots) : varObj
      );
    } else {
      costLoss = Math.round(cleanKg * v.avgCostPerKg * 100) / 100;
      const nextKg = Math.max(0, Math.round((v.netKgInStock - cleanKg) * 1000) / 1000);
      workingVarieties = workingVarieties.map((varObj) =>
        varObj.id === v.id
          ? {
              ...varObj,
              netKgInStock: nextKg,
              bagsInStock: nextKg <= 0 ? 0 : varObj.bagsInStock,
            }
          : varObj
      );
    }

    const itemTs = seed + idx;
    createdLogs.push({
      id: `sh-${seed}-${idx}`,
      date: cleanDate,
      time: timeLabel,
      createdAt: baseCreatedIso,
      timestamp: itemTs,
      varietyId: v.id,
      varietyName: v.name,
      lostKg: cleanKg,
      reason: item.reason,
      estimatedCostLoss: costLoss,
      lotIds,
      ratePerKg: weightedRate,
      notes: item.notes?.trim() || undefined,
    });
  }

  const totalKg = createdLogs.reduce((acc, l) => acc + l.lostKg, 0);
  const totalLoss = Math.round(createdLogs.reduce((acc, l) => acc + l.estimatedCostLoss, 0) * 100) / 100;

  return {
    success: true,
    message:
      createdLogs.length === 1
        ? `Recorded ${createdLogs[0].lostKg} kg loss on ${createdLogs[0].varietyName} (Rs. ${totalLoss.toLocaleString('en-LK')}).`
        : `Recorded ${createdLogs.length} shrinkage items totaling ${Math.round(totalKg * 1000) / 1000} kg (Rs. ${totalLoss.toLocaleString('en-LK')}).`,
    logs: createdLogs,
    nextState: {
      varieties: workingVarieties,
      stockLots: workingLots,
      shrinkageLogs: [...createdLogs.slice().reverse(), ...state.shrinkageLogs],
    },
  };
}

function roundKg3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

