import {
  BuyerAdvanceCashByLocation,
  BuyerSale,
  CashTransaction,
  LoanCashByLocation,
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

export const EMPTY_LOAN_CASH_BY_LOCATION: LoanCashByLocation = {
  DRAWER: 0,
  BANK: 0,
  WALLET: 0,
};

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

export function getOwnCashAtLocation(
  totalBalance: number,
  loanMoneyBalance: number,
  buyerAdvanceBalance = 0
): number {
  const total = Math.max(0, roundMoney(totalBalance));
  const loan = Math.max(0, Math.min(total, roundMoney(loanMoneyBalance)));
  const maxAdv = Math.max(0, roundMoney(total - loan));
  const adv = Math.max(0, Math.min(maxAdv, roundMoney(buyerAdvanceBalance)));
  return roundMoney(Math.max(0, total - loan - adv));
}

export function clampLoanCashByLocation(
  balances: MoneyBalances,
  loanCash?: Partial<LoanCashByLocation>
): LoanCashByLocation {
  const src = loanCash || {};
  const clamp = (val: unknown, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return roundMoney(Math.min(Math.max(0, max), n));
  };
  return {
    DRAWER: clamp(src.DRAWER, balances.DRAWER),
    BANK: clamp(src.BANK, balances.BANK),
    WALLET: clamp(src.WALLET, balances.WALLET),
  };
}

export function getLocationSplitBreakdown(
  balances: MoneyBalances,
  loanCashByLocation?: Partial<LoanCashByLocation>,
  buyerAdvanceCashByLocation?: Partial<BuyerAdvanceCashByLocation>
): {
  ownCash: MoneyBalances;
  loanCash: LoanCashByLocation;
  advanceCash: BuyerAdvanceCashByLocation;
  totalOwnCash: number;
  totalLoanCash: number;
  totalAdvanceCash: number;
} {
  const loanCash = clampLoanCashByLocation(balances, loanCashByLocation);
  const srcAdv = buyerAdvanceCashByLocation || {};
  const clampAdv = (loc: MoneyLocation) => {
    const n = Number(srcAdv[loc]);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const maxAvail = Math.max(0, roundMoney((balances[loc] ?? 0) - loanCash[loc]));
    return roundMoney(Math.min(maxAvail, n));
  };
  const advanceCash: BuyerAdvanceCashByLocation = {
    DRAWER: clampAdv('DRAWER'),
    BANK: clampAdv('BANK'),
    WALLET: clampAdv('WALLET'),
  };
  const ownCash: MoneyBalances = {
    DRAWER: getOwnCashAtLocation(balances.DRAWER, loanCash.DRAWER, advanceCash.DRAWER),
    BANK: getOwnCashAtLocation(balances.BANK, loanCash.BANK, advanceCash.BANK),
    WALLET: getOwnCashAtLocation(balances.WALLET, loanCash.WALLET, advanceCash.WALLET),
  };
  return {
    ownCash,
    loanCash,
    advanceCash,
    totalOwnCash: roundMoney(ownCash.DRAWER + ownCash.BANK + ownCash.WALLET),
    totalLoanCash: roundMoney(loanCash.DRAWER + loanCash.BANK + loanCash.WALLET),
    totalAdvanceCash: roundMoney(advanceCash.DRAWER + advanceCash.BANK + advanceCash.WALLET),
  };
}

export interface LoanCoveredPaymentSplitResult {
  ok: boolean;
  ownCashPaid: number;
  loanMoneyPaid: number;
  needsLoanCoverPrompt: boolean;
  shortfall: number;
  message?: string;
}

/**
 * Resolves how a cash outflow from a single money location should be funded between
 * Shop/Own Cash and Borrowed Loan Money sitting in that location.
 * Always checks Own Cash first unless `payFullyFromLoan` is explicitly chosen.
 */
export function computeLoanCoveredPaymentSplit(input: {
  locationLabel?: string;
  ownCash: number;
  loanCash: number;
  amount: number;
  coverShortfallFromLoan?: boolean;
  payFullyFromLoan?: boolean;
}): LoanCoveredPaymentSplitResult {
  const locName = input.locationLabel || 'selected location';
  const amount = roundMoney(Math.max(0, input.amount));
  const ownCash = roundMoney(Math.max(0, input.ownCash));
  const loanCash = roundMoney(Math.max(0, input.loanCash));

  if (amount <= 0) {
    return {
      ok: true,
      ownCashPaid: 0,
      loanMoneyPaid: 0,
      needsLoanCoverPrompt: false,
      shortfall: 0,
    };
  }

  if (input.payFullyFromLoan) {
    if (loanCash + 0.001 >= amount) {
      return {
        ok: true,
        ownCashPaid: 0,
        loanMoneyPaid: amount,
        needsLoanCoverPrompt: false,
        shortfall: 0,
      };
    }
    return {
      ok: false,
      ownCashPaid: 0,
      loanMoneyPaid: 0,
      needsLoanCoverPrompt: false,
      shortfall: roundMoney(amount - loanCash),
      message: `Insufficient Loan Money in ${locName} (${formatRupees(loanCash)} Loan Money available, requested ${formatRupees(amount)}).`,
    };
  }

  if (ownCash + 0.001 >= amount) {
    return {
      ok: true,
      ownCashPaid: amount,
      loanMoneyPaid: 0,
      needsLoanCoverPrompt: false,
      shortfall: 0,
    };
  }

  const shortfall = roundMoney(Math.max(0, amount - ownCash));
  const combined = roundMoney(ownCash + loanCash);

  if (combined + 0.001 >= amount) {
    if (input.coverShortfallFromLoan) {
      return {
        ok: true,
        ownCashPaid: ownCash,
        loanMoneyPaid: roundMoney(Math.min(loanCash, shortfall)),
        needsLoanCoverPrompt: false,
        shortfall,
      };
    }
    return {
      ok: false,
      ownCashPaid: 0,
      loanMoneyPaid: 0,
      needsLoanCoverPrompt: true,
      shortfall,
      message: `${locName} only has ${formatRupees(ownCash)} Own Cash (short by ${formatRupees(shortfall)}). Check "Cover remaining shortfall from Loan Money" (${formatRupees(loanCash)} available) or switch location.`,
    };
  }

  return {
    ok: false,
    ownCashPaid: 0,
    loanMoneyPaid: 0,
    needsLoanCoverPrompt: false,
    shortfall,
    message: `Insufficient funds in ${locName}! Own Cash: ${formatRupees(ownCash)} · Loan Money: ${formatRupees(loanCash)} (Total ${formatRupees(combined)}, requested ${formatRupees(amount)}).`,
  };
}

export interface RetainedProfitSummary {
  totalEarnedNetProfit: number;
  baselineProfitOverride: number;
  liveRecordedNetProfit: number;
  totalWriteOffLosses: number;
  totalPaidOut: number;
  availableRetainedProfit: number;
}

/**
 * Computes total earned net profit strictly from trading gross profit minus operating expenses,
 * stock losses, and buyer credit write-offs/price adjustments, plus any active baseline profit override.
 * Profit payouts and internal transfers NEVER affect earned business profit.
 */
export function calculateRetainedProfitSummary(
  buyerSales: Array<
    Pick<BuyerSale, 'grossProfit'> & {
      date?: string;
      writeOffAmount?: number;
      writeOffDate?: string;
    }
  >,
  cashTransactions: Array<Pick<CashTransaction, 'type' | 'amount'> & { date?: string }>,
  profitPayouts: Pick<ProfitPayout, 'amount'>[],
  shrinkageLogs: Array<Pick<ShrinkageLog, 'reason' | 'estimatedCostLoss'> & { date?: string }> = [],
  options?: { todayDate?: string; previousDaysProfitOverride?: number | null }
): RetainedProfitSummary {
  const overridePrev = options?.previousDaysProfitOverride;
  const baselineProfitOverride =
    typeof overridePrev === 'number' && Number.isFinite(overridePrev)
      ? roundMoney(overridePrev)
      : 0;

  const grossTradingProfit = buyerSales.reduce(
    (sum, sale) => sum + (Number.isFinite(sale.grossProfit) ? sale.grossProfit : 0),
    0
  );
  const operatingExpenses = cashTransactions
    .filter((tx) => tx.type === 'OPERATING_EXPENSE')
    .reduce((sum, tx) => sum + (Number.isFinite(tx.amount) ? tx.amount : 0), 0);
  const shrinkageAndSpoilageLosses = shrinkageLogs.reduce(
    (sum, log) =>
      sum + (Number.isFinite(log.estimatedCostLoss) ? Math.max(0, log.estimatedCostLoss) : 0),
    0
  );
  const totalWriteOffLosses = roundMoney(
    buyerSales.reduce(
      (sum, sale) =>
        sum + (Number.isFinite(sale.writeOffAmount) ? Math.max(0, sale.writeOffAmount!) : 0),
      0
    )
  );

  const liveRecordedNetProfit = roundMoney(
    grossTradingProfit - operatingExpenses - shrinkageAndSpoilageLosses - totalWriteOffLosses
  );
  const totalEarnedNetProfit = roundMoney(baselineProfitOverride + liveRecordedNetProfit);

  const totalPaidOut = roundMoney(
    profitPayouts.reduce(
      (sum, payout) => sum + (Number.isFinite(payout.amount) ? payout.amount : 0),
      0
    )
  );
  const availableRetainedProfit = roundMoney(totalEarnedNetProfit - totalPaidOut);

  return {
    totalEarnedNetProfit,
    baselineProfitOverride,
    liveRecordedNetProfit,
    totalWriteOffLosses,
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

/**
 * Sums total capital returned/withdrawn directly via "Return Capital" ("Capital Withdrawal") entries.
 * Distinct from Profit Payouts and never reduces earned profit or inflates Payouts Taken.
 */
export function calculateCapitalWithdrawalsTotal(
  cashTransactions: Pick<CashTransaction, 'type' | 'category' | 'amount'>[]
): number {
  return roundMoney(
    cashTransactions
      .filter((tx) => tx.type === 'CAPITAL_OUT' && tx.category === 'Capital Withdrawal')
      .reduce(
        (sum, tx) => sum + (Number.isFinite(tx.amount) && tx.amount > 0 ? tx.amount : 0),
        0
      )
  );
}

export function calculateNetBaseCapital(
  cashTransactions: Pick<CashTransaction, 'type' | 'category' | 'amount'>[]
): number {
  return roundMoney(
    calculateDepositedBaseCapital(cashTransactions) -
      calculateCapitalWithdrawalsTotal(cashTransactions)
  );
}

export interface PriorDayProfitEntry {
  date: string;
  salesRevenue: number;
  grossProfit: number;
  operatingExpenses: number;
  writeOffLosses?: number;
  netProfit: number;
}

export interface WorkingCapitalBreakdown {
  totalWorkingCapital: number;
  totalLiquidCash: number;
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  heldUpBalance: number;
  inventoryValue: number;
  uncollectedCredits: number;
  totalFarmerPayables: number;
  unspentBuyerAdvances: number;
  baselineProfitOverride: number;
  livePreviousDaysNetProfit: number;
  liveRecordedNetProfit: number;
  previousDaysNetProfit: number;
  previousDaysGrossProfit: number;
  previousDaysExpenses: number;
  previousDaysWriteOffLosses: number;
  previousDaysCount: number;
  previousDaysBreakdown: PriorDayProfitEntry[];
  todayNetProfit: number;
  todayGrossProfit: number;
  todayExpenses: number;
  todayWriteOffLosses: number;
  totalWriteOffLosses: number;
  totalEarnedNetProfit: number;
  totalPaidOut: number;
  retainedProfitsInCapital: number;
  baseWorkingCapital: number;
}

/**
 * Reconciles Live Business Net Working Capital from BOTH sides:
 * 1) Asset side: Liquid Cash (Drawer + Bank + Wallet) + Held Up (Money Lent Out) + Stock Valuation + Buyer Credits - Unspent Buyer Advances = totalWorkingCapital
 * 2) Origin side: Base Working Capital + Retained Profits (Baseline Override + Live Previous Days' Profits + Today's Profit - Owner Payouts) = totalWorkingCapital
 */
export function calculateWorkingCapitalBreakdown(input: {
  todayDate: string;
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  heldUpBalance?: number;
  inventoryValue: number;
  uncollectedCredits: number;
  totalFarmerPayables: number;
  unspentBuyerAdvances?: number;
  buyerSales: Array<
    Pick<BuyerSale, 'date' | 'totalAmount' | 'grossProfit' | 'isOpeningBaseline'> &
      Partial<Pick<BuyerSale, 'writeOffAmount' | 'writeOffDate'>>
  >;
  cashTransactions: Pick<CashTransaction, 'date' | 'type' | 'amount'>[];
  profitPayouts: Pick<ProfitPayout, 'amount'>[];
  shrinkageLogs?: Pick<ShrinkageLog, 'date' | 'reason' | 'estimatedCostLoss'>[];
  previousDaysProfitOverride?: number | null;
}): WorkingCapitalBreakdown {
  const drawerCash = Math.max(0, input.drawerCash);
  const bankBalance = Math.max(0, input.bankBalance);
  const walletBalance = Math.max(0, input.walletBalance);
  const heldUpBalance = Math.max(0, roundMoney(input.heldUpBalance || 0));
  const totalLiquidCash = drawerCash + bankBalance + walletBalance;
  const inventoryValue = Math.max(0, input.inventoryValue);
  const uncollectedCredits = Math.max(0, input.uncollectedCredits);
  const totalFarmerPayables = Math.max(0, input.totalFarmerPayables);
  const unspentBuyerAdvances = Math.max(0, roundMoney(input.unspentBuyerAdvances || 0));
  const shrinkageLogs = input.shrinkageLogs || [];

  const totalWorkingCapital =
    Math.round(
      (totalLiquidCash + heldUpBalance + inventoryValue + uncollectedCredits - unspentBuyerAdvances) *
        100
    ) / 100;

  // Group sales, operating expenses, spoilage write-offs, and credit write-offs by date
  const dayMap = new Map<
    string,
    { salesRevenue: number; grossProfit: number; operatingExpenses: number; writeOffLosses: number }
  >();

  for (const sale of input.buyerSales) {
    if (!sale.isOpeningBaseline) {
      const entry = dayMap.get(sale.date) || {
        salesRevenue: 0,
        grossProfit: 0,
        operatingExpenses: 0,
        writeOffLosses: 0,
      };
      entry.salesRevenue += Number.isFinite(sale.totalAmount) ? sale.totalAmount : 0;
      entry.grossProfit += Number.isFinite(sale.grossProfit) ? sale.grossProfit : 0;
      dayMap.set(sale.date, entry);
    }

    const writeOff = Number.isFinite(sale.writeOffAmount)
      ? Math.max(0, sale.writeOffAmount!)
      : 0;
    if (writeOff > 0) {
      const writeOffDate = (sale.writeOffDate || '').trim() || sale.date;
      const wEntry = dayMap.get(writeOffDate) || {
        salesRevenue: 0,
        grossProfit: 0,
        operatingExpenses: 0,
        writeOffLosses: 0,
      };
      wEntry.writeOffLosses += writeOff;
      dayMap.set(writeOffDate, wEntry);
    }
  }

  for (const tx of input.cashTransactions) {
    if (tx.type !== 'OPERATING_EXPENSE') continue;
    const entry = dayMap.get(tx.date) || {
      salesRevenue: 0,
      grossProfit: 0,
      operatingExpenses: 0,
      writeOffLosses: 0,
    };
    entry.operatingExpenses += Number.isFinite(tx.amount) ? tx.amount : 0;
    dayMap.set(tx.date, entry);
  }

  for (const log of shrinkageLogs) {
    const entry = dayMap.get(log.date) || {
      salesRevenue: 0,
      grossProfit: 0,
      operatingExpenses: 0,
      writeOffLosses: 0,
    };
    entry.operatingExpenses += Number.isFinite(log.estimatedCostLoss)
      ? Math.max(0, log.estimatedCostLoss)
      : 0;
    dayMap.set(log.date, entry);
  }

  const previousDaysBreakdown: PriorDayProfitEntry[] = [];
  let previousDaysGrossProfit = 0;
  let previousDaysExpenses = 0;
  let previousDaysWriteOffLosses = 0;
  let todayGrossProfit = 0;
  let todayExpenses = 0;
  let todayWriteOffLosses = 0;

  for (const [date, stats] of dayMap.entries()) {
    const netProfit = roundMoney(
      stats.grossProfit - stats.operatingExpenses - stats.writeOffLosses
    );
    if (date < input.todayDate) {
      previousDaysGrossProfit += stats.grossProfit;
      previousDaysExpenses += stats.operatingExpenses;
      previousDaysWriteOffLosses += stats.writeOffLosses;
      previousDaysBreakdown.push({
        date,
        salesRevenue: Math.round(stats.salesRevenue),
        grossProfit: Math.round(stats.grossProfit),
        operatingExpenses: Math.round(stats.operatingExpenses),
        writeOffLosses: roundMoney(stats.writeOffLosses),
        netProfit,
      });
    } else if (date === input.todayDate) {
      todayGrossProfit += stats.grossProfit;
      todayExpenses += stats.operatingExpenses;
      todayWriteOffLosses += stats.writeOffLosses;
    }
  }

  previousDaysBreakdown.sort((a, b) => b.date.localeCompare(a.date));

  const livePreviousDaysNetProfit = roundMoney(
    previousDaysGrossProfit - previousDaysExpenses - previousDaysWriteOffLosses
  );
  const hasPrevOverride =
    typeof input.previousDaysProfitOverride === 'number' &&
    Number.isFinite(input.previousDaysProfitOverride);
  const baselineProfitOverride = hasPrevOverride
    ? roundMoney(input.previousDaysProfitOverride!)
    : 0;
  const previousDaysNetProfit = roundMoney(baselineProfitOverride + livePreviousDaysNetProfit);
  const todayNetProfit = roundMoney(
    todayGrossProfit - todayExpenses - todayWriteOffLosses
  );

  const retainedSummary = calculateRetainedProfitSummary(
    input.buyerSales as Array<
      Pick<BuyerSale, 'grossProfit' | 'date'> & {
        writeOffAmount?: number;
        writeOffDate?: string;
      }
    >,
    input.cashTransactions as Pick<CashTransaction, 'type' | 'amount' | 'date'>[],
    input.profitPayouts,
    shrinkageLogs as Pick<ShrinkageLog, 'reason' | 'estimatedCostLoss' | 'date'>[],
    hasPrevOverride
      ? { todayDate: input.todayDate, previousDaysProfitOverride: baselineProfitOverride }
      : undefined
  );

  const retainedProfitsInCapital = retainedSummary.availableRetainedProfit;
  const baseWorkingCapital =
    Math.round((totalWorkingCapital - retainedProfitsInCapital) * 100) / 100;

  return {
    totalWorkingCapital,
    totalLiquidCash,
    drawerCash,
    bankBalance,
    walletBalance,
    heldUpBalance,
    inventoryValue,
    uncollectedCredits,
    totalFarmerPayables,
    unspentBuyerAdvances,
    baselineProfitOverride,
    livePreviousDaysNetProfit,
    liveRecordedNetProfit: retainedSummary.liveRecordedNetProfit,
    previousDaysNetProfit,
    previousDaysGrossProfit: Math.round(previousDaysGrossProfit),
    previousDaysExpenses: Math.round(previousDaysExpenses),
    previousDaysWriteOffLosses: roundMoney(previousDaysWriteOffLosses),
    previousDaysCount: previousDaysBreakdown.length,
    previousDaysBreakdown,
    todayNetProfit,
    todayGrossProfit: Math.round(todayGrossProfit),
    todayExpenses: Math.round(todayExpenses),
    todayWriteOffLosses: roundMoney(todayWriteOffLosses),
    totalWriteOffLosses: retainedSummary.totalWriteOffLosses,
    totalEarnedNetProfit: retainedSummary.totalEarnedNetProfit,
    totalPaidOut: retainedSummary.totalPaidOut,
    retainedProfitsInCapital,
    baseWorkingCapital,
  };
}

export interface TransferState {
  balances: MoneyBalances;
  loanCashByLocation?: LoanCashByLocation;
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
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

  if (!ALL_MONEY_LOCATIONS.includes(fromLocation) || !ALL_MONEY_LOCATIONS.includes(toLocation)) {
    return {
      success: false,
      message: 'Please select valid source and destination money locations.',
    };
  }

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
  const sourceAdvCash = roundMoney(state.buyerAdvanceCashByLocation?.[fromLocation] ?? 0);
  const maxTransferable = roundMoney(Math.max(0, availableSource - sourceAdvCash));
  if (amount > maxTransferable + 0.0001) {
    if (sourceAdvCash > 0 && amount <= availableSource + 0.0001) {
      return {
        success: false,
        message: `${MONEY_LOCATION_LABELS[fromLocation]} holds ${formatRupees(sourceAdvCash)} in earmarked Buyer Advance Cash. Max transferable Own+Loan funds: ${formatRupees(maxTransferable)}.`,
      };
    }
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

  const prevLoanCash = clampLoanCashByLocation(state.balances, state.loanCashByLocation);
  const sourceOwnCash = getOwnCashAtLocation(availableSource, prevLoanCash[fromLocation], sourceAdvCash);
  const loanMoneyMoved =
    amount > sourceOwnCash
      ? roundMoney(Math.min(prevLoanCash[fromLocation], amount - sourceOwnCash))
      : 0;
  const ownCashMoved = roundMoney(amount - loanMoneyMoved);
  const nextLoanCash: LoanCashByLocation = {
    ...prevLoanCash,
    [fromLocation]: roundMoney(Math.max(0, prevLoanCash[fromLocation] - loanMoneyMoved)),
    [toLocation]: roundMoney(prevLoanCash[toLocation] + loanMoneyMoved),
  };

  const transfer: MoneyTransfer = {
    id: `trf-${seed}`,
    date,
    time,
    createdAt,
    timestamp: seed,
    fromLocation,
    toLocation,
    amount,
    loanMoneyMoved: loanMoneyMoved > 0 ? loanMoneyMoved : undefined,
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
    ownCashPortion: ownCashMoved,
    loanMoneyPortion: loanMoneyMoved > 0 ? loanMoneyMoved : 0,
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
      loanCashByLocation: nextLoanCash,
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
  const oldTo: MoneyLocation | undefined =
    existingTransfer?.toLocation || existingTx?.toLocation;
  if (!oldTo) {
    return {
      success: false,
      message: 'Transfer destination location is missing on the existing record.',
    };
  }
  const oldAmount = existingTransfer?.amount ?? existingTx?.amount ?? 0;
  const oldLoanMoved =
    existingTransfer?.loanMoneyMoved ?? existingTx?.loanMoneyPortion ?? 0;

  // Pure delta math: reverse old transfer effect and apply new transfer effect without blocking on intermediate balances
  const nextBalances: MoneyBalances = { ...state.balances };
  nextBalances[oldFrom] = roundMoney((nextBalances[oldFrom] ?? 0) + oldAmount);
  nextBalances[oldTo] = roundMoney((nextBalances[oldTo] ?? 0) - oldAmount);

  const nextLoanCash: LoanCashByLocation = clampLoanCashByLocation(
    {
      ...state.balances,
      [oldFrom]: Math.max(0, nextBalances[oldFrom]),
      [oldTo]: Math.max(0, nextBalances[oldTo]),
    },
    state.loanCashByLocation
  );
  if (oldLoanMoved > 0) {
    nextLoanCash[oldFrom] = roundMoney(nextLoanCash[oldFrom] + oldLoanMoved);
    nextLoanCash[oldTo] = roundMoney(Math.max(0, nextLoanCash[oldTo] - oldLoanMoved));
  }

  const fromOwnAfterRestore = getOwnCashAtLocation(
    nextBalances[input.fromLocation] ?? 0,
    nextLoanCash[input.fromLocation]
  );
  const newLoanMoved =
    newAmount > fromOwnAfterRestore
      ? roundMoney(Math.min(nextLoanCash[input.fromLocation], newAmount - fromOwnAfterRestore))
      : 0;
  const newOwnMoved = roundMoney(newAmount - newLoanMoved);

  nextBalances[input.fromLocation] = roundMoney(
    (nextBalances[input.fromLocation] ?? 0) - newAmount
  );
  nextBalances[input.toLocation] = roundMoney(
    (nextBalances[input.toLocation] ?? 0) + newAmount
  );
  if (newLoanMoved > 0) {
    nextLoanCash[input.fromLocation] = roundMoney(
      Math.max(0, nextLoanCash[input.fromLocation] - newLoanMoved)
    );
    nextLoanCash[input.toLocation] = roundMoney(nextLoanCash[input.toLocation] + newLoanMoved);
  }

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
    loanMoneyMoved: newLoanMoved > 0 ? newLoanMoved : undefined,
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
              ownCashPortion: newOwnMoved,
              loanMoneyPortion: newLoanMoved > 0 ? newLoanMoved : 0,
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
      loanCashByLocation: nextLoanCash,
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
  const toLoc: MoneyLocation | undefined =
    existingTransfer?.toLocation || existingTx?.toLocation;
  if (!toLoc) {
    return {
      success: false,
      message: 'Transfer destination location is missing on the existing record.',
    };
  }
  const amount = existingTransfer?.amount ?? existingTx?.amount ?? 0;
  const loanMoved =
    existingTransfer?.loanMoneyMoved ?? existingTx?.loanMoneyPortion ?? 0;

  const nextBalances: MoneyBalances = { ...state.balances };
  nextBalances[fromLoc] = roundMoney((nextBalances[fromLoc] ?? 0) + amount);
  nextBalances[toLoc] = roundMoney((nextBalances[toLoc] ?? 0) - amount);

  const nextLoanCash: LoanCashByLocation = clampLoanCashByLocation(
    {
      ...state.balances,
      [fromLoc]: Math.max(0, nextBalances[fromLoc]),
      [toLoc]: Math.max(0, nextBalances[toLoc]),
    },
    state.loanCashByLocation
  );
  if (loanMoved > 0) {
    nextLoanCash[fromLoc] = roundMoney(nextLoanCash[fromLoc] + loanMoved);
    nextLoanCash[toLoc] = roundMoney(Math.max(0, nextLoanCash[toLoc] - loanMoved));
  }

  return {
    success: true,
    message: `Deleted transfer of ${formatRupees(amount)} (${MONEY_LOCATION_LABELS[fromLoc]} → ${MONEY_LOCATION_LABELS[toLoc]}) and restored balances.`,
    transfer: existingTransfer,
    nextState: {
      balances: nextBalances,
      loanCashByLocation: nextLoanCash,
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
  loanCashByLocation?: LoanCashByLocation;
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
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
  date: string,
  loanCashByLocation?: LoanCashByLocation,
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation
): string | null {
  if (!ALL_MONEY_LOCATIONS.includes(location)) {
    return 'Please select a valid payout location (Drawer, Bank Account, or Wallet).';
  }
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

  if (loanCashByLocation || buyerAdvanceCashByLocation) {
    const ownCash = getOwnCashAtLocation(
      locationCash,
      loanCashByLocation?.[location] ?? 0,
      buyerAdvanceCashByLocation?.[location] ?? 0
    );
    if (amount > ownCash + 0.01) {
      return `Insufficient Shop Own Cash in ${MONEY_LOCATION_LABELS[location]}! Own Cash: ${formatRupees(ownCash)} (Total ${formatRupees(locationCash)} includes Loan/Advance funds).`;
    }
  } else if (amount > locationCash) {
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
    input.date,
    state.loanCashByLocation,
    state.buyerAdvanceCashByLocation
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
  loanCashByLocation?: LoanCashByLocation;
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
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
  date: string,
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation
): string | null {
  if (!ALL_MONEY_LOCATIONS.includes(location)) {
    return 'Please select an expense payment location (Drawer, Bank Account, or Wallet).';
  }
  if (!category.trim()) {
    return 'Please select or enter an expense category.';
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Expense amount must be greater than zero.';
  }
  if (!date.trim()) {
    return 'Please select a valid expense date.';
  }

  const advCash = roundMoney(buyerAdvanceCashByLocation?.[location] ?? 0);
  const available = roundMoney(Math.max(0, (balances[location] ?? 0) - advCash));
  if (amount > available + 0.001) {
    return advCash > 0
      ? `Insufficient Own + Loan funds in ${MONEY_LOCATION_LABELS[location]}! Available (excluding Buyer Advance cash): ${formatRupees(available)} (requested ${formatRupees(amount)}).`
      : `Insufficient funds in ${MONEY_LOCATION_LABELS[location]}! Available: ${formatRupees(available)} (requested ${formatRupees(amount)}).`;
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
    coverShortfallFromLoan?: boolean;
    payFullyFromLoan?: boolean;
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
    input.date,
    state.buyerAdvanceCashByLocation
  );
  if (error) {
    return { success: false, message: error };
  }

  const locationLabel = MONEY_LOCATION_LABELS[input.location];
  const hasLoanTracking = Boolean(state.loanCashByLocation);
  const baseLoanCash = clampLoanCashByLocation(
    state.balances,
    state.loanCashByLocation || EMPTY_LOAN_CASH_BY_LOCATION
  );
  const locTotal = roundMoney(state.balances[input.location] ?? 0);
  const locLoan = hasLoanTracking ? baseLoanCash[input.location] : 0;
  const locAdv = roundMoney(state.buyerAdvanceCashByLocation?.[input.location] ?? 0);
  const locOwn = getOwnCashAtLocation(locTotal, locLoan, locAdv);

  let ownCashPaid = amount;
  let loanMoneyPaid = 0;

  if (hasLoanTracking) {
    const autoCoverIfUnspecified =
      input.coverShortfallFromLoan === undefined && !input.payFullyFromLoan;
    const split = computeLoanCoveredPaymentSplit({
      locationLabel,
      ownCash: locOwn,
      loanCash: locLoan,
      amount,
      coverShortfallFromLoan: autoCoverIfUnspecified ? true : Boolean(input.coverShortfallFromLoan),
      payFullyFromLoan: Boolean(input.payFullyFromLoan),
    });
    if (!split.ok) {
      return {
        success: false,
        message: split.message || `Insufficient funds in ${locationLabel}.`,
      };
    }
    ownCashPaid = split.ownCashPaid;
    loanMoneyPaid = split.loanMoneyPaid;
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanDescription = input.description?.trim() || cleanCategory;

  const nextBalances: MoneyBalances = {
    ...state.balances,
    [input.location]: roundMoney((state.balances[input.location] ?? 0) - amount),
  };
  const nextLoanCash: LoanCashByLocation | undefined = hasLoanTracking
    ? {
        ...baseLoanCash,
        [input.location]: roundMoney(Math.max(0, locLoan - loanMoneyPaid)),
      }
    : undefined;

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
    ...(hasLoanTracking
      ? {
          ownCashPortion: ownCashPaid,
          loanMoneyPortion: loanMoneyPaid,
        }
      : {}),
  };

  return {
    success: true,
    message: `Recorded ${cleanCategory} expense of ${formatRupees(amount)} from ${locationLabel} (deducted from ${tx.date} profit).`,
    expense: tx,
    nextState: {
      balances: nextBalances,
      ...(nextLoanCash ? { loanCashByLocation: nextLoanCash } : {}),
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
    coverShortfallFromLoan?: boolean;
    payFullyFromLoan?: boolean;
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
  nextBalances[oldLocation] = roundMoney((nextBalances[oldLocation] ?? 0) + existing.amount);

  const hasLoanTracking = Boolean(state.loanCashByLocation);
  const nextLoanCash: LoanCashByLocation | undefined = hasLoanTracking
    ? clampLoanCashByLocation(
        nextBalances,
        {
          ...state.loanCashByLocation!,
          [oldLocation]: roundMoney(
            (state.loanCashByLocation![oldLocation] || 0) + (existing.loanMoneyPortion || 0)
          ),
        }
      )
    : undefined;

  let nextOwnPortion = newAmount;
  let nextLoanPortion = 0;
  if (hasLoanTracking && nextLoanCash) {
    const targetAvail = roundMoney(
      Math.max(0, (nextBalances[input.location] ?? 0) - (state.buyerAdvanceCashByLocation?.[input.location] ?? 0))
    );
    const targetLoan = Math.min(Math.max(0, targetAvail), nextLoanCash[input.location] || 0);
    const targetOwn = getOwnCashAtLocation(targetAvail, targetLoan);
    if (newAmount <= targetAvail) {
      const autoCoverIfUnspecified =
        input.coverShortfallFromLoan === undefined && !input.payFullyFromLoan;
      const split = computeLoanCoveredPaymentSplit({
        locationLabel: MONEY_LOCATION_LABELS[input.location],
        ownCash: targetOwn,
        loanCash: targetLoan,
        amount: newAmount,
        coverShortfallFromLoan: autoCoverIfUnspecified ? true : Boolean(input.coverShortfallFromLoan),
        payFullyFromLoan: Boolean(input.payFullyFromLoan),
      });
      if (!split.ok) {
        return {
          success: false,
          message: split.message || `Insufficient funds in ${MONEY_LOCATION_LABELS[input.location]}.`,
        };
      }
      nextOwnPortion = split.ownCashPaid;
      nextLoanPortion = split.loanMoneyPaid;
      nextLoanCash[input.location] = roundMoney(Math.max(0, targetLoan - nextLoanPortion));
    } else {
      // Preserve pure-delta edit behavior if amount exceeds current balance
      const cappedLoan = input.payFullyFromLoan
        ? Math.min(targetLoan, newAmount)
        : Math.min(targetLoan, Math.max(0, newAmount - targetOwn));
      nextLoanPortion = roundMoney(cappedLoan);
      nextOwnPortion = roundMoney(newAmount - nextLoanPortion);
      nextLoanCash[input.location] = roundMoney(Math.max(0, targetLoan - nextLoanPortion));
    }
  }

  nextBalances[input.location] = roundMoney((nextBalances[input.location] ?? 0) - newAmount);

  const cleanDescription = input.description?.trim() || cleanCategory;
  const updatedTx: CashTransaction = {
    ...existing,
    date: input.date.trim(),
    category: cleanCategory,
    amount: newAmount,
    description: cleanDescription,
    paymentMode: locationToChannel(input.location),
    ...(hasLoanTracking
      ? {
          ownCashPortion: nextOwnPortion,
          loanMoneyPortion: nextLoanPortion,
        }
      : {}),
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
      ...(nextLoanCash ? { loanCashByLocation: nextLoanCash } : {}),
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

  const hasLoanTracking = Boolean(state.loanCashByLocation);
  const nextLoanCash: LoanCashByLocation | undefined = hasLoanTracking
    ? clampLoanCashByLocation(
        nextBalances,
        {
          ...state.loanCashByLocation!,
          [location]: roundMoney(
            (state.loanCashByLocation![location] || 0) + (existing.loanMoneyPortion || 0)
          ),
        }
      )
    : undefined;

  const nextTransactions = state.cashTransactions.filter((t) => t.id !== expenseId);

  return {
    success: true,
    message: `Deleted ${existing.category} expense (${formatRupees(existing.amount)}) and restored ${MONEY_LOCATION_LABELS[location]} & profit.`,
    expense: existing,
    nextState: {
      balances: nextBalances,
      ...(nextLoanCash ? { loanCashByLocation: nextLoanCash } : {}),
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
  if (!ALL_MONEY_LOCATIONS.includes(input.location)) {
    return { success: false, message: 'Please select a valid destination location.' };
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
    const delta = roundMoney(newAmount - existing.amount);
    nextBalances[oldLocation] = roundMoney((nextBalances[oldLocation] ?? 0) + delta);
  } else {
    nextBalances[oldLocation] = roundMoney((nextBalances[oldLocation] ?? 0) - existing.amount);
    nextBalances[input.location] = roundMoney((nextBalances[input.location] ?? 0) + newAmount);
  }

  if (state.loanCashByLocation || state.buyerAdvanceCashByLocation) {
    const protectedOld = roundMoney(
      (state.loanCashByLocation?.[oldLocation] ?? 0) +
        (state.buyerAdvanceCashByLocation?.[oldLocation] ?? 0)
    );
    if (nextBalances[oldLocation] + 0.01 < protectedOld) {
      return {
        success: false,
        message: `Cannot reduce or move this deposit from ${MONEY_LOCATION_LABELS[oldLocation]} because ${formatRupees(protectedOld)} in Loan/Buyer Advance funds must remain protected in ${MONEY_LOCATION_LABELS[oldLocation]}.`,
      };
    }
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
    [location]: roundMoney((state.balances[location] ?? 0) - existing.amount),
  };

  if (state.loanCashByLocation || state.buyerAdvanceCashByLocation) {
    const protectedCash = roundMoney(
      (state.loanCashByLocation?.[location] ?? 0) +
        (state.buyerAdvanceCashByLocation?.[location] ?? 0)
    );
    if (nextBalances[location] + 0.01 < protectedCash) {
      return {
        success: false,
        message: `Cannot delete this capital deposit because ${MONEY_LOCATION_LABELS[location]} needs ${formatRupees(protectedCash)} to stay intact for Loan/Buyer Advance funds.`,
      };
    }
  }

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

export function applyCreateCapitalWithdrawal(
  state: ExpenseState,
  input: {
    location: MoneyLocation;
    amount: number;
    date: string;
    time: string;
    description?: string;
    idSeed?: number;
  }
): ExpenseMutationResult {
  if (!ALL_MONEY_LOCATIONS.includes(input.location)) {
    return {
      success: false,
      message: 'Please select which money location to return capital from (Drawer, Bank Account, or Wallet).',
    };
  }
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: 'Capital withdrawal amount must be greater than zero.' };
  }
  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Please select a valid withdrawal date.' };
  }

  const loc = input.location;
  const locTotal = roundMoney(state.balances[loc] ?? 0);
  const locLoan = roundMoney(state.loanCashByLocation?.[loc] ?? 0);
  const locAdv = roundMoney(state.buyerAdvanceCashByLocation?.[loc] ?? 0);
  const ownCash = getOwnCashAtLocation(locTotal, locLoan, locAdv);
  const locLabel = MONEY_LOCATION_LABELS[loc];

  if (amount > ownCash + 0.01) {
    return {
      success: false,
      message: `Insufficient Shop Own Cash in ${locLabel}! Available Own Cash: ${formatRupees(ownCash)} (Loan/Buyer Advance funds cannot be withdrawn as Capital).`,
    };
  }

  const seed = input.idSeed ?? Date.now();
  const createdAt = new Date(seed).toISOString();
  const cleanDescription =
    input.description?.trim() || `Capital returned / withdrawn from ${locLabel}`;

  const tx: CashTransaction = {
    id: `tx-capout-${seed}`,
    date: cleanDate,
    time: input.time,
    createdAt,
    timestamp: seed,
    type: 'CAPITAL_OUT',
    category: 'Capital Withdrawal',
    amount,
    description: cleanDescription,
    paymentMode: locationToChannel(loc),
    fromLocation: loc,
    ownCashPortion: amount,
    loanMoneyPortion: 0,
    buyerAdvancePortion: 0,
  };

  return {
    success: true,
    message: `Returned ${formatRupees(amount)} of capital from ${locLabel}. Net Base Capital reduced without affecting profit.`,
    expense: tx,
    nextState: {
      balances: {
        ...state.balances,
        [loc]: roundMoney(locTotal - amount),
      },
      cashTransactions: [tx, ...state.cashTransactions],
    },
  };
}

export function applyUpdateCapitalWithdrawal(
  state: ExpenseState,
  input: {
    id: string;
    amount: number;
    location: MoneyLocation;
    date: string;
    description?: string;
  }
): ExpenseMutationResult {
  const existing = state.cashTransactions.find(
    (t) => t.id === input.id && t.type === 'CAPITAL_OUT' && t.category === 'Capital Withdrawal'
  );
  if (!existing) {
    return { success: false, message: 'Capital withdrawal record not found.' };
  }
  if (!ALL_MONEY_LOCATIONS.includes(input.location)) {
    return { success: false, message: 'Please select a valid source location.' };
  }
  const newAmount = roundMoney(input.amount);
  if (!Number.isFinite(newAmount) || newAmount <= 0) {
    return { success: false, message: 'Capital withdrawal amount must be greater than zero.' };
  }
  const cleanDate = input.date.trim();
  if (!cleanDate) {
    return { success: false, message: 'Please select a valid date.' };
  }

  const oldLocation = existing.fromLocation || channelToLocation(existing.paymentMode);
  const nextBalances: MoneyBalances = { ...state.balances };
  nextBalances[oldLocation] = roundMoney((nextBalances[oldLocation] ?? 0) + existing.amount);

  const targetTotal = roundMoney(nextBalances[input.location] ?? 0);
  const targetLoan = roundMoney(state.loanCashByLocation?.[input.location] ?? 0);
  const targetAdv = roundMoney(state.buyerAdvanceCashByLocation?.[input.location] ?? 0);
  const targetOwn = getOwnCashAtLocation(targetTotal, targetLoan, targetAdv);

  if (newAmount > targetOwn + 0.01) {
    return {
      success: false,
      message: `Insufficient Shop Own Cash in ${MONEY_LOCATION_LABELS[input.location]}! Available Own Cash: ${formatRupees(targetOwn)}.`,
    };
  }

  nextBalances[input.location] = roundMoney(targetTotal - newAmount);

  const locLabel = MONEY_LOCATION_LABELS[input.location];
  const cleanDescription =
    input.description?.trim() || `Capital returned / withdrawn from ${locLabel}`;
  const updatedTx: CashTransaction = {
    ...existing,
    date: cleanDate,
    amount: newAmount,
    description: cleanDescription,
    paymentMode: locationToChannel(input.location),
    fromLocation: input.location,
    ownCashPortion: newAmount,
    loanMoneyPortion: 0,
    buyerAdvancePortion: 0,
  };

  return {
    success: true,
    message: `Updated capital withdrawal to ${formatRupees(newAmount)} (${locLabel}).`,
    expense: updatedTx,
    nextState: {
      balances: nextBalances,
      cashTransactions: state.cashTransactions.map((t) =>
        t.id === existing.id ? updatedTx : t
      ),
    },
  };
}

export function applyDeleteCapitalWithdrawal(
  state: ExpenseState,
  txId: string
): ExpenseMutationResult {
  const existing = state.cashTransactions.find(
    (t) => t.id === txId && t.type === 'CAPITAL_OUT' && t.category === 'Capital Withdrawal'
  );
  if (!existing) {
    return { success: false, message: 'Capital withdrawal record not found.' };
  }

  const location = existing.fromLocation || channelToLocation(existing.paymentMode);
  const nextBalances: MoneyBalances = {
    ...state.balances,
    [location]: roundMoney((state.balances[location] ?? 0) + existing.amount),
  };

  return {
    success: true,
    message: `Deleted capital withdrawal (${formatRupees(existing.amount)}) and restored ${MONEY_LOCATION_LABELS[location]} & Net Base Capital.`,
    expense: existing,
    nextState: {
      balances: nextBalances,
      cashTransactions: state.cashTransactions.filter((t) => t.id !== txId),
    },
  };
}

