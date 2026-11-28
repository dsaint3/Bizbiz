import {
  BuyerSale,
  ChiliVariety,
  FarmerPurchase,
  ManualMarketRateEntry,
} from '../types';
import { classifyStockItemKind } from './stockDisplay';

export interface DailySideRateStats {
  min: number;
  max: number;
  weightedAvg: number;
  totalKg: number;
  count: number;
  source: 'TRANSACTIONS' | 'MANUAL';
}

export interface DailyPriceHistoryPoint {
  date: string;
  itemKey: string;
  itemName: string;
  buy?: DailySideRateStats;
  sell?: DailySideRateStats;
  spreadWeightedAvg: number | null;
  manualNote?: string;
}

export interface PriceHistoryItemOption {
  itemKey: string;
  itemName: string;
  varietyId?: string;
}

export interface LatestItemPriceHint {
  itemKey: string;
  itemName: string;
  lastBuyRate?: number;
  lastBuyDate?: string;
  lastSellRate?: number;
  lastSellDate?: string;
}

function roundRate(val: number): number {
  return Math.round(val * 100) / 100;
}

function formatRupeePerKg(val: number): string {
  const rounded = roundRate(val);
  const formatted = Number.isInteger(rounded)
    ? rounded.toLocaleString('en-LK')
    : rounded.toLocaleString('en-LK', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `Rs. ${formatted}/kg`;
}

export function normalizePriceItemIdentity(
  varietyId?: string,
  itemName?: string
): { itemKey: string; displayName: string } {
  const kind = classifyStockItemKind(varietyId, itemName);
  if (kind === 'WANNI') {
    return { itemKey: 'WANNI', displayName: 'Wanni' };
  }
  if (kind === 'MICH') {
    return { itemKey: 'MICH', displayName: 'MICH' };
  }

  const trimmed = (itemName || '').trim();
  const fallbackFromId =
    typeof varietyId === 'string' && varietyId.trim()
      ? varietyId.replace(/^var-/i, '').replace(/[-_]+/g, ' ').trim()
      : '';
  const displayName = trimmed || fallbackFromId || 'Other Item';
  return {
    itemKey: `OTHER:${displayName.toLowerCase()}`,
    displayName,
  };
}

export function collectPriceHistoryItems(
  varieties: Pick<ChiliVariety, 'id' | 'name'>[],
  farmerPurchases: Pick<FarmerPurchase, 'varietyId' | 'varietyName'>[],
  buyerSales: Pick<BuyerSale, 'varietyId' | 'varietyName' | 'items'>[],
  manualMarketRates: Pick<ManualMarketRateEntry, 'itemKey' | 'varietyId' | 'itemName'>[] = []
): PriceHistoryItemOption[] {
  const map = new Map<string, PriceHistoryItemOption>();

  const register = (varietyId?: string, rawName?: string) => {
    const trimmed = (rawName || '').trim();
    if (!trimmed && !varietyId) return;
    const { itemKey, displayName } = normalizePriceItemIdentity(varietyId, trimmed);
    if (!map.has(itemKey)) {
      map.set(itemKey, {
        itemKey,
        itemName: displayName,
        varietyId:
          varietyId ||
          (itemKey === 'WANNI' ? 'var-wanni' : itemKey === 'MICH' ? 'var-mich' : undefined),
      });
    } else if (!map.get(itemKey)?.varietyId && varietyId) {
      map.get(itemKey)!.varietyId = varietyId;
    }
  };

  // Ensure Wanni and MICH appear cleanly first
  register('var-wanni', 'Wanni');
  register('var-mich', 'MICH');

  for (const v of varieties) register(v?.id, v?.name);
  for (const p of farmerPurchases) register(p?.varietyId, p?.varietyName);
  for (const s of buyerSales) {
    if (Array.isArray(s?.items) && s.items.length > 0) {
      for (const line of s.items) {
        register(line?.varietyId, line?.varietyName);
      }
    } else {
      register(s?.varietyId, s?.varietyName);
    }
  }
  for (const m of manualMarketRates) register(m?.varietyId, m?.itemName);

  const wanni = map.get('WANNI');
  const mich = map.get('MICH');
  const others = Array.from(map.values())
    .filter((item) => item.itemKey !== 'WANNI' && item.itemKey !== 'MICH')
    .sort((a, b) => a.itemName.localeCompare(b.itemName));

  return [
    ...(wanni ? [wanni] : []),
    ...(mich ? [mich] : []),
    ...others,
  ];
}

interface SideAccumulator {
  min: number;
  max: number;
  weightedNumerator: number;
  weightSum: number;
  actualKgSum: number;
  count: number;
}

function addSideObservation(acc: SideAccumulator | undefined, rate: number, weightKg: number): SideAccumulator {
  const effectiveWeight = weightKg > 0 ? weightKg : 1;
  if (!acc) {
    return {
      min: rate,
      max: rate,
      weightedNumerator: rate * effectiveWeight,
      weightSum: effectiveWeight,
      actualKgSum: Math.max(0, weightKg),
      count: 1,
    };
  }
  return {
    min: Math.min(acc.min, rate),
    max: Math.max(acc.max, rate),
    weightedNumerator: acc.weightedNumerator + rate * effectiveWeight,
    weightSum: acc.weightSum + effectiveWeight,
    actualKgSum: acc.actualKgSum + Math.max(0, weightKg),
    count: acc.count + 1,
  };
}

function finalizeSideStats(acc: SideAccumulator): DailySideRateStats {
  return {
    min: roundRate(acc.min),
    max: roundRate(acc.max),
    weightedAvg: roundRate(acc.weightSum > 0 ? acc.weightedNumerator / acc.weightSum : acc.min),
    totalKg: Math.round(acc.actualKgSum * 1000) / 1000,
    count: acc.count,
    source: 'TRANSACTIONS',
  };
}

export function buildDailyPriceHistoryForItem(
  target: { itemKey?: string; varietyId?: string; itemName?: string },
  farmerPurchases: Pick<FarmerPurchase, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'netWeightKg'>[],
  buyerSales: Pick<BuyerSale, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'netWeightKg' | 'items'>[],
  manualMarketRates: ManualMarketRateEntry[] = []
): DailyPriceHistoryPoint[] {
  const resolved = target.itemKey
    ? {
        itemKey: target.itemKey,
        displayName:
          target.itemName?.trim() ||
          (target.itemKey === 'WANNI'
            ? 'Wanni'
            : target.itemKey === 'MICH'
            ? 'MICH'
            : target.itemKey.replace(/^OTHER:/, '')),
      }
    : normalizePriceItemIdentity(target.varietyId, target.itemName);

  const buyByDate = new Map<string, SideAccumulator>();
  const sellByDate = new Map<string, SideAccumulator>();
  const manualByDate = new Map<string, ManualMarketRateEntry>();
  const allDates = new Set<string>();

  for (const p of farmerPurchases) {
    if (!p?.date || !(Number(p.ratePerKg) > 0)) continue;
    const identity = normalizePriceItemIdentity(p.varietyId, p.varietyName);
    if (identity.itemKey !== resolved.itemKey) continue;
    allDates.add(p.date);
    buyByDate.set(
      p.date,
      addSideObservation(buyByDate.get(p.date), Number(p.ratePerKg), Number(p.netWeightKg) || 0)
    );
  }

  for (const s of buyerSales) {
    if (!s?.date) continue;
    if (Array.isArray(s.items) && s.items.length > 0) {
      for (const line of s.items) {
        if (!(Number(line?.ratePerKg) > 0)) continue;
        const identity = normalizePriceItemIdentity(line.varietyId, line.varietyName);
        if (identity.itemKey !== resolved.itemKey) continue;
        allDates.add(s.date);
        sellByDate.set(
          s.date,
          addSideObservation(
            sellByDate.get(s.date),
            Number(line.ratePerKg),
            Number(line.netWeightKg) || 0
          )
        );
      }
    } else if (Number(s.ratePerKg) > 0) {
      const identity = normalizePriceItemIdentity(s.varietyId, s.varietyName);
      if (identity.itemKey !== resolved.itemKey) continue;
      allDates.add(s.date);
      sellByDate.set(
        s.date,
        addSideObservation(sellByDate.get(s.date), Number(s.ratePerKg), Number(s.netWeightKg) || 0)
      );
    }
  }

  for (const m of manualMarketRates) {
    if (!m?.date) continue;
    const identity = m.itemKey
      ? { itemKey: m.itemKey, displayName: m.itemName }
      : normalizePriceItemIdentity(m.varietyId, m.itemName);
    if (identity.itemKey !== resolved.itemKey) continue;
    const hasBuy = typeof m.buyRatePerKg === 'number' && m.buyRatePerKg > 0;
    const hasSell = typeof m.sellRatePerKg === 'number' && m.sellRatePerKg > 0;
    if (!hasBuy && !hasSell) continue;
    allDates.add(m.date);
    const existing = manualByDate.get(m.date);
    if (!existing || (m.updatedAt || '') >= (existing.updatedAt || '')) {
      manualByDate.set(m.date, m);
    }
  }

  const sortedDates = Array.from(allDates).sort((a, b) => a.localeCompare(b));
  return sortedDates.map((date) => {
    const buyAcc = buyByDate.get(date);
    const sellAcc = sellByDate.get(date);
    const manual = manualByDate.get(date);

    const buy: DailySideRateStats | undefined = buyAcc
      ? finalizeSideStats(buyAcc)
      : manual && typeof manual.buyRatePerKg === 'number' && manual.buyRatePerKg > 0
      ? {
          min: roundRate(manual.buyRatePerKg),
          max: roundRate(manual.buyRatePerKg),
          weightedAvg: roundRate(manual.buyRatePerKg),
          totalKg: 0,
          count: 1,
          source: 'MANUAL',
        }
      : undefined;

    const sell: DailySideRateStats | undefined = sellAcc
      ? finalizeSideStats(sellAcc)
      : manual && typeof manual.sellRatePerKg === 'number' && manual.sellRatePerKg > 0
      ? {
          min: roundRate(manual.sellRatePerKg),
          max: roundRate(manual.sellRatePerKg),
          weightedAvg: roundRate(manual.sellRatePerKg),
          totalKg: 0,
          count: 1,
          source: 'MANUAL',
        }
      : undefined;

    const spreadWeightedAvg =
      buy && sell ? roundRate(sell.weightedAvg - buy.weightedAvg) : null;

    return {
      date,
      itemKey: resolved.itemKey,
      itemName: resolved.displayName,
      buy,
      sell,
      spreadWeightedAvg,
      manualNote: manual?.notes,
    };
  });
}

export function getLatestItemPriceHint(
  target: { itemKey?: string; varietyId?: string; itemName?: string },
  farmerPurchases: Pick<FarmerPurchase, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'netWeightKg'>[],
  buyerSales: Pick<BuyerSale, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'netWeightKg' | 'items'>[],
  manualMarketRates: ManualMarketRateEntry[] = []
): LatestItemPriceHint | null {
  const trimmedName = (target.itemName || '').trim();
  if (!target.itemKey && !target.varietyId && !trimmedName) return null;

  const resolved = target.itemKey
    ? { itemKey: target.itemKey, displayName: trimmedName || target.itemKey }
    : normalizePriceItemIdentity(target.varietyId, trimmedName);

  const history = buildDailyPriceHistoryForItem(
    { itemKey: resolved.itemKey, itemName: resolved.displayName },
    farmerPurchases,
    buyerSales,
    manualMarketRates
  );

  let lastBuyRate: number | undefined;
  let lastBuyDate: string | undefined;
  let lastSellRate: number | undefined;
  let lastSellDate: string | undefined;

  for (let i = history.length - 1; i >= 0; i--) {
    const pt = history[i];
    if (lastBuyRate === undefined && pt.buy) {
      lastBuyRate = pt.buy.weightedAvg;
      lastBuyDate = pt.date;
    }
    if (lastSellRate === undefined && pt.sell) {
      lastSellRate = pt.sell.weightedAvg;
      lastSellDate = pt.date;
    }
    if (lastBuyRate !== undefined && lastSellRate !== undefined) break;
  }

  if (lastBuyRate === undefined && lastSellRate === undefined) {
    return null;
  }

  return {
    itemKey: resolved.itemKey,
    itemName: resolved.displayName,
    lastBuyRate,
    lastBuyDate,
    lastSellRate,
    lastSellDate,
  };
}

export function formatLastPriceHint(hint: LatestItemPriceHint | null): string | null {
  if (!hint) return null;
  const parts: string[] = [];
  if (typeof hint.lastBuyRate === 'number' && hint.lastBuyRate > 0) {
    parts.push(`Buy ${formatRupeePerKg(hint.lastBuyRate)}`);
  }
  if (typeof hint.lastSellRate === 'number' && hint.lastSellRate > 0) {
    parts.push(`Sell ${formatRupeePerKg(hint.lastSellRate)}`);
  }
  if (parts.length === 0) return null;
  return `Last: ${parts.join(' • ')}`;
}
