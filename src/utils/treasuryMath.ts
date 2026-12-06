import {
  BuyerSale,
  CashTransaction,
  MoneyLocation,
  MoneyTransfer,
  ProfitPayout,
  ShrinkageLog,
} from '../types';

export interface MoneyBalances {
  DRAWER: number;
  BANK: number;
  WALLET: number;
}

export const ALL_MONEY_LOCATIONS: MoneyLocation[] = ['DRAWER', 'BANK', 'WALLET'];

export const MONEY_LOCATION_LABELS: Record<MoneyLocation, string> = {
  DRAWER: 'Drawer',
  BANK: 'Bank Account',
  WALLET: 'Wallet',
};

export const locationToChannel = (
  location: MoneyLocation
): CashTransaction['paymentMode'] => {
  if (location === 'DRAWER') return 'CASH_DRAWER';
  if (location === 'BANK') return 'BANK_UPI';
  return 'WALLET';
};

export const channelToLocation = (
  channel: CashTransaction['paymentMode']
): MoneyLocation => {
  if (channel === 'CASH_DRAWER') return 'DRAWER';
  if (channel === 'BANK_UPI') return 'BANK';
  return 'WALLET';
};

export function roundMoney(amount: number): number {
  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0;
}

export function formatRupees(amount: number): string {
  const num = roundMoney(amount);
  const hasFraction = Math.abs(num % 1) > 0.001;
  return `Rs. ${num.toLocaleString('en-LK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  })}`;
}

export interface RetainedProfitSummary {
  totalEarnedNetProfit: number;
  totalPaidOut: number;
  availableRetainedProfit: number;
}

/**
 * Computes total earned net profit strictly from trading gross profit minus operating expenses.
 * Profit payouts and internal transfers NEVER affect earned business profit.
 */
export function calculateRetainedProfitSummary(
  buyerSales: Pick<BuyerSale, 'grossProfit'>[],
  cashTransactions: Pick<CashTransaction, 'type' | 'amount'>[],
  profitPayouts: Pick<ProfitPayout, 'amount'>[],
  shrinkageLogs: Pick<ShrinkageLog, 'reason' | 'estimatedCostLoss'>[] = []
): RetainedProfitSummary {
  const grossTradingProfit = buyerSales.reduce(
    (sum, sale) => sum + (Number.isFinite(sale.grossProfit) ? sale.grossProfit : 0),
    0
  );
  const operatingExpenses = cashTransactions
    .filter((tx) => tx.type === 'OPERATING_EXPENSE')
    .reduce((sum, tx) => sum + (Number.isFinite(tx.amount) ? tx.amount : 0), 0);
  const shrinkageAndSpoilageLosses = shrinkageLogs.reduce(
    (sum, log) => sum + (Number.isFinite(log.estimatedCostLoss) ? Math.max(0, log.estimatedCostLoss) : 0),
    0
  );

  const totalEarnedNetProfit = roundMoney(
    grossTradingProfit - operatingExpenses - shrinkageAndSpoilageLosses
  );
  const totalPaidOut = roundMoney(
    profitPayouts.reduce(
      (sum, payout) => sum + (Number.isFinite(payout.amount) ? payout.amount : 0),
      0
    )
  );
  const availableRetainedProfit = roundMoney(totalEarnedNetProfit - totalPaidOut);

  return {
    totalEarnedNetProfit,
    totalPaidOut,
    availableRetainedProfit,
  };
}

/**
 * Sums total capital deposited directly via the Drawer tab's "Deposit Capital" ("Capital Addition") entries.
 */
export function calculateDepositedBaseCapital(
  cashTransactions: Pick<CashTransaction, 'type' | 'category' | 'amount'>[]
): number {
  return roundMoney(
    cashTransactions
      .filter((tx) => tx.type === 'CAPITAL_IN' && tx.category === 'Capital Addition')
      .reduce(
        (sum, tx) => sum + (Number.isFinite(tx.amount) && tx.amount > 0 ? tx.amount : 0),
        0
      )
  );
}

export interface PriorDayProfitEntry {
  date: string;
  salesRevenue: number;
  grossProfit: number;
  operatingExpenses: number;
  netProfit: number;
}

export interface WorkingCapitalBreakdown {
  totalWorkingCapital: number;
  totalLiquidCash: number;
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  inventoryValue: number;
  uncollectedCredits: number;
  totalFarmerPayables: number;
  previousDaysNetProfit: number;
  previousDaysGrossProfit: number;
  previousDaysExpenses: number;
  previousDaysCount: number;
  previousDaysBreakdown: PriorDayProfitEntry[];
  todayNetProfit: number;
  todayGrossProfit: number;
  todayExpenses: number;
  totalEarnedNetProfit: number;
  totalPaidOut: number;
  retainedProfitsInCapital: number;
  baseWorkingCapital: number;
}

/**
 * Reconciles Live Business Net Working Capital from BOTH sides:
 * 1) Asset side: Liquid Cash (Drawer + Bank + Wallet) + Stock Valuation + Buyer Credits = totalWorkingCapital
 * 2) Origin side: Base Working Capital + Retained Profits (Previous Days' Profits + Today's Profit - Owner Payouts) = totalWorkingCapital
 */
export function calculateWorkingCapitalBreakdown(input: {
  todayDate: string;
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  inventoryValue: number;
  uncollectedCredits: number;
  totalFarmerPayables: number;
  buyerSales: Pick<BuyerSale, 'date' | 'totalAmount' | 'grossProfit'>[];
  cashTransactions: Pick<CashTransaction, 'date' | 'type' | 'amount'>[];
  profitPayouts: Pick<ProfitPayout, 'amount'>[];
  shrinkageLogs?: Pick<ShrinkageLog, 'date' | 'reason' | 'estimatedCostLoss'>[];
}): WorkingCapitalBreakdown {
  const drawerCash = Math.max(0, input.drawerCash);
  const bankBalance = Math.max(0, input.bankBalance);
  const walletBalance = Math.max(0, input.walletBalance);
  const totalLiquidCash = drawerCash + bankBalance + walletBalance;
  const inventoryValue = Math.max(0, input.inventoryValue);
  const uncollectedCredits = Math.max(0, input.uncollectedCredits);
  const totalFarmerPayables = Math.max(0, input.totalFarmerPayables);
  const shrinkageLogs = input.shrinkageLogs || [];

  const totalWorkingCapital =
    Math.round((totalLiquidCash + inventoryValue + uncollectedCredits) * 100) / 100;

  // Group sales, operating expenses, and spoilage write-offs by date
  const dayMap = new Map<
    string,
    { salesRevenue: number; grossProfit: number; operatingExpenses: number }
  >();

  for (const sale of input.buyerSales) {
    const entry = dayMap.get(sale.date) || {
      salesRevenue: 0,
      grossProfit: 0,
      operatingExpenses: 0,
    };
    entry.salesRevenue += Number.isFinite(sale.totalAmount) ? sale.totalAmount : 0;
    entry.grossProfit += Number.isFinite(sale.grossProfit) ? sale.grossProfit : 0;
    dayMap.set(sale.date, entry);
  }

  for (const tx of input.cashTransactions) {
    if (tx.type !== 'OPERATING_EXPENSE') continue;
    const entry = dayMap.get(tx.date) || {
      salesRevenue: 0,
      grossProfit: 0,
      operatingExpenses: 0,
    };
    entry.operatingExpenses += Number.isFinite(tx.amount) ? tx.amount : 0;
    dayMap.set(tx.date, entry);
  }

  for (const log of shrinkageLogs) {
    const entry = dayMap.get(log.date) || {
      salesRevenue: 0,
      grossProfit: 0,
      operatingExpenses: 0,
    };
    entry.operatingExpenses += Number.isFinite(log.estimatedCostLoss) ? Math.max(0, log.estimatedCostLoss) : 0;
    dayMap.set(log.date, entry);
  }

  const previousDaysBreakdown: PriorDayProfitEntry[] = [];
  let previousDaysGrossProfit = 0;
  let previousDaysExpenses = 0;
  let todayGrossProfit = 0;
  let todayExpenses = 0;

  for (const [date, stats] of dayMap.entries()) {
    const netProfit = Math.round(stats.grossProfit - stats.operatingExpenses);
    if (date < input.todayDate) {
      previousDaysGrossProfit += stats.grossProfit;
      previousDaysExpenses += stats.operatingExpenses;
      previousDaysBreakdown.push({
        date,
        salesRevenue: Math.round(stats.salesRevenue),
        grossProfit: Math.round(stats.grossProfit),
        operatingExpenses: Math.round(stats.operatingExpenses),
        netProfit,
      });
    } else if (date === input.todayDate) {
      todayGrossProfit += stats.grossProfit;
      todayExpenses += stats.operatingExpenses;
    }
  }

  previousDaysBreakdown.sort((a, b) => b.date.localeCompare(a.date));

  const previousDaysNetProfit = Math.round(previousDaysGrossProfit - previousDaysExpenses);
  const todayNetProfit = Math.round(todayGrossProfit - todayExpenses);

  const retainedSummary = calculateRetainedProfitSummary(
    input.buyerSales,
    input.cashTransactions,
    input.profitPayouts,
    shrinkageLogs
  );

  // Use retainedSummary.totalEarnedNetProfit so future-dated entries (if any) stay consistent,
  // while previousDaysNetProfit + todayNetProfit equals totalEarnedNetProfit for all <= todayDate.
  const retainedProfitsInCapital = retainedSummary.availableRetainedProfit;
  const baseWorkingCapital =
    Math.round((totalWorkingCapital - retainedProfitsInCapital) * 100) / 100;

  return {
    totalWorkingCapital,
    totalLiquidCash,
    drawerCash,
    bankBalance,
    walletBalance,
    inventoryValue,
    uncollectedCredits,
    totalFarmerPayables,
    previousDaysNetProfit,
    previousDaysGrossProfit: Math.round(previousDaysGrossProfit),
    previousDaysExpenses: Math.round(previousDaysExpenses),
    previousDaysCount: previousDaysBreakdown.length,
    previousDaysBreakdown,
    todayNetProfit,
    todayGrossProfit: Math.round(todayGrossProfit),
    todayExpenses: Math.round(todayExpenses),
    totalEarnedNetProfit: retainedSummary.totalEarnedNetProfit,
    totalPaidOut: retainedSummary.totalPaidOut,
    retainedProfitsInCapital,
    baseWorkingCapital,
  };
}

export interface TransferState {
  balances: MoneyBalances;
  moneyTransfers: MoneyTransfer[];
  cashTransactions: CashTransaction[];
}

export interface TransferResult {
  success: boolean;
  message: string;
  transfer?: MoneyTransfer;
  nextState?: TransferState;
}

export function applyMoneyTransfer(
  state: TransferState,
  input: {
    fromLocation: MoneyLocation;
    toLocation: MoneyLocation;
    amount: number;
    description?: string;
    date: string;
    time: string;
    idSeed?: number;
  }
): TransferResult {
  const { fromLocation, toLocation, description, date, time } = input;
  const amount = roundMoney(input.amount);

  if (fromLocation === toLocation) {
    return {
      success: false,
      message: 'Source and destination money locations cannot be the same.',
    };
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      success: false,
      message: 'Transfer amount must be greater than zero.',
    };
  }

  const availableSource = roundMoney(state.balances[fromLocation] ?? 0);
  if (amount > availableSource + 0.0001) {
    return {
      success: false,
      message: `Insufficient balance in ${MONEY_LOCATION_LABELS[fromLocation]} (${formatRupees(availableSource)} available).`,
    };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanDescription = description?.trim() || undefined;
  const fromLabel = MONEY_LOCATION_LABELS[fromLocation];
  const toLabel = MONEY_LOCATION_LABELS[toLocation];

  const fromBefore = availableSource;
  const toBefore = roundMoney(state.balances[toLocation] ?? 0);
  const fromAfter = roundMoney(fromBefore - amount);
  const toAfter = roundMoney(toBefore + amount);

  const transfer: MoneyTransfer = {
    id: `trf-${seed}`,
    date,
    time,
    createdAt,
    timestamp: seed,
    fromLocation,
    toLocation,
    amount,
    fromBefore,
    fromAfter,
    toBefore,
    toAfter,
    description: cleanDescription,
  };

  // Exactly ONE CashTransaction represents this internal transfer.
  const tx: CashTransaction = {
    id: `tx-${seed}`,
    date,
    time,
    createdAt,
    timestamp: seed,
    type: 'TRANSFER',
    category: 'Internal Cash Transfer',
    amount,
    description: cleanDescription
      ? `${fromLabel} → ${toLabel}: ${cleanDescription}`
      : `Transferred from ${fromLabel} to ${toLabel}`,
    paymentMode: locationToChannel(fromLocation),
    relatedEntityId: transfer.id,
    fromLocation,
    toLocation,
    fromBefore,
    fromAfter,
    toBefore,
    toAfter,
  };

  const nextBalances: MoneyBalances = {
    ...state.balances,
    [fromLocation]: fromAfter,
    [toLocation]: toAfter,
  };

  return {
    success: true,
    message: `Transferred ${formatRupees(amount)} from ${fromLabel} to ${toLabel}.`,
    transfer,
    nextState: {
      balances: nextBalances,
      moneyTransfers: [transfer, ...state.moneyTransfers],
      cashTransactions: [tx, ...state.cashTransactions],
    },
  };
}

export function applyUpdateMoneyTransfer(
  state: TransferState,
  input: {
    id: string;
    fromLocation: MoneyLocation;
    toLocation: MoneyLocation;
    amount: number;
    description?: string;
    date: string;
  }
): TransferResult {
  const newAmount = roundMoney(input.amount);
  if (input.fromLocation === input.toLocation) {
    return {
      success: false,
      message: 'Source and destination money locations cannot be the same.',
    };
  }
  if (!Number.isFinite(newAmount) || newAmount <= 0) {
    return {
      success: false,
      message: 'Transfer amount must be greater than zero.',
    };
  }
  if (!input.date.trim()) {
    return {
      success: false,
      message: 'Please select a valid transfer date.',
    };
  }

  const txById = state.cashTransactions.find(
    (t) => t.id === input.id && t.type === 'TRANSFER'
  );
  const resolvedTransferId = txById?.relatedEntityId || input.id;
  const existingTransfer = state.moneyTransfers.find(
    (t) => t.id === resolvedTransferId
  );
  const existingTx =
    txById ||
    state.cashTransactions.find(
      (t) => t.type === 'TRANSFER' && t.relatedEntityId === resolvedTransferId
    );

  if (!existingTransfer && !existingTx) {
    return { success: false, message: 'Transfer record not found.' };
  }

  const oldFrom: MoneyLocation =
    existingTransfer?.fromLocation ||
    existingTx?.fromLocation ||
    channelToLocation(existingTx!.paymentMode);
  const oldTo: MoneyLocation =
    existingTransfer?.toLocation || existingTx?.toLocation || 'BANK';
  const oldAmount = existingTransfer?.amount ?? existingTx?.amount ?? 0;

  // Pure delta math: reverse old transfer effect and apply new transfer effect without blocking on intermediate balances
  const nextBalances: MoneyBalances = { ...state.balances };
  nextBalances[oldFrom] = roundMoney((nextBalances[oldFrom] ?? 0) + oldAmount);
  nextBalances[oldTo] = roundMoney((nextBalances[oldTo] ?? 0) - oldAmount);
  nextBalances[input.fromLocation] = roundMoney(
    (nextBalances[input.fromLocation] ?? 0) - newAmount
  );
  nextBalances[input.toLocation] = roundMoney(
    (nextBalances[input.toLocation] ?? 0) + newAmount
  );

  const samePair = oldFrom === input.fromLocation && oldTo === input.toLocation;
  const prevFromBefore = existingTransfer?.fromBefore ?? existingTx?.fromBefore;
  const prevToBefore = existingTransfer?.toBefore ?? existingTx?.toBefore;

  const fromBefore =
    samePair && typeof prevFromBefore === 'number'
      ? prevFromBefore
      : roundMoney(nextBalances[input.fromLocation] + newAmount);
  const fromAfter = roundMoney(fromBefore - newAmount);
  const toBefore =
    samePair && typeof prevToBefore === 'number'
      ? prevToBefore
      : roundMoney(nextBalances[input.toLocation] - newAmount);
  const toAfter = roundMoney(toBefore + newAmount);

  const cleanDescription = input.description?.trim() || undefined;
  const fromLabel = MONEY_LOCATION_LABELS[input.fromLocation];
  const toLabel = MONEY_LOCATION_LABELS[input.toLocation];
  const cleanDate = input.date.trim();

  const updatedTransfer: MoneyTransfer = {
    id: existingTransfer?.id || resolvedTransferId,
    date: cleanDate,
    time: existingTransfer?.time || existingTx?.time || '12:00',
    createdAt: existingTransfer?.createdAt || existingTx?.createdAt,
    timestamp: existingTransfer?.timestamp || existingTx?.timestamp,
    fromLocation: input.fromLocation,
    toLocation: input.toLocation,
    amount: newAmount,
    fromBefore,
    fromAfter,
    toBefore,
    toAfter,
    description: cleanDescription,
  };

  const txDescription = cleanDescription
    ? `${fromLabel} → ${toLabel}: ${cleanDescription}`
    : `Transferred from ${fromLabel} to ${toLabel}`;

  const nextTransfers = existingTransfer
    ? state.moneyTransfers.map((t) =>
        t.id === existingTransfer.id ? updatedTransfer : t
      )
    : [updatedTransfer, ...state.moneyTransfers];

  const nextTransactions = existingTx
    ? state.cashTransactions.map((t) =>
        t.id === existingTx.id
          ? {
              ...t,
              date: cleanDate,
              amount: newAmount,
              description: txDescription,
              paymentMode: locationToChannel(input.fromLocation),
              fromLocation: input.fromLocation,
              toLocation: input.toLocation,
              fromBefore,
              fromAfter,
              toBefore,
              toAfter,
              relatedEntityId: updatedTransfer.id,
            }
          : t
      )
    : state.cashTransactions;

  return {
    success: true,
    message: `Updated transfer to ${formatRupees(newAmount)} (${fromLabel} → ${toLabel}).`,
    transfer: updatedTransfer,
    nextState: {
      balances: nextBalances,
      moneyTransfers: nextTransfers,
      cashTransactions: nextTransactions,
    },
  };
}

export function applyDeleteMoneyTransfer(
  state: TransferState,
  idOrTxId: string
): TransferResult {
  const txById = state.cashTransactions.find(
    (t) => t.id === idOrTxId && t.type === 'TRANSFER'
  );
  const resolvedTransferId = txById?.relatedEntityId || idOrTxId;
  const existingTransfer = state.moneyTransfers.find(
    (t) => t.id === resolvedTransferId
  );
  const existingTx =
    txById ||
    state.cashTransactions.find(
      (t) => t.type === 'TRANSFER' && t.relatedEntityId === resolvedTransferId
    );

  if (!existingTransfer && !existingTx) {
    return { success: false, message: 'Transfer record not found.' };
  }

  const fromLoc: MoneyLocation =
    existingTransfer?.fromLocation ||
    existingTx?.fromLocation ||
    channelToLocation(existingTx!.paymentMode);
  const toLoc: MoneyLocation =
    existingTransfer?.toLocation || existingTx?.toLocation || 'BANK';
  const amount = existingTransfer?.amount ?? existingTx?.amount ?? 0;

  const nextBalances: MoneyBalances = { ...state.balances };
  nextBalances[fromLoc] = (nextBalances[fromLoc] ?? 0) + amount;
  nextBalances[toLoc] = (nextBalances[toLoc] ?? 0) - amount;

  return {
    success: true,
    message: `Deleted transfer of ${formatRupees(amount)} (${MONEY_LOCATION_LABELS[fromLoc]} → ${MONEY_LOCATION_LABELS[toLoc]}) and restored balances.`,
    transfer: existingTransfer,
    nextState: {
      balances: nextBalances,
      moneyTransfers: state.moneyTransfers.filter(
        (t) => t.id !== resolvedTransferId
      ),
      cashTransactions: state.cashTransactions.filter(
        (t) =>
          !(
            t.type === 'TRANSFER' &&
            (t.id === idOrTxId ||
              t.id === existingTx?.id ||
              t.relatedEntityId === resolvedTransferId)
          )
      ),
    },
  };
}

export interface PayoutState {
  balances: MoneyBalances;
  profitPayouts: ProfitPayout[];
  cashTransactions: CashTransaction[];
  buyerSales: Pick<BuyerSale, 'grossProfit'>[];
  shrinkageLogs?: Pick<ShrinkageLog, 'reason' | 'estimatedCostLoss'>[];
}

export interface PayoutMutationResult {
  success: boolean;
  message: string;
  payout?: ProfitPayout;
  nextState?: {
    balances: MoneyBalances;
    profitPayouts: ProfitPayout[];
    cashTransactions: CashTransaction[];
  };
}

function validatePayoutRules(
  balances: MoneyBalances,
  availableRetainedProfit: number,
  location: MoneyLocation,
  amount: number,
  date: string
): string | null {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Payout amount must be greater than zero.';
  }
  if (!date.trim()) {
    return 'Please select a valid payout date.';
  }

  const eligibleProfit = Math.max(0, availableRetainedProfit);
  const locationCash = balances[location] ?? 0;

  if (amount > eligibleProfit) {
    return `Payout exceeds available earned profit! Available profit for withdrawal: ${formatRupees(eligibleProfit)} (requested ${formatRupees(amount)}). Working capital cannot be withdrawn as profit.`;
  }

  if (amount > locationCash) {
    return `Insufficient cash in ${MONEY_LOCATION_LABELS[location]}! Available: ${formatRupees(locationCash)} (requested ${formatRupees(amount)}).`;
  }

  return null;
}

export function applyCreatePayout(
  state: PayoutState,
  input: {
    location: MoneyLocation;
    amount: number;
    date: string;
    time: string;
    description?: string;
  idSeed?: number;
  }
): PayoutMutationResult {
  const amount = roundMoney(input.amount);
  const summary = calculateRetainedProfitSummary(
    state.buyerSales,
    state.cashTransactions,
    state.profitPayouts,
    state.shrinkageLogs || []
  );

  const error = validatePayoutRules(
    state.balances,
    summary.availableRetainedProfit,
    input.location,
    amount,
    input.date
  );
  if (error) {
    return { success: false, message: error };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanDescription = input.description?.trim() || undefined;
  const locationLabel = MONEY_LOCATION_LABELS[input.location];

  const payout: ProfitPayout = {
    id: `pay-${seed}`,
    date: input.date.trim(),
    time: input.time,
    createdAt,
    timestamp: seed,
    location: input.location,
    amount,
    description: cleanDescription,
  };

  const tx: CashTransaction = {
    id: `tx-${seed}`,
    date: payout.date,
    time: payout.time,
    createdAt,
    timestamp: seed,
    type: 'PROFIT_PAYOUT',
    category: 'Owner Profit Payout',
    amount,
    description: cleanDescription
      ? `Profit payout from ${locationLabel}: ${cleanDescription}`
      : `Owner profit payout taken from ${locationLabel}`,
    paymentMode: locationToChannel(input.location),
    relatedEntityId: payout.id,
    fromLocation: input.location,
  };

  return {
    success: true,
    message: `Recorded profit payout of ${formatRupees(amount)} from ${locationLabel}.`,
    payout,
    nextState: {
      balances: {
        ...state.balances,
        [input.location]: roundMoney(state.balances[input.location] - amount),
      },
      profitPayouts: [payout, ...state.profitPayouts],
      cashTransactions: [tx, ...state.cashTransactions],
    },
  };
}

export function applyUpdatePayout(
  state: PayoutState,
  input: {
    id: string;
    location: MoneyLocation;
    amount: number;
    date: string;
    description?: string;
    updatedTime?: string;
  }
): PayoutMutationResult {
  const existing = state.profitPayouts.find((p) => p.id === input.id);
  if (!existing) {
    return { success: false, message: 'Profit payout record not found.' };
  }

  const newAmount = roundMoney(input.amount);
  if (!Number.isFinite(newAmount) || newAmount <= 0) {
    return { success: false, message: 'Payout amount must be greater than zero.' };
  }
  if (!input.date.trim()) {
    return { success: false, message: 'Please select a valid payout date.' };
  }

  // Safe delta math: never block historical edits due to intermediate balance or profit checks
  const nextBalances: MoneyBalances = { ...state.balances };
  if (existing.location === input.location) {
    const delta = newAmount - existing.amount;
    nextBalances[input.location] = (nextBalances[input.location] ?? 0) - delta;
  } else {
    nextBalances[existing.location] =
      (nextBalances[existing.location] ?? 0) + existing.amount;
    nextBalances[input.location] =
      (nextBalances[input.location] ?? 0) - newAmount;
  }

  const txsWithoutOld = state.cashTransactions.filter(
    (t) => !(t.type === 'PROFIT_PAYOUT' && t.relatedEntityId === existing.id)
  );

  const cleanDescription = input.description?.trim() || undefined;
  const locationLabel = MONEY_LOCATION_LABELS[input.location];

  const updatedPayout: ProfitPayout = {
    ...existing,
    location: input.location,
    amount: newAmount,
    date: input.date.trim(),
    description: cleanDescription,
    updatedAt: input.updatedTime || new Date().toISOString(),
  };

  const existingTx = state.cashTransactions.find(
    (t) => t.type === 'PROFIT_PAYOUT' && t.relatedEntityId === existing.id
  );

  const updatedTx: CashTransaction = {
    id: existingTx?.id || `tx-${existing.id}`,
    date: updatedPayout.date,
    time: existingTx?.time || updatedPayout.time,
    type: 'PROFIT_PAYOUT',
    category: 'Owner Profit Payout',
    amount: newAmount,
    description: cleanDescription
      ? `Profit payout from ${locationLabel}: ${cleanDescription}`
      : `Owner profit payout taken from ${locationLabel}`,
    paymentMode: locationToChannel(input.location),
    relatedEntityId: updatedPayout.id,
    fromLocation: input.location,
  };

  // Preserve list positions cleanly
  const nextPayouts = state.profitPayouts.map((p) =>
    p.id === existing.id ? updatedPayout : p
  );
  const nextTransactions = existingTx
    ? state.cashTransactions.map((t) =>
        t.type === 'PROFIT_PAYOUT' && t.relatedEntityId === existing.id
          ? updatedTx
          : t
      )
    : [updatedTx, ...txsWithoutOld];

  return {
    success: true,
    message: `Updated profit payout to ${formatRupees(newAmount)} from ${locationLabel}.`,
    payout: updatedPayout,
    nextState: {
      balances: nextBalances,
      profitPayouts: nextPayouts,
      cashTransactions: nextTransactions,
    },
  };
}

export function applyDeletePayout(
  state: Pick<PayoutState, 'balances' | 'profitPayouts' | 'cashTransactions'>,
  payoutId: string
): PayoutMutationResult {
  const existing = state.profitPayouts.find((p) => p.id === payoutId);
  if (!existing) {
    return { success: false, message: 'Profit payout record not found.' };
  }

  const nextBalances: MoneyBalances = {
    ...state.balances,
    [existing.location]: (state.balances[existing.location] ?? 0) + existing.amount,
  };

  const nextPayouts = state.profitPayouts.filter((p) => p.id !== payoutId);
  const nextTransactions = state.cashTransactions.filter(
    (t) => !(t.type === 'PROFIT_PAYOUT' && t.relatedEntityId === payoutId)
  );

  return {
    success: true,
    message: `Deleted payout and restored ${formatRupees(existing.amount)} to ${MONEY_LOCATION_LABELS[existing.location]} and retained profit.`,
    payout: existing,
    nextState: {
      balances: nextBalances,
      profitPayouts: nextPayouts,
      cashTransactions: nextTransactions,
    },
  };
}

export interface ExpenseCategoryPreset {
  id: string;
  label: string;
  placeholder: string;
}

export const EXPENSE_CATEGORIES: ExpenseCategoryPreset[] = [
  {
    id: 'Food & Tea',
    label: 'Food & Tea',
    placeholder: 'e.g. Lunch, tea & refreshments for workers',
  },
  {
    id: 'Transport & Fuel',
    label: 'Transport & Fuel',
    placeholder: 'e.g. Lorry hire, tuk-tuk, diesel / petrol',
  },
  {
    id: 'Unloading & Labor',
    label: 'Unloading & Labor',
    placeholder: 'e.g. 4 workers unloading 60 sacks',
  },
  {
    id: 'Sacks & Packaging',
    label: 'Sacks & Packaging',
    placeholder: 'e.g. Poly mesh sacks, twine & tags',
  },
  {
    id: 'Weighing Scale Fee',
    label: 'Weighing Scale Fee',
    placeholder: 'e.g. Scale platform / weighbridge charge',
  },
  {
    id: 'Store Rent & Bills',
    label: 'Store Rent & Bills',
    placeholder: 'e.g. Shop rent, electricity or water bill',
  },
  {
    id: 'Other Expense',
    label: 'Other Expense',
    placeholder: 'e.g. Enter custom expense details',
  },
];

export interface ExpenseState {
  balances: MoneyBalances;
  cashTransactions: CashTransaction[];
}

export interface ExpenseMutationResult {
  success: boolean;
  message: string;
  expense?: CashTransaction;
  nextState?: ExpenseState;
}

function validateExpenseInput(
  balances: MoneyBalances,
  location: MoneyLocation,
  category: string,
  amount: number,
  date: string
): string | null {
  if (!category.trim()) {
    return 'Please select or enter an expense category.';
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Expense amount must be greater than zero.';
  }
  if (!date.trim()) {
    return 'Please select a valid expense date.';
  }

  const available = balances[location] ?? 0;
  if (amount > available) {
    return `Insufficient funds in ${MONEY_LOCATION_LABELS[location]}! Available: ${formatRupees(available)} (requested ${formatRupees(amount)}).`;
  }

  return null;
}

export function applyCreateExpense(
  state: ExpenseState,
  input: {
    category: string;
    amount: number;
    description?: string;
    location: MoneyLocation;
    date: string;
    time: string;
    idSeed?: number;
  }
): ExpenseMutationResult {
  const cleanCategory = input.category.trim();
  const amount = roundMoney(input.amount);
  const error = validateExpenseInput(
    state.balances,
    input.location,
    cleanCategory,
    amount,
    input.date
  );
  if (error) {
    return { success: false, message: error };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanDescription = input.description?.trim() || cleanCategory;
  const locationLabel = MONEY_LOCATION_LABELS[input.location];

  const tx: CashTransaction = {
    id: `tx-exp-${seed}`,
    date: input.date.trim(),
    time: input.time,
    createdAt,
    timestamp: seed,
    type: 'OPERATING_EXPENSE',
    category: cleanCategory,
    amount,
    description: cleanDescription,
    paymentMode: locationToChannel(input.location),
  };

  return {
    success: true,
    message: `Recorded ${cleanCategory} expense of ${formatRupees(amount)} from ${locationLabel} (deducted from ${tx.date} profit).`,
    expense: tx,
    nextState: {
      balances: {
        ...state.balances,
        [input.location]: roundMoney(state.balances[input.location] - amount),
      },
      cashTransactions: [tx, ...state.cashTransactions],
    },
  };
}

export function applyUpdateExpense(
  state: ExpenseState,
  input: {
    id: string;
    category: string;
    amount: number;
    description?: string;
    location: MoneyLocation;
    date: string;
  }
): ExpenseMutationResult {
  const existing = state.cashTransactions.find(
    (t) => t.id === input.id && t.type === 'OPERATING_EXPENSE'
  );
  if (!existing) {
    return { success: false, message: 'Expense record not found.' };
  }

  const cleanCategory = input.category.trim();
  const newAmount = roundMoney(input.amount);
  if (!cleanCategory) {
    return { success: false, message: 'Please select or enter an expense category.' };
  }
  if (!Number.isFinite(newAmount) || newAmount <= 0) {
    return { success: false, message: 'Expense amount must be greater than zero.' };
  }
  if (!input.date.trim()) {
    return { success: false, message: 'Please select a valid expense date.' };
  }

  const oldLocation = channelToLocation(existing.paymentMode);
  const nextBalances: MoneyBalances = { ...state.balances };
  if (oldLocation === input.location) {
    const delta = newAmount - existing.amount;
    nextBalances[oldLocation] = roundMoney((nextBalances[oldLocation] ?? 0) - delta);
  } else {
    nextBalances[oldLocation] = roundMoney((nextBalances[oldLocation] ?? 0) + existing.amount);
    nextBalances[input.location] = roundMoney((nextBalances[input.location] ?? 0) - newAmount);
  }

  const cleanDescription = input.description?.trim() || cleanCategory;
  const updatedTx: CashTransaction = {
    ...existing,
    date: input.date.trim(),
    category: cleanCategory,
    amount: newAmount,
    description: cleanDescription,
    paymentMode: locationToChannel(input.location),
  };

  const nextTransactions = state.cashTransactions.map((t) =>
    t.id === existing.id ? updatedTx : t
  );

  return {
    success: true,
    message: `Updated ${cleanCategory} expense to ${formatRupees(newAmount)} (${MONEY_LOCATION_LABELS[input.location]}).`,
    expense: updatedTx,
    nextState: {
      balances: nextBalances,
      cashTransactions: nextTransactions,
    },
  };
}

export function applyDeleteExpense(
  state: ExpenseState,
  expenseId: string
): ExpenseMutationResult {
  const existing = state.cashTransactions.find(
    (t) => t.id === expenseId && t.type === 'OPERATING_EXPENSE'
  );
  if (!existing) {
    return { success: false, message: 'Expense record not found.' };
  }

  const location = channelToLocation(existing.paymentMode);
  const nextBalances: MoneyBalances = {
    ...state.balances,
    [location]: roundMoney((state.balances[location] ?? 0) + existing.amount),
  };

  const nextTransactions = state.cashTransactions.filter((t) => t.id !== expenseId);

  return {
    success: true,
    message: `Deleted ${existing.category} expense (${formatRupees(existing.amount)}) and restored ${MONEY_LOCATION_LABELS[location]} & profit.`,
    expense: existing,
    nextState: {
      balances: nextBalances,
      cashTransactions: nextTransactions,
    },
  };
}

export function applyUpdateCapitalDeposit(
  state: ExpenseState,
  input: {
    id: string;
    amount: number;
    description?: string;
    location: MoneyLocation;
    date: string;
    category?: string;
  }
): ExpenseMutationResult {
  const existing = state.cashTransactions.find(
    (t) => t.id === input.id && t.type === 'CAPITAL_IN'
  );
  if (!existing) {
    return { success: false, message: 'Capital deposit record not found.' };
  }

  const newAmount = roundMoney(input.amount);
  if (!Number.isFinite(newAmount) || newAmount <= 0) {
    return { success: false, message: 'Deposit amount must be greater than zero.' };
  }
  if (!input.date.trim()) {
    return { success: false, message: 'Please select a valid deposit date.' };
  }

  const oldLocation = channelToLocation(existing.paymentMode);
  const nextBalances: MoneyBalances = { ...state.balances };
  if (oldLocation === input.location) {
    const delta = newAmount - existing.amount;
    nextBalances[oldLocation] = (nextBalances[oldLocation] ?? 0) + delta;
  } else {
    nextBalances[oldLocation] = (nextBalances[oldLocation] ?? 0) - existing.amount;
    nextBalances[input.location] = (nextBalances[input.location] ?? 0) + newAmount;
  }

  const cleanCategory = input.category?.trim() || existing.category || 'Capital Addition';
  const cleanDescription = input.description?.trim() || cleanCategory;
  const updatedTx: CashTransaction = {
    ...existing,
    date: input.date.trim(),
    category: cleanCategory,
    amount: newAmount,
    description: cleanDescription,
    paymentMode: locationToChannel(input.location),
  };

  const nextTransactions = state.cashTransactions.map((t) =>
    t.id === existing.id ? updatedTx : t
  );

  return {
    success: true,
    message: `Updated capital deposit to ${formatRupees(newAmount)} (${MONEY_LOCATION_LABELS[input.location]}).`,
    expense: updatedTx,
    nextState: {
      balances: nextBalances,
      cashTransactions: nextTransactions,
    },
  };
}

export function applyDeleteCapitalDeposit(
  state: ExpenseState,
  txId: string
): ExpenseMutationResult {
  const existing = state.cashTransactions.find(
    (t) => t.id === txId && t.type === 'CAPITAL_IN'
  );
  if (!existing) {
    return { success: false, message: 'Capital deposit record not found.' };
  }

  const location = channelToLocation(existing.paymentMode);
  const nextBalances: MoneyBalances = {
    ...state.balances,
    [location]: (state.balances[location] ?? 0) - existing.amount,
  };

  const nextTransactions = state.cashTransactions.filter((t) => t.id !== txId);

  return {
    success: true,
    message: `Deleted ${existing.category} (${formatRupees(existing.amount)}) and adjusted ${MONEY_LOCATION_LABELS[location]} & Base Capital.`,
    expense: existing,
    nextState: {
      balances: nextBalances,
      cashTransactions: nextTransactions,
    },
  };
}

