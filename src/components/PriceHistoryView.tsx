import React, { useMemo, useState, useEffect } from 'react';
import { useChili } from '../context/ChiliContext';
import {
  buildDailyPriceHistoryForItem,
  collectPriceHistoryItems,
  DailyPriceHistoryPoint,
  normalizePriceItemIdentity,
} from '../utils/priceHistory';
import { formatWeight } from '../utils/tradingMath';
import {
  Plus,
  TrendingUp,
  X,
  AlertCircle,
  Calendar,
} from 'lucide-react';

function formatRateNum(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return rounded.toLocaleString('en-LK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatSpreadLabel(spread: number | null): string {
  if (spread === null) return '—';
  const absFormatted = formatRateNum(Math.abs(spread));
  if (spread > 0) return `+Rs. ${absFormatted}/kg`;
  if (spread < 0) return `-Rs. ${absFormatted}/kg`;
  return 'Rs. 0/kg';
}

export const PriceHistoryView: React.FC = () => {
  const {
    varieties,
    farmerPurchases,
    buyerSales,
    manualMarketRates,
    todayDate,
    saveManualMarketRate,
  } = useChili();

  const itemOptions = useMemo(
    () =>
      collectPriceHistoryItems(
        varieties,
        farmerPurchases,
        buyerSales,
        manualMarketRates
      ),
    [varieties, farmerPurchases, buyerSales, manualMarketRates]
  );

  const [selectedItemKey, setSelectedItemKey] = useState<string>(
    () => itemOptions[0]?.itemKey || 'WANNI'
  );
  const [activePoint, setActivePoint] = useState<DailyPriceHistoryPoint | null>(null);

  // Modal state for "+ Log Market Rate"
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [modalDate, setModalDate] = useState<string>(todayDate);
  const [modalItemKey, setModalItemKey] = useState<string>(selectedItemKey);
  const [modalCustomItemName, setModalCustomItemName] = useState<string>('');
  const [modalBuyRate, setModalBuyRate] = useState<string>('');
  const [modalSellRate, setModalSellRate] = useState<string>('');
  const [modalNotes, setModalNotes] = useState<string>('');
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (
      itemOptions.length > 0 &&
      !itemOptions.some((item) => item.itemKey === selectedItemKey)
    ) {
      setSelectedItemKey(itemOptions[0].itemKey);
    }
  }, [itemOptions, selectedItemKey]);

  const activeItem = useMemo(
    () =>
      itemOptions.find((item) => item.itemKey === selectedItemKey) ||
      itemOptions[0] || {
        itemKey: 'WANNI',
        itemName: 'Wanni',
        varietyId: 'var-wanni',
      },
    [itemOptions, selectedItemKey]
  );

  const history = useMemo(
    () =>
      buildDailyPriceHistoryForItem(
        activeItem,
        farmerPurchases,
        buyerSales,
        manualMarketRates
      ),
    [activeItem, farmerPurchases, buyerSales, manualMarketRates]
  );

  // Default inspected point to the latest point whenever item/history updates
  useEffect(() => {
    if (history.length === 0) {
      setActivePoint(null);
      return;
    }
    setActivePoint((prev) => {
      if (prev && prev.itemKey === activeItem.itemKey) {
        const refreshed = history.find((p) => p.date === prev.date);
        if (refreshed) return refreshed;
      }
      return history[history.length - 1];
    });
  }, [history, activeItem.itemKey]);

  const latestBuyPoint = useMemo(() => {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].buy) return history[i];
    }
    return null;
  }, [history]);

  const latestSellPoint = useMemo(() => {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].sell) return history[i];
    }
    return null;
  }, [history]);

  const latestPairedPoint = useMemo(() => {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].spreadWeightedAvg !== null) return history[i];
    }
    return null;
  }, [history]);

  const reverseChronological = useMemo(() => [...history].reverse(), [history]);

  // SVG chart dimensions & scale
  const chartWidth = 720;
  const chartHeight = 240;
  const paddingLeft = 58;
  const paddingRight = 24;
  const paddingTop = 22;
  const paddingBottom = 38;
  const innerWidth = chartWidth - paddingLeft - paddingRight;
  const innerHeight = chartHeight - paddingTop - paddingBottom;

  const { minY, maxY, yTicks } = useMemo(() => {
    const vals: number[] = [];
    for (const pt of history) {
      if (pt.buy) vals.push(pt.buy.weightedAvg);
      if (pt.sell) vals.push(pt.sell.weightedAvg);
    }
    if (vals.length === 0) {
      return { minY: 0, maxY: 1000, yTicks: [0, 250, 500, 750, 1000] };
    }
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const span = Math.max(40, rawMax - rawMin);
    const paddedMin = Math.max(0, Math.floor((rawMin - span * 0.2) / 10) * 10);
    const paddedMax = Math.ceil((rawMax + span * 0.2) / 10) * 10;
    const safeMax = paddedMax <= paddedMin ? paddedMin + 100 : paddedMax;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) =>
      Math.round(paddedMin + (safeMax - paddedMin) * r)
    );
    return { minY: paddedMin, maxY: safeMax, yTicks: ticks };
  }, [history]);

  const getX = (index: number, count: number): number => {
    if (count <= 1) return paddingLeft + innerWidth / 2;
    const step = innerWidth / (count - 1);
    return paddingLeft + index * step;
  };

  const getY = (rate: number): number => {
    const ratio = (rate - minY) / Math.max(1, maxY - minY);
    return paddingTop + innerHeight * (1 - ratio);
  };

  const buyPolylinePoints = useMemo(
    () =>
      history
        .map((pt, idx) =>
          pt.buy ? `${getX(idx, history.length)},${getY(pt.buy.weightedAvg)}` : null
        )
        .filter((v): v is string => v !== null)
        .join(' '),
    [history, minY, maxY] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const sellPolylinePoints = useMemo(
    () =>
      history
        .map((pt, idx) =>
          pt.sell ? `${getX(idx, history.length)},${getY(pt.sell.weightedAvg)}` : null
        )
        .filter((v): v is string => v !== null)
        .join(' '),
    [history, minY, maxY] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const prefillModalForDateAndItem = (dateStr: string, itemKeyStr: string) => {
    const existingManual = manualMarketRates.find(
      (m) => m.date === dateStr && m.itemKey === itemKeyStr
    );
    setModalBuyRate(
      existingManual?.buyRatePerKg ? String(existingManual.buyRatePerKg) : ''
    );
    setModalSellRate(
      existingManual?.sellRatePerKg ? String(existingManual.sellRatePerKg) : ''
    );
    setModalNotes(existingManual?.notes || '');
  };

  const openLogMarketRateModal = () => {
    setModalDate(todayDate);
    setModalItemKey(activeItem.itemKey);
    setModalCustomItemName('');
    setModalError(null);
    prefillModalForDateAndItem(todayDate, activeItem.itemKey);
    setIsLogModalOpen(true);
  };

  const handleSaveMarketRate = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!modalDate) {
      setModalError('Please choose a date.');
      return;
    }

    let targetName = '';
    let targetVarietyId: string | undefined;

    if (modalItemKey === '__NEW__') {
      const trimmed = modalCustomItemName.trim();
      if (!trimmed) {
        setModalError('Please enter the item name (e.g. Beans, Mango, Lime).');
        return;
      }
      const normalized = normalizePriceItemIdentity(undefined, trimmed);
      targetName = normalized.displayName;
      targetVarietyId =
        normalized.itemKey === 'WANNI'
          ? 'var-wanni'
          : normalized.itemKey === 'MICH'
          ? 'var-mich'
          : undefined;
    } else {
      const found = itemOptions.find((o) => o.itemKey === modalItemKey);
      if (!found) {
        setModalError('Please select a valid item.');
        return;
      }
      targetName = found.itemName;
      targetVarietyId = found.varietyId;
    }

    const parsedBuy = modalBuyRate.trim() !== '' ? parseFloat(modalBuyRate) : undefined;
    const parsedSell = modalSellRate.trim() !== '' ? parseFloat(modalSellRate) : undefined;

    if (
      (parsedBuy === undefined || !Number.isFinite(parsedBuy) || parsedBuy <= 0) &&
      (parsedSell === undefined || !Number.isFinite(parsedSell) || parsedSell <= 0)
    ) {
      setModalError('Enter a valid Buy Rate and/or Sell Rate (Rs./kg).');
      return;
    }

    const res = saveManualMarketRate({
      date: modalDate,
      varietyId: targetVarietyId,
      itemName: targetName,
      buyRatePerKg:
        parsedBuy !== undefined && Number.isFinite(parsedBuy) && parsedBuy > 0
          ? parsedBuy
          : undefined,
      sellRatePerKg:
        parsedSell !== undefined && Number.isFinite(parsedSell) && parsedSell > 0
          ? parsedSell
          : undefined,
      notes: modalNotes.trim() || undefined,
    });

    if (!res.success) {
      setModalError(res.message);
      return;
    }

    if (res.entry) {
      setSelectedItemKey(res.entry.itemKey);
    }
    setIsLogModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Header Row with "+ Log Market Rate" CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-400" />
            <span>Daily Price History</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Automatically tracked daily Buy and Sell rates per kg across every item, plus optional market quotes.
          </p>
        </div>

        <button
          type="button"
          data-testid="open-log-market-rate"
          onClick={openLogMarketRateModal}
          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Log Market Rate</span>
        </button>
      </div>

      {/* Item Selector Pills */}
      <div
        role="tablist"
        aria-label="Select item for daily price history"
        className="flex flex-wrap gap-2"
      >
        {itemOptions.map((item) => {
          const isSelected = item.itemKey === activeItem.itemKey;
          return (
            <button
              key={item.itemKey}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`price-item-pill-${item.itemKey}`}
              onClick={() => setSelectedItemKey(item.itemKey)}
              className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-emerald-500/15 border-emerald-500/80 text-emerald-300 shadow-sm'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              {item.itemName}
            </button>
          );
        })}
      </div>

      {/* Latest Snapshot KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] text-slate-400 block">Latest Buy Rate</span>
          <div className="text-lg font-bold font-mono text-amber-400 mt-0.5 tabular-nums">
            {latestBuyPoint?.buy
              ? `Rs. ${formatRateNum(latestBuyPoint.buy.weightedAvg)}/kg`
              : '—'}
          </div>
          <span className="text-[11px] text-slate-500 font-mono block mt-0.5">
            {latestBuyPoint ? latestBuyPoint.date : 'No buy data'}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] text-slate-400 block">Latest Sell Rate</span>
          <div className="text-lg font-bold font-mono text-emerald-400 mt-0.5 tabular-nums">
            {latestSellPoint?.sell
              ? `Rs. ${formatRateNum(latestSellPoint.sell.weightedAvg)}/kg`
              : '—'}
          </div>
          <span className="text-[11px] text-slate-500 font-mono block mt-0.5">
            {latestSellPoint ? latestSellPoint.date : 'No sell data'}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] text-slate-400 block">Latest Spread / Margin</span>
          <div
            className={`text-lg font-bold font-mono mt-0.5 tabular-nums ${
              latestPairedPoint?.spreadWeightedAvg === null ||
              latestPairedPoint?.spreadWeightedAvg === undefined
                ? 'text-slate-400'
                : latestPairedPoint.spreadWeightedAvg >= 0
                ? 'text-emerald-300'
                : 'text-rose-400'
            }`}
          >
            {latestPairedPoint
              ? formatSpreadLabel(latestPairedPoint.spreadWeightedAvg)
              : '—'}
          </div>
          <span className="text-[11px] text-slate-500 font-mono block mt-0.5">
            {latestPairedPoint ? latestPairedPoint.date : 'Needs buy & sell'}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] text-slate-400 block">Days Tracked</span>
          <div className="text-lg font-bold font-mono text-white mt-0.5 tabular-nums">
            {history.length}
          </div>
          <span className="text-[11px] text-slate-500 block mt-0.5 truncate">
            {activeItem.itemName}
          </span>
        </div>
      </div>

      {/* Dual-Line Trend Chart */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-white">
              {activeItem.itemName} — Daily Buy vs. Sell Rate (Rs./kg)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Weighted daily averages from purchases and sales; tap any point for min–max range and spread.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs shrink-0">
            <span className="flex items-center gap-1.5 text-amber-400 font-medium">
              <span className="w-3 h-0.5 bg-amber-400 inline-block"></span>
              <span>Buy Rate</span>
            </span>
            <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
              <span className="w-3 h-0.5 bg-emerald-400 inline-block"></span>
              <span>Sell Rate</span>
            </span>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="py-10 px-4 text-center bg-slate-950/60 border border-slate-800 rounded-xl space-y-2.5">
            <Calendar className="w-7 h-7 text-slate-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-200">
              No price history recorded for {activeItem.itemName} yet
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Buy or sell {activeItem.itemName} to track rates automatically, or click &ldquo;+ Log Market Rate&rdquo; to save today&apos;s market quote.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="w-full overflow-x-auto">
              <div className="min-w-[540px]">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  className="w-full h-auto select-none"
                  aria-label={`${activeItem.itemName} daily buy vs sell rate chart`}
                >
                  {/* Horizontal Grid Lines */}
                  {yTicks.map((tickVal, idx) => {
                    const y = getY(tickVal);
                    return (
                      <g key={`${tickVal}-${idx}`}>
                        <line
                          x1={paddingLeft}
                          y1={y}
                          x2={chartWidth - paddingRight}
                          y2={y}
                          stroke="#334155"
                          strokeDasharray="3 3"
                          strokeOpacity={0.55}
                        />
                        <text
                          x={paddingLeft - 8}
                          y={y + 4}
                          fill="#64748b"
                          fontSize="10"
                          textAnchor="end"
                          fontFamily="monospace"
                        >
                          {tickVal}
                        </text>
                      </g>
                    );
                  })}

                  {/* Buy Rate Polyline */}
                  {buyPolylinePoints.includes(' ') && (
                    <polyline
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={buyPolylinePoints}
                    />
                  )}

                  {/* Sell Rate Polyline */}
                  {sellPolylinePoints.includes(' ') && (
                    <polyline
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={sellPolylinePoints}
                    />
                  )}

                  {/* Date Columns & Data Points */}
                  {history.map((pt, idx) => {
                    const x = getX(idx, history.length);
                    const isSelected = activePoint?.date === pt.date;
                    const showLabel =
                      history.length <= 10 ||
                      idx === 0 ||
                      idx === history.length - 1 ||
                      idx % Math.ceil(history.length / 8) === 0;

                    return (
                      <g
                        key={pt.date}
                        className="cursor-pointer"
                        onMouseEnter={() => setActivePoint(pt)}
                        onClick={() => setActivePoint(pt)}
                      >
                        {/* Vertical Hover Hit Target */}
                        <rect
                          x={x - 16}
                          y={paddingTop}
                          width={32}
                          height={innerHeight}
                          fill="transparent"
                        />

                        {isSelected && (
                          <line
                            x1={x}
                            y1={paddingTop}
                            x2={x}
                            y2={paddingTop + innerHeight}
                            stroke="#475569"
                            strokeDasharray="2 2"
                          />
                        )}

                        {pt.buy && (
                          <circle
                            cx={x}
                            cy={getY(pt.buy.weightedAvg)}
                            r={isSelected ? 5.5 : 4}
                            fill={pt.buy.source === 'MANUAL' ? '#0f172a' : '#f59e0b'}
                            stroke="#f59e0b"
                            strokeWidth={pt.buy.source === 'MANUAL' ? 2.5 : 1.5}
                          />
                        )}

                        {pt.sell && (
                          <circle
                            cx={x}
                            cy={getY(pt.sell.weightedAvg)}
                            r={isSelected ? 5.5 : 4}
                            fill={pt.sell.source === 'MANUAL' ? '#0f172a' : '#10b981'}
                            stroke="#10b981"
                            strokeWidth={pt.sell.source === 'MANUAL' ? 2.5 : 1.5}
                          />
                        )}

                        {showLabel && (
                          <text
                            x={x}
                            y={chartHeight - 12}
                            fill={isSelected ? '#f8fafc' : '#94a3b8'}
                            fontSize="10"
                            textAnchor="middle"
                            fontWeight={isSelected ? 'bold' : 'normal'}
                            fontFamily="monospace"
                          >
                            {pt.date.slice(5)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Selected Day Inspector */}
            {activePoint && (
              <div
                data-testid="price-history-inspector"
                className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs font-mono"
              >
                <div>
                  <span className="text-slate-400 font-sans">Date: </span>
                  <span className="text-white font-bold">{activePoint.date}</span>
                  {activePoint.manualNote && (
                    <span className="text-slate-400 font-sans ml-2">
                      · {activePoint.manualNote}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <span className="text-slate-400 font-sans">Buy: </span>
                    {activePoint.buy ? (
                      <span className="text-amber-400 font-bold tabular-nums">
                        Rs. {formatRateNum(activePoint.buy.weightedAvg)}/kg
                        {activePoint.buy.min !== activePoint.buy.max && (
                          <span className="text-slate-400 font-normal ml-1">
                            ({formatRateNum(activePoint.buy.min)}–{formatRateNum(activePoint.buy.max)})
                          </span>
                        )}
                        {activePoint.buy.source === 'MANUAL' ? (
                          <span className="text-slate-400 font-sans font-normal ml-1">
                            [Market]
                          </span>
                        ) : (
                          activePoint.buy.totalKg > 0 && (
                            <span className="text-slate-400 font-normal ml-1">
                              · {formatWeight(activePoint.buy.totalKg)}
                            </span>
                          )
                        )}
                      </span>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </div>

                  <div>
                    <span className="text-slate-400 font-sans">Sell: </span>
                    {activePoint.sell ? (
                      <span className="text-emerald-400 font-bold tabular-nums">
                        Rs. {formatRateNum(activePoint.sell.weightedAvg)}/kg
                        {activePoint.sell.min !== activePoint.sell.max && (
                          <span className="text-slate-400 font-normal ml-1">
                            ({formatRateNum(activePoint.sell.min)}–{formatRateNum(activePoint.sell.max)})
                          </span>
                        )}
                        {activePoint.sell.source === 'MANUAL' ? (
                          <span className="text-slate-400 font-sans font-normal ml-1">
                            [Market]
                          </span>
                        ) : (
                          activePoint.sell.totalKg > 0 && (
                            <span className="text-slate-400 font-normal ml-1">
                              · {formatWeight(activePoint.sell.totalKg)}
                            </span>
                          )
                        )}
                      </span>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </div>

                  <div>
                    <span className="text-slate-400 font-sans">Spread: </span>
                    <span
                      className={`font-bold tabular-nums ${
                        activePoint.spreadWeightedAvg === null
                          ? 'text-slate-500'
                          : activePoint.spreadWeightedAvg >= 0
                          ? 'text-emerald-300'
                          : 'text-rose-400'
                      }`}
                    >
                      {formatSpreadLabel(activePoint.spreadWeightedAvg)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Chronological Table */}
      {reverseChronological.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">
              {activeItem.itemName} Rate Log
            </h3>
            <span className="text-[11px] text-slate-400 font-mono">
              {reverseChronological.length} {reverseChronological.length === 1 ? 'day' : 'days'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table
              data-testid="price-history-table"
              className="w-full text-left border-collapse text-xs"
            >
              <thead>
                <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 px-3 sm:px-4 font-semibold">Date</th>
                  <th className="py-2.5 px-3 sm:px-4 font-semibold text-right">
                    Buy Rate (Rs./kg)
                  </th>
                  <th className="py-2.5 px-3 sm:px-4 font-semibold text-right">
                    Sell Rate (Rs./kg)
                  </th>
                  <th className="py-2.5 px-3 sm:px-4 font-semibold text-right">
                    Spread / Margin (Rs./kg)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {reverseChronological.map((row) => (
                  <tr
                    key={row.date}
                    onClick={() => setActivePoint(row)}
                    className={`cursor-pointer transition-colors ${
                      activePoint?.date === row.date
                        ? 'bg-slate-800/60'
                        : 'hover:bg-slate-800/30'
                    }`}
                  >
                    <td className="py-2.5 px-3 sm:px-4 font-mono text-slate-200 whitespace-nowrap">
                      <div>{row.date}</div>
                      {row.manualNote && (
                        <div className="text-[10px] font-sans text-slate-500 truncate max-w-[140px]">
                          {row.manualNote}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 sm:px-4 font-mono text-right tabular-nums whitespace-nowrap">
                      {row.buy ? (
                        <div>
                          <span className="text-amber-400 font-semibold">
                            Rs. {formatRateNum(row.buy.weightedAvg)}
                          </span>
                          {row.buy.min !== row.buy.max ? (
                            <div className="text-[10px] text-slate-400">
                              {formatRateNum(row.buy.min)}–{formatRateNum(row.buy.max)}
                            </div>
                          ) : row.buy.source === 'MANUAL' ? (
                            <div className="text-[10px] font-sans text-slate-500">
                              Market rate
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 sm:px-4 font-mono text-right tabular-nums whitespace-nowrap">
                      {row.sell ? (
                        <div>
                          <span className="text-emerald-400 font-semibold">
                            Rs. {formatRateNum(row.sell.weightedAvg)}
                          </span>
                          {row.sell.min !== row.sell.max ? (
                            <div className="text-[10px] text-slate-400">
                              {formatRateNum(row.sell.min)}–{formatRateNum(row.sell.max)}
                            </div>
                          ) : row.sell.source === 'MANUAL' ? (
                            <div className="text-[10px] font-sans text-slate-500">
                              Market rate
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 sm:px-4 font-mono text-right tabular-nums whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          row.spreadWeightedAvg === null
                            ? 'text-slate-600'
                            : row.spreadWeightedAvg >= 0
                            ? 'text-emerald-300'
                            : 'text-rose-400'
                        }`}
                      >
                        {formatSpreadLabel(row.spreadWeightedAvg)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Compact "+ Log Market Rate" Modal */}
      {isLogModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="log-market-rate-title"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full text-slate-100 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800">
              <div>
                <h3
                  id="log-market-rate-title"
                  className="text-base font-bold text-white"
                >
                  Log Daily Market Rate
                </h3>
                <p className="text-xs text-slate-400">
                  Save a market quote for days with no purchases or sales.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsLogModalOpen(false)}
                aria-label="Close market rate modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMarketRate} className="p-4 space-y-3.5">
              {modalError && (
                <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="market-rate-date"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Date *
                  </label>
                  <input
                    id="market-rate-date"
                    type="date"
                    required
                    value={modalDate}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setModalDate(nextDate);
                      if (modalItemKey !== '__NEW__') {
                        prefillModalForDateAndItem(nextDate, modalItemKey);
                      }
                    }}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="market-rate-item"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Item / Variety *
                  </label>
                  <select
                    id="market-rate-item"
                    value={modalItemKey}
                    onChange={(e) => {
                      const nextKey = e.target.value;
                      setModalItemKey(nextKey);
                      if (nextKey !== '__NEW__') {
                        prefillModalForDateAndItem(modalDate, nextKey);
                      } else {
                        setModalBuyRate('');
                        setModalSellRate('');
                        setModalNotes('');
                      }
                    }}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    {itemOptions.map((item) => (
                      <option key={item.itemKey} value={item.itemKey}>
                        {item.itemName}
                      </option>
                    ))}
                    <option value="__NEW__">+ Add New Item</option>
                  </select>
                </div>
              </div>

              {modalItemKey === '__NEW__' && (
                <div>
                  <label
                    htmlFor="market-rate-custom-item"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    New Item Name *
                  </label>
                  <input
                    id="market-rate-custom-item"
                    type="text"
                    required
                    placeholder="e.g. Mango, Beans, Tomato, Lime"
                    value={modalCustomItemName}
                    onChange={(e) => setModalCustomItemName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="market-rate-buy"
                    className="block text-xs font-medium text-amber-300 mb-1"
                  >
                    Buy Rate (Rs./kg)
                  </label>
                  <input
                    id="market-rate-buy"
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder="e.g. 850"
                    value={modalBuyRate}
                    onChange={(e) => setModalBuyRate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="market-rate-sell"
                    className="block text-xs font-medium text-emerald-300 mb-1"
                  >
                    Sell Rate (Rs./kg)
                  </label>
                  <input
                    id="market-rate-sell"
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder="e.g. 980"
                    value={modalSellRate}
                    onChange={(e) => setModalSellRate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="market-rate-notes"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Market Note (Optional)
                </label>
                <input
                  id="market-rate-notes"
                  type="text"
                  placeholder="e.g. Dambulla morning wholesale quote"
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setIsLogModalOpen(false)}
                  className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="save-market-rate-submit"
                  className="w-2/3 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  Save Market Rate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
