import React, { useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight, calculateVarietyStockValue } from '../utils/tradingMath';
import { calculateDepositedBaseCapital } from '../utils/treasuryMath';
import {
  PREVIOUS_DAYS_PROFIT_OPTIONS,
  PreviousDaysProfitPreset,
  filterPreviousDaysProfitBreakdown,
} from '../utils/dateRanges';
import {
  ShieldAlert,
  TrendingUp,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Warehouse,
  Wallet,
  Users,
  Scale,
  ChevronDown,
  ChevronUp,
  Layers,
  Calendar,
} from 'lucide-react';
import { classifyStockItemKind } from '../utils/stockDisplay';

interface CapitalShieldProps {
  onNavigateToCredits: () => void;
  onNavigateToStock: () => void;
  onNavigateToRegister: () => void;
  onNavigateToProfits: () => void;
}

export const CapitalShield: React.FC<CapitalShieldProps> = ({
  onNavigateToCredits,
  onNavigateToStock,
  onNavigateToRegister,
  onNavigateToProfits,
}) => {
  const {
    totalWorkingCapital,
    workingCapitalBreakdown,
    totalLiquidCash,
    drawerCash,
    bankBalance,
    walletBalance,
    heldUpBalance,
    inventoryValue,
    uncollectedCredits,
    totalFarmerPayables,
    totalBagsInStock,
    totalKgInStock,
    creditAging,
    capitalMeltRisk,
    todayStats,
    todayDate,
    varieties,
    stockLots,
    developerOverrides,
    totalCapitalWithdrawals,
    netDepositedBaseCapital,
    unspentBuyerAdvances,
  } = useChili();

  const [isCapitalExpanded, setIsCapitalExpanded] = useState(false);
  const [prevProfitPreset, setPrevProfitPreset] = useState<PreviousDaysProfitPreset>('ALL_TIME');
  const [prevCustomStart, setPrevCustomStart] = useState<string>('');
  const [prevCustomEnd, setPrevCustomEnd] = useState<string>('');

  const hasBaseCapitalOverride =
    developerOverrides.enabled &&
    typeof developerOverrides.baseCapitalOverride === 'number' &&
    Number.isFinite(developerOverrides.baseCapitalOverride);
  const displayBaseCapital = hasBaseCapitalOverride
    ? developerOverrides.baseCapitalOverride!
    : netDepositedBaseCapital;

  const hasPrevProfitOverride =
    developerOverrides.enabled &&
    typeof developerOverrides.previousDaysProfitOverride === 'number' &&
    Number.isFinite(developerOverrides.previousDaysProfitOverride);

  const filteredPrevProfit = filterPreviousDaysProfitBreakdown(
    workingCapitalBreakdown.previousDaysBreakdown,
    prevProfitPreset,
    todayDate,
    prevCustomStart,
    prevCustomEnd
  );

  const displayPreviousDaysNetProfit =
    prevProfitPreset === 'ALL_TIME'
      ? workingCapitalBreakdown.previousDaysNetProfit
      : filteredPrevProfit.totalNetProfit;
  const displayPreviousDaysCount =
    prevProfitPreset === 'ALL_TIME'
      ? workingCapitalBreakdown.previousDaysCount
      : filteredPrevProfit.daysCount;

  // Percentage shares of working capital (kept strictly intact)
  const cashShare = totalWorkingCapital > 0 ? (totalLiquidCash / totalWorkingCapital) * 100 : 0;
  const stockShare = totalWorkingCapital > 0 ? (inventoryValue / totalWorkingCapital) * 100 : 0;
  const creditShare = totalWorkingCapital > 0 ? (uncollectedCredits / totalWorkingCapital) * 100 : 0;

  const priorProfitPositive = displayPreviousDaysNetProfit >= 0;

  return (
    <div className="space-y-4">
      {/* Capital Shield Hero Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 shadow-xl relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
              <span>Live Business Net Working Capital</span>
            </div>
            <div className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight font-mono tabular-nums whitespace-nowrap">
              {formatCurrency(totalWorkingCapital)}
            </div>
            <div
              data-testid="hero-base-capital"
              className="mt-2 flex flex-wrap items-center gap-1.5 text-sm sm:text-base font-semibold text-slate-200"
            >
              <span className="text-slate-300">Base Capital:</span>
              <span className="font-mono font-bold text-white tabular-nums">
                {formatCurrency(displayBaseCapital)}
              </span>
              {hasBaseCapitalOverride && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-semibold text-amber-300">
                  Override
                </span>
              )}
              {totalCapitalWithdrawals > 0 && !hasBaseCapitalOverride && (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] font-mono text-amber-300">
                  Returned: -{formatCurrency(totalCapitalWithdrawals)}
                </span>
              )}
              {unspentBuyerAdvances > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-cyan-950/60 border border-cyan-700/50 text-[11px] font-mono text-cyan-300">
                  Buyer Adv Held: {formatCurrency(unspentBuyerAdvances)}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsCapitalExpanded((prev) => !prev)}
              aria-expanded={isCapitalExpanded}
              aria-controls="working-capital-breakdown"
              data-testid="working-capital-toggle"
              className="mt-2.5 group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-emerald-300 whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 cursor-pointer"
            >
              <span>{isCapitalExpanded ? 'Hide Breakdown' : 'View Breakdown'}</span>
              {isCapitalExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {/* Previous Days' Profit Callout + Timeframe Switcher */}
            <div
              data-testid="previous-days-profit-callout"
              className="mt-2.5 space-y-2 text-xs sm:text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-medium ${
                      priorProfitPositive
                        ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                        : 'bg-rose-950/60 border-rose-700/60 text-rose-300'
                    }`}
                  >
                    <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Includes{' '}
                      <strong
                        data-testid="previous-days-profit-value"
                        className="font-mono tabular-nums font-bold"
                      >
                        {formatCurrency(displayPreviousDaysNetProfit)}
                      </strong>{' '}
                      profit from previous days
                      {prevProfitPreset !== 'ALL_TIME' && (
                        <span className="ml-1 text-[11px] opacity-85">
                          ({displayPreviousDaysCount}{' '}
                          {displayPreviousDaysCount === 1 ? 'day' : 'days'})
                        </span>
                      )}
                    </span>
                    {prevProfitPreset === 'ALL_TIME' && hasPrevProfitOverride && (
                      <span
                        data-testid="previous-days-override-breakdown"
                        className="ml-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-mono font-semibold"
                      >
                        Baseline {formatCurrency(workingCapitalBreakdown.baselineProfitOverride)} + Live{' '}
                        {workingCapitalBreakdown.livePreviousDaysNetProfit >= 0 ? '+' : ''}
                        {formatCurrency(workingCapitalBreakdown.livePreviousDaysNetProfit)}
                      </span>
                    )}
                  </span>
                  {workingCapitalBreakdown.todayNetProfit !== 0 && (
                    <span className="text-xs text-slate-300 font-mono tabular-nums">
                      Today ({todayDate}):{' '}
                      <strong
                        className={
                          workingCapitalBreakdown.todayNetProfit >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }
                      >
                        {workingCapitalBreakdown.todayNetProfit >= 0 ? '+' : ''}
                        {formatCurrency(workingCapitalBreakdown.todayNetProfit)}
                      </strong>
                    </span>
                  )}
                  {(hasPrevProfitOverride || workingCapitalBreakdown.previousDaysCount > 0) && (
                    <span
                      data-testid="hero-total-earned-profit"
                      className="text-xs text-emerald-300/90 font-mono tabular-nums"
                    >
                      All-Time Earned:{' '}
                      <strong>
                        {workingCapitalBreakdown.totalEarnedNetProfit >= 0 ? '+' : ''}
                        {formatCurrency(workingCapitalBreakdown.totalEarnedNetProfit)}
                      </strong>
                    </span>
                  )}
                  {workingCapitalBreakdown.totalPaidOut > 0 && (
                    <span className="text-xs text-amber-300 font-mono tabular-nums">
                      Payouts taken: -{formatCurrency(workingCapitalBreakdown.totalPaidOut)}
                    </span>
                  )}
                </div>

                {/* Compact Timeframe Filter on the right end */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <select
                    aria-label="Previous days profit timeframe"
                    data-testid="prev-days-profit-filter"
                    value={prevProfitPreset}
                    onChange={(e) =>
                      setPrevProfitPreset(e.target.value as PreviousDaysProfitPreset)
                    }
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-xs font-semibold text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-400 cursor-pointer"
                  >
                    {PREVIOUS_DAYS_PROFIT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {prevProfitPreset === 'CUSTOM' && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                  <label className="flex items-center gap-1.5 text-slate-400">
                    <span>From:</span>
                    <input
                      type="date"
                      aria-label="Previous days profit start date"
                      data-testid="prev-days-custom-start"
                      value={prevCustomStart}
                      max={todayDate}
                      onChange={(e) => setPrevCustomStart(e.target.value)}
                      className="px-2 py-1 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-400">
                    <span>To:</span>
                    <input
                      type="date"
                      aria-label="Previous days profit end date"
                      data-testid="prev-days-custom-end"
                      value={prevCustomEnd}
                      max={todayDate}
                      onChange={(e) => setPrevCustomEnd(e.target.value)}
                      className="px-2 py-1 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono"
                    />
                  </label>
                  {(prevCustomStart || prevCustomEnd) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPrevCustomStart('');
                        setPrevCustomEnd('');
                      }}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Expandable Working Capital Composition & Profit Origin Panel */}
        {isCapitalExpanded && (
          <div
            id="working-capital-breakdown"
            data-testid="working-capital-breakdown"
            className="mt-4 p-3.5 sm:p-4 bg-slate-950/90 border border-slate-700/80 rounded-xl space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400 shrink-0" />
                <h2 className="text-sm font-bold text-white">
                  What Makes Up {formatCurrency(workingCapitalBreakdown.totalWorkingCapital)}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsCapitalExpanded(false)}
                className="self-start sm:self-auto px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-300 cursor-pointer"
              >
                Collapse
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Column 1: Asset Breakdown (Cash + Held Up + Stock + Buyer Credits) */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    1. Where Your Capital Sits (Assets)
                  </div>

                  {/* Cash Liquid */}
                  <div className="p-3 rounded-lg bg-slate-800/50 border border-slate-700/50 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold text-emerald-400">
                      <span>Cash Liquid Total</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(workingCapitalBreakdown.totalLiquidCash)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] text-slate-300 border-t border-slate-700/40">
                      <div>
                        <span className="text-slate-400 block">Drawer</span>
                        <span className="font-mono font-semibold text-white">
                          {formatCurrency(workingCapitalBreakdown.drawerCash)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Bank Account</span>
                        <span className="font-mono font-semibold text-white">
                          {formatCurrency(workingCapitalBreakdown.bankBalance)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Wallet</span>
                        <span className="font-mono font-semibold text-violet-300">
                          {formatCurrency(workingCapitalBreakdown.walletBalance)}
                        </span>
                      </div>
                    </div>
                    {heldUpBalance > 0 && (
                      <div
                        data-testid="breakdown-held-up"
                        className="pt-1.5 mt-1 border-t border-slate-700/40 flex items-center justify-between text-[11px] text-amber-300"
                      >
                        <span>Held Up (Lent Out / Receivable):</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatCurrency(heldUpBalance)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Chilli Stock */}
                  <div className="p-3 rounded-lg bg-slate-800/50 border border-slate-700/50 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold text-amber-400">
                      <span>Chilli Warehouse Stock</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(workingCapitalBreakdown.inventoryValue)}
                      </span>
                    </div>
                    <div className="space-y-1 pt-1 text-[11px] text-slate-300 border-t border-slate-700/40">
                      {varieties.map((v) => {
                        const val = Math.round(calculateVarietyStockValue(v, stockLots));
                        return (
                          <div key={v.id} className="flex items-center justify-between gap-2 min-w-0">
                            <span className="text-slate-400 truncate">
                              {v.name} ({formatWeight(v.netKgInStock)} @ Rs.{' '}
                              {v.avgCostPerKg.toLocaleString('en-LK')}/kg)
                            </span>
                            <span className="font-mono font-semibold text-white shrink-0 tabular-nums">
                              {formatCurrency(val)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Buyer Credits */}
                  <div className="p-3 rounded-lg bg-slate-800/50 border border-slate-700/50 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold text-blue-400">
                      <span>Buyer Credits Receivable</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(workingCapitalBreakdown.uncollectedCredits)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] text-slate-300 border-t border-slate-700/40">
                      <div>
                        <span className="text-slate-400 block">Due Today</span>
                        <span className="font-mono font-semibold text-white">
                          {formatCurrency(creditAging.dueToday)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">1-3 Days</span>
                        <span className="font-mono font-semibold text-white">
                          {formatCurrency(creditAging.withinThreeDays)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Overdue (&gt;3d)</span>
                        <span
                          className={`font-mono font-semibold ${
                            creditAging.fourToSevenDays + creditAging.severeOverdue > 0
                              ? 'text-rose-400'
                              : 'text-white'
                          }`}
                        >
                          {formatCurrency(
                            creditAging.fourToSevenDays + creditAging.severeOverdue
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-800 space-y-1.5">
                  {workingCapitalBreakdown.unspentBuyerAdvances > 0 && (
                    <div className="flex items-center justify-between text-xs text-cyan-300">
                      <span>Less Earmarked Buyer Advance Obligations</span>
                      <span className="font-mono font-semibold tabular-nums">
                        - {formatCurrency(workingCapitalBreakdown.unspentBuyerAdvances)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-300">Total Working Capital</span>
                    <span className="text-white font-mono text-sm tabular-nums">
                      {formatCurrency(workingCapitalBreakdown.totalWorkingCapital)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Column 2: Profit vs Base Capital Origin */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    2. Capital &amp; Previous Days&apos; Profit Origin
                  </div>

                  {/* Base Working Capital */}
                  <div className="p-3 rounded-lg bg-slate-800/50 border border-slate-700/50 flex items-center justify-between">
                    <div className="text-xs font-bold text-slate-200">
                      Base Working Capital
                    </div>
                    <span className="font-mono font-bold text-sm text-white tabular-nums">
                      {formatCurrency(workingCapitalBreakdown.baseWorkingCapital)}
                    </span>
                  </div>

                  {/* Profits from Previous Days */}
                  <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-700/40 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          Profits from Previous Days ({workingCapitalBreakdown.previousDaysCount}{' '}
                          {workingCapitalBreakdown.previousDaysCount === 1 ? 'day' : 'days'})
                        </span>
                      </div>
                      <span
                        className={`font-mono font-bold text-sm tabular-nums ${
                          workingCapitalBreakdown.previousDaysNetProfit >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {workingCapitalBreakdown.previousDaysNetProfit >= 0 ? '+' : ''}
                        {formatCurrency(workingCapitalBreakdown.previousDaysNetProfit)}
                      </span>
                    </div>

                    {hasPrevProfitOverride && (
                      <div className="pt-1.5 border-t border-emerald-800/40 space-y-1 text-[11px]">
                        <div className="flex items-center justify-between text-amber-200">
                          <span>Baseline / Override Profit</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {workingCapitalBreakdown.baselineProfitOverride >= 0 ? '+' : ''}
                            {formatCurrency(workingCapitalBreakdown.baselineProfitOverride)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-emerald-200/90">
                          <span>Live Recorded Prior Days Subtotal</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {workingCapitalBreakdown.livePreviousDaysNetProfit >= 0 ? '+' : ''}
                            {formatCurrency(workingCapitalBreakdown.livePreviousDaysNetProfit)}
                          </span>
                        </div>
                      </div>
                    )}

                    {workingCapitalBreakdown.previousDaysBreakdown.length > 0 ? (
                      <div className="max-h-36 overflow-y-auto space-y-1 pt-1.5 border-t border-emerald-800/40 text-[11px]">
                        {workingCapitalBreakdown.previousDaysBreakdown.map((day) => (
                          <div
                            key={day.date}
                            className="flex items-center justify-between text-slate-300"
                          >
                            <span className="font-mono text-slate-400">
                              {day.date}
                              {day.operatingExpenses > 0 && (
                                <span className="text-rose-300/80 ml-1.5">
                                  (exp -{formatCurrency(day.operatingExpenses)})
                                </span>
                              )}
                              {(day.writeOffLosses || 0) > 0 && (
                                <span className="text-amber-300/80 ml-1.5">
                                  (adj -{formatCurrency(day.writeOffLosses || 0)})
                                </span>
                              )}
                            </span>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                day.netProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {day.netProfit >= 0 ? '+' : ''}
                              {formatCurrency(day.netProfit)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400 pt-1 border-t border-emerald-800/40">
                        {hasPrevProfitOverride
                          ? `No live transactions recorded prior to ${todayDate}; new days will add onto your baseline.`
                          : `No profits recorded on dates prior to ${todayDate}.`}
                      </p>
                    )}
                  </div>

                  {/* Today's Profit & Payouts */}
                  <div className="p-3 rounded-lg bg-slate-800/50 border border-slate-700/50 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">
                        Today&apos;s Net Profit ({todayDate})
                      </span>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          workingCapitalBreakdown.todayNetProfit >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {workingCapitalBreakdown.todayNetProfit >= 0 ? '+' : ''}
                        {formatCurrency(workingCapitalBreakdown.todayNetProfit)}
                      </span>
                    </div>
                    {workingCapitalBreakdown.todayWriteOffLosses > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-amber-300/90">
                        <span>Includes Today Price Adj. / Write-Offs</span>
                        <span className="font-mono font-semibold tabular-nums">
                          -{formatCurrency(workingCapitalBreakdown.todayWriteOffLosses)}
                        </span>
                      </div>
                    )}
                    {workingCapitalBreakdown.totalPaidOut > 0 && (
                      <div className="flex items-center justify-between text-amber-300">
                        <span>Less Owner Profit Payouts Taken</span>
                        <span className="font-mono font-bold tabular-nums">
                          - {formatCurrency(workingCapitalBreakdown.totalPaidOut)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-700/50 text-[11px] font-semibold">
                      <span className="text-slate-400">Retained Profits in Working Capital</span>
                      <span className="font-mono text-emerald-300 tabular-nums">
                        {formatCurrency(workingCapitalBreakdown.retainedProfitsInCapital)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-300">Base Capital + Retained Profits</span>
                    <span className="text-white font-mono text-sm tabular-nums">
                      {formatCurrency(workingCapitalBreakdown.totalWorkingCapital)}
                    </span>
                  </div>
                  {workingCapitalBreakdown.totalFarmerPayables > 0 && (
                    <div className="text-[11px] text-amber-300/90 flex items-center justify-between">
                      <span>Pending Farmer Pay-Later Debt (tracked separately):</span>
                      <span className="font-mono font-semibold">
                        {formatCurrency(workingCapitalBreakdown.totalFarmerPayables)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Farmer Payables Alert if any pending debts */}
        {totalFarmerPayables > 0 && (
          <div className="mt-3 p-2.5 bg-amber-950/40 border border-amber-800/60 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <Scale className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Farmer Payables Owed: {formatCurrency(totalFarmerPayables)}</strong>
              </span>
            </div>
            <button
              onClick={onNavigateToStock}
              className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded font-semibold text-[11px] cursor-pointer shrink-0"
            >
              Review & Settle →
            </button>
          </div>
        )}

        {/* 3-Pillar Visual Ratio Bar */}
        <div className="mt-4 pt-4 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs text-slate-400 mb-2">
            <span>Capital Distribution Ratio</span>
            <span className="font-mono tabular-nums">
              Cash: {cashShare.toFixed(1)}% · Stock: {stockShare.toFixed(1)}% · Credits: {creditShare.toFixed(1)}%
            </span>
          </div>
          <div className="h-3 w-full bg-slate-800 rounded-full overflow-hidden flex">
            <div
              style={{ width: `${Math.max(2, cashShare)}%` }}
              className="bg-emerald-500 h-full transition-all duration-300"
              title={`Cash: ${formatCurrency(totalLiquidCash)}`}
            />
            <div
              style={{ width: `${Math.max(2, stockShare)}%` }}
              className="bg-amber-500 h-full transition-all duration-300"
              title={`Stock: ${formatCurrency(inventoryValue)}`}
            />
            <div
              style={{ width: `${Math.max(2, creditShare)}%` }}
              className="bg-blue-500 h-full transition-all duration-300"
              title={`Credits: ${formatCurrency(uncollectedCredits)}`}
            />
          </div>
        </div>

        {/* The 3 Core Pillars */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Pillar 1: Cash in Drawer & Bank */}
          <div
            onClick={onNavigateToRegister}
            className="bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 rounded-lg p-3.5 cursor-pointer transition-colors group"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                <Wallet className="w-4 h-4" />
                <span>Cash</span>
              </div>
              <span className="text-xs text-slate-400 group-hover:text-white transition-colors">View Drawer →</span>
            </div>
            <div className="mt-2 text-2xl font-bold text-white font-mono tabular-nums">
              {formatCurrency(totalLiquidCash)}
            </div>
            <div className="mt-2 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span>Drawer: <strong className="text-slate-200 font-mono">{formatCurrency(drawerCash)}</strong></span>
              <span>Bank: <strong className="text-slate-200 font-mono">{formatCurrency(bankBalance)}</strong></span>
              <span>Wallet: <strong className="text-violet-300 font-mono">{formatCurrency(walletBalance)}</strong></span>
              {heldUpBalance > 0 && (
                <span>Held Up: <strong className="text-amber-300 font-mono">{formatCurrency(heldUpBalance)}</strong></span>
              )}
            </div>
          </div>

          {/* Pillar 2: Chilli Stock Valuation */}
          <div
            onClick={onNavigateToStock}
            className="bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 rounded-lg p-3.5 cursor-pointer transition-colors group"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
                <Warehouse className="w-4 h-4" />
                <span>Stock</span>
              </div>
              <span className="text-xs text-slate-400 group-hover:text-white transition-colors">View Stock →</span>
            </div>
            <div className="mt-2 text-2xl font-bold text-white font-mono tabular-nums">
              {formatCurrency(inventoryValue)}
            </div>
            <div className="mt-2 text-xs text-slate-400 flex items-center justify-between">
              <span>Total Bags: <strong className="text-slate-200 font-mono">{totalBagsInStock}</strong></span>
              <span>Weight: <strong className="text-slate-200 font-mono">{formatWeight(totalKgInStock)}</strong></span>
            </div>
          </div>

          {/* Pillar 3: Buyer Credit Receivables */}
          <div
            onClick={onNavigateToCredits}
            className="bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 rounded-lg p-3.5 cursor-pointer transition-colors group"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-400">
                <Users className="w-4 h-4" />
                <span>Buyer Credits</span>
              </div>
              <span className="text-xs text-slate-400 group-hover:text-white transition-colors">View Credits →</span>
            </div>
            <div className="mt-2 text-2xl font-bold text-white font-mono tabular-nums">
              {formatCurrency(uncollectedCredits)}
            </div>
            <div className="mt-2 text-xs text-slate-400 flex items-center justify-between">
              <span>Due Today: <strong className="text-slate-200 font-mono">{formatCurrency(creditAging.dueToday)}</strong></span>
              <span className={creditAging.severeOverdue > 0 ? 'text-rose-400 font-semibold' : ''}>
                Overdue: <strong className="font-mono">{formatCurrency(creditAging.severeOverdue)}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Capital Melting Watch Alert Banner */}
      {capitalMeltRisk > 0 && (
        <div className="bg-rose-950/40 border border-rose-800/70 rounded-xl p-3.5 text-rose-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-rose-900/60 rounded-lg shrink-0 text-rose-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold text-white min-w-0">
              Capital Melting Warning: {formatCurrency(capitalMeltRisk)} Delayed in Buyer Credits
            </h2>
          </div>
          <button
            onClick={onNavigateToCredits}
            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-semibold whitespace-nowrap transition-colors shrink-0 cursor-pointer"
          >
            Send Reminders →
          </button>
        </div>
      )}

      {/* Today's Trading & Daily Profit Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Today's Farmer Payouts</span>
            <ArrowDownRight className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-xl font-bold text-white font-mono tabular-nums">
            {formatCurrency(todayStats.farmerPayouts)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Today's Sales Revenue</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-white font-mono tabular-nums">
            {formatCurrency(todayStats.salesGross)}
          </div>
        </div>

        <div
          onClick={onNavigateToProfits}
          className="bg-slate-900 hover:bg-slate-850 border border-slate-800 rounded-xl p-3.5 cursor-pointer transition-colors group"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Today&apos;s Net Profit</span>
            <TrendingUp
              className={`w-4 h-4 group-hover:scale-110 transition-transform ${
                todayStats.netProfit < 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            />
          </div>
          <div
            className={`text-xl font-bold font-mono tabular-nums ${
              todayStats.netProfit < 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {formatCurrency(todayStats.netProfit)}
          </div>
          <div
            className={`text-[11px] mt-1 flex items-center justify-between ${
              todayStats.netProfit < 0 ? 'text-rose-400/80' : 'text-emerald-400/80'
            }`}
          >
            <span>
              {todayStats.expenses > 0
                ? `After ${formatCurrency(todayStats.expenses)} expenses`
                : 'After expenses'}
            </span>
            <span className="text-slate-400 group-hover:text-white">View Tracker →</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Today's Cash Collected</span>
            <Clock className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-xl font-bold text-blue-400 font-mono tabular-nums">
            {formatCurrency(todayStats.cashCollected)}
          </div>
        </div>
      </div>

      {/* Stock Warehouse Overview (Wanni and MICH) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-white">Current Chilli Warehouse Stock</h2>
          <button
            onClick={onNavigateToStock}
            className="text-xs text-red-400 hover:text-red-300 font-medium cursor-pointer"
          >
            Manage Warehouse →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {varieties
            .filter((v) => classifyStockItemKind(v.id, v.name) !== 'OTHER')
            .map((v) => {
            const stockVal = calculateVarietyStockValue(v, stockLots);

            return (
              <div
                key={v.id}
                className="bg-slate-800/60 border border-slate-700/60 rounded-lg p-4 space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold text-white text-base">{v.name}</h3>
                    <p className="text-xs text-slate-400">{v.grade}</p>
                  </div>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-700 text-slate-200">
                    {v.bagsInStock} Bags
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-700/50">
                  <div>
                    <span className="text-slate-400">Net Weight</span>
                    <p className="font-bold text-white font-mono text-sm mt-0.5">
                      {formatWeight(v.netKgInStock)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Cost Basis (WAC)</span>
                    <p className="font-bold text-white font-mono text-sm mt-0.5">
                      Rs. {v.avgCostPerKg.toLocaleString('en-LK')}/kg
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Stock Valuation</span>
                    <p className="font-bold text-amber-400 font-mono text-sm mt-0.5">
                      {formatCurrency(stockVal)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Market Benchmark</span>
                    <p className="font-bold text-emerald-400 font-mono text-sm mt-0.5">
                      Rs. {v.benchmarkMarketRate.toLocaleString('en-LK')}/kg
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
