import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { collectKnownOtherItemNames } from '../utils/stockDisplay';
import { normalizePriceItemIdentity } from '../utils/priceHistory';
import {
  BuyingRateCatalogItem,
  collectBuyingRateCatalogItems,
  computeDayActivitySummary,
  shiftIsoDate,
} from '../utils/todayDashboard';
import { handleFocusCenterScroll, scrollElementIntoCenter } from '../utils/scrollHelpers';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus, X, Check } from 'lucide-react';

const QUICK_PRODUCE_RATE_SUGGESTIONS = ['Mango', 'Lady Fingers', 'Tomatoes', 'Lime', 'Beans'];

type SummaryCardKey = 'bought' | 'sold' | 'expenses' | 'profit';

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
    setDailySellingRate,
  } = useChili();

  const [selectedDate, setSelectedDate] = useState<string>(() => todayDate);
  const [extraProduceNames, setExtraProduceNames] = useState<string[]>([]);
  const [draftBuyRates, setDraftBuyRates] = useState<Record<string, string>>({});
  const [draftSellRates, setDraftSellRates] = useState<Record<string, string>>({});
  const [isProduceExpanded, setIsProduceExpanded] = useState(false);
  const [isAddingRateItem, setIsAddingRateItem] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [justSavedKey, setJustSavedKey] = useState<string | null>(null);
  const [expandedCards, setExpandedCards] = useState<Record<SummaryCardKey, boolean>>({
    bought: false,
    sold: false,
    expenses: false,
    profit: false,
  });

  const focusedFieldRef = useRef<string | null>(null);
  const prevSelectedDateRef = useRef<string>(selectedDate);
  const pendingScrollKeyRef = useRef<string | null>(null);
  const rateRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const rateItems = useMemo(
    () =>
      collectBuyingRateCatalogItems(
        selectedDate,
        varieties,
        stockLots,
        farmerPurchases,
        manualMarketRates,
        extraProduceNames,
        buyerSales
      ),
    [
      selectedDate,
      varieties,
      stockLots,
      farmerPurchases,
      manualMarketRates,
      extraProduceNames,
      buyerSales,
    ]
  );

  const chilliRateItems = useMemo(() => rateItems.filter((i) => i.isChilli), [rateItems]);
  const produceRateItems = useMemo(() => rateItems.filter((i) => !i.isChilli), [rateItems]);

  // Sync draft input text when selectedDate or saved rates change (without clobbering active typing)
  useEffect(() => {
    const dateChanged = prevSelectedDateRef.current !== selectedDate;
    prevSelectedDateRef.current = selectedDate;

    setDraftBuyRates((prev) => {
      const next: Record<string, string> = {};
      for (const item of rateItems) {
        const fieldId = `buy:${item.itemKey}`;
        if (!dateChanged && focusedFieldRef.current === fieldId && prev[item.itemKey] !== undefined) {
          next[item.itemKey] = prev[item.itemKey];
        } else {
          next[item.itemKey] =
            typeof item.savedRatePerKg === 'number' && item.savedRatePerKg > 0
              ? String(item.savedRatePerKg)
              : '';
        }
      }
      return next;
    });

    setDraftSellRates((prev) => {
      const next: Record<string, string> = {};
      for (const item of rateItems) {
        const fieldId = `sell:${item.itemKey}`;
        if (!dateChanged && focusedFieldRef.current === fieldId && prev[item.itemKey] !== undefined) {
          next[item.itemKey] = prev[item.itemKey];
        } else {
          next[item.itemKey] =
            typeof item.savedSellRatePerKg === 'number' && item.savedSellRatePerKg > 0
              ? String(item.savedSellRatePerKg)
              : '';
        }
      }
      return next;
    });
  }, [selectedDate, rateItems]);

  // Scroll newly added produce item smoothly into center view once Produce accordion is expanded
  useEffect(() => {
    const targetKey = pendingScrollKeyRef.current;
    if (!targetKey) return;
    const targetEl = rateRowRefs.current[targetKey];
    if (!targetEl) return;
    pendingScrollKeyRef.current = null;
    scrollElementIntoCenter(targetEl, 90);
    const firstInput = targetEl.querySelector('input');
    if (firstInput instanceof HTMLInputElement) {
      window.setTimeout(() => {
        firstInput.focus({ preventScroll: true });
      }, 220);
    }
  }, [rateItems, isProduceExpanded]);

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

  const flashSavedIndicator = (key: string) => {
    setJustSavedKey(key);
    window.setTimeout(() => {
      setJustSavedKey((curr) => (curr === key ? null : curr));
    }, 1200);
  };

  const handleBuyRateChange = (item: BuyingRateCatalogItem, rawValue: string) => {
    setDraftBuyRates((prev) => ({ ...prev, [item.itemKey]: rawValue }));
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
      flashSavedIndicator(item.itemKey);
    } else if (Number.isFinite(parsed) && parsed <= 0) {
      setDailyBuyingRate({
        date: selectedDate,
        varietyId: item.varietyId,
        itemName: item.itemName,
        buyRatePerKg: null,
      });
    }
  };

  const handleSellRateChange = (item: BuyingRateCatalogItem, rawValue: string) => {
    setDraftSellRates((prev) => ({ ...prev, [item.itemKey]: rawValue }));
    const trimmed = rawValue.trim();
    if (trimmed === '') {
      setDailySellingRate({
        date: selectedDate,
        varietyId: item.varietyId,
        itemName: item.itemName,
        sellRatePerKg: null,
      });
      return;
    }
    const parsed = parseFloat(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) {
      setDailySellingRate({
        date: selectedDate,
        varietyId: item.varietyId,
        itemName: item.itemName,
        sellRatePerKg: parsed,
      });
      flashSavedIndicator(item.itemKey);
    } else if (Number.isFinite(parsed) && parsed <= 0) {
      setDailySellingRate({
        date: selectedDate,
        varietyId: item.varietyId,
        itemName: item.itemName,
        sellRatePerKg: null,
      });
    }
  };

  const handleAddProduceRateRow = (nameToAdd: string) => {
    const clean = nameToAdd.trim();
    if (!clean) return;
    const { itemKey } = normalizePriceItemIdentity(undefined, clean);
    pendingScrollKeyRef.current = itemKey;
    if (itemKey !== 'WANNI' && itemKey !== 'MICH') {
      setIsProduceExpanded(true);
    }
    setExtraProduceNames((prev) =>
      prev.some((n) => n.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
    setNewItemName('');
    setIsAddingRateItem(false);
  };

  const toggleSummaryCard = (key: SummaryCardKey) => {
    setExpandedCards((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderRateRow = (item: BuyingRateCatalogItem) => {
    const buyVal = draftBuyRates[item.itemKey] ?? '';
    const sellVal = draftSellRates[item.itemKey] ?? '';
    const isSaved = justSavedKey === item.itemKey;
    const slug = item.itemName.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    return (
      <div
        key={item.itemKey}
        ref={(el) => {
          rateRowRefs.current[item.itemKey] = el;
        }}
        data-testid={`today-rate-row-${slug}`}
        className="bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-2 space-y-1.5 min-w-0"
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="text-sm font-bold text-white truncate flex items-center gap-1.5 min-w-0">
            <span className="truncate">{item.itemName}</span>
            {isSaved && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
          </div>
          {item.inStockKg > 0 && (
            <span className="text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap shrink-0">
              {formatWeight(item.inStockKg)} in stock
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 block">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-amber-300 mb-0.5">
              Buy (Rs./kg)
            </span>
            <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 focus-within:border-amber-400 rounded-md px-2 py-1">
              <span className="text-[11px] text-slate-400 font-semibold shrink-0">Rs.</span>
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
                value={buyVal}
                onFocus={() => {
                  focusedFieldRef.current = `buy:${item.itemKey}`;
                }}
                onBlur={() => {
                  if (focusedFieldRef.current === `buy:${item.itemKey}`) {
                    focusedFieldRef.current = null;
                  }
                }}
                onChange={(e) => handleBuyRateChange(item, e.target.value)}
                className="w-full min-w-0 bg-transparent text-right font-mono font-bold text-sm text-white tabular-nums placeholder:text-slate-600 focus:outline-none"
              />
            </div>
          </label>

          <label className="min-w-0 block">
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-emerald-300 mb-0.5">
              Sell (Rs./kg)
            </span>
            <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 focus-within:border-emerald-400 rounded-md px-2 py-1">
              <span className="text-[11px] text-slate-400 font-semibold shrink-0">Rs.</span>
              <input
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                aria-label={`${item.itemName} default selling rate Rs. per kg`}
                data-testid={`today-sell-rate-input-${slug}`}
                placeholder={
                  item.lastKnownSellRatePerKg ? String(item.lastKnownSellRatePerKg) : '0'
                }
                value={sellVal}
                onFocus={() => {
                  focusedFieldRef.current = `sell:${item.itemKey}`;
                }}
                onBlur={() => {
                  if (focusedFieldRef.current === `sell:${item.itemKey}`) {
                    focusedFieldRef.current = null;
                  }
                }}
                onChange={(e) => handleSellRateChange(item, e.target.value)}
                className="w-full min-w-0 bg-transparent text-right font-mono font-bold text-sm text-emerald-300 tabular-nums placeholder:text-slate-600 focus:outline-none"
              />
            </div>
          </label>
        </div>
      </div>
    );
  };

  const isToday = selectedDate === todayDate;
  const isAtOrPastToday = selectedDate >= todayDate;

  return (
    <div onFocusCapture={handleFocusCenterScroll} className="space-y-3 sm:space-y-4">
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

      {/* Today's Rates Card: Wanni & MICH front-and-center + Collapsible Produce */}
      <section
        aria-label="Today's Rates"
        data-testid="today-buying-rates-card"
        className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-bold text-white">
            {isToday ? "Today's Rates" : `Daily Rates · ${selectedDate}`}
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

        {/* Wanni & MICH Always Visible */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {chilliRateItems.map((item) => renderRateRow(item))}
        </div>

        {/* Collapsible Produce Accordion */}
        {produceRateItems.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              data-testid="today-produce-toggle"
              aria-expanded={isProduceExpanded}
              onClick={() => setIsProduceExpanded((prev) => !prev)}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 flex items-center justify-between gap-2 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
            >
              <span>Produce ({produceRateItems.length})</span>
              {isProduceExpanded ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>

            {isProduceExpanded && (
              <div
                data-testid="today-produce-list"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2"
              >
                {produceRateItems.map((item) => renderRateRow(item))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Expandable Day Summary (Compact 2x2 Grid) */}
      <section
        aria-label="Day Summary"
        data-testid="today-summary-grid"
        className="grid grid-cols-2 gap-2.5 items-start"
      >
        {/* Stock Bought Card */}
        <button
          type="button"
          data-testid="today-card-bought"
          aria-expanded={expandedCards.bought}
          onClick={() => toggleSummaryCard('bought')}
          className="bg-slate-900 hover:border-slate-700 border border-slate-800 rounded-xl p-3 text-left transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-400">Stock Bought</span>
            {expandedCards.bought ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            )}
          </div>
          <div className="text-lg sm:text-xl font-bold font-mono text-white tabular-nums mt-0.5 truncate">
            {formatWeight(daySummary.boughtKg)}
          </div>
          <div className="text-xs sm:text-sm font-mono font-semibold text-amber-300 tabular-nums mt-0.5 truncate">
            {formatCurrency(daySummary.boughtTotal)}
          </div>

          {expandedCards.bought && (
            <div
              data-testid="today-card-bought-breakdown"
              className="mt-2.5 pt-2 border-t border-slate-800 space-y-1 text-[11px]"
            >
              {daySummary.boughtByCrop.length === 0 ? (
                <div className="text-slate-500">No crops bought</div>
              ) : (
                daySummary.boughtByCrop.map((crop) => (
                  <div key={crop.itemKey} className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="text-slate-200 font-medium truncate">
                      {crop.itemName} ({formatWeight(crop.weightKg)})
                    </span>
                    <span className="font-mono font-semibold text-amber-300 tabular-nums shrink-0">
                      {formatCurrency(crop.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </button>

        {/* Stock Sold Card */}
        <button
          type="button"
          data-testid="today-card-sold"
          aria-expanded={expandedCards.sold}
          onClick={() => toggleSummaryCard('sold')}
          className="bg-slate-900 hover:border-slate-700 border border-slate-800 rounded-xl p-3 text-left transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-400">Stock Sold</span>
            {expandedCards.sold ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            )}
          </div>
          <div className="text-lg sm:text-xl font-bold font-mono text-white tabular-nums mt-0.5 truncate">
            {formatWeight(daySummary.soldKg)}
          </div>
          <div className="text-xs sm:text-sm font-mono font-semibold text-emerald-400 tabular-nums mt-0.5 truncate">
            {formatCurrency(daySummary.soldRevenue)}
          </div>

          {expandedCards.sold && (
            <div
              data-testid="today-card-sold-breakdown"
              className="mt-2.5 pt-2 border-t border-slate-800 space-y-1 text-[11px]"
            >
              {daySummary.soldByCrop.length === 0 ? (
                <div className="text-slate-500">No crops sold</div>
              ) : (
                daySummary.soldByCrop.map((crop) => (
                  <div key={crop.itemKey} className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="text-slate-200 font-medium truncate">
                      {crop.itemName} ({formatWeight(crop.weightKg)})
                    </span>
                    <span className="font-mono font-semibold text-emerald-400 tabular-nums shrink-0">
                      {formatCurrency(crop.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </button>

        {/* Expenses Card (includes cash expenses + moisture/shrinkage losses) */}
        <button
          type="button"
          data-testid="today-card-expenses"
          aria-expanded={expandedCards.expenses}
          onClick={() => toggleSummaryCard('expenses')}
          className="bg-slate-900 hover:border-slate-700 border border-slate-800 rounded-xl p-3 text-left transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-400">Expenses</span>
            {expandedCards.expenses ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            )}
          </div>
          <div
            data-testid="today-expenses-total"
            className="text-lg sm:text-xl font-bold font-mono text-rose-400 tabular-nums mt-0.5 truncate"
          >
            {formatCurrency(daySummary.expensesTotal)}
          </div>
          {daySummary.spoilageLosses > 0 && (
            <div
              data-testid="today-stock-loss-indicator"
              className="text-[10px] sm:text-[11px] font-mono text-amber-400 tabular-nums mt-0.5 truncate"
            >
              Stock Loss: {formatCurrency(daySummary.spoilageLosses)}
            </div>
          )}

          {expandedCards.expenses && (
            <div
              data-testid="today-card-expenses-breakdown"
              className="mt-2.5 pt-2 border-t border-slate-800 space-y-1 text-[11px]"
            >
              {daySummary.expenseLines.length === 0 ? (
                <div className="text-slate-500">No expenses or losses</div>
              ) : (
                daySummary.expenseLines.map((exp) => (
                  <div key={exp.id} className="flex items-start justify-between gap-1.5 min-w-0">
                    <span className="text-slate-200 truncate">
                      {exp.label}
                      {exp.isNonCash && (
                        <span className="text-[10px] text-amber-300 ml-1">(Non-cash)</span>
                      )}
                    </span>
                    <span className="font-mono font-semibold text-rose-400 tabular-nums shrink-0">
                      -{formatCurrency(exp.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </button>

        {/* Profit Card */}
        <button
          type="button"
          data-testid="today-card-profit"
          aria-expanded={expandedCards.profit}
          onClick={() => toggleSummaryCard('profit')}
          className="bg-slate-900 hover:border-slate-700 border border-slate-800 rounded-xl p-3 text-left transition-colors cursor-pointer min-w-0"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-400">Profit</span>
            {expandedCards.profit ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            )}
          </div>
          <div
            data-testid="today-net-profit"
            className={`text-lg sm:text-xl font-bold font-mono tabular-nums mt-0.5 truncate ${
              daySummary.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {daySummary.netProfit >= 0 ? '+' : '-'}
            {formatCurrency(Math.abs(daySummary.netProfit))}
          </div>

          {expandedCards.profit && (
            <div
              data-testid="today-card-profit-breakdown"
              className="mt-2.5 pt-2 border-t border-slate-800 space-y-1 text-[11px]"
            >
              {daySummary.soldByCrop.map((crop) => {
                const p = crop.profit || 0;
                return (
                  <div key={crop.itemKey} className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="text-slate-200 truncate">
                      {crop.itemName} ({formatWeight(crop.weightKg)})
                    </span>
                    <span
                      className={`font-mono font-semibold tabular-nums shrink-0 ${
                        p >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {p >= 0 ? '+' : '-'}
                      {formatCurrency(Math.abs(p))}
                    </span>
                  </div>
                );
              })}
              {daySummary.expensesTotal > 0 && (
                <div className="flex items-center justify-between gap-1.5 pt-0.5 border-t border-slate-800/70">
                  <span className="text-slate-400 truncate">
                    Expenses{daySummary.spoilageLosses > 0 ? ' (incl. loss)' : ''}
                  </span>
                  <span className="font-mono font-semibold text-rose-400 tabular-nums shrink-0">
                    -{formatCurrency(daySummary.expensesTotal)}
                  </span>
                </div>
              )}
              {daySummary.soldByCrop.length === 0 && daySummary.expensesTotal === 0 && (
                <div className="text-slate-500">No profit activity</div>
              )}
            </div>
          )}
        </button>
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

