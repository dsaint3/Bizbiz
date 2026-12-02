import {
  BuyerSale,
  CashTransaction,
  ChiliVariety,
  CreditPaymentRecord,
  FarmerPurchase,
  LotAllocation,
  SaleItem,
  StockLot,
} from '../types';
import {
  allocateFifoFromStockLots,
  calculateLotSaleProfit,
  deductFromStockLots,
  getSalePaymentTotals,
  summarizeVarietyStockFromLots,
} from './tradingMath';

export interface LedgerEditableState {
  varieties: ChiliVariety[];
  stockLots: StockLot[];
  farmerPurchases: FarmerPurchase[];
  buyerSales: BuyerSale[];
  cashTransactions: CashTransaction[];
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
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
  paymentMode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET';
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
  paymentMode: 'CASH' | 'BANK_UPI' | 'WALLET';
  dueDate: string;
  notes?: string;
}

export interface LedgerEditResult {
  success: boolean;
  message: string;
  nextState?: LedgerEditableState;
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
      creditAmount: totalAmount,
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

  if (!input.farmerName.trim()) {
    return { success: false, message: 'Farmer name is required.' };
  }
  if (!input.date.trim()) {
    return { success: false, message: 'Purchase date is required.' };
  }

  const targetVariety = state.varieties.find((v) => v.id === input.varietyId);
  if (!targetVariety) {
    return { success: false, message: 'Selected chilli variety was not found.' };
  }

  const cleanWeightKg = Math.round(Math.max(0, input.netWeightKg) * 100) / 100;
  const cleanRate = Math.max(0, input.ratePerKg);
  const cleanBags = Math.max(0, Math.round(input.bagsCount || 0));
  const cleanLabor = Math.max(0, Math.round(input.unloadingLaborFee || 0));
  const cleanScale = Math.max(0, Math.round(input.weighScaleFee || 0));

  if (cleanWeightKg <= 0) {
    return { success: false, message: 'Weight (kg) must be greater than zero.' };
  }
  if (!Number.isFinite(input.ratePerKg) || input.ratePerKg < 0) {
    return { success: false, message: 'Rate per kg must be 0 or greater.' };
  }

  const totalGrossAmount = Math.round(cleanWeightKg * cleanRate);
  const netTotalPayable = Math.max(0, totalGrossAmount - cleanLabor - cleanScale);
  const actualCashPaid = Math.min(netTotalPayable, Math.max(0, Math.round(input.cashPaidTotal || 0)));
  const unpaidPayable = Math.max(0, netTotalPayable - actualCashPaid);
  const paymentStatus: FarmerPurchase['paymentStatus'] =
    unpaidPayable === 0 ? 'PAID' : actualCashPaid > 0 ? 'PARTIAL' : 'PAY_LATER';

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
      farmerName: input.farmerName.trim(),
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
          farmerName: input.farmerName.trim(),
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
          farmerName: input.farmerName.trim(),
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

  // Related CashTransaction lookup (used to determine prior payment location & sync logs)
  const relatedTxs = state.cashTransactions.filter(
    (t) => t.relatedEntityId === oldPurchase.id && t.type === 'FARMER_PAYOUT'
  );

  // Cash, Bank & Wallet adjustments (supports switching location cleanly)
  const oldPaid = oldPurchase.netCashPaidToFarmer || 0;
  const balances: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', number> = {
    CASH_DRAWER: state.drawerCash,
    BANK_UPI: state.bankBalance,
    WALLET: state.walletBalance,
  };
  const locationLabels: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', string> = {
    CASH_DRAWER: 'cash drawer',
    BANK_UPI: 'bank account',
    WALLET: 'wallet',
  };

  const oldMode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' =
    relatedTxs.length >= 1 ? relatedTxs[0].paymentMode : 'CASH_DRAWER';
  const cashDelta = actualCashPaid - oldPaid;
  const totalRelatedPaid = relatedTxs.reduce((acc, t) => acc + t.amount, 0);

  let nextCashTransactions = [...state.cashTransactions];

  const bagsNote = cleanBags > 0 ? `${cleanBags} sacks / ` : '';
  const updatedDesc = `Farmer purchase payout to ${input.farmerName.trim()} (${bagsNote}${cleanWeightKg} kg ${targetVariety.name} · ${oldPurchase.invoiceNo})`;

  if (relatedTxs.length > 1 && totalRelatedPaid === oldPaid) {
    const needsReconcile = cashDelta !== 0 || oldMode !== input.paymentMode;
    if (needsReconcile) {
      for (const tx of relatedTxs) {
        balances[tx.paymentMode] += tx.amount;
      }
      if (actualCashPaid > balances[input.paymentMode]) {
        return {
          success: false,
          message: `Insufficient ${locationLabels[input.paymentMode]} balance for Rs. ${actualCashPaid.toLocaleString('en-LK')} payout (Available: Rs. ${balances[input.paymentMode].toLocaleString('en-LK')}).`,
        };
      }
      if (actualCashPaid > 0) {
        balances[input.paymentMode] = Math.max(0, balances[input.paymentMode] - actualCashPaid);
      }

      nextCashTransactions = nextCashTransactions.filter(
        (t) => !(t.relatedEntityId === oldPurchase.id && t.type === 'FARMER_PAYOUT')
      );
      if (actualCashPaid > 0) {
        nextCashTransactions = [
          {
            id: `tx-edit-${Date.now()}`,
            date: input.date,
            time: makeTimeLabel(),
            type: 'FARMER_PAYOUT',
            category: 'Farmer Cash Purchase',
            amount: actualCashPaid,
            description: updatedDesc,
            paymentMode: input.paymentMode,
            relatedEntityId: oldPurchase.id,
          },
          ...nextCashTransactions,
        ];
      }
    }
  } else {
    if (oldPaid > 0 && relatedTxs.length <= 1 && oldMode !== input.paymentMode) {
      // Switching payment location on a payout: refund old location, charge new location
      balances[oldMode] += oldPaid;
      if (actualCashPaid > balances[input.paymentMode]) {
        return {
          success: false,
          message: `Insufficient ${locationLabels[input.paymentMode]} balance for Rs. ${actualCashPaid.toLocaleString('en-LK')} payout (Available: Rs. ${balances[input.paymentMode].toLocaleString('en-LK')}).`,
        };
      }
      balances[input.paymentMode] = Math.max(0, balances[input.paymentMode] - actualCashPaid);
    } else {
      if (cashDelta > 0 && cashDelta > balances[input.paymentMode]) {
        return {
          success: false,
          message: `Insufficient ${locationLabels[input.paymentMode]} balance for additional Rs. ${cashDelta.toLocaleString('en-LK')} payout (Available: Rs. ${balances[input.paymentMode].toLocaleString('en-LK')}).`,
        };
      }
      if (cashDelta !== 0) {
        balances[input.paymentMode] = Math.max(0, balances[input.paymentMode] - cashDelta);
      }
    }

    if (actualCashPaid === 0) {
      nextCashTransactions = nextCashTransactions.filter(
        (t) => t.relatedEntityId !== oldPurchase.id
      );
    } else if (relatedTxs.length === 1) {
      const targetTxId = relatedTxs[0].id;
      nextCashTransactions = nextCashTransactions.map((t) =>
        t.id === targetTxId
          ? {
              ...t,
              date: input.date,
              amount: actualCashPaid,
              paymentMode: input.paymentMode,
              description: updatedDesc,
            }
          : t
      );
    } else if (relatedTxs.length === 0 && oldMode !== input.paymentMode) {
      nextCashTransactions = [
        {
          id: `tx-edit-${Date.now()}`,
          date: input.date,
          time: makeTimeLabel(),
          type: 'FARMER_PAYOUT',
          category: 'Farmer Cash Purchase',
          amount: actualCashPaid,
          description: updatedDesc,
          paymentMode: input.paymentMode,
          relatedEntityId: oldPurchase.id,
        },
        ...nextCashTransactions,
      ];
    } else if (cashDelta !== 0) {
      nextCashTransactions = [
        {
          id: `tx-edit-${Date.now()}`,
          date: input.date,
          time: makeTimeLabel(),
          type: cashDelta > 0 ? 'FARMER_PAYOUT' : 'CAPITAL_IN',
          category: cashDelta > 0 ? 'Purchase Edit Payout' : 'Purchase Edit Refund',
          amount: Math.abs(cashDelta),
          description: `${cashDelta > 0 ? 'Additional payout' : 'Refund'} on editing ${oldPurchase.invoiceNo} (${input.farmerName.trim()})`,
          paymentMode: input.paymentMode,
          relatedEntityId: oldPurchase.id,
        },
        ...nextCashTransactions,
      ];
    }
  }

  const nextDrawerCash = balances.CASH_DRAWER;
  const nextBankBalance = balances.BANK_UPI;
  const nextWalletBalance = balances.WALLET;

  const updatedPurchase: FarmerPurchase = {
    ...oldPurchase,
    date: input.date,
    farmerName: input.farmerName.trim(),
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
    netCashPaidToFarmer: actualCashPaid,
    paymentStatus,
    unpaidPayableToFarmer: unpaidPayable,
    paymentDueDate: unpaidPayable > 0 ? (input.paymentDueDate || input.date) : input.date,
    paymentSettledDate: unpaidPayable === 0 ? input.date : undefined,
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
    const reqKg = Math.round(rawItem.netWeightKg * 100) / 100;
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
      legacyPool.remainingKg = Math.round((legacyPool.remainingKg - usedLegacyKg) * 100) / 100;
      legacyPool.remainingBags = Math.max(0, legacyPool.remainingBags - usedLegacyBags);
      legacyPool.weightedCostSum = Math.max(
        0,
        legacyPool.weightedCostSum - usedLegacyKg * legacyAvgCost
      );

      const extraKg = Math.round((reqKg - usedLegacyKg) * 100) / 100;
      const extraBags = Math.max(0, reqBags - usedLegacyBags);

      let extraCost = 0;
      let extraAllocs: LotAllocation[] = [];

      if (extraKg > 0) {
        const availInLots = workingLots
          .filter((l) => l.varietyId === v.id && l.remainingWeightKg > 0)
          .reduce((acc, l) => acc + l.remainingWeightKg, 0);
        if (availInLots < extraKg - 0.01) {
          return {
            success: false,
            message: `Insufficient ${v.name} stock: need ${extraKg} additional kg, only ${availInLots} kg available.`,
          };
        }
        extraAllocs = allocateFifoFromStockLots(workingLots, v.id, extraKg, extraBags);
        workingLots = deductFromStockLots(workingLots, extraAllocs);
        extraCost = extraAllocs.reduce((acc, a) => acc + a.weightKg * a.purchaseRatePerKg, 0);
      }

      const lineTotal = Math.round(reqKg * reqRate);
      const totalLineCost = Math.round(usedLegacyKg * legacyAvgCost + extraCost);
      const lineGrossProfit = lineTotal - totalLineCost;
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
  const totalAmount = computedItems.reduce((acc, it) => acc + it.lineTotal, 0);
  const grossProfit = computedItems.reduce((acc, it) => acc + it.lineGrossProfit, 0);
  const totalBags = computedItems.reduce((acc, it) => acc + it.bagsCount, 0);
  const totalNetKg = Math.round(computedItems.reduce((acc, it) => acc + it.netWeightKg, 0) * 100) / 100;

  const uniqueNames = Array.from(new Set(computedItems.map((it) => it.varietyName)));
  const uniqueIds = Array.from(new Set(computedItems.map((it) => it.varietyId)));
  const varietyName =
    uniqueNames.length === 1 ? uniqueNames[0] : `${uniqueNames.join(' & ')} (Both)`;
  const varietyId = uniqueIds.length === 1 ? uniqueIds[0] : 'var-multi';
  const effectiveRate = totalNetKg > 0 ? Math.round(totalAmount / totalNetKg) : 0;
  const effectiveCostBasis =
    totalNetKg > 0 ? Math.round(((totalAmount - grossProfit) / totalNetKg) * 100) / 100 : 0;

  // 5. Payment & cash/bank/wallet reconciliation (supports switching deposit location)
  const oldPaidTotal = getSalePaymentTotals(oldSale).totalPaid;
  const newPaidTotal = Math.min(totalAmount, Math.max(0, Math.round(input.cashPaidTotal || 0)));
  const cashDelta = newPaidTotal - oldPaidTotal;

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

  const relatedCashSaleTxsForOld = state.cashTransactions.filter(
    (t) => t.relatedEntityId === oldSale.id && t.type === 'BUYER_CASH_SALE'
  );
  const oldModeFromTx: 'CASH' | 'BANK_UPI' | 'WALLET' | null =
    relatedCashSaleTxsForOld.length === 1
      ? relatedCashSaleTxsForOld[0].paymentMode === 'WALLET'
        ? 'WALLET'
        : relatedCashSaleTxsForOld[0].paymentMode === 'BANK_UPI'
        ? 'BANK_UPI'
        : 'CASH'
      : null;
  const oldMode: 'CASH' | 'BANK_UPI' | 'WALLET' =
    oldSale.paymentHistory && oldSale.paymentHistory.length === 1
      ? oldSale.paymentHistory[0].paymentMode
      : oldModeFromTx || input.paymentMode;

  if (
    oldPaidTotal > 0 &&
    (oldSale.paymentHistory?.length || 0) <= 1 &&
    oldMode !== input.paymentMode
  ) {
    if (oldPaidTotal > balances[oldMode]) {
      return {
        success: false,
        message: `Cannot switch deposit from ${locationLabels[oldMode]} because only Rs. ${balances[oldMode].toLocaleString('en-LK')} remains in ${locationLabels[oldMode]}.`,
      };
    }
    balances[oldMode] -= oldPaidTotal;
    balances[input.paymentMode] += newPaidTotal;
  } else if (cashDelta !== 0) {
    balances[input.paymentMode] = Math.max(0, balances[input.paymentMode] + cashDelta);
  }

  const nextDrawerCash = balances.CASH;
  const nextBankBalance = balances.BANK_UPI;
  const nextWalletBalance = balances.WALLET;

  let nextPaymentHistory: CreditPaymentRecord[] = [...(oldSale.paymentHistory || [])];
  if (newPaidTotal === 0) {
    nextPaymentHistory = [];
  } else if (nextPaymentHistory.length === 0) {
    nextPaymentHistory = [
      {
        id: `cp-${Date.now()}`,
        date: input.date,
        amount: newPaidTotal,
        paymentMode: input.paymentMode,
        notes: 'Payment recorded on sale edit',
      },
    ];
  } else if (nextPaymentHistory.length === 1) {
    nextPaymentHistory = [
      {
        ...nextPaymentHistory[0],
        date: input.date,
        amount: newPaidTotal,
        paymentMode: input.paymentMode,
      },
    ];
  } else if (cashDelta > 0) {
    nextPaymentHistory.push({
      id: `cp-edit-${Date.now()}`,
      date: input.date,
      amount: cashDelta,
      paymentMode: input.paymentMode,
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

  const remainingCredit = Math.max(0, totalAmount - newPaidTotal);
  const nextStatus: BuyerSale['status'] =
    remainingCredit === 0 ? 'PAID' : newPaidTotal > 0 ? 'PARTIAL' : 'PENDING';

  // Sync cashTransactions
  let nextCashTransactions = [...state.cashTransactions];
  const relatedCashSaleTxs = nextCashTransactions.filter(
    (t) => t.relatedEntityId === oldSale.id && t.type === 'BUYER_CASH_SALE'
  );
  const txChannel: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' =
    input.paymentMode === 'CASH'
      ? 'CASH_DRAWER'
      : input.paymentMode === 'WALLET'
      ? 'WALLET'
      : 'BANK_UPI';

  if (newPaidTotal === 0) {
    nextCashTransactions = nextCashTransactions.filter((t) => t.relatedEntityId !== oldSale.id);
  } else if (relatedCashSaleTxs.length === 1 && nextPaymentHistory.length <= 1) {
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
  } else if (relatedCashSaleTxs.length === 0 && oldMode !== input.paymentMode) {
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
  } else if (cashDelta !== 0) {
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
    cashReceivedNow: nextPaymentHistory[0]?.amount ?? 0,
    creditAmount: totalAmount,
    dueDate: remainingCredit > 0 ? (input.dueDate || input.date) : input.date,
    status: nextStatus,
    paymentHistory: nextPaymentHistory,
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
    },
  };
}
