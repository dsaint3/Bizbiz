import React, { useEffect, useMemo, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { collectKnownOtherItemNames } from '../utils/stockDisplay';
import {
  collectBuyingRateCatalogItems,
  computeDayActivitySummary,
  shiftIsoDate,
} from '../utils/todayDashboard';
import { ChevronLeft, ChevronRight, Plus, X, Check } from 'lucide-react';

const QUICK_PRODUCE_RATE_SUGGESTIONS = ['Mango', 'Lady Fingers', 'Tomatoes', 'Lime', 'Beans'];

export const TodayView: React.FC = () => {
  const {
    varieties,
    stockLots,
    farmerPurchases,
    buyerSales,
    cashTransactions,
    shrinkageLogs,
    manualMarketRates,
    todayDate,
    setDailyBuyingRate,
  } = useChili();

  const [selectedDate, setSelectedDate] = useState<string>(() => todayDate);
  const [extraProduceNames, setExtraProduceNames] = useState<string[]>([]);
  const [draftRates, setDraftRates] = useState<Record<string, string>>({});
  const [isAddingRateItem, setIsAddingRateItem] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [justSavedKey, setJustSavedKey] = useState<string | null>(null);

  const rateItems = useMemo(
    () =>
      collectBuyingRateCatalogItems(
        selectedDate,
        varieties,
        stockLots,
        farmerPurchases,
        manualMarketRates,
        extraProduceNames
      ),
    [selectedDate, varieties, stockLots, farmerPurchases, manualMarketRates, extraProduceNames]
  );

  // Sync draft input text when selectedDate or saved rates change
  useEffect(() => {
    const nextDrafts: Record<string, string> = {};
    for (const item of rateItems) {
      nextDrafts[item.itemKey] =
        typeof item.savedRatePerKg === 'number' && item.savedRatePerKg > 0
          ? String(item.savedRatePerKg)
          : '';
    }
    setDraftRates(nextDrafts);
  }, [selectedDate, rateItems]);

  const knownOtherItems = useMemo(
    () => collectKnownOtherItemNames(varieties, stockLots, farmerPurchases, manualMarketRates),
    [varieties, stockLots, farmerPurchases, manualMarketRates]
  );

  const suggestedExtraNames = useMemo(() => {
    const activeNames = new Set(rateItems.map((i) => i.itemName.toLowerCase()));
    const combined = Array.from(new Set([...knownOtherItems, ...QUICK_PRODUCE_RATE_SUGGESTIONS]));
    return combined.filter((name) => !activeNames.has(name.toLowerCase()));
  }, [rateItems, knownOtherItems]);

  const daySummary = useMemo(
    () =>
      computeDayActivitySummary(
        selectedDate,
        farmerPurchases,
        buyerSales,
        cashTransactions,
        shrinkageLogs
      ),
    [selectedDate, farmerPurchases, buyerSales, cashTransactions, shrinkageLogs]
  );

  const handleRateChange = (
    item: (typeof rateItems)[number],
    rawValue: string
  ) => {
    setDraftRates((prev) => ({ ...prev, [item.itemKey]: rawValue }));
    const trimmed = rawValue.trim();
    if (trimmed === '') {
      setDailyBuyingRate({
        date: selectedDate,
        varietyId: item.varietyId,
        itemName: item.itemName,
        buyRatePerKg: null,
      });
      return;
    }
    const parsed = parseFloat(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) {
      setDailyBuyingRate({
        date: selectedDate,
        varietyId: item.varietyId,
        itemName: item.itemName,
        buyRatePerKg: parsed,
      });
      setJustSavedKey(item.itemKey);
      window.setTimeout(() => {
        setJustSavedKey((curr) => (curr === item.itemKey ? null : curr));
      }, 1200);
    } else if (Number.isFinite(parsed) && parsed <= 0) {
      setDailyBuyingRate({
        date: selectedDate,
        varietyId: item.varietyId,
        itemName: item.itemName,
        buyRatePerKg: null,
      });
    }
  };

  const handleAddProduceRateRow = (nameToAdd: string) => {
    const clean = nameToAdd.trim();
    if (!clean) return;
    setExtraProduceNames((prev) =>
      prev.some((n) => n.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
    setNewItemName('');
    setIsAddingRateItem(false);
  };

  const isToday = selectedDate === todayDate;
  const isAtOrPastToday = selectedDate >= todayDate;

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Date Switcher */}
      <div
        className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2"
        data-testid="today-date-switcher"
      >
        <button
          type="button"
          onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
          aria-label="Previous day"
          data-testid="today-prev-date"
          className="min-h-[40px] px-2.5 sm:px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Prev</span>
        </button>

        <div className="flex items-center gap-1.5 min-w-0">
          <input
            type="date"
            aria-label="Select date"
            data-testid="today-date-picker"
            value={selectedDate}
            max={todayDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="min-h-[40px] px-2.5 sm:px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs sm:text-sm font-mono font-bold text-white [color-scheme:dark] focus:outline-none focus:border-emerald-500 cursor-pointer"
          />
          {!isToday && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayDate)}
              data-testid="today-jump-today"
              className="min-h-[40px] px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/60 text-emerald-300 hover:bg-emerald-500/25 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Today
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            const next = shiftIsoDate(selectedDate, 1);
            setSelectedDate(next > todayDate ? todayDate : next);
          }}
          disabled={isAtOrPastToday}
          aria-label="Next day"
          data-testid="today-next-date"
          className={`min-h-[40px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors shrink-0 ${
            isAtOrPastToday
              ? 'bg-slate-900 text-slate-600 border border-slate-800 cursor-not-allowed'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer'
          }`}
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Buying Rates Card */}
      <section
        aria-label="Today's Buying Rates"
        data-testid="today-buying-rates-card"
        className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-bold text-white">
            {isToday ? "Today's Buying Rates" : `Buying Rates · ${selectedDate}`}
          </h2>
          <button
            type="button"
            onClick={() => setIsAddingRateItem((prev) => !prev)}
            data-testid="today-add-item-rate-btn"
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
          >
            {isAddingRateItem ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item Rate</span>
              </>
            )}
          </button>
        </div>

        {isAddingRateItem && (
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 space-y-2">
            {suggestedExtraNames.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {suggestedExtraNames.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleAddProduceRateRow(name)}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                  >
                    + {name}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                data-testid="today-new-rate-item-input"
                placeholder="Item name (e.g. Mango, Lime)"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddProduceRateRow(newItemName);
                  }
                }}
                className="flex-1 min-w-0 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                data-testid="today-confirm-add-rate-item"
                onClick={() => handleAddProduceRateRow(newItemName)}
                className="min-h-[34px] px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-bold cursor-pointer shrink-0"
              >
                Add
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {rateItems.map((item) => {
            const val = draftRates[item.itemKey] ?? '';
            const isSaved = justSavedKey === item.itemKey;
            const slug = item.itemName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            return (
              <div
                key={item.itemKey}
                className="flex items-center justify-between gap-2 bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                    <span>{item.itemName}</span>
                    {isSaved && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </div>
                  {item.inStockKg > 0 && (
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {formatWeight(item.inStockKg)} in stock
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs text-slate-400 font-semibold">Rs.</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    aria-label={`${item.itemName} buying rate Rs. per kg`}
                    data-testid={`today-rate-input-${slug}`}
                    placeholder={
                      item.lastKnownBuyRatePerKg ? String(item.lastKnownBuyRatePerKg) : '0'
                    }
                    value={val}
                    onChange={(e) => handleRateChange(item, e.target.value)}
                    className="w-24 px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-md text-right font-mono font-bold text-sm text-white tabular-nums placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                  <span className="text-[11px] text-slate-400">/kg</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Day Summary (Compact 2x2 Grid) */}
      <section
        aria-label="Day Summary"
        data-testid="today-summary-grid"
        className="grid grid-cols-2 gap-2.5"
      >
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
          <div className="text-xs font-medium text-slate-400">Stock Bought</div>
          <div className="text-lg sm:text-xl font-bold font-mono text-white tabular-nums mt-0.5">
            {formatWeight(daySummary.boughtKg)}
          </div>
          <div className="text-xs sm:text-sm font-mono font-semibold text-amber-300 tabular-nums mt-0.5">
            {formatCurrency(daySummary.boughtTotal)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
          <div className="text-xs font-medium text-slate-400">Stock Sold</div>
          <div className="text-lg sm:text-xl font-bold font-mono text-white tabular-nums mt-0.5">
            {formatWeight(daySummary.soldKg)}
          </div>
          <div className="text-xs sm:text-sm font-mono font-semibold text-emerald-400 tabular-nums mt-0.5">
            {formatCurrency(daySummary.soldRevenue)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
          <div className="text-xs font-medium text-slate-400">Expenses</div>
          <div className="text-lg sm:text-xl font-bold font-mono text-rose-400 tabular-nums mt-0.5">
            {formatCurrency(daySummary.expensesTotal)}
          </div>
          {daySummary.spoilageLosses > 0 && (
            <div
              data-testid="today-stock-loss-indicator"
              className="text-[10px] sm:text-[11px] font-mono text-amber-400 tabular-nums mt-0.5 whitespace-nowrap"
            >
              Stock Loss: -{formatCurrency(daySummary.spoilageLosses)}
            </div>
          )}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
          <div className="text-xs font-medium text-slate-400">Profit</div>
          <div
            className={`text-lg sm:text-xl font-bold font-mono tabular-nums mt-0.5 ${
              daySummary.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {daySummary.netProfit >= 0 ? '+' : '-'}
            {formatCurrency(Math.abs(daySummary.netProfit))}
          </div>
        </div>
      </section>

      {/* Day Activity Breakdown */}
      <section
        aria-label="Day Activity Breakdown"
        data-testid="today-activity-breakdown"
        className="grid grid-cols-1 lg:grid-cols-2 gap-3"
      >
        {/* Items Bought */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h3 className="text-sm font-bold text-white">
              Bought ({daySummary.boughtLines.length})
            </h3>
            <span className="text-xs font-mono text-amber-300 tabular-nums">
              {formatWeight(daySummary.boughtKg)} · {formatCurrency(daySummary.boughtTotal)}
            </span>
          </div>

          {daySummary.boughtLines.length === 0 ? (
            <p className="py-4 text-xs text-slate-500 text-center">No purchases on {selectedDate}</p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {daySummary.boughtLines.map((line) => (
                <div
                  key={line.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs sm:text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{line.itemName}</div>
                    <div className="text-[11px] text-slate-400 tabular-nums truncate">
                      {formatWeight(line.weightKg)} · Rs. {line.ratePerKg.toLocaleString('en-LK')}/kg · {line.partyName}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-amber-300 tabular-nums shrink-0">
                    {formatCurrency(line.total)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Items Sold */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h3 className="text-sm font-bold text-white">
              Sold ({daySummary.soldLines.length})
            </h3>
            <span className="text-xs font-mono text-emerald-400 tabular-nums">
              {formatWeight(daySummary.soldKg)} · {formatCurrency(daySummary.soldRevenue)}
            </span>
          </div>

          {daySummary.soldLines.length === 0 ? (
            <p className="py-4 text-xs text-slate-500 text-center">No sales on {selectedDate}</p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {daySummary.soldLines.map((line) => (
                <div
                  key={line.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs sm:text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">{line.itemName}</div>
                    <div className="text-[11px] text-slate-400 tabular-nums truncate">
                      {formatWeight(line.weightKg)} · Rs. {line.ratePerKg.toLocaleString('en-LK')}/kg · {line.partyName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-bold text-white tabular-nums">
                      {formatCurrency(line.total)}
                    </div>
                    <div
                      className={`text-[11px] font-mono font-semibold tabular-nums ${
                        line.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {line.profit >= 0 ? '+' : '-'}
                      {formatCurrency(Math.abs(line.profit))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
