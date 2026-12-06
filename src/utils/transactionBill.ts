import { ChiliVariety, StockLot } from '../types';
import { classifyStockItemKind } from './stockDisplay';
import { roundMoney } from './treasuryMath';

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

export type LineFieldLastEdited = 'weight' | 'price' | 'total';
export type LineTotalSolveTarget = 'weight' | 'price';

export interface TwoWayRowCalculationResult {
  weightInput: string;
  rateInput: string;
  lineTotalInput: string;
  lastEdited: LineFieldLastEdited;
  totalSolveTarget?: LineTotalSolveTarget;
  rateDerivedFromTotal?: boolean;
}

export function formatEditableDecimal(val: number, maxDecimals: number = 2): string {
  if (!Number.isFinite(val)) return '';
  const factor = Math.pow(10, maxDecimals);
  const rounded = Math.round(val * factor) / factor;
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  return String(rounded);
}

export function roundWeightKg(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.round(val * 1000) / 1000;
}

export function computeBuyLineTotal(weightKg: number, ratePerKg: number): number {
  const wt = roundWeightKg(weightKg);
  const rate = Number.isFinite(ratePerKg) && ratePerKg >= 0 ? ratePerKg : 0;
  return roundMoney(wt * rate);
}

/**
 * Two-way line calculator: editing Weight (kg) computes Line Total = weight * price
 * without altering the raw Weight input string mid-typing.
 */
export function recalculateRowOnWeightChange(
  nextWeightInput: string,
  currentRateInput: string
): TwoWayRowCalculationResult {
  const wt = parseFloat(nextWeightInput);
  const rate = parseFloat(currentRateInput);
  const hasWeight = nextWeightInput.trim() !== '' && Number.isFinite(wt) && wt > 0;
  const hasRate = currentRateInput.trim() !== '' && Number.isFinite(rate) && rate >= 0;

  const lineTotalInput =
    hasWeight && hasRate ? formatEditableDecimal(roundMoney(roundWeightKg(wt) * rate), 2) : '';

  return {
    weightInput: nextWeightInput,
    rateInput: currentRateInput,
    lineTotalInput,
    lastEdited: 'weight',
    totalSolveTarget: undefined,
  };
}

/**
 * Two-way line calculator: editing Price (Rs./kg) computes Line Total = weight * price
 * without altering the raw Price input string mid-typing.
 */
export function recalculateRowOnRateChange(
  currentWeightInput: string,
  nextRateInput: string
): TwoWayRowCalculationResult {
  const wt = parseFloat(currentWeightInput);
  const rate = parseFloat(nextRateInput);
  const hasWeight = currentWeightInput.trim() !== '' && Number.isFinite(wt) && wt > 0;
  const hasRate = nextRateInput.trim() !== '' && Number.isFinite(rate) && rate >= 0;

  const lineTotalInput =
    hasWeight && hasRate ? formatEditableDecimal(roundMoney(roundWeightKg(wt) * rate), 2) : '';

  return {
    weightInput: currentWeightInput,
    rateInput: nextRateInput,
    lineTotalInput,
    lastEdited: 'price',
    totalSolveTarget: undefined,
  };
}

/**
 * Two-way line calculator: editing Line Total (Rs.) solves for Weight (when Price > 0)
 * or solves for Price (when Weight > 0 and Price is empty/0), tracking totalSolveTarget
 * so multi-digit typing in Line Total never swaps targets mid-typing.
 */
export function recalculateRowOnTotalChange(
  nextLineTotalInput: string,
  currentWeightInput: string,
  currentRateInput: string,
  prevLastEdited?: LineFieldLastEdited,
  prevSolveTarget?: LineTotalSolveTarget
): TwoWayRowCalculationResult {
  const wt = parseFloat(currentWeightInput);
  const rate = parseFloat(currentRateInput);
  const total = parseFloat(nextLineTotalInput);

  let solveTarget: LineTotalSolveTarget | undefined =
    prevLastEdited === 'total' ? prevSolveTarget : undefined;

  if (!solveTarget) {
    if (Number.isFinite(rate) && rate > 0) {
      solveTarget = 'weight';
    } else if (Number.isFinite(wt) && wt > 0) {
      solveTarget = 'price';
    }
  }

  if (nextLineTotalInput.trim() === '' || !Number.isFinite(total) || total < 0) {
    return {
      weightInput: solveTarget === 'weight' ? '' : currentWeightInput,
      rateInput: solveTarget === 'price' ? '' : currentRateInput,
      lineTotalInput: nextLineTotalInput,
      lastEdited: 'total',
      totalSolveTarget: solveTarget,
    };
  }

  if (solveTarget === 'weight' && Number.isFinite(rate) && rate > 0) {
    const computedWeight = total === 0 ? 0 : roundWeightKg(total / rate);
    return {
      weightInput: total === 0 ? '0' : computedWeight > 0 ? String(computedWeight) : '',
      rateInput: currentRateInput,
      lineTotalInput: nextLineTotalInput,
      lastEdited: 'total',
      totalSolveTarget: 'weight',
    };
  }

  if (solveTarget === 'price' && Number.isFinite(wt) && wt > 0) {
    const computedRate = roundMoney(total / wt);
    return {
      weightInput: currentWeightInput,
      rateInput: formatEditableDecimal(computedRate, 2),
      lineTotalInput: nextLineTotalInput,
      lastEdited: 'total',
      totalSolveTarget: 'price',
      rateDerivedFromTotal: true,
    };
  }

  return {
    weightInput: currentWeightInput,
    rateInput: currentRateInput,
    lineTotalInput: nextLineTotalInput,
    lastEdited: 'total',
    totalSolveTarget: solveTarget,
  };
}

/**
 * Returns current warehouse stock (kg) for a crop identified by varietyId or itemName.
 */
export function getExistingWarehouseStockKg(
  target: { varietyId?: string; itemName: string },
  varieties: ChiliVariety[],
  stockLots: StockLot[]
): number {
  const cleanName = target.itemName.trim().toLowerCase();
  const matchedVariety =
    (target.varietyId ? varieties.find((v) => v.id === target.varietyId) : undefined) ||
    (cleanName ? varieties.find((v) => v.name.trim().toLowerCase() === cleanName) : undefined);

  if (!matchedVariety) return 0;

  const activeLots = stockLots.filter(
    (l) => l.varietyId === matchedVariety.id && l.remainingWeightKg > 0.0005
  );
  if (activeLots.length > 0) {
    return roundWeightKg(activeLots.reduce((acc, l) => acc + l.remainingWeightKg, 0));
  }
  return roundWeightKg(matchedVariety.netKgInStock);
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
    const rate = Number.isFinite(item.ratePerKg) && item.ratePerKg >= 0 ? item.ratePerKg : 0;
    const lineTotal = roundMoney(netWeightKg * rate);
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
  const subtotalGross = roundMoney(lines.reduce((acc, l) => acc + l.lineTotal, 0));
  const cleanLabor = Math.max(0, roundMoney(Number.isFinite(unloadingLaborFee) ? unloadingLaborFee : 0));
  const cleanScale = Math.max(0, roundMoney(Number.isFinite(weighScaleFee) ? weighScaleFee : 0));
  const totalFees = roundMoney(cleanLabor + cleanScale);
  const netTotalPayable = Math.max(0, roundMoney(subtotalGross - totalFees));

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
    actualCashPaid = Math.min(netTotalPayable, roundMoney(cleanCash));
    unpaidPayable = Math.max(0, roundMoney(netTotalPayable - actualCashPaid));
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
  const validLines = summary.lines.filter((l) => l.netWeightKg > 0 && l.ratePerKg >= 0);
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

    const lineTotal = roundMoney(wt * sellRate);
    const lineCost = roundMoney(wt * buyRate);
    const lineProfit = roundMoney(lineTotal - lineCost);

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
  const totalAmount = roundMoney(computedLines.reduce((acc, l) => acc + l.lineTotal, 0));
  const totalCost = roundMoney(computedLines.reduce((acc, l) => acc + l.lineCost, 0));
  const totalProfit = roundMoney(totalAmount - totalCost);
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
    actualCashReceived = Math.min(totalAmount, roundMoney(cleanCash));
    creditAmount = Math.max(0, roundMoney(totalAmount - actualCashReceived));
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

export interface SellPriceBatchGroup {
  ratePerKg: number;
  totalWeightKg: number;
  originalWeightKg?: number;
  usedAboveKg?: number;
  totalBags: number;
  lots: StockLot[];
  lotIds: string[];
}

/**
 * Groups active stock lots of a crop that share the SAME buy price (ratePerKg)
 * into a single combined batch option, sorted FIFO (oldest lot date first).
 */
export function buildSellPriceBatchGroups(activeLots: StockLot[]): SellPriceBatchGroup[] {
  const validLots = activeLots
    .filter((l) => l.remainingWeightKg > 0.0005)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const groupMap = new Map<number, SellPriceBatchGroup>();
  for (const lot of validLots) {
    const rateKey = Math.round(lot.ratePerKg * 100) / 100;
    const existing = groupMap.get(rateKey);
    if (existing) {
      existing.totalWeightKg = roundWeightKg(existing.totalWeightKg + lot.remainingWeightKg);
      existing.totalBags += Math.max(0, lot.remainingBags || 0);
      existing.lots.push(lot);
      existing.lotIds.push(lot.id);
    } else {
      groupMap.set(rateKey, {
        ratePerKg: rateKey,
        totalWeightKg: roundWeightKg(lot.remainingWeightKg),
        totalBags: Math.max(0, lot.remainingBags || 0),
        lots: [lot],
        lotIds: [lot.id],
      });
    }
  }

  return Array.from(groupMap.values()).sort((a, b) => {
    const dateA = a.lots[0]?.date || '';
    const dateB = b.lots[0]?.date || '';
    return dateA.localeCompare(dateB) || a.ratePerKg - b.ratePerKg;
  });
}

export type SellBatchSelectionMode = 'ALL_FIFO' | 'PRICE_GROUP' | 'LOT';

export interface SellCartAllocationRowInput {
  rowId: string;
  varietyId: string;
  selectionMode: SellBatchSelectionMode;
  selectedBuyRate?: number;
  selectedLotId?: string;
  weightKg: number;
  sellRatePerKg: number;
}

export interface ResolvedLotAllocation {
  lotId: string;
  weightKg: number;
  bagsCount: number;
  buyRatePerKg: number;
}

export interface ResolvedSellCartLine {
  rowId: string;
  varietyId: string;
  selectionMode: SellBatchSelectionMode;
  weightKg: number;
  sellRatePerKg: number;
  buyRatePerKg: number;
  bagsCount: number;
  lineTotal: number;
  lineCost: number;
  lineProfit: number;
  availableCropKgOnLine: number;
  availableSelectedKgOnLine: number;
  lotRemainingMapForLine: Record<string, number>;
  priceGroupsForLine: SellPriceBatchGroup[];
  fifoAvgBuyRateForLine: number;
  usedMultiBatchSpillover: boolean;
  isOverAllocated: boolean;
  isMissingRate: boolean;
  lotAllocations: ResolvedLotAllocation[];
}

export interface ResolvedSellCartSummary {
  lines: ResolvedSellCartLine[];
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

/**
 * Resolves multi-item Sell Stock cart lines with:
 * - Combined same-buy-price groups & optional individual voucher targeting
 * - Automatic FIFO spillover across mixed buy-price batches of the same crop (so selling up to total crop stock never blocks)
 * - Exact weighted-average buy cost and per-lot deductions for addBuyerSale
 */
export function resolveSellCartSummary(
  rows: SellCartAllocationRowInput[],
  catalogItems: SellCatalogItem[],
  paymentType: 'FULL_CASH' | 'SPLIT' | 'FULL_CREDIT' = 'FULL_CASH',
  cashReceivedNow: number = 0
): ResolvedSellCartSummary {
  const catalogByVariety = new Map<string, SellCatalogItem>();
  const lotPools = new Map<string, { lot: StockLot; remKg: number; remBags: number }>();

  for (const item of catalogItems) {
    catalogByVariety.set(item.variety.id, item);
    for (const lot of item.activeLots) {
      if (lot.remainingWeightKg > 0.0005) {
        lotPools.set(lot.id, {
          lot,
          remKg: roundWeightKg(lot.remainingWeightKg),
          remBags: Math.max(0, lot.remainingBags || 0),
        });
      }
    }
  }

  // Fallback remaining pool for varieties without stockLots
  const fallbackPool = new Map<string, number>();
  for (const item of catalogItems) {
    if (item.activeLots.length === 0 && item.totalAvailableKg > 0.0005) {
      fallbackPool.set(item.variety.id, item.totalAvailableKg);
    }
  }

  // Compute remaining crop kg available to each row (total crop minus other rows of same crop)
  const cropUsedByRow = new Map<string, number>();
  for (const r of rows) {
    const wt = roundWeightKg(r.weightKg);
    cropUsedByRow.set(r.varietyId, roundWeightKg((cropUsedByRow.get(r.varietyId) || 0) + wt));
  }

  // Process explicit LOT selections first, then PRICE_GROUP, then ALL_FIFO so specific batch choices aren't drained by FIFO rows
  const modePriority = (mode: SellBatchSelectionMode): number =>
    mode === 'LOT' ? 0 : mode === 'PRICE_GROUP' ? 1 : 2;
  const orderedIndices = rows
    .map((_, i) => i)
    .sort((a, b) => modePriority(rows[a].selectionMode) - modePriority(rows[b].selectionMode) || a - b);

  const resolvedByIndex = new Array<ResolvedSellCartLine>(rows.length);

  const consumeFromPool = (
    pool: { lot: StockLot; remKg: number; remBags: number },
    neededKg: number,
    allocations: ResolvedLotAllocation[]
  ): number => {
    if (neededKg <= 0.0005 || pool.remKg <= 0.0005) return neededKg;
    const takeKg = roundWeightKg(Math.min(pool.remKg, neededKg));
    if (takeKg <= 0) return neededKg;

    let takeBags = 0;
    if (pool.remBags > 0 && pool.remKg > 0) {
      if (takeKg >= pool.remKg - 0.0005) {
        takeBags = pool.remBags;
      } else {
        const avgKgPerBag = pool.remKg / pool.remBags;
        takeBags = Math.min(pool.remBags, Math.max(0, Math.round(takeKg / avgKgPerBag)));
      }
    }

    pool.remKg = roundWeightKg(Math.max(0, pool.remKg - takeKg));
    pool.remBags = pool.remKg <= 0.0005 ? 0 : Math.max(0, pool.remBags - takeBags);

    const existingAlloc = allocations.find((a) => a.lotId === pool.lot.id);
    if (existingAlloc) {
      existingAlloc.weightKg = roundWeightKg(existingAlloc.weightKg + takeKg);
      existingAlloc.bagsCount += takeBags;
    } else {
      allocations.push({
        lotId: pool.lot.id,
        weightKg: takeKg,
        bagsCount: takeBags,
        buyRatePerKg: pool.lot.ratePerKg,
      });
    }

    return roundWeightKg(Math.max(0, neededKg - takeKg));
  };

  // Helper: computes remaining lot pools for a target row after subtracting all OTHER rows' allocations
  const runPoolsForOtherRows = (targetRowIdx: number) => {
    const localLotPools = new Map<string, { lot: StockLot; remKg: number; remBags: number }>();
    const localFallbackPool = new Map<string, number>();

    for (const item of catalogItems) {
      for (const lot of item.activeLots) {
        if (lot.remainingWeightKg > 0.0005) {
          localLotPools.set(lot.id, {
            lot,
            remKg: roundWeightKg(lot.remainingWeightKg),
            remBags: Math.max(0, lot.remainingBags || 0),
          });
        }
      }
      if (item.activeLots.length === 0 && item.totalAvailableKg > 0.0005) {
        localFallbackPool.set(item.variety.id, item.totalAvailableKg);
      }
    }

    for (const otherIdx of orderedIndices) {
      if (otherIdx === targetRowIdx) continue;
      const otherRow = rows[otherIdx];
      const otherWt = roundWeightKg(otherRow.weightKg);
      if (otherWt <= 0) continue;

      const otherVarietyPools = Array.from(localLotPools.values())
        .filter((p) => p.lot.varietyId === otherRow.varietyId && p.remKg > 0.0005)
        .sort(
          (a, b) => a.lot.date.localeCompare(b.lot.date) || a.lot.id.localeCompare(b.lot.id)
        );

      let remToTake = otherWt;
      const scratchAllocs: ResolvedLotAllocation[] = [];

      if (otherVarietyPools.length > 0) {
        if (otherRow.selectionMode === 'LOT' && otherRow.selectedLotId) {
          const tp = localLotPools.get(otherRow.selectedLotId);
          if (tp && tp.lot.varietyId === otherRow.varietyId) {
            remToTake = consumeFromPool(tp, remToTake, scratchAllocs);
          }
        } else if (otherRow.selectionMode === 'PRICE_GROUP' && otherRow.selectedBuyRate !== undefined) {
          const targetRate = Math.round(otherRow.selectedBuyRate * 100) / 100;
          for (const pool of otherVarietyPools) {
            if (remToTake <= 0.0005) break;
            if (Math.round(pool.lot.ratePerKg * 100) / 100 === targetRate) {
              remToTake = consumeFromPool(pool, remToTake, scratchAllocs);
            }
          }
        }
        if (remToTake > 0.0005) {
          for (const pool of otherVarietyPools) {
            if (remToTake <= 0.0005) break;
            remToTake = consumeFromPool(pool, remToTake, scratchAllocs);
          }
        }
      } else {
        const fbRem = localFallbackPool.get(otherRow.varietyId) || 0;
        const takeFb = Math.min(fbRem, remToTake);
        localFallbackPool.set(otherRow.varietyId, roundWeightKg(fbRem - takeFb));
      }
    }

    return { localLotPools, localFallbackPool };
  };

  const perRowAvailability = rows.map((row, rowIdx) => {
    const catItem = catalogByVariety.get(row.varietyId);
    const { localLotPools } = runPoolsForOtherRows(rowIdx);
    const lotRemainingMapForLine: Record<string, number> = {};
    const activeLots = catItem?.activeLots || [];
    for (const lot of activeLots) {
      const pool = localLotPools.get(lot.id);
      lotRemainingMapForLine[lot.id] = pool ? roundWeightKg(pool.remKg) : 0;
    }

    // Preserve all original price groups (even if depleted to 0 kg) so cards stay visible in disabled state
    const baseGroups = buildSellPriceBatchGroups(activeLots);
    const priceGroupsForLine: SellPriceBatchGroup[] = baseGroups.map((group) => {
      const updatedLots = group.lots.map((lot) => ({
        ...lot,
        remainingWeightKg: lotRemainingMapForLine[lot.id] ?? 0,
      }));
      const remainingGroupKg = roundWeightKg(
        updatedLots.reduce((acc, l) => acc + l.remainingWeightKg, 0)
      );
      const originalWeightKg = group.totalWeightKg;
      const usedAboveKg = Math.max(0, roundWeightKg(originalWeightKg - remainingGroupKg));
      return {
        ...group,
        totalWeightKg: remainingGroupKg,
        originalWeightKg,
        usedAboveKg,
        lots: updatedLots,
      };
    });

    const remVarietyLots = activeLots
      .map((l) => ({ lot: l, remKg: lotRemainingMapForLine[l.id] ?? 0 }))
      .filter((x) => x.remKg > 0.0005);
    const remVarietyTotalKg = roundWeightKg(remVarietyLots.reduce((s, x) => s + x.remKg, 0));
    const remVarietyTotalCost = remVarietyLots.reduce(
      (s, x) => s + x.remKg * x.lot.ratePerKg,
      0
    );
    const fifoAvgBuyRateForLine =
      remVarietyTotalKg > 0
        ? Math.round((remVarietyTotalCost / remVarietyTotalKg) * 100) / 100
        : catItem?.variety.avgCostPerKg || 0;

    return {
      lotRemainingMapForLine,
      priceGroupsForLine,
      fifoAvgBuyRateForLine,
    };
  });

  for (const idx of orderedIndices) {
    const row = rows[idx];
    const catItem = catalogByVariety.get(row.varietyId);
    const wt = roundWeightKg(row.weightKg);
    const sellRate =
      Number.isFinite(row.sellRatePerKg) && row.sellRatePerKg > 0 ? row.sellRatePerKg : 0;

    const totalVarietyKg = catItem?.totalAvailableKg || 0;
    const totalUsedForVariety = cropUsedByRow.get(row.varietyId) || 0;
    const usedByOtherRows = Math.max(0, roundWeightKg(totalUsedForVariety - wt));
    const availableCropKgOnLine = Math.max(0, roundWeightKg(totalVarietyKg - usedByOtherRows));

    // FIFO-ordered active pools for this variety right now
    const varietyPools = Array.from(lotPools.values())
      .filter((p) => p.lot.varietyId === row.varietyId && p.remKg > 0.0005)
      .sort(
        (a, b) => a.lot.date.localeCompare(b.lot.date) || a.lot.id.localeCompare(b.lot.id)
      );

    // Determine availableSelectedKgOnLine BEFORE deducting this row
    const availSnap = perRowAvailability[idx];
    let availableSelectedKgOnLine = availableCropKgOnLine;
    if (row.selectionMode === 'LOT' && row.selectedLotId) {
      const remForLot = availSnap.lotRemainingMapForLine[row.selectedLotId] ?? 0;
      availableSelectedKgOnLine = Math.min(availableCropKgOnLine, remForLot);
    } else if (row.selectionMode === 'PRICE_GROUP' && row.selectedBuyRate !== undefined) {
      const targetRate = Math.round(row.selectedBuyRate * 100) / 100;
      const matchedGroup = availSnap.priceGroupsForLine.find(
        (g) => Math.round(g.ratePerKg * 100) / 100 === targetRate
      );
      availableSelectedKgOnLine = Math.min(
        availableCropKgOnLine,
        matchedGroup ? matchedGroup.totalWeightKg : 0
      );
    }

    const allocations: ResolvedLotAllocation[] = [];
    let remainingToAllocate = wt;
    let usedSpillover = false;

    if (wt > 0) {
      if (varietyPools.length > 0) {
        // 1. Allocate from primary selection first
        if (row.selectionMode === 'LOT' && row.selectedLotId) {
          const targetPool = lotPools.get(row.selectedLotId);
          if (targetPool && targetPool.lot.varietyId === row.varietyId) {
            remainingToAllocate = consumeFromPool(targetPool, remainingToAllocate, allocations);
          }
        } else if (row.selectionMode === 'PRICE_GROUP' && row.selectedBuyRate !== undefined) {
          const targetRate = Math.round(row.selectedBuyRate * 100) / 100;
          for (const pool of varietyPools) {
            if (remainingToAllocate <= 0.0005) break;
            if (Math.round(pool.lot.ratePerKg * 100) / 100 === targetRate) {
              remainingToAllocate = consumeFromPool(pool, remainingToAllocate, allocations);
            }
          }
        }

        // 2. FIFO across remaining lots of this crop (or spillover if weight > selected group/lot)
        if (remainingToAllocate > 0.0005) {
          if (row.selectionMode !== 'ALL_FIFO' && allocations.length > 0) {
            usedSpillover = true;
          }
          for (const pool of varietyPools) {
            if (remainingToAllocate <= 0.0005) break;
            const before = remainingToAllocate;
            remainingToAllocate = consumeFromPool(pool, remainingToAllocate, allocations);
            if (
              before > remainingToAllocate &&
              row.selectionMode === 'LOT' &&
              pool.lot.id !== row.selectedLotId
            ) {
              usedSpillover = true;
            }
            if (
              before > remainingToAllocate &&
              row.selectionMode === 'PRICE_GROUP' &&
              row.selectedBuyRate !== undefined &&
              Math.round(pool.lot.ratePerKg * 100) / 100 !==
                Math.round(row.selectedBuyRate * 100) / 100
            ) {
              usedSpillover = true;
            }
          }
        }
      } else {
        // Fallback if no StockLots exist
        const fbRem = fallbackPool.get(row.varietyId) || 0;
        const takeFb = Math.min(fbRem, remainingToAllocate);
        fallbackPool.set(row.varietyId, roundWeightKg(fbRem - takeFb));
        remainingToAllocate = roundWeightKg(remainingToAllocate - takeFb);
      }
    }

    const isOverAllocated = wt > 0 && remainingToAllocate > 0.005;
    const isMissingRate = wt > 0 && sellRate <= 0;

    let buyRatePerKg = availSnap.fifoAvgBuyRateForLine;
    let lineCost = 0;
    let bagsCount = 0;

    if (wt > 0 && allocations.length > 0) {
      const allocatedWt = allocations.reduce((s, a) => s + a.weightKg, 0);
      const rawAllocatedCost = allocations.reduce(
        (s, a) => s + a.weightKg * a.buyRatePerKg,
        0
      );
      const weightedRate = allocatedWt > 0 ? rawAllocatedCost / allocatedWt : buyRatePerKg;
      buyRatePerKg = Math.round(weightedRate * 100) / 100;
      // Include any overflow weight at weighted/avg rate for display consistency
      lineCost = roundMoney(rawAllocatedCost + remainingToAllocate * buyRatePerKg);
      bagsCount = allocations.reduce((s, a) => s + a.bagsCount, 0);
    } else {
      if (row.selectionMode === 'LOT' && row.selectedLotId) {
        buyRatePerKg = lotPools.get(row.selectedLotId)?.lot.ratePerKg ?? buyRatePerKg;
      } else if (row.selectionMode === 'PRICE_GROUP' && row.selectedBuyRate !== undefined) {
        buyRatePerKg = row.selectedBuyRate;
      }
      lineCost = roundMoney(wt * buyRatePerKg);
    }

    const lineTotal = roundMoney(wt * sellRate);
    const lineProfit = roundMoney(lineTotal - lineCost);

    resolvedByIndex[idx] = {
      rowId: row.rowId,
      varietyId: row.varietyId,
      selectionMode: row.selectionMode,
      weightKg: wt,
      sellRatePerKg: sellRate,
      buyRatePerKg,
      bagsCount,
      lineTotal,
      lineCost,
      lineProfit,
      availableCropKgOnLine,
      availableSelectedKgOnLine,
      lotRemainingMapForLine: availSnap.lotRemainingMapForLine,
      priceGroupsForLine: availSnap.priceGroupsForLine,
      fifoAvgBuyRateForLine: availSnap.fifoAvgBuyRateForLine,
      usedMultiBatchSpillover: usedSpillover,
      isOverAllocated,
      isMissingRate,
      lotAllocations: allocations,
    };
  }

  const hasOverflow = resolvedByIndex.some((l) => l.isOverAllocated);
  const hasMissingRate = resolvedByIndex.some((l) => l.isMissingRate);
  const totalWeightKg = roundWeightKg(
    resolvedByIndex.reduce((acc, l) => acc + l.weightKg, 0)
  );
  const totalBagsCount = resolvedByIndex.reduce(
    (acc, l) => acc + (l.weightKg > 0 ? l.bagsCount : 0),
    0
  );
  const totalAmount = roundMoney(resolvedByIndex.reduce((acc, l) => acc + l.lineTotal, 0));
  const totalCost = roundMoney(resolvedByIndex.reduce((acc, l) => acc + l.lineCost, 0));
  const totalProfit = roundMoney(totalAmount - totalCost);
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
    actualCashReceived = Math.min(totalAmount, roundMoney(cleanCash));
    creditAmount = Math.max(0, roundMoney(totalAmount - actualCashReceived));
  }

  return {
    lines: resolvedByIndex,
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
 * Groups resolved multi-item Sell cart lines by (varietyId, sellRatePerKg) into addBuyerSale payload items,
 * merging multi-lot FIFO lotAllocations cleanly.
 */
export function groupResolvedSellLinesForSaleSubmission(
  lines: ResolvedSellCartLine[]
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

    for (const alloc of line.lotAllocations) {
      if (alloc.weightKg <= 0) continue;
      entry.hasLots = true;
      const existingLot = entry.lotMap.get(alloc.lotId);
      if (existingLot) {
        existingLot.weightKg = roundWeightKg(existingLot.weightKg + alloc.weightKg);
        existingLot.bagsCount += alloc.bagsCount || 0;
      } else {
        entry.lotMap.set(alloc.lotId, {
          lotId: alloc.lotId,
          weightKg: alloc.weightKg,
          bagsCount: alloc.bagsCount || 0,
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
