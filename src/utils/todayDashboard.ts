import {
  BuyerSale,
  CashTransaction,
  ChiliVariety,
  FarmerPurchase,
  ManualMarketRateEntry,
  ShrinkageLog,
  StockLot,
} from '../types';
import { normalizePriceItemIdentity } from './priceHistory';
import { classifyStockItemKind } from './stockDisplay';
import { getLocalDateString } from './tradingMath';

export interface BuyingRateCatalogItem {
  itemKey: string;
  itemName: string;
  varietyId?: string;
  isChilli: boolean;
  inStockKg: number;
  savedRatePerKg?: number;
  lastKnownBuyRatePerKg?: number;
  savedSellRatePerKg?: number;
  lastKnownSellRatePerKg?: number;
}

export interface DayBoughtLine {
  id: string;
  invoiceNo: string;
  itemName: string;
  partyName: string;
  weightKg: number;
  ratePerKg: number;
  total: number;
}

export interface DaySoldLine {
  id: string;
  invoiceNo: string;
  itemName: string;
  partyName: string;
  weightKg: number;
  ratePerKg: number;
  total: number;
  profit: number;
}

export interface DayCropMetric {
  itemKey: string;
  itemName: string;
  weightKg: number;
  amount: number;
  profit?: number;
}

export interface DayExpenseLine {
  id: string;
  label: string;
  category: string;
  amount: number;
  isNonCash: boolean;
  lostKg?: number;
}

export interface DayActivitySummary {
  date: string;
  boughtKg: number;
  boughtTotal: number;
  boughtCount: number;
  soldKg: number;
  soldRevenue: number;
  soldCount: number;
  cashExpensesTotal: number;
  expensesTotal: number;
  cashExpensesCount: number;
  shrinkageCount: number;
  expensesCount: number;
  spoilageLosses: number;
  grossProfit: number;
  netProfit: number;
  boughtLines: DayBoughtLine[];
  soldLines: DaySoldLine[];
  boughtByCrop: DayCropMetric[];
  soldByCrop: DayCropMetric[];
  expenseLines: DayExpenseLine[];
}

function roundTwo(val: number): number {
  return Math.round(val * 100) / 100;
}

function roundWeight(val: number): number {
  return Math.round(val * 1000) / 1000;
}

/**
 * Shifts a YYYY-MM-DD calendar date by deltaDays without local timezone drift.
 */
export function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const match = (dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return getLocalDateString();
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function findMatchedManualRate(
  dateStr: string,
  target: { itemKey?: string; varietyId?: string; itemName?: string },
  manualMarketRates: ManualMarketRateEntry[] = []
): ManualMarketRateEntry | undefined {
  if (!dateStr || !Array.isArray(manualMarketRates) || manualMarketRates.length === 0) {
    return undefined;
  }

  const targetKey = target.itemKey
    ? target.itemKey
    : normalizePriceItemIdentity(target.varietyId, target.itemName).itemKey;

  let matched: ManualMarketRateEntry | undefined;
  for (const entry of manualMarketRates) {
    if (!entry || entry.date !== dateStr) continue;
    const entryKey = entry.itemKey
      ? entry.itemKey
      : normalizePriceItemIdentity(entry.varietyId, entry.itemName).itemKey;
    if (entryKey !== targetKey) continue;
    if (!matched || (entry.updatedAt || '') >= (matched.updatedAt || '')) {
      matched = entry;
    }
  }
  return matched;
}

/**
 * Looks up the saved daily buying rate (Rs./kg) for a given calendar date and item.
 */
export function getSavedBuyingRateForItem(
  dateStr: string,
  target: { itemKey?: string; varietyId?: string; itemName?: string },
  manualMarketRates: ManualMarketRateEntry[] = []
): number | undefined {
  const matched = findMatchedManualRate(dateStr, target, manualMarketRates);
  if (matched && typeof matched.buyRatePerKg === 'number' && matched.buyRatePerKg > 0) {
    return roundTwo(matched.buyRatePerKg);
  }
  return undefined;
}

/**
 * Looks up the saved daily default selling rate (Rs./kg) for a given calendar date and item.
 */
export function getSavedSellingRateForItem(
  dateStr: string,
  target: { itemKey?: string; varietyId?: string; itemName?: string },
  manualMarketRates: ManualMarketRateEntry[] = []
): number | undefined {
  const matched = findMatchedManualRate(dateStr, target, manualMarketRates);
  if (matched && typeof matched.sellRatePerKg === 'number' && matched.sellRatePerKg > 0) {
    return roundTwo(matched.sellRatePerKg);
  }
  return undefined;
}

/**
 * Resolves the pre-filled Default Selling Rate (Rs./kg) for Sell Stock modals:
 * 1) Today's saved `sellRatePerKg` from Today's Rates
 * 2) Latest saved `sellRatePerKg` vs latest historical sale rate by date (preferring manual rate on ties)
 * 3) Variety benchmark rate if > 0
 */
export function getDefaultSellingRateForItem(
  dateStr: string,
  target: { itemKey?: string; varietyId?: string; itemName?: string },
  manualMarketRates: ManualMarketRateEntry[] = [],
  buyerSales: Pick<BuyerSale, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'items' | 'isOpeningBaseline'>[] = [],
  fallbackBenchmarkRate: number = 0
): number | '' {
  const todaySaved = getSavedSellingRateForItem(dateStr, target, manualMarketRates);
  if (todaySaved && todaySaved > 0) {
    return todaySaved;
  }

  const targetKey = target.itemKey
    ? target.itemKey
    : normalizePriceItemIdentity(target.varietyId, target.itemName).itemKey;

  let latestManual: { date: string; updatedAt: string; rate: number } | undefined;
  for (const m of manualMarketRates || []) {
    if (!m?.date || !(typeof m.sellRatePerKg === 'number' && m.sellRatePerKg > 0)) continue;
    const entryKey = m.itemKey || normalizePriceItemIdentity(m.varietyId, m.itemName).itemKey;
    if (entryKey !== targetKey) continue;
    if (
      !latestManual ||
      m.date > latestManual.date ||
      (m.date === latestManual.date && (m.updatedAt || '') >= latestManual.updatedAt)
    ) {
      latestManual = {
        date: m.date,
        updatedAt: m.updatedAt || '',
        rate: roundTwo(m.sellRatePerKg),
      };
    }
  }

  let latestSale: { date: string; rate: number } | undefined;
  for (const sale of buyerSales || []) {
    if (sale?.isOpeningBaseline) continue;
    const saleDate = sale?.date || '';
    if (Array.isArray(sale.items) && sale.items.length > 0) {
      for (const line of sale.items) {
        if (!(Number(line.ratePerKg) > 0)) continue;
        const { itemKey } = normalizePriceItemIdentity(line.varietyId, line.varietyName);
        if (itemKey !== targetKey) continue;
        if (!latestSale || saleDate > latestSale.date) {
          latestSale = { date: saleDate, rate: roundTwo(Number(line.ratePerKg)) };
        }
      }
    } else if (Number(sale.ratePerKg) > 0) {
      const { itemKey } = normalizePriceItemIdentity(sale.varietyId, sale.varietyName);
      if (itemKey === targetKey && (!latestSale || saleDate > latestSale.date)) {
        latestSale = { date: saleDate, rate: roundTwo(Number(sale.ratePerKg)) };
      }
    }
  }

  if (latestManual && latestSale) {
    return latestManual.date >= latestSale.date ? latestManual.rate : latestSale.rate;
  }
  if (latestManual) return latestManual.rate;
  if (latestSale) return latestSale.rate;

  return fallbackBenchmarkRate > 0 ? roundTwo(fallbackBenchmarkRate) : '';
}

/**
 * Builds the compact list of items for the Today's Rates card:
 * Wanni, MICH, active produce items (in stock or bought on dateStr or rated on dateStr),
 * plus any explicitly pinned extra item keys.
 */
export function collectBuyingRateCatalogItems(
  dateStr: string,
  varieties: (Pick<ChiliVariety, 'id' | 'name' | 'netKgInStock'> & {
    benchmarkMarketRate?: number;
  })[],
  stockLots: Pick<StockLot, 'varietyId' | 'varietyName' | 'remainingWeightKg'>[],
  farmerPurchases: Pick<FarmerPurchase, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'isOpeningBaseline'>[],
  manualMarketRates: ManualMarketRateEntry[] = [],
  extraProduceNames: string[] = [],
  buyerSales: Pick<BuyerSale, 'date' | 'varietyId' | 'varietyName' | 'ratePerKg' | 'items' | 'isOpeningBaseline'>[] = []
): BuyingRateCatalogItem[] {
  const itemMap = new Map<string, BuyingRateCatalogItem>();

  const ensureEntry = (
    itemKey: string,
    itemName: string,
    varietyId: string | undefined,
    isChilli: boolean
  ): BuyingRateCatalogItem => {
    const existing = itemMap.get(itemKey);
    if (existing) {
      if (!existing.varietyId && varietyId) existing.varietyId = varietyId;
      return existing;
    }
    const created: BuyingRateCatalogItem = {
      itemKey,
      itemName,
      varietyId,
      isChilli,
      inStockKg: 0,
    };
    itemMap.set(itemKey, created);
    return created;
  };

  // Always include Wanni and MICH first
  ensureEntry('WANNI', 'Wanni', 'var-wanni', true);
  ensureEntry('MICH', 'MICH', 'var-mich', true);

  // Track active stock kg & benchmark rates per item
  const stockByKey = new Map<string, number>();
  const benchmarkByKey = new Map<string, number>();
  for (const lot of stockLots || []) {
    const rem = Number(lot?.remainingWeightKg) || 0;
    if (rem <= 0) continue;
    const { itemKey } = normalizePriceItemIdentity(lot.varietyId, lot.varietyName);
    stockByKey.set(itemKey, roundWeight((stockByKey.get(itemKey) || 0) + rem));
  }

  for (const v of varieties || []) {
    const kind = classifyStockItemKind(v?.id, v?.name);
    const { itemKey, displayName } = normalizePriceItemIdentity(v?.id, v?.name);
    if (Number(v?.benchmarkMarketRate) > 0) {
      benchmarkByKey.set(itemKey, roundTwo(Number(v.benchmarkMarketRate)));
    }
    const netKg = Number(v?.netKgInStock) || 0;
    const lotKg = stockByKey.get(itemKey) || 0;
    const activeKg = Math.max(netKg, lotKg);
    if (kind !== 'OTHER' || activeKg > 0) {
      const entry = ensureEntry(itemKey, displayName, v?.id, kind !== 'OTHER');
      entry.inStockKg = activeKg;
    }
  }

  // Active lots that might belong to produce without a variety record
  for (const lot of stockLots || []) {
    const rem = Number(lot?.remainingWeightKg) || 0;
    if (rem <= 0) continue;
    const kind = classifyStockItemKind(lot.varietyId, lot.varietyName);
    const { itemKey, displayName } = normalizePriceItemIdentity(lot.varietyId, lot.varietyName);
    const entry = ensureEntry(itemKey, displayName, lot.varietyId, kind !== 'OTHER');
    entry.inStockKg = Math.max(entry.inStockKg, stockByKey.get(itemKey) || 0);
  }

  // Items bought on dateStr
  for (const p of farmerPurchases || []) {
    if (!p || p.isOpeningBaseline || p.date !== dateStr) continue;
    const kind = classifyStockItemKind(p.varietyId, p.varietyName);
    const { itemKey, displayName } = normalizePriceItemIdentity(p.varietyId, p.varietyName);
    ensureEntry(itemKey, displayName, p.varietyId, kind !== 'OTHER');
  }

  // Items with either a buying or selling rate saved on dateStr
  for (const m of manualMarketRates || []) {
    if (m?.date !== dateStr) continue;
    const hasBuy = typeof m.buyRatePerKg === 'number' && m.buyRatePerKg > 0;
    const hasSell = typeof m.sellRatePerKg === 'number' && m.sellRatePerKg > 0;
    if (!hasBuy && !hasSell) continue;
    const { itemKey, displayName } = m.itemKey
      ? { itemKey: m.itemKey, displayName: m.itemName || m.itemKey.replace(/^OTHER:/, '') }
      : normalizePriceItemIdentity(m.varietyId, m.itemName);
    const isChilli = itemKey === 'WANNI' || itemKey === 'MICH';
    ensureEntry(itemKey, displayName, m.varietyId, isChilli);
  }

  // Extra produce rows added interactively by user on the card
  for (const name of extraProduceNames) {
    const trimmed = (name || '').trim();
    if (!trimmed) continue;
    const kind = classifyStockItemKind(undefined, trimmed);
    const { itemKey, displayName } = normalizePriceItemIdentity(undefined, trimmed);
    ensureEntry(itemKey, displayName, undefined, kind !== 'OTHER');
  }

  // Latest historical buy rate hints
  const latestBuyMap = new Map<string, { date: string; rate: number }>();
  for (const p of farmerPurchases || []) {
    if (!p || p.isOpeningBaseline || !p.date || !(Number(p.ratePerKg) > 0)) continue;
    const { itemKey } = normalizePriceItemIdentity(p.varietyId, p.varietyName);
    const prev = latestBuyMap.get(itemKey);
    if (!prev || p.date >= prev.date) {
      latestBuyMap.set(itemKey, { date: p.date, rate: roundTwo(Number(p.ratePerKg)) });
    }
  }
  for (const m of manualMarketRates || []) {
    if (!m?.date || !(typeof m.buyRatePerKg === 'number' && m.buyRatePerKg > 0)) continue;
    const itemKey = m.itemKey || normalizePriceItemIdentity(m.varietyId, m.itemName).itemKey;
    const prev = latestBuyMap.get(itemKey);
    if (!prev || m.date >= prev.date) {
      latestBuyMap.set(itemKey, { date: m.date, rate: roundTwo(m.buyRatePerKg) });
    }
  }

  for (const entry of itemMap.values()) {
    entry.savedRatePerKg = getSavedBuyingRateForItem(
      dateStr,
      { itemKey: entry.itemKey, varietyId: entry.varietyId, itemName: entry.itemName },
      manualMarketRates
    );
    entry.lastKnownBuyRatePerKg = latestBuyMap.get(entry.itemKey)?.rate;

    entry.savedSellRatePerKg = getSavedSellingRateForItem(
      dateStr,
      { itemKey: entry.itemKey, varietyId: entry.varietyId, itemName: entry.itemName },
      manualMarketRates
    );
    const defaultSellHint = getDefaultSellingRateForItem(
      dateStr,
      { itemKey: entry.itemKey, varietyId: entry.varietyId, itemName: entry.itemName },
      manualMarketRates,
      buyerSales,
      benchmarkByKey.get(entry.itemKey) || 0
    );
    entry.lastKnownSellRatePerKg = typeof defaultSellHint === 'number' ? defaultSellHint : undefined;
  }

  const wanni = itemMap.get('WANNI');
  const mich = itemMap.get('MICH');
  const others = Array.from(itemMap.values())
    .filter((i) => i.itemKey !== 'WANNI' && i.itemKey !== 'MICH')
    .sort((a, b) => a.itemName.localeCompare(b.itemName));

  return [
    ...(wanni ? [wanni] : []),
    ...(mich ? [mich] : []),
    ...others,
  ];
}

function sortCropMetrics(metrics: DayCropMetric[]): DayCropMetric[] {
  return [...metrics].sort((a, b) => {
    const rank = (key: string) => (key === 'WANNI' ? 0 : key === 'MICH' ? 1 : 2);
    const rA = rank(a.itemKey);
    const rB = rank(b.itemKey);
    if (rA !== rB) return rA - rB;
    return a.itemName.localeCompare(b.itemName);
  });
}

function formatShrinkageReasonLabel(reason: ShrinkageLog['reason']): string {
  switch (reason) {
    case 'DRYING_MOISTURE_LOSS':
      return 'Moisture Loss';
    case 'SPOILAGE_LOSS':
      return 'Spoilage Loss';
    case 'HANDLING_DAMAGE':
      return 'Handling Damage';
    case 'STORAGE_INSPECTION':
      return 'Storage Shrinkage';
    default:
      return 'Stock Shrinkage';
  }
}

/**
 * Computes exact day summary metrics (bought, sold, expenses including moisture/shrinkage loss, profit)
 * plus crop-by-crop bought/sold summaries and expense lines for a given calendar date (YYYY-MM-DD).
 * Guarantees moisture loss / shrinkage is included in Expenses and deducted ONLY ONCE from Net Profit.
 */
export function computeDayActivitySummary(
  dateStr: string,
  farmerPurchases: FarmerPurchase[],
  buyerSales: BuyerSale[],
  cashTransactions: CashTransaction[],
  shrinkageLogs: ShrinkageLog[] = []
): DayActivitySummary {
  const dayPurchases = (farmerPurchases || []).filter(
    (p) => p?.date === dateStr && !p.isOpeningBaseline
  );
  const daySales = (buyerSales || []).filter(
    (s) => s?.date === dateStr && !s.isOpeningBaseline
  );
  const dayExpenses = (cashTransactions || []).filter(
    (t) => t?.date === dateStr && t.type === 'OPERATING_EXPENSE'
  );
  const daySpoilage = (shrinkageLogs || []).filter((l) => l?.date === dateStr);

  const boughtCropMap = new Map<string, DayCropMetric>();
  const boughtLines: DayBoughtLine[] = dayPurchases.map((p) => {
    const weightKg = roundWeight(Number(p.netWeightKg) || 0);
    const ratePerKg = roundTwo(Number(p.ratePerKg) || 0);
    const total =
      Number.isFinite(Number(p.totalGrossAmount)) && Number(p.totalGrossAmount) >= 0
        ? Math.round(Number(p.totalGrossAmount))
        : Math.round(weightKg * ratePerKg);
    const { itemKey, displayName } = normalizePriceItemIdentity(p.varietyId, p.varietyName);

    const existingCrop = boughtCropMap.get(itemKey);
    if (existingCrop) {
      existingCrop.weightKg = roundWeight(existingCrop.weightKg + weightKg);
      existingCrop.amount = Math.round(existingCrop.amount + total);
    } else {
      boughtCropMap.set(itemKey, {
        itemKey,
        itemName: displayName,
        weightKg,
        amount: total,
      });
    }

    return {
      id: p.id,
      invoiceNo: p.invoiceNo,
      itemName: displayName,
      partyName: p.farmerName || 'Market Supplier',
      weightKg,
      ratePerKg,
      total,
    };
  });

  const soldCropMap = new Map<string, DayCropMetric>();
  const registerSoldCrop = (
    varietyId: string | undefined,
    varietyName: string | undefined,
    weightKg: number,
    amount: number,
    profit: number
  ) => {
    const { itemKey, displayName } = normalizePriceItemIdentity(varietyId, varietyName);
    const existing = soldCropMap.get(itemKey);
    if (existing) {
      existing.weightKg = roundWeight(existing.weightKg + weightKg);
      existing.amount = Math.round(existing.amount + amount);
      existing.profit = Math.round((existing.profit || 0) + profit);
    } else {
      soldCropMap.set(itemKey, {
        itemKey,
        itemName: displayName,
        weightKg,
        amount,
        profit,
      });
    }
    return displayName;
  };

  const soldLines: DaySoldLine[] = [];
  for (const s of daySales) {
    if (Array.isArray(s.items) && s.items.length > 0) {
      s.items.forEach((item, idx) => {
        const weightKg = roundWeight(Number(item.netWeightKg) || 0);
        const ratePerKg = roundTwo(Number(item.ratePerKg) || 0);
        const total =
          Number.isFinite(Number(item.lineTotal))
            ? Math.round(Number(item.lineTotal))
            : Math.round(weightKg * ratePerKg);
        const profit = Number.isFinite(Number(item.lineGrossProfit))
          ? Math.round(Number(item.lineGrossProfit))
          : 0;
        const displayName = registerSoldCrop(
          item.varietyId,
          item.varietyName,
          weightKg,
          total,
          profit
        );
        soldLines.push({
          id: `${s.id}-line-${idx}`,
          invoiceNo: s.invoiceNo,
          itemName: displayName,
          partyName: s.buyerName || 'Walk-in Cash',
          weightKg,
          ratePerKg,
          total,
          profit,
        });
      });
    } else {
      const weightKg = roundWeight(Number(s.netWeightKg) || 0);
      const ratePerKg = roundTwo(Number(s.ratePerKg) || 0);
      const total = Math.round(Number(s.totalAmount) || 0);
      const profit = Math.round(Number(s.grossProfit) || 0);
      const displayName = registerSoldCrop(
        s.varietyId,
        s.varietyName,
        weightKg,
        total,
        profit
      );
      soldLines.push({
        id: s.id,
        invoiceNo: s.invoiceNo,
        itemName: displayName,
        partyName: s.buyerName || 'Walk-in Cash',
        weightKg,
        ratePerKg,
        total,
        profit,
      });
    }
  }

  const boughtKg = roundWeight(boughtLines.reduce((acc, l) => acc + l.weightKg, 0));
  const boughtTotal = boughtLines.reduce((acc, l) => acc + l.total, 0);
  const soldKg = roundWeight(daySales.reduce((acc, s) => acc + (Number(s.netWeightKg) || 0), 0));
  const soldRevenue = Math.round(
    daySales.reduce((acc, s) => acc + (Number(s.totalAmount) || 0), 0)
  );
  const grossProfit = Math.round(
    daySales.reduce((acc, s) => acc + (Number(s.grossProfit) || 0), 0)
  );
  const cashExpensesTotal = Math.round(
    dayExpenses.reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
  );
  const spoilageLosses = Math.round(
    daySpoilage.reduce((acc, l) => acc + (Number(l.estimatedCostLoss) || 0), 0)
  );
  const expensesTotal = cashExpensesTotal + spoilageLosses;
  // Deduct moisture/shrinkage losses ONCE alongside cash expenses
  const netProfit = grossProfit - cashExpensesTotal - spoilageLosses;

  const expenseLines: DayExpenseLine[] = [
    ...dayExpenses.map((t) => ({
      id: t.id,
      label: t.description?.trim() || t.category || 'Expense',
      category: t.category || 'Operating Expense',
      amount: Math.round(Number(t.amount) || 0),
      isNonCash: false,
    })),
    ...daySpoilage.map((l) => {
      const { displayName } = normalizePriceItemIdentity(l.varietyId, l.varietyName);
      const reasonLabel = formatShrinkageReasonLabel(l.reason);
      return {
        id: l.id,
        label: `${reasonLabel} · ${displayName}`,
        category: 'Non-cash Stock Loss',
        amount: Math.round(Number(l.estimatedCostLoss) || 0),
        isNonCash: true,
        lostKg: roundWeight(Number(l.lostKg) || 0),
      };
    }),
  ];

  return {
    date: dateStr,
    boughtKg,
    boughtTotal,
    boughtCount: dayPurchases.length,
    soldKg,
    soldRevenue,
    soldCount: daySales.length,
    cashExpensesTotal,
    expensesTotal,
    cashExpensesCount: dayExpenses.length,
    shrinkageCount: daySpoilage.length,
    expensesCount: dayExpenses.length + daySpoilage.length,
    spoilageLosses,
    grossProfit,
    netProfit,
    boughtLines,
    soldLines,
    boughtByCrop: sortCropMetrics(Array.from(boughtCropMap.values())),
    soldByCrop: sortCropMetrics(Array.from(soldCropMap.values())),
    expenseLines,
  };
}
