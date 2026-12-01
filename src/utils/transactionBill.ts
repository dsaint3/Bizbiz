import { ChiliVariety, StockLot } from '../types';
import { classifyStockItemKind } from './stockDisplay';

export interface BuyBillLineInput {
  rowId: string;
  itemName: string;
  varietyId?: string;
  weightKg: number;
  ratePerKg: number;
  bagsCount?: number;
}

export interface BuyBillLineComputed extends BuyBillLineInput {
  netWeightKg: number;
  lineTotal: number;
}

export interface BuyBillSummary {
  lines: BuyBillLineComputed[];
  totalWeightKg: number;
  totalBagsCount: number;
  subtotalGross: number;
  unloadingLaborFee: number;
  weighScaleFee: number;
  totalFees: number;
  netTotalPayable: number;
  actualCashPaid: number;
  unpaidPayable: number;
}

export interface AllocatedBuyBillLine extends BuyBillLineComputed {
  unloadingLaborFee: number;
  weighScaleFee: number;
  netCashPaidToFarmer: number;
  unpaidPayableToFarmer: number;
}

export interface SellCatalogItem {
  variety: ChiliVariety;
  displayName: string;
  kind: 'WANNI' | 'MICH' | 'OTHER';
  activeLots: StockLot[];
  emptyLots: StockLot[];
  totalAvailableKg: number;
  totalAvailableBags: number;
  isEmpty: boolean;
}

export interface SellCatalogResult {
  items: SellCatalogItem[];
  activeItemCount: number;
  emptyItemCount: number;
  emptyBatchCount: number;
}

export interface SellBillLineInput {
  rowId: string;
  varietyId: string;
  lotId: string;
  weightKg: number;
  sellRatePerKg: number;
  buyRatePerKg: number;
  bagsCount?: number;
  maxLotWeightKg: number;
}

export interface SellBillLineComputed extends SellBillLineInput {
  lineTotal: number;
  lineCost: number;
  lineProfit: number;
  isOverAllocated: boolean;
  isMissingRate: boolean;
}

export interface SellBillSummary {
  lines: SellBillLineComputed[];
  totalWeightKg: number;
  totalBagsCount: number;
  totalAmount: number;
  totalCost: number;
  totalProfit: number;
  marginPercent: number;
  actualCashReceived: number;
  creditAmount: number;
  hasOverflow: boolean;
  hasMissingRate: boolean;
}

export function roundWeightKg(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.round(val * 1000) / 1000;
}

export function computeBuyLineTotal(weightKg: number, ratePerKg: number): number {
  const wt = roundWeightKg(weightKg);
  const rate = Number.isFinite(ratePerKg) && ratePerKg > 0 ? ratePerKg : 0;
  return Math.round(wt * rate);
}

/**
 * Computes multi-item Buy Stock bill summary including fees and cash/pay-later split.
 */
export function computeBuyBillSummary(
  items: BuyBillLineInput[],
  unloadingLaborFee: number = 0,
  weighScaleFee: number = 0,
  paymentType: 'FULL_CASH' | 'PAY_LATER' | 'SPLIT' = 'FULL_CASH',
  cashPaidNow: number = 0
): BuyBillSummary {
  const lines: BuyBillLineComputed[] = items.map((item) => {
    const netWeightKg = roundWeightKg(item.weightKg);
    const rate = Number.isFinite(item.ratePerKg) && item.ratePerKg > 0 ? item.ratePerKg : 0;
    const lineTotal = Math.round(netWeightKg * rate);
    return {
      ...item,
      weightKg: netWeightKg,
      ratePerKg: rate,
      bagsCount: Math.max(0, Math.round(item.bagsCount || 0)),
      netWeightKg,
      lineTotal,
    };
  });

  const totalWeightKg = roundWeightKg(lines.reduce((acc, l) => acc + l.netWeightKg, 0));
  const totalBagsCount = lines.reduce((acc, l) => acc + (l.bagsCount || 0), 0);
  const subtotalGross = lines.reduce((acc, l) => acc + l.lineTotal, 0);
  const cleanLabor = Math.max(0, Math.round(Number.isFinite(unloadingLaborFee) ? unloadingLaborFee : 0));
  const cleanScale = Math.max(0, Math.round(Number.isFinite(weighScaleFee) ? weighScaleFee : 0));
  const totalFees = cleanLabor + cleanScale;
  const netTotalPayable = Math.max(0, subtotalGross - totalFees);

  let actualCashPaid = 0;
  let unpaidPayable = 0;

  if (paymentType === 'FULL_CASH') {
    actualCashPaid = netTotalPayable;
    unpaidPayable = 0;
  } else if (paymentType === 'PAY_LATER') {
    actualCashPaid = 0;
    unpaidPayable = netTotalPayable;
  } else {
    const cleanCash = Number.isFinite(cashPaidNow) && cashPaidNow > 0 ? cashPaidNow : 0;
    actualCashPaid = Math.min(netTotalPayable, Math.round(cleanCash));
    unpaidPayable = Math.max(0, netTotalPayable - actualCashPaid);
  }

  return {
    lines,
    totalWeightKg,
    totalBagsCount,
    subtotalGross,
    unloadingLaborFee: cleanLabor,
    weighScaleFee: cleanScale,
    totalFees,
    netTotalPayable,
    actualCashPaid,
    unpaidPayable,
  };
}

/**
 * Proportionally allocates bill-level fees and split cash/pay-later across multi-item purchase rows
 * so the sum of individual FarmerPurchase records exactly equals the bill totals.
 */
export function allocateBuyBillAcrossItems(
  summary: BuyBillSummary
): AllocatedBuyBillLine[] {
  const validLines = summary.lines.filter((l) => l.netWeightKg > 0 && l.ratePerKg > 0);
  if (validLines.length === 0) return [];

  const totalGross = validLines.reduce((acc, l) => acc + l.lineTotal, 0);
  if (totalGross <= 0) {
    return validLines.map((l) => ({
      ...l,
      unloadingLaborFee: 0,
      weighScaleFee: 0,
      netCashPaidToFarmer: 0,
      unpaidPayableToFarmer: 0,
    }));
  }

  // Cap allocated fees at totalGross so per-line net payable stays >= 0
  const effectiveFees = Math.min(totalGross, summary.totalFees);
  const feeRatio = summary.totalFees > 0 ? effectiveFees / summary.totalFees : 0;
  const targetLabor = Math.round(summary.unloadingLaborFee * feeRatio);
  const targetScale = Math.max(0, effectiveFees - targetLabor);

  // Allocate labor & scale proportionally, ensuring lineLabor + lineScale <= lineTotal
  const linePayables: number[] = [];
  const lineLabors: number[] = [];
  const lineScales: number[] = [];
  let remLabor = targetLabor;
  let remScale = targetScale;

  for (let i = 0; i < validLines.length; i++) {
    const line = validLines[i];
    const share = line.lineTotal / totalGross;
    const isLast = i === validLines.length - 1;

    let labor = isLast ? remLabor : Math.round(targetLabor * share);
    labor = Math.max(0, Math.min(remLabor, Math.min(line.lineTotal, labor)));
    remLabor -= labor;

    const roomLeft = Math.max(0, line.lineTotal - labor);
    let scale = isLast ? remScale : Math.round(targetScale * share);
    scale = Math.max(0, Math.min(remScale, Math.min(roomLeft, scale)));
    remScale -= scale;

    lineLabors.push(labor);
    lineScales.push(scale);
    linePayables.push(Math.max(0, line.lineTotal - labor - scale));
  }

  // Distribute any leftover fee capacity if last line hit roomLeft
  if (remLabor > 0 || remScale > 0) {
    for (let i = 0; i < validLines.length; i++) {
      if (remLabor > 0 && linePayables[i] > 0) {
        const take = Math.min(remLabor, linePayables[i]);
        lineLabors[i] += take;
        linePayables[i] -= take;
        remLabor -= take;
      }
      if (remScale > 0 && linePayables[i] > 0) {
        const take = Math.min(remScale, linePayables[i]);
        lineScales[i] += take;
        linePayables[i] -= take;
        remScale -= take;
      }
    }
  }

  const totalLinePayable = linePayables.reduce((acc, p) => acc + p, 0);
  let remCash = Math.min(totalLinePayable, summary.actualCashPaid);

  const lineCash: number[] = new Array(validLines.length).fill(0);
  for (let i = 0; i < validLines.length; i++) {
    const payable = linePayables[i];
    if (totalLinePayable <= 0 || payable <= 0) continue;
    const isLast = i === validLines.length - 1;
    const target = isLast
      ? remCash
      : Math.round((summary.actualCashPaid * payable) / totalLinePayable);
    const allocated = Math.max(0, Math.min(payable, Math.min(remCash, target)));
    lineCash[i] = allocated;
    remCash -= allocated;
  }

  // Distribute any residual cash across lines with remaining room
  if (remCash > 0) {
    for (let i = 0; i < validLines.length && remCash > 0; i++) {
      const room = Math.max(0, linePayables[i] - lineCash[i]);
      if (room > 0) {
        const add = Math.min(room, remCash);
        lineCash[i] += add;
        remCash -= add;
      }
    }
  }

  return validLines.map((line, i) => ({
    ...line,
    unloadingLaborFee: lineLabors[i],
    weighScaleFee: lineScales[i],
    netCashPaidToFarmer: lineCash[i],
    unpaidPayableToFarmer: Math.max(0, linePayables[i] - lineCash[i]),
  }));
}

/**
 * Builds the Sell Stock catalog ordered cleanly: Wanni, MICH, then other items alphabetically.
 * Hides 0 kg varieties and 0 kg batches by default unless includeEmpty is true.
 */
export function buildSellCatalog(
  varieties: ChiliVariety[],
  stockLots: StockLot[],
  includeEmpty: boolean = false
): SellCatalogResult {
  const allItems: SellCatalogItem[] = [];
  let emptyItemCount = 0;
  let emptyBatchCount = 0;

  for (const v of varieties) {
    const kind = classifyStockItemKind(v.id, v.name);
    const displayName = kind === 'WANNI' ? 'Wanni' : kind === 'MICH' ? 'MICH' : v.name;
    const lotsForVariety = stockLots
      .filter((l) => l.varietyId === v.id)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

    const activeLots = lotsForVariety.filter((l) => l.remainingWeightKg > 0.0005);
    const emptyLots = lotsForVariety.filter((l) => l.remainingWeightKg <= 0.0005);
    emptyBatchCount += emptyLots.length;

    const activeKg = roundWeightKg(
      activeLots.reduce((acc, l) => acc + l.remainingWeightKg, 0)
    );
    const totalAvailableKg =
      activeLots.length > 0 ? activeKg : roundWeightKg(v.netKgInStock);
    const totalAvailableBags =
      activeLots.length > 0
        ? activeLots.reduce((acc, l) => acc + Math.max(0, l.remainingBags || 0), 0)
        : Math.max(0, v.bagsInStock || 0);

    const isEmpty = totalAvailableKg <= 0.0005;
    if (isEmpty) emptyItemCount += 1;

    if (!includeEmpty && isEmpty) continue;

    allItems.push({
      variety: v,
      displayName,
      kind,
      activeLots,
      emptyLots,
      totalAvailableKg,
      totalAvailableBags,
      isEmpty,
    });
  }

  const sortOrder = (item: SellCatalogItem): number =>
    item.kind === 'WANNI' ? 0 : item.kind === 'MICH' ? 1 : 2;

  allItems.sort((a, b) => {
    // Active items always before empty placeholders when includeEmpty is toggled
    if (a.isEmpty !== b.isEmpty) return a.isEmpty ? 1 : -1;
    const orderDiff = sortOrder(a) - sortOrder(b);
    if (orderDiff !== 0) return orderDiff;
    return a.displayName.localeCompare(b.displayName);
  });

  const activeItemCount = allItems.filter((i) => !i.isEmpty).length;

  return {
    items: allItems,
    activeItemCount,
    emptyItemCount,
    emptyBatchCount,
  };
}

/**
 * Returns remaining sellable weight (kg) on a specific batch for a given row,
 * subtracting weight already allocated to the same lot on other cart rows.
 */
export function getRemainingAvailableForLotOnLine(
  lotRemainingKg: number,
  lotId: string,
  lines: Array<{ rowId: string; lotId: string; weightKg: number }>,
  currentRowId: string
): number {
  const usedOnOtherRows = lines.reduce((acc, l) => {
    if (l.rowId === currentRowId || l.lotId !== lotId) return acc;
    return acc + roundWeightKg(l.weightKg);
  }, 0);
  return Math.max(0, roundWeightKg(lotRemainingKg - usedOnOtherRows));
}

/**
 * Computes multi-item Sell Stock bill totals, profit, and batch overflow checks.
 */
export function computeSellBillSummary(
  lines: SellBillLineInput[],
  paymentType: 'FULL_CASH' | 'SPLIT' | 'FULL_CREDIT' = 'FULL_CASH',
  cashReceivedNow: number = 0
): SellBillSummary {
  // Sum requested weight per lotId to catch cumulative batch overflow across multiple cart lines
  const lotTotalUsed = new Map<string, number>();
  for (const line of lines) {
    if (!line.lotId) continue;
    const wt = roundWeightKg(line.weightKg);
    if (wt <= 0) continue;
    lotTotalUsed.set(line.lotId, (lotTotalUsed.get(line.lotId) || 0) + wt);
  }

  let hasOverflow = false;
  let hasMissingRate = false;

  const computedLines: SellBillLineComputed[] = lines.map((line) => {
    const wt = roundWeightKg(line.weightKg);
    const sellRate = Number.isFinite(line.sellRatePerKg) && line.sellRatePerKg > 0 ? line.sellRatePerKg : 0;
    const buyRate = Number.isFinite(line.buyRatePerKg) && line.buyRatePerKg > 0 ? line.buyRatePerKg : 0;

    const lineTotal = Math.round(wt * sellRate);
    const lineCost = Math.round(wt * buyRate);
    const lineProfit = lineTotal - lineCost;

    const cumulativeLotWeight = line.lotId ? lotTotalUsed.get(line.lotId) || 0 : wt;
    const isOverAllocated =
      wt > 0 && cumulativeLotWeight > line.maxLotWeightKg + 0.005;
    const isMissingRate = wt > 0 && sellRate <= 0;

    if (isOverAllocated) hasOverflow = true;
    if (isMissingRate) hasMissingRate = true;

    return {
      ...line,
      weightKg: wt,
      sellRatePerKg: sellRate,
      buyRatePerKg: buyRate,
      bagsCount: Math.max(0, Math.round(line.bagsCount || 0)),
      lineTotal,
      lineCost,
      lineProfit,
      isOverAllocated,
      isMissingRate,
    };
  });

  const totalWeightKg = roundWeightKg(
    computedLines.reduce((acc, l) => acc + l.weightKg, 0)
  );
  const totalBagsCount = computedLines.reduce(
    (acc, l) => acc + (l.weightKg > 0 ? l.bagsCount || 0 : 0),
    0
  );
  const totalAmount = computedLines.reduce((acc, l) => acc + l.lineTotal, 0);
  const totalCost = computedLines.reduce((acc, l) => acc + l.lineCost, 0);
  const totalProfit = totalAmount - totalCost;
  const marginPercent =
    totalCost > 0 ? Math.round((totalProfit / totalCost) * 1000) / 10 : 0;

  let actualCashReceived = 0;
  let creditAmount = 0;
  if (paymentType === 'FULL_CASH') {
    actualCashReceived = totalAmount;
    creditAmount = 0;
  } else if (paymentType === 'FULL_CREDIT') {
    actualCashReceived = 0;
    creditAmount = totalAmount;
  } else {
    const cleanCash = Number.isFinite(cashReceivedNow) && cashReceivedNow > 0 ? cashReceivedNow : 0;
    actualCashReceived = Math.min(totalAmount, Math.round(cleanCash));
    creditAmount = Math.max(0, totalAmount - actualCashReceived);
  }

  return {
    lines: computedLines,
    totalWeightKg,
    totalBagsCount,
    totalAmount,
    totalCost,
    totalProfit,
    marginPercent,
    actualCashReceived,
    creditAmount,
    hasOverflow,
    hasMissingRate,
  };
}

/**
 * Groups multi-item Sell cart lines by (varietyId, sellRatePerKg) into addBuyerSale payload items,
 * merging lotAllocations cleanly while preserving distinct prices and batches.
 */
export function groupSellLinesForSaleSubmission(
  lines: SellBillLineComputed[]
): Array<{
  varietyId: string;
  bagsCount: number;
  netWeightKg: number;
  ratePerKg: number;
  lotAllocations?: Array<{ lotId: string; weightKg: number; bagsCount: number }>;
}> {
  const grouped = new Map<
    string,
    {
      varietyId: string;
      bagsCount: number;
      netWeightKg: number;
      ratePerKg: number;
      lotMap: Map<string, { lotId: string; weightKg: number; bagsCount: number }>;
      hasLots: boolean;
    }
  >();

  for (const line of lines) {
    if (line.weightKg <= 0 || line.sellRatePerKg <= 0) continue;
    const key = `${line.varietyId}|${line.sellRatePerKg}`;
    let entry = grouped.get(key);
    if (!entry) {
      entry = {
        varietyId: line.varietyId,
        bagsCount: 0,
        netWeightKg: 0,
        ratePerKg: line.sellRatePerKg,
        lotMap: new Map(),
        hasLots: false,
      };
      grouped.set(key, entry);
    }

    entry.bagsCount += line.bagsCount || 0;
    entry.netWeightKg = roundWeightKg(entry.netWeightKg + line.weightKg);

    if (line.lotId) {
      entry.hasLots = true;
      const existingLot = entry.lotMap.get(line.lotId);
      if (existingLot) {
        existingLot.weightKg = roundWeightKg(existingLot.weightKg + line.weightKg);
        existingLot.bagsCount += line.bagsCount || 0;
      } else {
        entry.lotMap.set(line.lotId, {
          lotId: line.lotId,
          weightKg: line.weightKg,
          bagsCount: line.bagsCount || 0,
        });
      }
    }
  }

  return Array.from(grouped.values()).map((entry) => ({
    varietyId: entry.varietyId,
    bagsCount: entry.bagsCount,
    netWeightKg: entry.netWeightKg,
    ratePerKg: entry.ratePerKg,
    lotAllocations: entry.hasLots ? Array.from(entry.lotMap.values()) : undefined,
  }));
}
