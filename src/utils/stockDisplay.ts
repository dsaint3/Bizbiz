import { BuyerSale, ChiliVariety, FarmerPurchase, ManualMarketRateEntry, StockLot } from '../types';
import { getLocalDateString } from './tradingMath';

export type StockAgeSeverity = 'neutral' | 'amber' | 'red';
export type StockItemKind = 'WANNI' | 'MICH' | 'OTHER';

export interface StockTileItem {
  key: string;
  varietyId: string;
  lotIds: string[];
  batchCount?: number;
  itemName: string;
  kind: StockItemKind;
  ratePerKg: number;
  remainingWeightKg: number;
  remainingBags: number;
  purchaseDate: string;
  ageDays: number;
  ageSeverity: StockAgeSeverity;
  isEmptyPlaceholder: boolean;
}

const ONE_DAY_MS = 86_400_000;

function parseUtcDayMs(dateStr: string | undefined): number | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

/**
 * Calculates calendar days elapsed since purchase date relative to referenceDateStr (defaults to today).
 * Missing or invalid dates safely return 0.
 */
export function calculateStockAgeDays(
  purchaseDateStr: string | undefined,
  referenceDateStr: string = getLocalDateString()
): number {
  const purchaseDay = parseUtcDayMs(purchaseDateStr);
  const refDay = parseUtcDayMs(referenceDateStr);
  if (purchaseDay === null || refDay === null) return 0;
  return Math.max(0, Math.floor((refDay - purchaseDay) / ONE_DAY_MS));
}

/**
 * Age severity thresholds:
 * - 0-4 days: neutral
 * - 5-9 days: amber
 * - 10+ days: red
 */
export function getStockAgeSeverity(ageDays: number): StockAgeSeverity {
  if (!Number.isFinite(ageDays) || ageDays < 5) return 'neutral';
  if (ageDays < 10) return 'amber';
  return 'red';
}

export function classifyStockItemKind(varietyId?: string, itemName?: string): StockItemKind {
  const idNorm = (varietyId || '').trim().toLowerCase();
  const nameNorm = (itemName || '').trim().toLowerCase();

  if (idNorm === 'var-wanni' || nameNorm === 'wanni' || /^wanni\b/.test(nameNorm)) {
    return 'WANNI';
  }
  if (idNorm === 'var-mich' || nameNorm === 'mich' || /^mich\b/.test(nameNorm)) {
    return 'MICH';
  }
  return 'OTHER';
}

function toFiniteNonNegative(val: unknown, fallback = 0): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

function resolveLotItemName(
  lot: Partial<StockLot> & Record<string, unknown>,
  varietyMap: Map<string, ChiliVariety>
): string {
  const matched = typeof lot.varietyId === 'string' ? varietyMap.get(lot.varietyId) : undefined;
  const rawName =
    (typeof lot.varietyName === 'string' && lot.varietyName.trim()) ||
    (typeof lot.itemName === 'string' && lot.itemName.trim()) ||
    (typeof lot.name === 'string' && lot.name.trim()) ||
    (matched?.name && matched.name.trim()) ||
    '';

  const kind = classifyStockItemKind(typeof lot.varietyId === 'string' ? lot.varietyId : '', rawName);
  if (kind === 'WANNI') return 'Wanni';
  if (kind === 'MICH') return 'MICH';
  if (rawName) return rawName;

  if (typeof lot.varietyId === 'string' && lot.varietyId.trim()) {
    return lot.varietyId.replace(/^var-/i, '').replace(/[-_]+/g, ' ').trim() || 'Unknown Item';
  }
  return 'Unknown Item';
}

/**
 * Builds clean top-row Chilli variant tiles (Wanni & MICH) and flat 2-column other item tiles.
 * Splits different purchase prices into separate tiles and protects legacy/partial entries.
 */
export function buildStockTileGroups(
  varieties: ChiliVariety[],
  stockLots: StockLot[],
  referenceDateStr: string = getLocalDateString()
): { chilliTiles: StockTileItem[]; otherTiles: StockTileItem[] } {
  const safeVarieties = Array.isArray(varieties) ? varieties : [];
  const safeLots = Array.isArray(stockLots) ? stockLots : [];
  const varietyMap = new Map<string, ChiliVariety>();
  for (const v of safeVarieties) {
    if (v && typeof v.id === 'string') {
      varietyMap.set(v.id, v);
    }
  }

  const batchMap = new Map<string, StockTileItem>();
  const varietyIdsWithActiveLots = new Set<string>();

  for (const rawLot of safeLots) {
    if (!rawLot || typeof rawLot !== 'object') continue;
    const lot = rawLot as StockLot & Record<string, unknown>;
    const remainingWeightKg = toFiniteNonNegative(
      lot.remainingWeightKg ??
        lot.remainingKg ??
        lot.netWeightKg ??
        lot.weightKg ??
        lot.initialWeightKg ??
        lot.originalKg,
      0
    );
    if (remainingWeightKg <= 0) continue;

    if (typeof lot.varietyId === 'string' && lot.varietyId) {
      varietyIdsWithActiveLots.add(lot.varietyId);
    }

    const itemName = resolveLotItemName(lot, varietyMap);
    const kind = classifyStockItemKind(lot.varietyId, itemName);
    const matchedVar = typeof lot.varietyId === 'string' ? varietyMap.get(lot.varietyId) : undefined;
    const ratePerKg =
      Math.round(
        toFiniteNonNegative(
          lot.ratePerKg ?? lot.purchaseRatePerKg ?? lot.pricePerKg ?? matchedVar?.avgCostPerKg,
          0
        ) * 100
      ) / 100;
    const remainingBags = Math.round(toFiniteNonNegative(lot.remainingBags ?? lot.initialBags, 0));
    const purchaseDate =
      typeof lot.date === 'string'
        ? lot.date.trim()
        : typeof lot.purchaseDate === 'string'
        ? lot.purchaseDate.trim()
        : '';
    const ageDays = calculateStockAgeDays(purchaseDate, referenceDateStr);
    const ageSeverity = getStockAgeSeverity(ageDays);

    const resolvedVarietyId =
      (typeof lot.varietyId === 'string' && lot.varietyId.trim()) ||
      (kind === 'WANNI'
        ? 'var-wanni'
        : kind === 'MICH'
        ? 'var-mich'
        : `var-${itemName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
    const lotId = typeof lot.id === 'string' ? lot.id : '';

    const groupKey = `${kind === 'OTHER' ? itemName.toLowerCase() : kind}|${ratePerKg}`;
    const existing = batchMap.get(groupKey);
    if (existing) {
      existing.remainingWeightKg =
        Math.round((existing.remainingWeightKg + remainingWeightKg) * 1000) / 1000;
      existing.remainingBags += remainingBags;
      existing.batchCount = (existing.batchCount || 1) + 1;
      if (lotId && !existing.lotIds.includes(lotId)) {
        existing.lotIds.push(lotId);
      }
      if (purchaseDate && (!existing.purchaseDate || purchaseDate < existing.purchaseDate)) {
        existing.purchaseDate = purchaseDate;
      }
      if (ageDays > existing.ageDays) {
        existing.ageDays = ageDays;
        existing.ageSeverity = getStockAgeSeverity(existing.ageDays);
      }
    } else {
      batchMap.set(groupKey, {
        key: groupKey,
        varietyId: resolvedVarietyId,
        lotIds: lotId ? [lotId] : [],
        batchCount: 1,
        itemName,
        kind,
        ratePerKg,
        remainingWeightKg: Math.round(remainingWeightKg * 1000) / 1000,
        remainingBags,
        purchaseDate,
        ageDays,
        ageSeverity,
        isEmptyPlaceholder: false,
      });
    }
  }

  // Fallback for legacy saved varieties that carry stock without matching StockLot entries
  for (const v of safeVarieties) {
    if (!v || typeof v !== 'object') continue;
    if (varietyIdsWithActiveLots.has(v.id)) continue;
    const netKg = toFiniteNonNegative(v.netKgInStock, 0);
    if (netKg <= 0) continue;

    const kind = classifyStockItemKind(v.id, v.name);
    const itemName = kind === 'WANNI' ? 'Wanni' : kind === 'MICH' ? 'MICH' : (v.name?.trim() || 'Unknown Item');
    const ratePerKg = Math.round(toFiniteNonNegative(v.avgCostPerKg, 0) * 100) / 100;
    const groupKey = `${kind === 'OTHER' ? itemName.toLowerCase() : kind}|${ratePerKg}|legacy`;
    if (!batchMap.has(groupKey)) {
      batchMap.set(groupKey, {
        key: groupKey,
        varietyId: v.id,
        lotIds: [],
        itemName,
        kind,
        ratePerKg,
        remainingWeightKg: Math.round(netKg * 1000) / 1000,
        remainingBags: Math.round(toFiniteNonNegative(v.bagsInStock, 0)),
        purchaseDate: '',
        ageDays: 0,
        ageSeverity: 'neutral',
        isEmptyPlaceholder: false,
      });
    }
  }

  const allTiles = Array.from(batchMap.values());
  const wanniTiles = allTiles
    .filter((t) => t.kind === 'WANNI')
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.ratePerKg - a.ratePerKg);
  const michTiles = allTiles
    .filter((t) => t.kind === 'MICH')
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.ratePerKg - a.ratePerKg);

  if (wanniTiles.length === 0) {
    wanniTiles.push({
      key: 'WANNI|empty',
      varietyId: 'var-wanni',
      lotIds: [],
      itemName: 'Wanni',
      kind: 'WANNI',
      ratePerKg: 0,
      remainingWeightKg: 0,
      remainingBags: 0,
      purchaseDate: '',
      ageDays: 0,
      ageSeverity: 'neutral',
      isEmptyPlaceholder: true,
    });
  }
  if (michTiles.length === 0) {
    michTiles.push({
      key: 'MICH|empty',
      varietyId: 'var-mich',
      lotIds: [],
      itemName: 'MICH',
      kind: 'MICH',
      ratePerKg: 0,
      remainingWeightKg: 0,
      remainingBags: 0,
      purchaseDate: '',
      ageDays: 0,
      ageSeverity: 'neutral',
      isEmptyPlaceholder: true,
    });
  }

  const otherTiles = allTiles
    .filter((t) => t.kind === 'OTHER')
    .sort(
      (a, b) =>
        a.itemName.localeCompare(b.itemName) ||
        b.purchaseDate.localeCompare(a.purchaseDate) ||
        b.ratePerKg - a.ratePerKg
    );

  return {
    chilliTiles: [...wanniTiles, ...michTiles],
    otherTiles,
  };
}

export interface CropStockCardGroup {
  cropKey: string;
  itemName: string;
  kind: StockItemKind;
  totalWeightKg: number;
  totalBags: number;
  totalValue: number;
  activeBatches: StockTileItem[];
}

/**
 * Groups stock batches into exactly ONE card per crop (Wanni, MICH, and each active produce item),
 * summing total remaining weight/bags/value while preserving every individual price batch inside `activeBatches`.
 */
export function buildCropStockCards(
  varieties: ChiliVariety[],
  stockLots: StockLot[],
  referenceDateStr: string = getLocalDateString()
): CropStockCardGroup[] {
  const { chilliTiles, otherTiles } = buildStockTileGroups(varieties, stockLots, referenceDateStr);
  const allTiles = [...chilliTiles, ...otherTiles];

  const groupsMap = new Map<string, CropStockCardGroup>();

  for (const tile of allTiles) {
    const cropKey =
      tile.kind === 'WANNI'
        ? 'WANNI'
        : tile.kind === 'MICH'
        ? 'MICH'
        : tile.itemName.trim().toLowerCase();

    let group = groupsMap.get(cropKey);
    if (!group) {
      group = {
        cropKey,
        itemName: tile.kind === 'WANNI' ? 'Wanni' : tile.kind === 'MICH' ? 'MICH' : tile.itemName,
        kind: tile.kind,
        totalWeightKg: 0,
        totalBags: 0,
        totalValue: 0,
        activeBatches: [],
      };
      groupsMap.set(cropKey, group);
    }

    if (!tile.isEmptyPlaceholder && tile.remainingWeightKg > 0) {
      group.activeBatches.push(tile);
      group.totalWeightKg =
        Math.round((group.totalWeightKg + tile.remainingWeightKg) * 1000) / 1000;
      group.totalBags += tile.remainingBags;
      group.totalValue += Math.round(tile.remainingWeightKg * tile.ratePerKg);
    }
  }

  const wanniGroup = groupsMap.get('WANNI');
  const michGroup = groupsMap.get('MICH');
  const otherGroups = Array.from(groupsMap.values())
    .filter((g) => g.kind === 'OTHER')
    .sort((a, b) => a.itemName.localeCompare(b.itemName));

  const ordered: CropStockCardGroup[] = [];
  if (wanniGroup) ordered.push(wanniGroup);
  if (michGroup) ordered.push(michGroup);
  ordered.push(...otherGroups);
  return ordered;
}

/**
 * Looks up the most recent selling rate (Rs./kg) used for a given variety/item across saved sales.
 * Falls back to the variety benchmark rate if provided and > 0.
 */
export function getLastSellingPriceForItem(
  buyerSales: Pick<BuyerSale, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'items'>[],
  varietyId: string,
  itemName: string,
  fallbackBenchmarkRate: number = 0
): number | '' {
  const targetKind = classifyStockItemKind(varietyId, itemName);
  const targetNameNorm = itemName.trim().toLowerCase();

  const matchesItem = (vId?: string, vName?: string): boolean => {
    const k = classifyStockItemKind(vId, vName);
    if (targetKind !== 'OTHER') {
      return k === targetKind;
    }
    if (varietyId && vId && varietyId === vId) return true;
    return (vName || '').trim().toLowerCase() === targetNameNorm;
  };

  for (const sale of buyerSales) {
    if (Array.isArray(sale.items) && sale.items.length > 0) {
      for (const line of sale.items) {
        if (matchesItem(line.varietyId, line.varietyName) && Number(line.ratePerKg) > 0) {
          return line.ratePerKg;
        }
      }
    }
    if (matchesItem(sale.varietyId, sale.varietyName) && Number(sale.ratePerKg) > 0) {
      return sale.ratePerKg;
    }
  }

  return fallbackBenchmarkRate > 0 ? fallbackBenchmarkRate : '';
}

/**
 * Collects unique, consistently cased previously bought non-Chilli item names across varieties,
 * stock lots, and farmer purchases so autocomplete avoids duplicate spellings like "mango" vs "Mango".
 */
export function collectKnownOtherItemNames(
  varieties: Pick<ChiliVariety, 'id' | 'name'>[],
  stockLots: Array<Pick<StockLot, 'varietyId' | 'varietyName'> & { itemName?: string }>,
  farmerPurchases: Pick<FarmerPurchase, 'varietyId' | 'varietyName'>[],
  manualMarketRates: Pick<ManualMarketRateEntry, 'varietyId' | 'itemName'>[] = []
): string[] {
  const canonicalMap = new Map<string, string>();

  const register = (vId?: string, rawName?: string) => {
    const trimmed = (rawName || '').trim();
    if (!trimmed) return;
    if (classifyStockItemKind(vId, trimmed) !== 'OTHER') return;
    const key = trimmed.toLowerCase();
    if (!canonicalMap.has(key)) {
      canonicalMap.set(key, trimmed);
    }
  };

  for (const v of varieties) register(v?.id, v?.name);
  for (const l of stockLots) register(l?.varietyId, l?.varietyName || l?.itemName);
  for (const p of farmerPurchases) register(p?.varietyId, p?.varietyName);
  for (const m of manualMarketRates) register(m?.varietyId, m?.itemName);

  return Array.from(canonicalMap.values()).sort((a, b) => a.localeCompare(b));
}
