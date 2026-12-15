import {
  BuyerSale,
  CashTransaction,
  DeveloperOverrides,
  FarmerPurchase,
  PreservedLifetimeTotals,
  ShrinkageLog,
} from '../types';

function roundMoneyInt(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function roundWeight2(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

export const DEFAULT_LIFETIME_TOTALS: PreservedLifetimeTotals = {
  netProfit: 0,
  grossProfit: 0,
  kgBought: 0,
  kgSold: 0,
  salesRevenue: 0,
  cashExpenses: 0,
  shrinkageKg: 0,
  shrinkageLossValue: 0,
  writeOffLossValue: 0,
  resetCount: 0,
  lastResetAt: null,
};

export interface ActiveLifetimeStats {
  netProfit: number;
  liveNetProfit: number;
  baselineProfitOverride: number;
  grossProfit: number;
  kgBought: number;
  kgSold: number;
  salesRevenue: number;
  cashExpenses: number;
  shrinkageKg: number;
  shrinkageLossValue: number;
  writeOffLossValue: number;
}

export function normalizeLifetimeTotals(raw: unknown): PreservedLifetimeTotals {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_LIFETIME_TOTALS };
  }
  const obj = raw as Record<string, unknown>;
  const rawResetCount = Number(obj.resetCount);
  const resetCount = Number.isFinite(rawResetCount) ? Math.max(0, Math.floor(rawResetCount)) : 0;
  const lastResetAt =
    typeof obj.lastResetAt === 'string' && obj.lastResetAt.trim().length > 0
      ? obj.lastResetAt
      : null;

  return {
    netProfit: roundMoneyInt(obj.netProfit),
    grossProfit: roundMoneyInt(obj.grossProfit),
    kgBought: Math.max(0, roundWeight2(obj.kgBought)),
    kgSold: Math.max(0, roundWeight2(obj.kgSold)),
    salesRevenue: Math.max(0, roundMoneyInt(obj.salesRevenue)),
    cashExpenses: Math.max(0, roundMoneyInt(obj.cashExpenses)),
    shrinkageKg: Math.max(0, roundWeight2(obj.shrinkageKg)),
    shrinkageLossValue: Math.max(0, roundMoneyInt(obj.shrinkageLossValue)),
    writeOffLossValue: Math.max(0, roundMoneyInt(obj.writeOffLossValue)),
    resetCount,
    lastResetAt,
  };
}

export function computeActiveLifetimeStats(input: {
  farmerPurchases: FarmerPurchase[];
  buyerSales: BuyerSale[];
  cashTransactions: CashTransaction[];
  shrinkageLogs: ShrinkageLog[];
  todayDate?: string;
  developerOverrides?: DeveloperOverrides;
}): ActiveLifetimeStats {
  const realPurchases = input.farmerPurchases.filter((p) => !p.isOpeningBaseline);
  const realSales = input.buyerSales.filter((s) => !s.isOpeningBaseline);

  const rawKgBought = roundWeight2(
    realPurchases.reduce((acc, p) => acc + (Number(p.netWeightKg) || 0), 0)
  );
  const rawKgSold = roundWeight2(
    realSales.reduce((acc, s) => acc + (Number(s.netWeightKg) || 0), 0)
  );

  const ov = input.developerOverrides;
  const ovEnabled = Boolean(ov?.enabled);

  const kgBought =
    ovEnabled &&
    typeof ov?.cumulativeKgBoughtOverride === 'number' &&
    Number.isFinite(ov.cumulativeKgBoughtOverride)
      ? Math.max(0, roundWeight2(ov.cumulativeKgBoughtOverride))
      : rawKgBought;

  const kgSold =
    ovEnabled &&
    typeof ov?.cumulativeKgSoldOverride === 'number' &&
    Number.isFinite(ov.cumulativeKgSoldOverride)
      ? Math.max(0, roundWeight2(ov.cumulativeKgSoldOverride))
      : rawKgSold;

  const salesRevenue = roundMoneyInt(
    realSales.reduce((acc, s) => acc + (Number(s.totalAmount) || 0), 0)
  );
  const grossProfit = roundMoneyInt(
    realSales.reduce((acc, s) => acc + (Number(s.grossProfit) || 0), 0)
  );
  const cashExpenses = roundMoneyInt(
    input.cashTransactions
      .filter((t) => t.type === 'OPERATING_EXPENSE')
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
  );
  const shrinkageKg = roundWeight2(
    input.shrinkageLogs.reduce((acc, l) => acc + (Number(l.lostKg) || 0), 0)
  );
  const shrinkageLossValue = roundMoneyInt(
    input.shrinkageLogs.reduce(
      (acc, l) => acc + (Number.isFinite(l.estimatedCostLoss) ? l.estimatedCostLoss : 0),
      0
    )
  );
  const writeOffLossValue = roundMoneyInt(
    input.buyerSales.reduce(
      (acc, s) => acc + (Number.isFinite(s.writeOffAmount) ? Math.max(0, s.writeOffAmount!) : 0),
      0
    )
  );

  const liveNetProfit = roundMoneyInt(
    grossProfit - (cashExpenses + shrinkageLossValue + writeOffLossValue)
  );
  const baselineProfitOverride =
    ovEnabled &&
    typeof ov?.previousDaysProfitOverride === 'number' &&
    Number.isFinite(ov.previousDaysProfitOverride)
      ? roundMoneyInt(ov.previousDaysProfitOverride)
      : 0;

  const netProfit = roundMoneyInt(baselineProfitOverride + liveNetProfit);

  return {
    netProfit,
    liveNetProfit,
    baselineProfitOverride,
    grossProfit,
    kgBought,
    kgSold,
    salesRevenue,
    cashExpenses,
    shrinkageKg,
    shrinkageLossValue,
    writeOffLossValue,
  };
}

export function combineLifetimeTotals(
  baseline: PreservedLifetimeTotals,
  active: ActiveLifetimeStats
): PreservedLifetimeTotals {
  const cleanBaseline = normalizeLifetimeTotals(baseline);
  return {
    netProfit: roundMoneyInt(cleanBaseline.netProfit + active.netProfit),
    grossProfit: roundMoneyInt(cleanBaseline.grossProfit + active.grossProfit),
    kgBought: roundWeight2(cleanBaseline.kgBought + active.kgBought),
    kgSold: roundWeight2(cleanBaseline.kgSold + active.kgSold),
    salesRevenue: Math.max(0, roundMoneyInt(cleanBaseline.salesRevenue + active.salesRevenue)),
    cashExpenses: Math.max(0, roundMoneyInt(cleanBaseline.cashExpenses + active.cashExpenses)),
    shrinkageKg: Math.max(0, roundWeight2(cleanBaseline.shrinkageKg + active.shrinkageKg)),
    shrinkageLossValue: Math.max(
      0,
      roundMoneyInt(cleanBaseline.shrinkageLossValue + active.shrinkageLossValue)
    ),
    writeOffLossValue: Math.max(
      0,
      roundMoneyInt((cleanBaseline.writeOffLossValue || 0) + active.writeOffLossValue)
    ),
    resetCount: cleanBaseline.resetCount,
    lastResetAt: cleanBaseline.lastResetAt,
  };
}

export function captureLifetimeTotalsForReset(
  currentBaseline: PreservedLifetimeTotals,
  activeLedger: {
    farmerPurchases: FarmerPurchase[];
    buyerSales: BuyerSale[];
    cashTransactions: CashTransaction[];
    shrinkageLogs: ShrinkageLog[];
    todayDate?: string;
    developerOverrides?: DeveloperOverrides;
  },
  resetTimestampIso: string = new Date().toISOString()
): PreservedLifetimeTotals {
  const activeStats = computeActiveLifetimeStats(activeLedger);
  const combined = combineLifetimeTotals(currentBaseline, activeStats);
  return {
    ...combined,
    resetCount: Math.max(0, currentBaseline.resetCount) + 1,
    lastResetAt: resetTimestampIso,
  };
}

export function hasAnyPreservedLifetimeTotals(baseline: PreservedLifetimeTotals): boolean {
  const clean = normalizeLifetimeTotals(baseline);
  return (
    clean.resetCount > 0 ||
    clean.netProfit !== 0 ||
    clean.grossProfit !== 0 ||
    clean.kgBought !== 0 ||
    clean.kgSold !== 0 ||
    clean.salesRevenue !== 0 ||
    clean.cashExpenses !== 0 ||
    clean.shrinkageKg !== 0 ||
    clean.shrinkageLossValue !== 0 ||
    (clean.writeOffLossValue || 0) !== 0
  );
}
