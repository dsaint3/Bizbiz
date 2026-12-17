import React, { useEffect, useMemo, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { AuditMoneyLocation, MoneyLocation } from '../types';
import { formatCurrency } from '../utils/tradingMath';
import { getOwnCashAtLocation, MONEY_LOCATION_LABELS } from '../utils/treasuryMath';
import {
  ALL_AUDIT_MONEY_LOCATIONS,
  AUDIT_LOCATION_LABELS,
  LocationHistoryCategoryFilter,
  LocationHistoryDirectionFilter,
  exportLocationHistoryJsonString,
  filterLocationHistory,
  formatLocationHistoryAsText,
  formatSignedRupees,
  summarizeLocationHistoryStats,
} from '../utils/locationHistory';
import {
  ArrowLeftRight,
  Banknote,
  Check,
  Copy,
  Download,
  HandCoins,
  History,
  Landmark,
  Search,
  Wallet,
  X,
} from 'lucide-react';

interface LocationHistoryModalProps {
  isOpen: boolean;
  initialLocation?: AuditMoneyLocation | 'ALL';
  onClose: () => void;
  onOpenLocationTransfer?: (loc: MoneyLocation) => void;
}

const LOCATION_ICONS: Record<
  AuditMoneyLocation,
  React.ComponentType<{ className?: string }>
> = {
  DRAWER: Banknote,
  BANK: Landmark,
  WALLET: Wallet,
  HELD_UP: HandCoins,
};

const LOCATION_ACCENT: Record<AuditMoneyLocation, string> = {
  DRAWER: 'text-emerald-400',
  BANK: 'text-blue-400',
  WALLET: 'text-violet-400',
  HELD_UP: 'text-amber-400',
};

const CATEGORY_OPTIONS: Array<{ value: LocationHistoryCategoryFilter; label: string }> = [
  { value: 'ALL', label: 'All Categories' },
  { value: 'PURCHASES', label: 'Purchases & Settlements' },
  { value: 'SALES', label: 'Sales & Credit Collections' },
  { value: 'EXPENSES', label: 'Expenses & Spoilage Fees' },
  { value: 'TRANSFERS', label: 'Internal Transfers' },
  { value: 'LOANS', label: 'Loans & Held Up' },
  { value: 'CAPITAL', label: 'Capital & Profit Payouts' },
  { value: 'ADVANCES', label: 'Buyer Advances' },
  { value: 'OVERRIDES_RESETS', label: 'Overrides & Resets' },
];

export const LocationHistoryModal: React.FC<LocationHistoryModalProps> = ({
  isOpen,
  initialLocation = 'ALL',
  onClose,
  onOpenLocationTransfer,
}) => {
  const {
    moneyLocationHistory,
    drawerCash,
    bankBalance,
    walletBalance,
    heldUpBalance,
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    lentLoans,
    todayDate,
  } = useChili();

  const [activeLocation, setActiveLocation] = useState<AuditMoneyLocation | 'ALL'>(initialLocation);
  const [directionFilter, setDirectionFilter] = useState<LocationHistoryDirectionFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<LocationHistoryCategoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [copyFeedback, setCopyFeedback] = useState<'TEXT' | 'JSON' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveLocation(initialLocation);
    setDirectionFilter('ALL');
    setCategoryFilter('ALL');
    setSearchQuery('');
    setCopyFeedback(null);
  }, [isOpen, initialLocation]);

  const countsByLocation = useMemo(() => {
    const counts: Record<AuditMoneyLocation | 'ALL', number> = {
      ALL: moneyLocationHistory.length,
      DRAWER: 0,
      BANK: 0,
      WALLET: 0,
      HELD_UP: 0,
    };
    for (const entry of moneyLocationHistory) {
      if (entry.location in counts) {
        counts[entry.location] += 1;
      }
    }
    return counts;
  }, [moneyLocationHistory]);

  const filteredEntries = useMemo(
    () =>
      filterLocationHistory(moneyLocationHistory, {
        location: activeLocation,
        direction: directionFilter,
        category: categoryFilter,
        searchQuery,
      }),
    [moneyLocationHistory, activeLocation, directionFilter, categoryFilter, searchQuery]
  );

  const stats = useMemo(
    () => summarizeLocationHistoryStats(filteredEntries),
    [filteredEntries]
  );

  const activeScopeSummary = useMemo(() => {
    if (activeLocation === 'HELD_UP') {
      const activeLent = lentLoans.filter((l) => l.status === 'ACTIVE').length;
      return {
        label: 'Held Up',
        balance: heldUpBalance,
        ownCash: 0,
        loanMoney: 0,
        buyerAdvance: 0,
        subLabel: `${activeLent} active lent ${activeLent === 1 ? 'loan' : 'loans'}`,
      };
    }

    if (activeLocation === 'ALL') {
      const totalLiquid = drawerCash + bankBalance + walletBalance;
      const totalLoan =
        (loanCashByLocation.DRAWER || 0) +
        (loanCashByLocation.BANK || 0) +
        (loanCashByLocation.WALLET || 0);
      const totalAdv =
        (buyerAdvanceCashByLocation.DRAWER || 0) +
        (buyerAdvanceCashByLocation.BANK || 0) +
        (buyerAdvanceCashByLocation.WALLET || 0);
      const totalOwn =
        getOwnCashAtLocation(drawerCash, loanCashByLocation.DRAWER || 0, buyerAdvanceCashByLocation.DRAWER || 0) +
        getOwnCashAtLocation(bankBalance, loanCashByLocation.BANK || 0, buyerAdvanceCashByLocation.BANK || 0) +
        getOwnCashAtLocation(walletBalance, loanCashByLocation.WALLET || 0, buyerAdvanceCashByLocation.WALLET || 0);
      return {
        label: 'All Locations',
        balance: totalLiquid + heldUpBalance,
        ownCash: totalOwn,
        loanMoney: totalLoan,
        buyerAdvance: totalAdv,
        subLabel: `Liquid ${formatCurrency(totalLiquid)} · Held Up ${formatCurrency(heldUpBalance)}`,
      };
    }

    const total =
      activeLocation === 'DRAWER'
        ? drawerCash
        : activeLocation === 'BANK'
        ? bankBalance
        : walletBalance;
    const loan = loanCashByLocation[activeLocation] || 0;
    const adv = buyerAdvanceCashByLocation[activeLocation] || 0;
    const own = getOwnCashAtLocation(total, loan, adv);

    return {
      label: MONEY_LOCATION_LABELS[activeLocation],
      balance: total,
      ownCash: own,
      loanMoney: loan,
      buyerAdvance: adv,
      subLabel: null,
    };
  }, [
    activeLocation,
    drawerCash,
    bankBalance,
    walletBalance,
    heldUpBalance,
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    lentLoans,
  ]);

  if (!isOpen) return null;

  const hasActiveFilters =
    directionFilter !== 'ALL' || categoryFilter !== 'ALL' || searchQuery.trim().length > 0;

  const copyToClipboard = async (text: string, kind: 'TEXT' | 'JSON') => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopyFeedback(kind);
      window.setTimeout(() => setCopyFeedback(null), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleCopyText = () => {
    const text = formatLocationHistoryAsText(filteredEntries, activeScopeSummary.label);
    void copyToClipboard(text, 'TEXT');
  };

  const handleCopyJson = () => {
    const json = exportLocationHistoryJsonString(filteredEntries, activeLocation);
    void copyToClipboard(json, 'JSON');
  };

  const handleDownloadJson = () => {
    const json = exportLocationHistoryJsonString(filteredEntries, activeLocation);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const scopeSlug = activeLocation.toLowerCase().replace('_', '-');
    a.href = url;
    a.download = `chilli-location-history-${scopeSlug}-${todayDate}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const ActiveIcon =
    activeLocation === 'ALL' ? History : LOCATION_ICONS[activeLocation];

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-history-modal-title"
      data-testid="location-history-modal"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 sm:px-5 border-b border-slate-800 flex items-start sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                <ActiveIcon
                  className={`w-4 h-4 ${
                    activeLocation === 'ALL'
                      ? 'text-emerald-400'
                      : LOCATION_ACCENT[activeLocation]
                  }`}
                />
              </div>
              <div className="min-w-0">
                <h3
                  id="location-history-modal-title"
                  className="font-bold text-white text-base sm:text-lg truncate"
                >
                  Money Location History
                </h3>
                <p className="text-xs text-slate-400 truncate">
                  {activeScopeSummary.label} · Step-by-step audit trail of balance &amp; split changes
                </p>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-1.5 sm:shrink-0">
              <button
                type="button"
                data-testid="location-history-copy-text"
                onClick={handleCopyText}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copyFeedback === 'TEXT' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>{copyFeedback === 'TEXT' ? 'Copied Text' : 'Copy Text'}</span>
              </button>
              <button
                type="button"
                data-testid="location-history-copy-json"
                onClick={handleCopyJson}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copyFeedback === 'JSON' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>{copyFeedback === 'JSON' ? 'Copied JSON' : 'Copy JSON'}</span>
              </button>
              <button
                type="button"
                data-testid="location-history-export-json"
                onClick={handleDownloadJson}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close money location history dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Location Switcher & Live Snapshot Strip */}
        <div className="px-4 py-3 sm:px-5 bg-slate-950/70 border-b border-slate-800 space-y-3 shrink-0">
          <div className="flex items-center flex-wrap gap-1.5">
            <button
              type="button"
              data-testid="history-scope-ALL"
              onClick={() => setActiveLocation('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeLocation === 'ALL'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              All Locations ({countsByLocation.ALL})
            </button>
            {ALL_AUDIT_MONEY_LOCATIONS.map((loc) => (
              <button
                key={loc}
                type="button"
                data-testid={`history-scope-${loc}`}
                onClick={() => setActiveLocation(loc)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeLocation === loc
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {AUDIT_LOCATION_LABELS[loc]} ({countsByLocation[loc]})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <div>
                <span className="text-[11px] text-slate-400 mr-2">
                  Current {activeScopeSummary.label} Balance:
                </span>
                <span
                  data-testid="history-live-balance"
                  className={`text-base sm:text-lg font-bold font-mono tabular-nums ${
                    activeLocation === 'ALL'
                      ? 'text-white'
                      : LOCATION_ACCENT[activeLocation]
                  }`}
                >
                  {formatCurrency(activeScopeSummary.balance)}
                </span>
              </div>

              {activeScopeSummary.subLabel ? (
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {activeScopeSummary.subLabel}
                </span>
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-300">
                  <span>
                    Own Cash: <strong className="text-white">{formatCurrency(activeScopeSummary.ownCash)}</strong>
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className={activeScopeSummary.loanMoney > 0 ? 'text-amber-300' : 'text-slate-400'}>
                    Loan Money: <strong>{formatCurrency(activeScopeSummary.loanMoney)}</strong>
                  </span>
                  {activeScopeSummary.buyerAdvance > 0 && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-cyan-300">
                        Buyer Adv: <strong>{formatCurrency(activeScopeSummary.buyerAdvance)}</strong>
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {onOpenLocationTransfer &&
              (activeLocation === 'DRAWER' ||
                activeLocation === 'BANK' ||
                activeLocation === 'WALLET') && (
                <button
                  type="button"
                  onClick={() => onOpenLocationTransfer(activeLocation)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Send / Fill {AUDIT_LOCATION_LABELS[activeLocation]}</span>
                </button>
              )}
          </div>
        </div>

        {/* Filters & Summary Bar */}
        <div className="px-4 py-2.5 sm:px-5 border-b border-slate-800 bg-slate-900 space-y-2.5 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
            {/* Direction filter */}
            <div className="sm:col-span-4 flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
              {(['ALL', 'INFLOW', 'OUTFLOW'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  data-testid={`history-dir-${dir}`}
                  onClick={() => setDirectionFilter(dir)}
                  className={`flex-1 px-2 py-1 rounded text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    directionFilter === dir
                      ? dir === 'INFLOW'
                        ? 'bg-emerald-600 text-white'
                        : dir === 'OUTFLOW'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {dir === 'ALL' ? 'All' : dir === 'INFLOW' ? 'Inflows (+)' : 'Outflows (-)'}
                </button>
              ))}
            </div>

            {/* Category filter */}
            <div className="sm:col-span-4">
              <label htmlFor="location-history-category" className="sr-only">
                Filter by category
              </label>
              <select
                id="location-history-category"
                data-testid="history-category-select"
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as LocationHistoryCategoryFilter)
                }
                className="w-full px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Search input */}
            <div className="sm:col-span-4 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="location-history-search" className="sr-only">
                Search location history
              </label>
              <input
                id="location-history-search"
                data-testid="history-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search note, action, party, ID..."
                className="w-full pl-8 pr-7 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search query"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div
            data-testid="history-filtered-stats"
            className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Entries: <strong className="text-white">{stats.count}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-700">·</span>
              <span>
                Inflows: <strong className="text-emerald-400">+{formatCurrency(stats.totalInflow)}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-700">·</span>
              <span>
                Outflows: <strong className="text-rose-400">-{formatCurrency(stats.totalOutflow)}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-700">·</span>
              <span>
                Net:{' '}
                <strong
                  className={
                    stats.netDelta > 0
                      ? 'text-emerald-400'
                      : stats.netDelta < 0
                      ? 'text-rose-400'
                      : 'text-slate-200'
                  }
                >
                  {formatSignedRupees(stats.netDelta)}
                </strong>
              </span>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setDirectionFilter('ALL');
                  setCategoryFilter('ALL');
                  setSearchQuery('');
                }}
                className="text-xs font-sans font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>

        {/* Chronological Entries */}
        <div
          data-testid="location-history-list"
          className="flex-1 overflow-y-auto px-4 py-3 sm:px-5 space-y-2"
        >
          {filteredEntries.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-800 rounded-xl space-y-2">
              <p className="text-sm font-medium text-slate-300">
                {moneyLocationHistory.length === 0
                  ? 'No location balance changes recorded yet.'
                  : hasActiveFilters
                  ? 'No location history entries match the selected filters.'
                  : `No changes recorded for ${activeScopeSummary.label} yet.`}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Every purchase, sale, expense, transfer, loan movement, buyer advance, edit reversal, or manual override is logged here automatically with exact before and after balances.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setDirectionFilter('ALL');
                    setCategoryFilter('ALL');
                    setSearchQuery('');
                  }}
                  className="mt-2 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const isInflow = entry.amountDelta > 0;
              const isOutflow = entry.amountDelta < 0;
              const deltaClass = isInflow
                ? 'text-emerald-400'
                : isOutflow
                ? 'text-rose-400'
                : 'text-slate-300';

              const splitBeforeAfterParts: string[] = [];
              if (
                entry.location !== 'HELD_UP' &&
                typeof entry.ownCashDelta === 'number' &&
                Math.abs(entry.ownCashDelta) >= 0.01 &&
                typeof entry.ownCashBefore === 'number' &&
                typeof entry.ownCashAfter === 'number'
              ) {
                splitBeforeAfterParts.push(
                  `Own Cash ${formatCurrency(entry.ownCashBefore)} → ${formatCurrency(entry.ownCashAfter)}`
                );
              }
              if (
                entry.location !== 'HELD_UP' &&
                typeof entry.loanMoneyDelta === 'number' &&
                Math.abs(entry.loanMoneyDelta) >= 0.01 &&
                typeof entry.loanMoneyBefore === 'number' &&
                typeof entry.loanMoneyAfter === 'number'
              ) {
                splitBeforeAfterParts.push(
                  `Loan Money ${formatCurrency(entry.loanMoneyBefore)} → ${formatCurrency(entry.loanMoneyAfter)}`
                );
              }
              if (
                entry.location !== 'HELD_UP' &&
                typeof entry.buyerAdvanceDelta === 'number' &&
                Math.abs(entry.buyerAdvanceDelta) >= 0.01 &&
                typeof entry.buyerAdvanceBefore === 'number' &&
                typeof entry.buyerAdvanceAfter === 'number'
              ) {
                splitBeforeAfterParts.push(
                  `Buyer Adv ${formatCurrency(entry.buyerAdvanceBefore)} → ${formatCurrency(entry.buyerAdvanceAfter)}`
                );
              }

              return (
                <div
                  key={entry.id}
                  data-testid={`location-history-row-${entry.location}`}
                  className="bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                          {entry.date} · {entry.time}
                        </span>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className={`font-semibold ${LOCATION_ACCENT[entry.location]}`}>
                            {AUDIT_LOCATION_LABELS[entry.location]}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="font-semibold text-white">{entry.actionLabel}</span>
                        </span>
                        {(entry.linkedLabel || entry.linkedId) && (
                          <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                            <span aria-hidden="true" className="text-slate-600 shrink-0">·</span>
                            <span className="text-slate-300 truncate max-w-[220px] sm:max-w-[260px]">
                              {entry.linkedLabel || entry.linkedId}
                            </span>
                          </span>
                        )}
                      </div>
                      {entry.description && (
                        <p className="text-xs text-slate-300 break-words">
                          {entry.description}
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        data-testid={`location-history-delta`}
                        className={`text-sm sm:text-base font-bold font-mono tabular-nums ${deltaClass}`}
                      >
                        {formatSignedRupees(entry.amountDelta)}
                      </div>
                    </div>
                  </div>

                  <div className="pt-1.5 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums">
                    <div className="text-slate-300">
                      <span className="text-slate-500 mr-1.5">Balance:</span>
                      <span>{formatCurrency(entry.balanceBefore)}</span>
                      <span className="mx-1.5 text-slate-500">→</span>
                      <strong className="text-white">{formatCurrency(entry.balanceAfter)}</strong>
                    </div>

                    <div className="text-slate-400 break-words">
                      {entry.cashSplitSummary && (
                        <span className="text-slate-200">{entry.cashSplitSummary}</span>
                      )}
                      {splitBeforeAfterParts.length > 0 && (
                        <span className="text-slate-500 ml-2">
                          ({splitBeforeAfterParts.join(' · ')})
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
