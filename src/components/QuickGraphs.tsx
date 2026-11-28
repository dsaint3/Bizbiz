import React, { useState, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { exportDailyProfitsCSV, exportWarehouseStockCSV } from '../utils/exportData';
import {
  DATE_RANGE_OPTIONS,
  DateRangePreset,
  filterRecordsByDateRange,
  resolveDateRangeBounds,
} from '../utils/dateRanges';
import {
  TrendingUp,
  BarChart3,
  Calendar,
  Layers,
  ShieldAlert,
  Download,
  Info,
  ChevronDown,
} from 'lucide-react';
import { PriceHistoryView } from './PriceHistoryView';

export const QuickGraphs: React.FC = () => {
  const {
    dailyProfitsHistory,
    todayDate,
    varieties,
    totalWorkingCapital,
    totalLiquidCash,
    drawerCash,
    bankBalance,
    walletBalance,
    inventoryValue,
    uncollectedCredits,
    totalFarmerPayables,
    creditAging,
    shrinkageLogs,
  } = useChili();

  const earliestHistoryDate = useMemo(() => {
    if (dailyProfitsHistory.length === 0) return todayDate;
    return dailyProfitsHistory.reduce(
      (min, item) => (item.date < min ? item.date : min),
      dailyProfitsHistory[0].date
    );
  }, [dailyProfitsHistory, todayDate]);

  const [activeSubTab, setActiveSubTab] = useState<'BUSINESS' | 'PRICES'>('BUSINESS');
  const [timeRange, setTimeRange] = useState<DateRangePreset>('ALL_TIME');
  const [customStartDate, setCustomStartDate] = useState<string>(() => earliestHistoryDate);
  const [customEndDate, setCustomEndDate] = useState<string>(() => todayDate);
  const [hoveredDay, setHoveredDay] = useState<(typeof dailyProfitsHistory)[number] | null>(null);

  const handleRangeChange = (nextRange: DateRangePreset) => {
    setTimeRange(nextRange);
    setHoveredDay(null);
    if (nextRange === 'CUSTOM') {
      if (!customStartDate) setCustomStartDate(earliestHistoryDate);
      if (!customEndDate) setCustomEndDate(todayDate);
    }
  };

  // Resolve active bounds and filter history based on selected date range
  const activeBounds = useMemo(
    () => resolveDateRangeBounds(timeRange, todayDate, customStartDate, customEndDate),
    [timeRange, todayDate, customStartDate, customEndDate]
  );

  const filteredHistory = useMemo(
    () =>
      filterRecordsByDateRange(
        dailyProfitsHistory,
        timeRange,
        todayDate,
        customStartDate,
        customEndDate
      ),
    [dailyProfitsHistory, timeRange, todayDate, customStartDate, customEndDate]
  );

  const activeRangeSummary = useMemo(() => {
    if (timeRange === 'ALL_TIME') return 'All recorded trading days';
    if (activeBounds.startDate && activeBounds.endDate) {
      if (activeBounds.startDate === activeBounds.endDate) {
        return activeBounds.startDate;
      }
      return `${activeBounds.startDate} to ${activeBounds.endDate}`;
    }
    if (activeBounds.startDate) return `From ${activeBounds.startDate}`;
    if (activeBounds.endDate) return `Up to ${activeBounds.endDate}`;
    return 'Custom dates';
  }, [timeRange, activeBounds]);

  // Aggregate stats
  const totalPeriodRevenue = filteredHistory.reduce((acc, d) => acc + d.salesRevenue, 0);
  const totalPeriodProfit = filteredHistory.reduce((acc, d) => acc + d.netDailyProfit, 0);
  const totalPeriodKg = filteredHistory.reduce((acc, d) => acc + d.totalKgSold, 0);
  const avgPeriodMargin = totalPeriodRevenue > 0 ? ((totalPeriodProfit / totalPeriodRevenue) * 100).toFixed(1) : '0';

  // Math for Daily Profit & Revenue Chart
  const maxRevenue = Math.max(...filteredHistory.map((d) => d.salesRevenue), 1);
  const chartHeight = 220;
  const chartWidth = 720;
  const paddingLeft = 60;
  const paddingRight = 30;
  const paddingTop = 20;
  const paddingBottom = 40;
  const innerWidth = chartWidth - paddingLeft - paddingRight;
  const innerHeight = chartHeight - paddingTop - paddingBottom;

  const barWidth = Math.max(16, Math.min(48, (innerWidth / (filteredHistory.length || 1)) * 0.55));

  // Varieties Volume Comparison
  const wanniSoldKg = filteredHistory.reduce((acc, d) => acc + (d.varietyBreakdown?.wanniKg || 0), 0);
  const michSoldKg = filteredHistory.reduce((acc, d) => acc + (d.varietyBreakdown?.michKg || 0), 0);
  const totalVarietySold = wanniSoldKg + michSoldKg;
  const wanniSoldShare = totalVarietySold > 0 ? ((wanniSoldKg / totalVarietySold) * 100).toFixed(1) : '0.0';
  const michSoldShare = totalVarietySold > 0 ? ((michSoldKg / totalVarietySold) * 100).toFixed(1) : '0.0';

  const wanniVariety = varieties.find((v) => v.name === 'Wanni') || varieties[0];
  const michVariety = varieties.find((v) => v.name === 'MICH') || varieties[1];

  // Capital Distribution
  const totalLiquid = totalLiquidCash;
  const cashShare = totalWorkingCapital > 0 ? (totalLiquid / totalWorkingCapital) * 100 : 0;
  const stockShare = totalWorkingCapital > 0 ? (inventoryValue / totalWorkingCapital) * 100 : 0;
  const creditShare = totalWorkingCapital > 0 ? (uncollectedCredits / totalWorkingCapital) * 100 : 0;

  // Credit Aging Distribution
  const totalOverdueCredits = creditAging.fourToSevenDays + creditAging.severeOverdue;
  const creditTotal = uncollectedCredits || 1;
  const currentCreditShare = ((creditAging.withinThreeDays / creditTotal) * 100).toFixed(0);
  const warningCreditShare = ((creditAging.fourToSevenDays / creditTotal) * 100).toFixed(0);
  const severeCreditShare = ((creditAging.severeOverdue / creditTotal) * 100).toFixed(0);

  return (
    <div className="space-y-6">
      {/* Segmented Sub-Tab Toggle: Business Graphs | Price History */}
      <div
        role="tablist"
        aria-label="Graphs view mode"
        className="grid grid-cols-2 gap-1.5 p-1 bg-slate-900 border border-slate-800 rounded-xl max-w-md"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'BUSINESS'}
          data-testid="graphs-subtab-business"
          onClick={() => setActiveSubTab('BUSINESS')}
          className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeSubTab === 'BUSINESS'
              ? 'bg-emerald-500/15 border border-emerald-500/70 text-emerald-300 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Business Graphs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'PRICES'}
          data-testid="graphs-subtab-prices"
          onClick={() => setActiveSubTab('PRICES')}
          className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            activeSubTab === 'PRICES'
              ? 'bg-emerald-500/15 border border-emerald-500/70 text-emerald-300 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Price History
        </button>
      </div>

      {activeSubTab === 'PRICES' ? (
        <PriceHistoryView />
      ) : (
        <>
      {/* Top Header & Date Range Selector */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-emerald-400" />
            <span>Quick Trading Graphs &amp; Performance</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Visual analysis of daily trading profits, chilli volume split (Wanni vs MICH), and working capital security.
          </p>
        </div>

        <div className="flex flex-col items-stretch sm:items-end gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Date Range Dropdown Selector */}
            <div className="relative flex items-center flex-1 sm:flex-initial">
              <Calendar className="w-3.5 h-3.5 text-emerald-400 absolute left-3 pointer-events-none" />
              <select
                aria-label="Graph date range"
                value={timeRange}
                onChange={(e) => handleRangeChange(e.target.value as DateRangePreset)}
                className="w-full sm:w-48 appearance-none bg-slate-900 border border-slate-700 hover:border-emerald-500/60 focus:border-emerald-500 focus:outline-none text-slate-100 text-xs font-semibold rounded-lg pl-8 pr-8 py-2 cursor-pointer transition-colors shadow-sm"
              >
                {DATE_RANGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value} className="bg-slate-900 text-slate-100">
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 pointer-events-none" />
            </div>

            <button
              type="button"
              onClick={() => exportDailyProfitsCSV(filteredHistory.length > 0 ? filteredHistory : dailyProfitsHistory)}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              title="Export Daily Profits to CSV"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
          </div>

          {/* Custom Date Range Inputs */}
          {timeRange === 'CUSTOM' ? (
            <div className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 rounded-lg p-2 text-xs">
              <label className="flex items-center gap-1.5 text-slate-400">
                <span>From</span>
                <input
                  type="date"
                  aria-label="Custom range start date"
                  value={customStartDate}
                  onChange={(e) => {
                    setCustomStartDate(e.target.value);
                    setHoveredDay(null);
                  }}
                  className="bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none rounded-md px-2 py-1 text-xs font-mono text-white"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-400">
                <span>To</span>
                <input
                  type="date"
                  aria-label="Custom range end date"
                  value={customEndDate}
                  onChange={(e) => {
                    setCustomEndDate(e.target.value);
                    setHoveredDay(null);
                  }}
                  className="bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none rounded-md px-2 py-1 text-xs font-mono text-white"
                />
              </label>
            </div>
          ) : (
            <span className="text-[11px] text-slate-400 font-mono">
              Showing: {activeRangeSummary}
            </span>
          )}
        </div>
      </div>

      {/* Aggregate Scoreboard */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Total Net Trading Profit:</span>
          <div
            className={`text-xl sm:text-2xl font-bold font-mono mt-1 tabular-nums ${
              totalPeriodProfit < 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {totalPeriodProfit >= 0
              ? `+${formatCurrency(totalPeriodProfit)}`
              : `-${formatCurrency(Math.abs(totalPeriodProfit))}`}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Average Margin: {avgPeriodMargin}%</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Gross Sales Revenue:</span>
          <div className="text-xl sm:text-2xl font-bold text-white font-mono mt-1 tabular-nums">
            {formatCurrency(totalPeriodRevenue)}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">{filteredHistory.length} trading sessions</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Green Chilli Traded:</span>
          <div className="text-xl sm:text-2xl font-bold text-amber-400 font-mono mt-1 tabular-nums">
            {formatWeight(totalPeriodKg)}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">
            Wanni: {formatWeight(wanniSoldKg)} · MICH: {formatWeight(michSoldKg)}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Live Working Capital:</span>
          <div className="text-xl sm:text-2xl font-bold text-blue-400 font-mono mt-1 tabular-nums">
            {formatCurrency(totalWorkingCapital)}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">
            {totalFarmerPayables > 0 ? `Farmer Debt: Rs. ${totalFarmerPayables.toLocaleString('en-LK')}` : 'Zero farmer liabilities'}
          </span>
        </div>
      </div>

      {/* GRAPH 1: Interactive Daily Profit & Revenue Trajectory */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
              <span>Daily Profit &amp; Revenue Trajectory</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Green bars represent Net Realized Profit; the cyan outline shows Total Sales Revenue for each day.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
              <span className="w-3 h-3 bg-emerald-500 rounded-xs inline-block"></span>
              <span>Net Profit</span>
            </span>
            <span className="flex items-center gap-1.5 text-cyan-400 font-medium">
              <span className="w-3 h-1 bg-cyan-400 inline-block"></span>
              <span>Sales Revenue</span>
            </span>
          </div>
        </div>

        {/* SVG Chart Container or Empty State */}
        {filteredHistory.length === 0 ? (
          <div className="py-12 px-4 text-center bg-slate-950/60 border border-slate-800 rounded-xl space-y-2.5">
            <Calendar className="w-8 h-8 text-slate-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-200">
              No trading sessions recorded in this date range
            </div>
            <p className="text-xs text-slate-400 font-mono">{activeRangeSummary}</p>
            <button
              type="button"
              onClick={() => handleRangeChange('ALL_TIME')}
              className="mt-1 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              Show All Time
            </button>
          </div>
        ) : (
        <div className="w-full overflow-x-auto">
          <div className="min-w-[620px] relative">
            <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="w-full h-auto select-none">
              {/* Horizontal grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = paddingTop + innerHeight * (1 - ratio);
                const valueLabel = Math.round(maxRevenue * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={paddingLeft}
                      y1={y}
                      x2={chartWidth - paddingRight}
                      y2={y}
                      stroke="#334155"
                      strokeDasharray="3 3"
                      strokeOpacity={0.6}
                    />
                    <text
                      x={paddingLeft - 8}
                      y={y + 4}
                      fill="#64748b"
                      fontSize="10"
                      textAnchor="end"
                      fontFamily="monospace"
                    >
                      {valueLabel >= 1000 ? `${(valueLabel / 1000).toFixed(0)}k` : valueLabel}
                    </text>
                  </g>
                );
              })}

              {/* Revenue Trend Line */}
              {filteredHistory.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={0.85}
                  points={filteredHistory
                    .map((d, i) => {
                      const step = innerWidth / (filteredHistory.length || 1);
                      const x = paddingLeft + i * step + step / 2;
                      const y = paddingTop + innerHeight * (1 - d.salesRevenue / maxRevenue);
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
              )}

              {/* Profit Bars and Points */}
              {filteredHistory.map((d, i) => {
                const step = innerWidth / (filteredHistory.length || 1);
                const xCenter = paddingLeft + i * step + step / 2;
                const barX = xCenter - barWidth / 2;
                const isNegativeProfit = d.netDailyProfit < 0;
                const profitHeight = Math.max(
                  4,
                  (Math.max(0, d.netDailyProfit) / maxRevenue) * innerHeight
                );
                const barY = paddingTop + innerHeight - profitHeight;
                const revenueY = paddingTop + innerHeight * (1 - d.salesRevenue / maxRevenue);

                const isHovered = hoveredDay?.date === d.date;

                return (
                  <g
                    key={d.date}
                    className="cursor-pointer transition-all"
                    onMouseEnter={() => setHoveredDay(d)}
                    onMouseLeave={() => setHoveredDay(null)}
                    onClick={() => setHoveredDay(d)}
                  >
                    {/* Background hover highlight */}
                    {isHovered && (
                      <rect
                        x={barX - 6}
                        y={paddingTop}
                        width={barWidth + 12}
                        height={innerHeight}
                        fill="#1e293b"
                        opacity={0.5}
                        rx={6}
                      />
                    )}

                    {/* Net Profit Bar */}
                    <rect
                      x={barX}
                      y={barY}
                      width={barWidth}
                      height={profitHeight}
                      rx={4}
                      fill={
                        isNegativeProfit
                          ? isHovered
                            ? '#fb7185'
                            : '#f43f5e'
                          : isHovered
                          ? '#34d399'
                          : '#10b981'
                      }
                      className="transition-colors"
                    />

                    {/* Revenue Dot */}
                    <circle
                      cx={xCenter}
                      cy={revenueY}
                      r={isHovered ? 5 : 3.5}
                      fill="#22d3ee"
                      stroke="#0f172a"
                      strokeWidth={1.5}
                    />

                    {/* X-axis date label */}
                    <text
                      x={xCenter}
                      y={chartHeight - 12}
                      fill={isHovered ? '#f8fafc' : '#94a3b8'}
                      fontSize="10"
                      textAnchor="middle"
                      fontWeight={isHovered ? 'bold' : 'normal'}
                      fontFamily="monospace"
                    >
                      {d.date.slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Interactive Tooltip Callout */}
            {hoveredDay && (
              <div className="mt-3 p-3 bg-slate-800 border border-slate-700 rounded-lg flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
                <div>
                  <span className="text-slate-400">Date: </span>
                  <span className="text-white font-bold">{hoveredDay.date}</span>
                  <span className="text-slate-500 ml-2">({hoveredDay.salesCount} sale invoices)</span>
                </div>
                <div>
                  <span className="text-slate-400">Revenue: </span>
                  <span className="text-cyan-300 font-bold">{formatCurrency(hoveredDay.salesRevenue)}</span>
                </div>
                <div>
                  <span className="text-slate-400">Net Profit: </span>
                  <span
                    className={`font-bold ${
                      hoveredDay.netDailyProfit < 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {hoveredDay.netDailyProfit >= 0
                      ? `+${formatCurrency(hoveredDay.netDailyProfit)}`
                      : `-${formatCurrency(Math.abs(hoveredDay.netDailyProfit))}`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Margin: </span>
                  <span className="text-amber-300 font-bold">{hoveredDay.profitMarginPercent.toFixed(1)}%</span>
                </div>
                <div>
                  <span className="text-slate-400">Volume: </span>
                  <span className="text-slate-200">{formatWeight(hoveredDay.totalKgSold)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
        )}
      </div>

      {/* 2-COLUMN LAYOUT: Chilli Varieties Volume & Capital Safety */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Variety Volume Comparison (Wanni vs MICH) */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Layers className="w-5 h-5 text-amber-400" />
              <span>Chilli Variety Performance (Wanni vs MICH)</span>
            </h2>
            <button
              onClick={() => exportWarehouseStockCSV(varieties, shrinkageLogs)}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Stock CSV</span>
            </button>
          </div>

          <p className="text-xs text-slate-400">
            Compare trading volume and warehouse inventory between your two primary green chilli varieties.
          </p>

          {/* Volume Bar Comparison */}
          <div className="space-y-4 pt-1">
            {/* Wanni Progress */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-white">Wanni Green Chilli:</span>
                <span className="font-mono text-slate-300">
                  {formatWeight(wanniSoldKg)} sold ({wanniSoldShare}%)
                </span>
              </div>
              <div className="h-3 w-full bg-slate-800 rounded-full overflow-hidden flex">
                <div
                  className="bg-emerald-500 h-full rounded-full transition-all"
                  style={{ width: `${wanniSoldShare}%` }}
                ></div>
              </div>
              <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                <span>In Warehouse: {wanniVariety?.netKgInStock || 0} kg ({wanniVariety?.bagsInStock || 0} bags)</span>
                <span>Avg Cost: Rs. {wanniVariety?.avgCostPerKg || 0}/kg</span>
              </div>
            </div>

            {/* MICH Progress */}
            <div className="space-y-1.5 pt-2">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-white">MICH Hybrid Green Chilli:</span>
                <span className="font-mono text-slate-300">
                  {formatWeight(michSoldKg)} sold ({michSoldShare}%)
                </span>
              </div>
              <div className="h-3 w-full bg-slate-800 rounded-full overflow-hidden flex">
                <div
                  className="bg-amber-500 h-full rounded-full transition-all"
                  style={{ width: `${michSoldShare}%` }}
                ></div>
              </div>
              <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                <span>In Warehouse: {michVariety?.netKgInStock || 0} kg ({michVariety?.bagsInStock || 0} bags)</span>
                <span>Avg Cost: Rs. {michVariety?.avgCostPerKg || 0}/kg</span>
              </div>
            </div>
          </div>

          {/* Variety Summary Footnote */}
          <div className="p-3 bg-slate-800/40 rounded-lg border border-slate-800 text-xs text-slate-400 flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
            <span>
              Both varieties are tracked separately in inventory to prevent blending and ensure proper profit margin calculations on every single weigh-in.
            </span>
          </div>
        </div>

        {/* Working Capital Pillars & Credit Risk */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-xl space-y-4">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-blue-400" />
              <span>Working Capital Distribution & Credit Aging</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Visual guard against capital melt: monitor where your business money is currently parked.
            </p>
          </div>

          {/* 3-Pillar Visual Bar */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Capital Breakdown:</span>
              <span className="font-mono text-slate-400">
                Cash: {cashShare.toFixed(0)}% · Stock: {stockShare.toFixed(0)}% · Credits: {creditShare.toFixed(0)}%
              </span>
            </div>
            <div className="h-3.5 w-full bg-slate-800 rounded-full overflow-hidden flex shadow-inner">
              <div
                style={{ width: `${cashShare}%` }}
                className="bg-emerald-500 h-full transition-all"
                title={`Liquid Cash: ${formatCurrency(totalLiquid)}`}
              />
              <div
                style={{ width: `${stockShare}%` }}
                className="bg-amber-500 h-full transition-all"
                title={`Chilli Stock: ${formatCurrency(inventoryValue)}`}
              />
              <div
                style={{ width: `${creditShare}%` }}
                className="bg-blue-500 h-full transition-all"
                title={`Buyer Credits: ${formatCurrency(uncollectedCredits)}`}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono">
              <div className="p-2 bg-slate-800/50 rounded border border-slate-700/40">
                <span className="text-[10px] text-emerald-400 uppercase font-sans font-semibold block">Liquid Cash</span>
                <span className="text-xs font-bold text-white tabular-nums">{formatCurrency(totalLiquid)}</span>
              </div>
              <div className="p-2 bg-slate-800/50 rounded border border-slate-700/40">
                <span className="text-[10px] text-amber-400 uppercase font-sans font-semibold block">Chilli Stock</span>
                <span className="text-xs font-bold text-white tabular-nums">{formatCurrency(inventoryValue)}</span>
              </div>
              <div className="p-2 bg-slate-800/50 rounded border border-slate-700/40">
                <span className="text-[10px] text-blue-400 uppercase font-sans font-semibold block">Buyer Credits</span>
                <span className="text-xs font-bold text-white tabular-nums">{formatCurrency(uncollectedCredits)}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono text-slate-400 pt-1">
              <div className="bg-slate-950/60 border border-slate-800 rounded px-2.5 py-1.5 flex justify-between gap-1">
                <span className="font-sans">Drawer:</span>
                <span className="text-slate-200 tabular-nums">{formatCurrency(drawerCash)}</span>
              </div>
              <div className="bg-slate-950/60 border border-slate-800 rounded px-2.5 py-1.5 flex justify-between gap-1">
                <span className="font-sans">Bank:</span>
                <span className="text-slate-200 tabular-nums">{formatCurrency(bankBalance)}</span>
              </div>
              <div className="bg-slate-950/60 border border-slate-800 rounded px-2.5 py-1.5 flex justify-between gap-1">
                <span className="font-sans">Wallet:</span>
                <span className="text-violet-300 tabular-nums">{formatCurrency(walletBalance)}</span>
              </div>
            </div>
          </div>

          {/* Credit Aging Risk Stack */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-300 font-semibold">Credit Aging Risk Timeline:</span>
              <span className="font-mono text-rose-400 text-[11px]">
                {totalOverdueCredits > 0 ? `${formatCurrency(totalOverdueCredits)} overdue (>3 days)` : 'All credits fresh'}
              </span>
            </div>

            <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden flex">
              <div
                style={{ width: `${currentCreditShare}%` }}
                className="bg-blue-500 h-full"
                title="Current 1-3 Days"
              />
              <div
                style={{ width: `${warningCreditShare}%` }}
                className="bg-amber-500 h-full"
                title="Warning 4-7 Days"
              />
              <div
                style={{ width: `${severeCreditShare}%` }}
                className="bg-rose-500 h-full"
                title="Severe >7 Days"
              />
            </div>

            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span className="text-blue-300">1-3 Days: {formatCurrency(creditAging.withinThreeDays)}</span>
              <span className="text-amber-300">4-7 Days: {formatCurrency(creditAging.fourToSevenDays)}</span>
              <span className="text-rose-400">7+ Days: {formatCurrency(creditAging.severeOverdue)}</span>
            </div>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
