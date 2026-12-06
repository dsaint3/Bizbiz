import React from 'react';
import { StockLot } from '../types';
import {
  formatCurrency,
  formatWeight,
  calculateMultiPriceLotSale,
  MultiPriceLotEntry,
} from '../utils/tradingMath';
import { roundMoney } from '../utils/treasuryMath';
import { Package, CheckCircle2, AlertCircle, RotateCcw, Plus, Trash2 } from 'lucide-react';

export interface LotPickRow {
  rowId: string;
  weightKg: number | '';
  bagsCount: number | '';
  sellRatePerKg: number | '';
}

interface StockLotSelectorProps {
  title: string;
  accentColor: 'emerald' | 'amber';
  lots: StockLot[];
  todayDate: string;
  picks: Record<string, LotPickRow[]>;
  onChangeLotRows: (lotId: string, rows: LotPickRow[]) => void;
  defaultSellRate: number | '';
  onChangeDefaultSellRate: (rate: number | '') => void;
  onApplyDefaultRateToAll: () => void;
  totalStockKg: number;
  totalStockBags: number;
  lastPriceHint?: string | null;
}

export const StockLotSelector: React.FC<StockLotSelectorProps> = ({
  title,
  accentColor,
  lots,
  todayDate,
  picks,
  onChangeLotRows,
  defaultSellRate,
  onChangeDefaultSellRate,
  onApplyDefaultRateToAll,
  totalStockKg,
  totalStockBags,
  lastPriceHint,
}) => {
  const activeLots = lots.filter((l) => l.remainingWeightKg > 0);
  const fallbackRate = typeof defaultSellRate === 'number' ? defaultSellRate : 0;

  const getRowsForLot = (lotId: string): LotPickRow[] => {
    const existing = picks[lotId];
    if (existing && existing.length > 0) return existing;
    return [
      {
        rowId: `${lotId}-0`,
        weightKg: '',
        bagsCount: '',
        sellRatePerKg: defaultSellRate,
      },
    ];
  };

  // Flatten all valid picked entries for live summary
  const allEntries: MultiPriceLotEntry[] = [];
  let hasOverAllocation = false;
  let hasMissingSellRate = false;

  for (const lot of activeLots) {
    const rows = getRowsForLot(lot.id);
    const lotTotalKg = rows.reduce(
      (acc, r) => acc + (typeof r.weightKg === 'number' ? r.weightKg : 0),
      0
    );
    if (lotTotalKg > lot.remainingWeightKg + 0.01) {
      hasOverAllocation = true;
    }

    for (const r of rows) {
      const wt = typeof r.weightKg === 'number' ? r.weightKg : 0;
      const bags = typeof r.bagsCount === 'number' ? r.bagsCount : 0;
      const sellRate =
        typeof r.sellRatePerKg === 'number'
          ? r.sellRatePerKg
          : r.sellRatePerKg === ''
          ? fallbackRate
          : 0;
      if (wt > 0) {
        if (sellRate <= 0) {
          hasMissingSellRate = true;
        } else {
          allEntries.push({
            lotId: lot.id,
            lotLabel: `${lot.invoiceNo} · ${lot.farmerName}`,
            purchaseRatePerKg: lot.ratePerKg,
            sellRatePerKg: sellRate,
            weightKg: wt,
            bagsCount: bags,
          });
        }
      }
    }
  }

  const summary = calculateMultiPriceLotSale(allEntries);

  const accentTitleClass = accentColor === 'emerald' ? 'text-emerald-400' : 'text-amber-400';
  const accentBadgeClass =
    accentColor === 'emerald'
      ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70'
      : 'bg-amber-950/70 text-amber-300 border-amber-700/70';

  const updateRow = (lotId: string, rowIndex: number, nextRow: LotPickRow) => {
    const currentRows = getRowsForLot(lotId);
    const updated = currentRows.map((r, idx) => (idx === rowIndex ? nextRow : r));
    onChangeLotRows(lotId, updated);
  };

  const addSplitRow = (lot: StockLot) => {
    const currentRows = getRowsForLot(lot.id);
    onChangeLotRows(lot.id, [
      ...currentRows,
      {
        rowId: `${lot.id}-${Date.now()}-${currentRows.length}`,
        weightKg: '',
        bagsCount: '',
        sellRatePerKg: defaultSellRate,
      },
    ]);
  };

  const removeSplitRow = (lotId: string, rowIndex: number) => {
    const currentRows = getRowsForLot(lotId);
    if (currentRows.length <= 1) {
      onChangeLotRows(lotId, [
        {
          rowId: `${lotId}-0`,
          weightKg: '',
          bagsCount: '',
          sellRatePerKg: defaultSellRate,
        },
      ]);
      return;
    }
    onChangeLotRows(
      lotId,
      currentRows.filter((_, idx) => idx !== rowIndex)
    );
  };

  return (
    <div className="bg-slate-800/40 p-3.5 sm:p-4 rounded-xl border border-slate-700/70 space-y-3">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <span className={`font-bold text-sm ${accentTitleClass}`}>{title}</span>
        <div className="text-xs text-slate-400 font-mono shrink-0 bg-slate-900/70 px-2.5 py-1 rounded-lg border border-slate-700/60">
          Stock: <strong className="text-white">{formatWeight(totalStockKg)}</strong>
          {totalStockBags > 0 ? ` (${totalStockBags} bags)` : ''}
        </div>
      </div>

      {/* Default Quick Selling Price Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-900/60 p-3 rounded-lg border border-slate-700/50">
        <div>
          <label className="block text-xs font-semibold text-slate-200 mb-1">
            Default Selling Rate (Rs. / kg)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              aria-label={`${title} default selling rate per kg`}
              value={defaultSellRate}
              onChange={(e) =>
                onChangeDefaultSellRate(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)
              }
              className="w-full px-3 py-1.5 bg-slate-800 border border-slate-600 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={onApplyDefaultRateToAll}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
            >
              Apply to All
            </button>
          </div>
          {lastPriceHint && (
            <p className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
              {lastPriceHint}
            </p>
          )}
        </div>
        <div className="flex flex-col justify-center text-xs">
          <span className="text-slate-400">Selected to Sell:</span>
          <div className="font-mono font-bold text-white text-sm mt-0.5">
            {formatWeight(summary.totalWeightKg)} · {summary.totalBags} bags
            {summary.totalWeightKg > 0 && (
              <span className="text-slate-400 font-normal text-xs ml-2">
                (Avg Buy: Rs. {summary.weightedCostPerKg}/kg · Avg Sell: Rs. {summary.weightedSellRatePerKg}/kg)
              </span>
            )}
          </div>
          {summary.lines.length > 1 && (
            <div className="text-[11px] text-emerald-400 font-mono mt-0.5">
              Selling at {summary.lines.length} different prices:{' '}
              {summary.lines.map((l) => `Rs. ${l.sellRatePerKg}/kg`).join(', ')}
            </div>
          )}
        </div>
      </div>

      {/* Available Purchase Stock Batches by Price */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
          <span className="flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-slate-400" />
            <span>Purchase Stock Batches — Pick Stock & Selling Price</span>
          </span>
          <span>
            {activeLots.length} active batch{activeLots.length === 1 ? '' : 'es'}
          </span>
        </div>

        {activeLots.length === 0 ? (
          <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800 text-xs text-slate-500 text-center">
            No remaining stock batches for this variety. Record a farmer purchase first.
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeLots.map((lot) => {
              const rows = getRowsForLot(lot.id);
              const lotPickedKg = Math.round(
                rows.reduce((acc, r) => acc + (typeof r.weightKg === 'number' ? r.weightKg : 0), 0) * 100
              ) / 100;
              const lotPickedBags = rows.reduce(
                (acc, r) => acc + (typeof r.bagsCount === 'number' ? r.bagsCount : 0),
                0
              );
              const isLotPicked = lotPickedKg > 0;
              const isLotOver = lotPickedKg > lot.remainingWeightKg + 0.01;
              const remainingUnpickedKg = Math.max(
                0,
                Math.round((lot.remainingWeightKg - lotPickedKg) * 100) / 100
              );
              const remainingUnpickedBags = Math.max(0, lot.remainingBags - lotPickedBags);
              const isToday = lot.date === todayDate;

              return (
                <div
                  key={lot.id}
                  data-testid={`stock-lot-${lot.id}`}
                  className={`rounded-lg border p-3 transition-colors space-y-2.5 ${
                    isLotOver
                      ? 'bg-rose-950/30 border-rose-500/80'
                      : isLotPicked
                      ? 'bg-slate-900/95 border-emerald-500/70 ring-1 ring-emerald-500/20'
                      : 'bg-slate-900/40 border-slate-700/60 hover:border-slate-600'
                  }`}
                >
                  {/* Batch Identity Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded border text-xs font-mono font-bold ${accentBadgeClass}`}
                      >
                        Bought @ Rs. {lot.ratePerKg}/kg
                      </span>
                      {isToday ? (
                        <span className="px-1.5 py-0.5 rounded bg-blue-950/70 border border-blue-800/70 text-[10px] font-semibold text-blue-300">
                          Today{lot.time ? ` · ${lot.time}` : ''}
                        </span>
                      ) : (
                        <span className="text-[11px] font-mono text-slate-400">{lot.date}</span>
                      )}
                      <span className="text-xs text-slate-200 font-medium truncate">
                        {lot.farmerName}{' '}
                        <span className="text-slate-500 font-mono text-[11px]">({lot.invoiceNo})</span>
                      </span>
                    </div>

                    <div className="text-[11px] font-mono text-slate-400 shrink-0">
                      Available:{' '}
                      <strong className="text-slate-200">{formatWeight(lot.remainingWeightKg)}</strong>
                      {lot.remainingBags > 0 ? ` (${lot.remainingBags} sacks)` : ''}
                    </div>
                  </div>

                  {/* Per-Row Quantity + Individual Selling Price Inputs */}
                  <div className="space-y-2">
                    {rows.map((row, rowIdx) => {
                      const wt = typeof row.weightKg === 'number' ? row.weightKg : 0;
                      const effectiveSellRate =
                        typeof row.sellRatePerKg === 'number'
                          ? row.sellRatePerKg
                          : row.sellRatePerKg === ''
                          ? fallbackRate
                          : 0;
                      const perKgMargin = effectiveSellRate - lot.ratePerKg;
                      const rowProfit = roundMoney(wt * perKgMargin);
                      const rowRevenue = roundMoney(wt * effectiveSellRate);
                      const isRowPicked = wt > 0;
                      const showMissingRate = isRowPicked && effectiveSellRate <= 0;

                      return (
                        <div
                          key={row.rowId}
                          className={`rounded-md ${
                            rows.length > 1 ? 'bg-slate-950/50 p-2 border border-slate-800/80' : ''
                          } space-y-1.5`}
                        >
                          <div className="grid grid-cols-12 gap-2 items-end">
                            {/* Sell Kg */}
                            <div className="col-span-4 sm:col-span-3">
                              <label className="block text-[10px] text-slate-400 mb-0.5">
                                {rows.length > 1 ? `Tier ${rowIdx + 1} Kg` : 'Sell Kg'}
                              </label>
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                max={lot.remainingWeightKg}
                                step="any"
                                placeholder="0"
                                aria-label={`Sell kg from ${lot.varietyName} batch ${lot.invoiceNo} bought at Rs ${lot.ratePerKg} per kg${rows.length > 1 ? ` price tier ${rowIdx + 1}` : ''}`}
                                value={row.weightKg}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (raw === '') {
                                    updateRow(lot.id, rowIdx, {
                                      ...row,
                                      weightKg: '',
                                      bagsCount: '',
                                    });
                                    return;
                                  }
                                  const nextKg = Math.max(0, parseFloat(raw) || 0);
                                  let nextBags: number | '' = '';
                                  if (lot.remainingBags > 0 && nextKg > 0) {
                                    const avgKgPerBag = lot.remainingWeightKg / lot.remainingBags;
                                    const estBags = Math.max(1, Math.round(nextKg / avgKgPerBag));
                                    nextBags = Math.min(lot.remainingBags, estBags);
                                  }
                                  updateRow(lot.id, rowIdx, {
                                    ...row,
                                    weightKg: nextKg,
                                    bagsCount: nextBags,
                                    sellRatePerKg:
                                      row.sellRatePerKg === '' ? defaultSellRate : row.sellRatePerKg,
                                  });
                                }}
                                className={`w-full px-2.5 py-1.5 bg-slate-800 border rounded text-xs text-white font-mono focus:outline-none ${
                                  isLotOver
                                    ? 'border-rose-500 focus:border-rose-400'
                                    : 'border-slate-700 focus:border-emerald-500'
                                }`}
                              />
                            </div>

                            {/* Sacks (Optional) */}
                            <div className="col-span-3 sm:col-span-2">
                              <label className="block text-[10px] text-slate-400 mb-0.5">Sacks (Opt.)</label>
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                placeholder="Opt."
                                aria-label={`Sell sacks from ${lot.varietyName} batch ${lot.invoiceNo}${rows.length > 1 ? ` price tier ${rowIdx + 1}` : ''}`}
                                value={row.bagsCount}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (raw === '') {
                                    updateRow(lot.id, rowIdx, { ...row, bagsCount: '' });
                                    return;
                                  }
                                  const nextBags = Math.max(0, parseInt(raw, 10) || 0);
                                  const avgKgPerBag =
                                    lot.remainingBags > 0
                                      ? lot.remainingWeightKg / lot.remainingBags
                                      : 40;
                                  const nextKg =
                                    row.weightKg === '' || row.weightKg === 0
                                      ? Math.min(
                                          remainingUnpickedKg > 0
                                            ? remainingUnpickedKg
                                            : lot.remainingWeightKg,
                                          Math.round(nextBags * avgKgPerBag)
                                        )
                                      : row.weightKg;
                                  updateRow(lot.id, rowIdx, {
                                    ...row,
                                    bagsCount: nextBags,
                                    weightKg: nextKg,
                                    sellRatePerKg:
                                      row.sellRatePerKg === '' ? defaultSellRate : row.sellRatePerKg,
                                  });
                                }}
                                className="w-full px-2 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                              />
                            </div>

                            {/* Individual Selling Price (Rs./kg) */}
                            <div className="col-span-5 sm:col-span-4">
                              <label className="block text-[10px] text-emerald-300 font-semibold mb-0.5">
                                Sell Price (Rs./kg)
                              </label>
                              <div className="relative">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 pointer-events-none">
                                  Rs.
                                </span>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step="any"
                                  min="0"
                                  placeholder={fallbackRate > 0 ? String(fallbackRate) : '0'}
                                  aria-label={`Sell price per kg for ${lot.varietyName} batch ${lot.invoiceNo} bought at Rs ${lot.ratePerKg} per kg${rows.length > 1 ? ` price tier ${rowIdx + 1}` : ''}`}
                                  value={row.sellRatePerKg}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    updateRow(lot.id, rowIdx, {
                                      ...row,
                                      sellRatePerKg: raw === '' ? '' : parseFloat(raw) || 0,
                                    });
                                  }}
                                  className={`w-full pl-7 pr-2 py-1.5 bg-slate-800 border rounded text-xs text-white font-mono focus:outline-none ${
                                    showMissingRate
                                      ? 'border-amber-500 focus:border-amber-400'
                                      : 'border-emerald-700/70 focus:border-emerald-400'
                                  }`}
                                />
                              </div>
                            </div>

                            {/* Row Actions */}
                            <div className="col-span-12 sm:col-span-3 flex items-center justify-end gap-1.5">
                              {!isRowPicked && remainingUnpickedKg > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateRow(lot.id, rowIdx, {
                                      ...row,
                                      weightKg: remainingUnpickedKg,
                                      bagsCount: remainingUnpickedBags,
                                      sellRatePerKg:
                                        row.sellRatePerKg === ''
                                          ? defaultSellRate
                                          : row.sellRatePerKg,
                                    })
                                  }
                                  aria-label={`Use remaining ${remainingUnpickedKg} kg from ${lot.invoiceNo}`}
                                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded border border-slate-700 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  {rows.length > 1 ? 'Use Rest' : 'Use All'}
                                </button>
                              )}

                              {isRowPicked && rowIdx === 0 && rows.length === 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeSplitRow(lot.id, 0)}
                                  title="Clear batch"
                                  aria-label={`Clear ${lot.invoiceNo}`}
                                  className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 text-[11px] font-semibold cursor-pointer flex items-center gap-1"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Clear</span>
                                </button>
                              )}

                              {rows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeSplitRow(lot.id, rowIdx)}
                                  title="Remove price tier"
                                  aria-label={`Remove price tier ${rowIdx + 1} for ${lot.invoiceNo}`}
                                  className="p-1.5 bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 rounded border border-slate-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Row Live Profit Formula */}
                          {showMissingRate && (
                            <div className="text-[11px] text-amber-400 flex items-center gap-1">
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span>Enter a selling price (Rs./kg) for this batch.</span>
                            </div>
                          )}

                          {!isLotOver && isRowPicked && effectiveSellRate > 0 && (
                            <div className="pt-1.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                              <span className="text-slate-400">
                                Sale: <strong className="text-slate-200">{formatCurrency(rowRevenue)}</strong> ·{' '}
                                (Sell Rs. {effectiveSellRate} − Buy Rs. {lot.ratePerKg}) × {wt} kg
                              </span>
                              <span
                                className={`font-bold flex items-center gap-1 ${
                                  rowProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>
                                  {perKgMargin >= 0 ? '+' : ''}Rs. {perKgMargin}/kg →{' '}
                                  {rowProfit >= 0 ? '+' : ''}
                                  {formatCurrency(rowProfit)}
                                </span>
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Over-allocation error OR Split-Price button */}
                  {isLotOver ? (
                    <div className="flex items-center gap-1.5 text-[11px] text-rose-400 pt-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Total selected ({formatWeight(lotPickedKg)}) exceeds available{' '}
                        {formatWeight(lot.remainingWeightKg)} in this batch.
                      </span>
                    </div>
                  ) : (
                    isLotPicked &&
                    remainingUnpickedKg > 0 && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => addSplitRow(lot)}
                          aria-label={`Split remaining ${remainingUnpickedKg} kg from ${lot.invoiceNo} at another selling price`}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            Split remaining {formatWeight(remainingUnpickedKg)} at another selling price
                          </span>
                        </button>
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Variety Subtotal & Exact Profit Summary */}
      {summary.totalWeightKg > 0 && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs pt-2.5 border-t border-slate-700/60 ${
            hasOverAllocation || hasMissingSellRate ? 'text-rose-400' : 'text-slate-300'
          }`}
        >
          <div>
            <span>Variety Subtotal: </span>
            <strong className="text-white font-mono">{formatCurrency(summary.totalRevenue)}</strong>
            <span className="text-slate-400 font-mono ml-2">
              (Exact Cost: {formatCurrency(summary.totalCost)})
            </span>
          </div>
          <div className="font-mono font-bold text-right">
            <span className={summary.grossProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              Exact Profit: {summary.grossProfit >= 0 ? '+' : ''}
              {formatCurrency(summary.grossProfit)} ({summary.avgProfitPerKg >= 0 ? '+' : ''}Rs.{' '}
              {summary.avgProfitPerKg}/kg)
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
