/**
 * Pure calculation utilities for Chilli Wholesale Trading & Capital Guard.
 * Decoupled for deterministic unit testing.
 */

export interface CapitalSummary {
  cashInRegister: number;
  inventoryValue: number;
  uncollectedCredits: number;
  totalWorkingCapital: number;
}

export interface CreditAgingSummary {
  dueToday: number;
  withinThreeDays: number;
  fourToSevenDays: number;
  severeOverdue: number; // >7 days
  totalOutstanding: number;
}

/**
 * Returns local calendar date formatted as YYYY-MM-DD without UTC timezone drift.
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a local date by a number of calendar days and returns YYYY-MM-DD.
 */
export function shiftLocalDateString(
  daysOffset: number,
  baseDate: Date = new Date()
): string {
  const shifted = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + daysOffset
  );
  return getLocalDateString(shifted);
}

/**
 * Calculates net weight of chilli by subtracting tare bag weight from gross weight.
 * Standard bag tare is typically 0.8kg - 1.0kg per gunny/poly bag.
 */
export function calculateNetWeight(
  grossWeightKg: number,
  bagsCount: number,
  tarePerBagKg: number = 1.0
): number {
  if (grossWeightKg <= 0 || bagsCount < 0) return 0;
  const totalTare = bagsCount * Math.max(0, tarePerBagKg);
  const net = grossWeightKg - totalTare;
  return Math.max(0, Math.round(net * 1000) / 1000);
}

/**
 * Calculates updated Weighted Average Cost (WAC) per kg when new stock arrives.
 * Prevents margin slippage when batches are bought at fluctuating wholesale market prices.
 */
export function calculateWeightedAverageCost(
  currentKg: number,
  currentAvgCost: number,
  newKg: number,
  newRatePerKg: number
): number {
  const existingWeight = Math.max(0, currentKg);
  const existingCost = Math.max(0, currentAvgCost);
  const addedWeight = Math.max(0, newKg);
  const addedRate = Math.max(0, newRatePerKg);

  const totalWeight = existingWeight + addedWeight;
  if (totalWeight <= 0) return 0;

  const totalValue = (existingWeight * existingCost) + (addedWeight * addedRate);
  const wac = totalValue / totalWeight;
  return Math.round(wac * 100) / 100;
}

/**
 * Core Capital Guard Equation:
 * Total Working Capital = Cash in Register/Bank + Stock Valuation + Uncollected Credits
 */
export function calculateWorkingCapital(
  cashInRegister: number,
  inventoryValue: number,
  uncollectedCredits: number,
  pendingLiabilities: number = 0
): CapitalSummary {
  const cash = Math.max(0, cashInRegister);
  const inv = Math.max(0, inventoryValue);
  const credits = Math.max(0, uncollectedCredits);
  const liabilities = Math.max(0, pendingLiabilities);

  const totalWorkingCapital = Math.round((cash + inv + credits - liabilities) * 100) / 100;

  return {
    cashInRegister: cash,
    inventoryValue: inv,
    uncollectedCredits: credits,
    totalWorkingCapital,
  };
}

/**
 * Categorizes buyer credit aging relative to reference date.
 * Chili wholesale works on 1-3 day credit terms; anything >3 days represents capital freeze,
 * and >7 days represents high melting risk.
 */
export function calculateCreditAging(
  creditItems: Array<{ amountRemaining: number; dueDateStr: string }>,
  referenceDateStr: string = getLocalDateString()
): CreditAgingSummary {
  const refDate = new Date(referenceDateStr).getTime();
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  let dueToday = 0;
  let withinThreeDays = 0;
  let fourToSevenDays = 0;
  let severeOverdue = 0;
  let totalOutstanding = 0;

  for (const item of creditItems) {
    const remaining = Math.max(0, item.amountRemaining);
    if (remaining <= 0) continue;

    totalOutstanding += remaining;
    const dueDate = new Date(item.dueDateStr).getTime();
    const diffDays = Math.floor((refDate - dueDate) / ONE_DAY_MS);

    if (diffDays === 0) {
      dueToday += remaining;
    } else if (diffDays < 0) {
      // Future due date (within credit term)
      withinThreeDays += remaining;
    } else if (diffDays <= 3) {
      // 1-3 days past due
      withinThreeDays += remaining;
    } else if (diffDays <= 7) {
      // 4-7 days past due
      fourToSevenDays += remaining;
    } else {
      // More than 7 days past due - critical capital melt risk
      severeOverdue += remaining;
    }
  }

  return {
    dueToday: Math.round(dueToday * 100) / 100,
    withinThreeDays: Math.round(withinThreeDays * 100) / 100,
    fourToSevenDays: Math.round(fourToSevenDays * 100) / 100,
    severeOverdue: Math.round(severeOverdue * 100) / 100,
    totalOutstanding: Math.round(totalOutstanding * 100) / 100,
  };
}

/**
 * Reconciles physical cash in the drawer against theoretical book balance.
 * Returns difference (discrepancy). Positive = excess, Negative = cash shortage (leak).
 */
export function reconcileCashDrawer(
  openingCash: number,
  inflows: number,
  outflows: number,
  physicalCashCount: number
): { calculatedCash: number; physicalCash: number; discrepancy: number; isBalanced: boolean } {
  const calculatedCash = Math.round((openingCash + inflows - outflows) * 100) / 100;
  const discrepancy = Math.round((physicalCashCount - calculatedCash) * 100) / 100;
  const isBalanced = Math.abs(discrepancy) < 0.01;

  return {
    calculatedCash,
    physicalCash: physicalCashCount,
    discrepancy,
    isBalanced,
  };
}

/**
 * Formats monetary amounts in Sri Lankan Rupees (Rs. / LKR, e.g., Rs. 150,000).
 */
export function formatCurrency(amount: number, includeDecimals: boolean = false): string {
  const num = Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0;
  const hasFraction = Math.abs(num % 1) > 0.001;
  const formattedNumber = new Intl.NumberFormat('en-LK', {
    maximumFractionDigits: includeDecimals || hasFraction ? 2 : 0,
    minimumFractionDigits: includeDecimals ? 2 : 0,
  }).format(num);
  return `Rs. ${formattedNumber.trim()}`;
}

/**
 * Formats weights in kilograms and standard 50kg bags
 */
export function formatWeight(kg: number): string {
  const rounded = Math.round(kg * 1000) / 1000;
  return `${rounded.toLocaleString('en-LK', { maximumFractionDigits: 3 })} kg`;
}

export interface LotProfitBreakdown {
  totalWeightKg: number;
  totalRevenue: number;
  totalCost: number;
  weightedCostPerKg: number;
  grossProfit: number;
  avgProfitPerKg: number;
}

/**
 * Calculates exact revenue, cost, and gross profit from specific purchase stock lots.
 * Enables exact profit tracking when purchase prices fluctuate during the day.
 */
export function calculateLotSaleProfit(
  allocations: Array<{ purchaseRatePerKg: number; weightKg: number }>,
  sellRatePerKg: number
): LotProfitBreakdown {
  const validRate = Math.max(0, Number.isFinite(sellRatePerKg) ? sellRatePerKg : 0);
  let totalWeightKg = 0;
  let totalCostRaw = 0;

  for (const alloc of allocations) {
    const wt = Math.max(0, Number.isFinite(alloc.weightKg) ? alloc.weightKg : 0);
    const buyRate = Math.max(0, Number.isFinite(alloc.purchaseRatePerKg) ? alloc.purchaseRatePerKg : 0);
    if (wt <= 0) continue;
    totalWeightKg += wt;
    totalCostRaw += wt * buyRate;
  }

  const totalRevenue = Math.round(totalWeightKg * validRate * 100) / 100;
  const totalCost = Math.round(totalCostRaw * 100) / 100;
  const grossProfit = Math.round((totalRevenue - totalCost) * 100) / 100;
  const weightedCostPerKg = totalWeightKg > 0 ? Math.round((totalCostRaw / totalWeightKg) * 100) / 100 : 0;
  const avgProfitPerKg = totalWeightKg > 0 ? Math.round((grossProfit / totalWeightKg) * 100) / 100 : 0;

  return {
    totalWeightKg: Math.round(totalWeightKg * 1000) / 1000,
    totalRevenue,
    totalCost,
    weightedCostPerKg,
    grossProfit,
    avgProfitPerKg,
  };
}

export interface SimpleStockLot {
  id: string;
  invoiceNo: string;
  date: string;
  farmerName: string;
  varietyId: string;
  ratePerKg: number;
  remainingWeightKg: number;
  remainingBags: number;
}

export interface SimpleLotAllocation {
  lotId: string;
  lotLabel: string;
  purchaseRatePerKg: number;
  weightKg: number;
  bagsCount: number;
}

/**
 * Allocates requested weight across available stock lots of a variety in FIFO order (oldest date first).
 */
export function allocateFifoFromStockLots<T extends SimpleStockLot>(
  stockLots: T[],
  varietyId: string,
  requestedWeightKg: number,
  requestedBagsCount: number = 0
): SimpleLotAllocation[] {
  let remainingToAllocate = Math.max(0, requestedWeightKg);
  if (remainingToAllocate <= 0) return [];

  const matchingLots = stockLots
    .filter((l) => l.varietyId === varietyId && l.remainingWeightKg > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const allocations: SimpleLotAllocation[] = [];
  let bagsAllocated = 0;

  for (let i = 0; i < matchingLots.length && remainingToAllocate > 0; i++) {
    const lot = matchingLots[i];
    const takeKg = Math.min(lot.remainingWeightKg, remainingToAllocate);
    const ratio = requestedWeightKg > 0 ? takeKg / requestedWeightKg : 0;
    const estBags =
      requestedBagsCount > 0
        ? Math.min(
            lot.remainingBags,
            i === matchingLots.length - 1 || takeKg === remainingToAllocate
              ? Math.max(0, requestedBagsCount - bagsAllocated)
              : Math.round(requestedBagsCount * ratio)
          )
        : Math.min(lot.remainingBags, Math.round(takeKg / 40));

    allocations.push({
      lotId: lot.id,
      lotLabel: `${lot.invoiceNo} · ${lot.farmerName}`,
      purchaseRatePerKg: lot.ratePerKg,
      weightKg: Math.round(takeKg * 1000) / 1000,
      bagsCount: Math.max(0, estBags),
    });

    bagsAllocated += Math.max(0, estBags);
    remainingToAllocate = Math.round((remainingToAllocate - takeKg) * 1000) / 1000;
  }

  return allocations;
}

/**
 * Allocates requested weight strictly from the specified lot IDs in FIFO order (oldest first).
 * Used when selling or writing off spoiled stock from a specific price batch tile.
 */
export function allocateFromSpecificLotIds<T extends SimpleStockLot>(
  stockLots: T[],
  lotIds: string[],
  requestedWeightKg: number,
  requestedBagsCount: number = 0
): SimpleLotAllocation[] {
  let remainingToAllocate = Math.max(0, requestedWeightKg);
  if (remainingToAllocate <= 0 || lotIds.length === 0) return [];

  const targetIdSet = new Set(lotIds);
  const matchingLots = stockLots
    .filter((l) => targetIdSet.has(l.id) && l.remainingWeightKg > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const allocations: SimpleLotAllocation[] = [];
  let bagsAllocated = 0;

  for (let i = 0; i < matchingLots.length && remainingToAllocate > 0; i++) {
    const lot = matchingLots[i];
    const takeKg = Math.min(lot.remainingWeightKg, remainingToAllocate);
    const ratio = requestedWeightKg > 0 ? takeKg / requestedWeightKg : 0;
    const estBags =
      requestedBagsCount > 0
        ? Math.min(
            lot.remainingBags,
            i === matchingLots.length - 1 || takeKg >= lot.remainingWeightKg - 0.0005
              ? Math.max(0, requestedBagsCount - bagsAllocated)
              : Math.round(requestedBagsCount * ratio)
          )
        : takeKg >= lot.remainingWeightKg - 0.0005
        ? lot.remainingBags
        : 0;

    allocations.push({
      lotId: lot.id,
      lotLabel: `${lot.invoiceNo} · ${lot.farmerName}`,
      purchaseRatePerKg: lot.ratePerKg,
      weightKg: Math.round(takeKg * 1000) / 1000,
      bagsCount: Math.max(0, estBags),
    });

    bagsAllocated += Math.max(0, estBags);
    remainingToAllocate = Math.round((remainingToAllocate - takeKg) * 1000) / 1000;
  }

  return allocations;
}

/**
 * Deducts sold or shrunk weight & bags from specific purchase stock lots.
 */
export function deductFromStockLots<T extends SimpleStockLot>(
  stockLots: T[],
  allocations: Array<{ lotId: string; weightKg: number; bagsCount?: number }>
): T[] {
  const dedMap = new Map<string, { weightKg: number; bagsCount: number }>();
  for (const alloc of allocations) {
    const prev = dedMap.get(alloc.lotId) || { weightKg: 0, bagsCount: 0 };
    dedMap.set(alloc.lotId, {
      weightKg: prev.weightKg + Math.max(0, alloc.weightKg),
      bagsCount: prev.bagsCount + Math.max(0, alloc.bagsCount || 0),
    });
  }

  return stockLots.map((lot) => {
    const ded = dedMap.get(lot.id);
    if (!ded) return lot;
    const nextWeight = Math.max(0, Math.round((lot.remainingWeightKg - ded.weightKg) * 1000) / 1000);
    const nextBags = nextWeight <= 0 ? 0 : Math.max(0, lot.remainingBags - ded.bagsCount);
    return {
      ...lot,
      remainingWeightKg: nextWeight,
      remainingBags: nextBags,
    };
  });
}

/**
 * Recomputes total remaining bags, net kg, and exact weighted average cost for a variety from active stock lots.
 */
export function summarizeVarietyStockFromLots<
  T extends { id: string; bagsInStock: number; netKgInStock: number; avgCostPerKg: number },
  L extends { varietyId: string; remainingWeightKg: number; remainingBags: number; ratePerKg: number }
>(variety: T, stockLots: L[]): T {
  const lots = stockLots.filter((l) => l.varietyId === variety.id && l.remainingWeightKg > 0);
  const netKgInStock = Math.round(lots.reduce((acc, l) => acc + l.remainingWeightKg, 0) * 1000) / 1000;
  const bagsInStock = lots.reduce((acc, l) => acc + l.remainingBags, 0);
  const totalValue = lots.reduce((acc, l) => acc + l.remainingWeightKg * l.ratePerKg, 0);
  const avgCostPerKg = netKgInStock > 0 ? Math.round((totalValue / netKgInStock) * 100) / 100 : variety.avgCostPerKg;

  return {
    ...variety,
    bagsInStock,
    netKgInStock,
    avgCostPerKg,
  };
}

/**
 * Computes exact cost valuation of a variety's remaining stock from active purchase lots
 * to prevent 2-decimal WAC rounding drift when deducting shrinkage, spoilage, or sales.
 * Falls back to netKgInStock * avgCostPerKg only when no active lots exist.
 */
export function calculateVarietyStockValue<
  T extends { id: string; netKgInStock: number; avgCostPerKg: number },
  L extends { varietyId: string; remainingWeightKg: number; ratePerKg: number }
>(variety: T, stockLots: L[]): number {
  const activeLots = stockLots.filter((l) => l.varietyId === variety.id && l.remainingWeightKg > 0);
  if (activeLots.length > 0) {
    return activeLots.reduce((acc, l) => acc + l.remainingWeightKg * l.ratePerKg, 0);
  }
  return Math.max(0, variety.netKgInStock) * Math.max(0, variety.avgCostPerKg);
}

/**
 * Computes total warehouse stock value across all varieties using exact lot cost when available.
 */
export function calculateTotalInventoryValue<
  T extends { id: string; netKgInStock: number; avgCostPerKg: number },
  L extends { varietyId: string; remainingWeightKg: number; ratePerKg: number }
>(varieties: T[], stockLots: L[]): number {
  return Math.round(
    varieties.reduce((acc, v) => acc + calculateVarietyStockValue(v, stockLots), 0) * 100
  ) / 100;
}

/**
 * Calculates daily total profits from manual profit-per-kilo entries.
 */
export function calculateManualDailyProfit(
  rows: Array<{ weightKg: number; profitPerKg: number }>,
  operatingExpenses: number = 0,
  deductExpenses: boolean = true
): {
  totalKg: number;
  grossManualProfit: number;
  netManualProfit: number;
  avgProfitPerKg: number;
} {
  let totalKg = 0;
  let grossRaw = 0;

  for (const row of rows) {
    const wt = Math.max(0, Number.isFinite(row.weightKg) ? row.weightKg : 0);
    const margin = Number.isFinite(row.profitPerKg) ? row.profitPerKg : 0;
    totalKg += wt;
    grossRaw += wt * margin;
  }

  const grossManualProfit = Math.round(grossRaw);
  const expenses = deductExpenses ? Math.max(0, Number.isFinite(operatingExpenses) ? operatingExpenses : 0) : 0;
  const netManualProfit = grossManualProfit - expenses;
  const avgProfitPerKg = totalKg > 0 ? Math.round((grossRaw / totalKg) * 100) / 100 : 0;

  return {
    totalKg: Math.round(totalKg * 100) / 100,
    grossManualProfit,
    netManualProfit,
    avgProfitPerKg,
  };
}

/**
 * Safely computes paid and remaining credit totals for a sale invoice without double-counting
 * initial cashReceivedNow when paymentHistory already records that initial payment.
 */
export function getSalePaymentTotals(sale: {
  totalAmount: number;
  cashReceivedNow?: number;
  paymentHistory?: Array<{ amount: number }>;
  buyerAdvanceAppliedAmount?: number;
  writeOffAmount?: number;
}): {
  totalPaid: number;
  advanceApplied: number;
  writeOffAmount: number;
  remainingCredit: number;
  isPaidInFull: boolean;
} {
  const history = sale.paymentHistory || [];
  const totalPaid =
    history.length > 0
      ? history.reduce((acc, p) => acc + p.amount, 0)
      : sale.cashReceivedNow || 0;
  const advanceApplied = Math.max(0, sale.buyerAdvanceAppliedAmount || 0);
  const writeOffAmount = Math.max(0, Math.round((sale.writeOffAmount || 0) * 100) / 100);
  const remainingCredit = Math.max(
    0,
    Math.round((sale.totalAmount - totalPaid - advanceApplied - writeOffAmount) * 100) / 100
  );
  return {
    totalPaid,
    advanceApplied,
    writeOffAmount,
    remainingCredit,
    isPaidInFull: remainingCredit <= 0,
  };
}

export interface MultiPriceLotEntry {
  lotId: string;
  lotLabel: string;
  purchaseRatePerKg: number;
  sellRatePerKg: number;
  weightKg: number;
  bagsCount: number;
}

export interface GroupedMultiPriceSaleLine {
  sellRatePerKg: number;
  totalWeightKg: number;
  totalBags: number;
  totalRevenue: number;
  totalCost: number;
  weightedCostPerKg: number;
  grossProfit: number;
  avgProfitPerKg: number;
  lotAllocations: SimpleLotAllocation[];
}

export interface MultiPriceLotSaleSummary {
  lines: GroupedMultiPriceSaleLine[];
  totalWeightKg: number;
  totalBags: number;
  totalRevenue: number;
  totalCost: number;
  weightedCostPerKg: number;
  weightedSellRatePerKg: number;
  grossProfit: number;
  avgProfitPerKg: number;
}

/**
 * Calculates exact revenue, purchase cost, and gross profit when stock batches
 * are sold at different selling prices (including splitting the same purchase batch
 * across multiple selling prices). Groups output lines by selling price so buyer
 * receipts and profit ledgers display each price tier cleanly.
 */
export function calculateMultiPriceLotSale(
  entries: MultiPriceLotEntry[]
): MultiPriceLotSaleSummary {
  const rateGroups = new Map<number, MultiPriceLotEntry[]>();
  const rateOrder: number[] = [];

  for (const entry of entries) {
    const wt = Math.max(0, Number.isFinite(entry.weightKg) ? entry.weightKg : 0);
    const sellRate = Math.max(0, Number.isFinite(entry.sellRatePerKg) ? entry.sellRatePerKg : 0);
    const buyRate = Math.max(0, Number.isFinite(entry.purchaseRatePerKg) ? entry.purchaseRatePerKg : 0);
    const bags = Math.max(0, Number.isFinite(entry.bagsCount) ? entry.bagsCount : 0);
    if (wt <= 0 || sellRate <= 0) continue;

    const normalizedRate = Math.round(sellRate * 100) / 100;
    if (!rateGroups.has(normalizedRate)) {
      rateGroups.set(normalizedRate, []);
      rateOrder.push(normalizedRate);
    }
    rateGroups.get(normalizedRate)!.push({
      ...entry,
      weightKg: wt,
      bagsCount: bags,
      purchaseRatePerKg: buyRate,
      sellRatePerKg: normalizedRate,
    });
  }

  const lines: GroupedMultiPriceSaleLine[] = rateOrder.map((sellRate) => {
    const groupEntries = rateGroups.get(sellRate)!;
    // Merge duplicate lotIds within the same selling price tier
    const lotMap = new Map<string, SimpleLotAllocation>();
    const lotOrder: string[] = [];

    for (const item of groupEntries) {
      const existing = lotMap.get(item.lotId);
      if (existing) {
        existing.weightKg = Math.round((existing.weightKg + item.weightKg) * 100) / 100;
        existing.bagsCount += item.bagsCount;
      } else {
        lotOrder.push(item.lotId);
        lotMap.set(item.lotId, {
          lotId: item.lotId,
          lotLabel: item.lotLabel,
          purchaseRatePerKg: item.purchaseRatePerKg,
          weightKg: Math.round(item.weightKg * 100) / 100,
          bagsCount: item.bagsCount,
        });
      }
    }

    const lotAllocations = lotOrder.map((id) => lotMap.get(id)!);
    const calc = calculateLotSaleProfit(lotAllocations, sellRate);
    const totalBags = lotAllocations.reduce((acc, a) => acc + a.bagsCount, 0);

    return {
      sellRatePerKg: sellRate,
      totalWeightKg: calc.totalWeightKg,
      totalBags,
      totalRevenue: calc.totalRevenue,
      totalCost: calc.totalCost,
      weightedCostPerKg: calc.weightedCostPerKg,
      grossProfit: calc.grossProfit,
      avgProfitPerKg: calc.avgProfitPerKg,
      lotAllocations,
    };
  });

  const totalWeightKg = Math.round(lines.reduce((acc, l) => acc + l.totalWeightKg, 0) * 100) / 100;
  const totalBags = lines.reduce((acc, l) => acc + l.totalBags, 0);
  const totalRevenue = lines.reduce((acc, l) => acc + l.totalRevenue, 0);
  const totalCost = lines.reduce((acc, l) => acc + l.totalCost, 0);
  const grossProfit = totalRevenue - totalCost;
  const weightedCostPerKg = totalWeightKg > 0 ? Math.round((totalCost / totalWeightKg) * 100) / 100 : 0;
  const weightedSellRatePerKg = totalWeightKg > 0 ? Math.round((totalRevenue / totalWeightKg) * 100) / 100 : 0;
  const avgProfitPerKg = totalWeightKg > 0 ? Math.round((grossProfit / totalWeightKg) * 100) / 100 : 0;

  return {
    lines,
    totalWeightKg,
    totalBags,
    totalRevenue,
    totalCost,
    weightedCostPerKg,
    weightedSellRatePerKg,
    grossProfit,
    avgProfitPerKg,
  };
}


