import React, { useState, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale } from '../types';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { exportDailyProfitsCSV } from '../utils/exportData';
import { ManualProfitCalculatorWindow } from './ManualProfitCalculatorWindow';
import {
  TrendingUp,
  Calendar,
  Search,
  Download,
  Calculator,
  Package,
  FileText,
} from 'lucide-react';

interface DailyProfitsViewProps {
  onOpenReceipt?: (sale: BuyerSale) => void;
}

export const DailyProfitsView: React.FC<DailyProfitsViewProps> = ({ onOpenReceipt }) => {
  const {
    dailyProfitsHistory,
    buyerSales,
    todayDate,
    manualDailyProfits,
    saveManualDailyProfit,
    clearManualDailyProfit,
  } = useChili();

  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [varietyFilter, setVarietyFilter] = useState<'ALL' | 'Wanni' | 'MICH'>('ALL');
  const [showManualWindow, setShowManualWindow] = useState<boolean>(true);

  const filteredHistory = useMemo(() => {
    return dailyProfitsHistory.filter((day) => {
      if (historySearch.trim()) {
        const q = historySearch.toLowerCase();
        if (!day.date.toLowerCase().includes(q)) return false;
      }
      if (varietyFilter === 'Wanni' && day.varietyBreakdown.wanniKg <= 0) return false;
      if (varietyFilter === 'MICH' && day.varietyBreakdown.michKg <= 0) return false;
      return true;
    });
  }, [dailyProfitsHistory, historySearch, varietyFilter]);

  const selectedSummary =
    dailyProfitsHistory.find((d) => d.date === selectedDate) || dailyProfitsHistory[0];

  const selectedDateSales = useMemo(() => {
    if (!selectedSummary) return [];
    return buyerSales.filter((s) => s.date === selectedSummary.date);
  }, [buyerSales, selectedSummary]);

  const savedManualForSelectedDay = selectedSummary
    ? manualDailyProfits[selectedSummary.date]
    : undefined;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Daily Profits & Margins Tracker</h1>
          <p className="text-xs text-slate-400 mt-1">
            Exact lot-by-lot profit breakdown plus a manual profit-per-kilo calculator for Wanni and MICH chilli.
          </p>
        </div>

        {/* Date Selector, Manual Calculator Toggle & Export Button */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-1.5">
            <Calendar className="w-4 h-4 text-emerald-400 ml-2" />
            <select
              aria-label="Select date for daily profits"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-xs text-white font-semibold focus:outline-none pr-3 cursor-pointer"
            >
              {dailyProfitsHistory.map((d) => (
                <option key={d.date} value={d.date} className="bg-slate-900 text-white">
                  {d.date === todayDate ? `Today (${d.date})` : d.date}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowManualWindow((v) => !v)}
            className={`px-3 py-2 border rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              showManualWindow
                ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
            }`}
          >
            <Calculator className="w-4 h-4 text-emerald-400" />
            <span>{showManualWindow ? 'Hide Manual Profit/Kg' : 'Manual Profit/Kg Window'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportDailyProfitsCSV(dailyProfitsHistory)}
            className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Download Daily Profits Spreadsheet (CSV)"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
        </div>
      </div>

      {/* Dedicated Manual Profit per Kilo Calculator Window */}
      {selectedSummary && showManualWindow && (
        <ManualProfitCalculatorWindow
          date={selectedSummary.date}
          isToday={selectedSummary.date === todayDate}
          defaultWanniKg={selectedSummary.varietyBreakdown.wanniKg}
          defaultMichKg={selectedSummary.varietyBreakdown.michKg}
          operatingExpenses={selectedSummary.operatingExpenses}
          autoNetProfit={selectedSummary.netDailyProfit}
          savedEntry={savedManualForSelectedDay}
          onSave={saveManualDailyProfit}
          onClear={clearManualDailyProfit}
        />
      )}

      {/* Selected Day Primary Performance Card */}
      {selectedSummary && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-5 border-b border-slate-800 gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span>
                  Exact Stock-Lot Profit for {selectedSummary.date === todayDate ? 'Today' : selectedSummary.date}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-3 mt-1.5">
                <span className="text-3xl sm:text-4xl font-extrabold text-emerald-400 font-mono tabular-nums">
                  {formatCurrency(selectedSummary.netDailyProfit)}
                </span>
                <span className="text-xs px-2.5 py-1 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-800 font-semibold">
                  {selectedSummary.profitMarginPercent}% Net Margin
                </span>
                {savedManualForSelectedDay && (
                  <span className="text-xs px-2.5 py-1 rounded bg-blue-950/70 text-blue-300 border border-blue-800 font-mono font-semibold">
                    Saved Manual Profit: {formatCurrency(savedManualForSelectedDay.netManualProfit)}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1.5 font-mono">
                Formula: (Sales Revenue {formatCurrency(selectedSummary.salesRevenue)} − Exact Batch Cost{' '}
                {formatCurrency(selectedSummary.costOfGoodsSold)}) − Expenses{' '}
                {formatCurrency(selectedSummary.operatingExpenses)} ={' '}
                <strong className="text-emerald-400">{formatCurrency(selectedSummary.netDailyProfit)}</strong>
              </p>
            </div>

            <div className="text-right shrink-0 bg-slate-800/60 p-3.5 rounded-lg border border-slate-700/60">
              <span className="text-xs text-slate-400">Volume Sold:</span>
              <div className="text-base font-bold text-white font-mono mt-0.5">
                {selectedSummary.totalBagsSold} Bags ({formatWeight(selectedSummary.totalKgSold)})
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {selectedSummary.salesCount} Invoices Billed
              </div>
            </div>
          </div>

          {/* 4-Column Mathematical Equation */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-800/40 border border-slate-700/50 rounded-lg p-3.5">
              <span className="text-xs text-slate-400">1. Sales Revenue:</span>
              <div className="text-lg font-bold text-white font-mono mt-1 tabular-nums">
                {formatCurrency(selectedSummary.salesRevenue)}
              </div>
              <span className="text-[11px] text-slate-500 mt-0.5 block">Total billed to buyers</span>
            </div>

            <div className="bg-slate-800/40 border border-slate-700/50 rounded-lg p-3.5">
              <span className="text-xs text-slate-400">2. Exact Purchase Cost:</span>
              <div className="text-lg font-bold text-slate-300 font-mono mt-1 tabular-nums">
                -{formatCurrency(selectedSummary.costOfGoodsSold)}
              </div>
              <span className="text-[11px] text-slate-500 mt-0.5 block">From exact stock lots sold</span>
            </div>

            <div className="bg-slate-800/40 border border-slate-700/50 rounded-lg p-3.5">
              <span className="text-xs text-slate-400">3. Gross Trade Profit:</span>
              <div className="text-lg font-bold text-emerald-400 font-mono mt-1 tabular-nums">
                +{formatCurrency(selectedSummary.grossProfit)}
              </div>
              <span className="text-[11px] text-slate-500 mt-0.5 block">
                {selectedSummary.totalKgSold > 0
                  ? `Avg Rs. ${Math.round(selectedSummary.grossProfit / selectedSummary.totalKgSold)}/kg gross`
                  : 'Before operating costs'}
              </span>
            </div>

            <div className="bg-slate-800/40 border border-slate-700/50 rounded-lg p-3.5">
              <span className="text-xs text-slate-400">4. Operating Expenses:</span>
              <div className="text-lg font-bold text-rose-400 font-mono mt-1 tabular-nums">
                -{formatCurrency(selectedSummary.operatingExpenses)}
              </div>
              <span className="text-[11px] text-slate-500 mt-0.5 block">Labor, scale, tea, freight</span>
            </div>
          </div>

          {/* Crystal-Clear Sale-by-Sale & Stock-Lot Calculation Table */}
          <div className="pt-4 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                <Package className="w-4 h-4 text-emerald-400" />
                <span>How {selectedSummary.date === todayDate ? "Today's" : `${selectedSummary.date}'s`} Profit Was Calculated (Sale by Sale)</span>
              </h3>
              <span className="text-[11px] text-slate-400">
                Profit = Weight × (Sell Price − Batch Buy Price)
              </span>
            </div>

            {selectedDateSales.length === 0 ? (
              <div className="p-4 rounded-lg bg-slate-800/30 border border-slate-800 text-xs text-slate-500 text-center">
                No sales invoices recorded on {selectedSummary.date}.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-800/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="px-3.5 py-2.5">Invoice & Buyer</th>
                      <th className="px-3.5 py-2.5">Variety & Purchase Stock Batch</th>
                      <th className="px-3.5 py-2.5 text-right">Weight</th>
                      <th className="px-3.5 py-2.5 text-right">Buy / kg</th>
                      <th className="px-3.5 py-2.5 text-right">Sell / kg</th>
                      <th className="px-3.5 py-2.5 text-right">Profit / kg</th>
                      <th className="px-3.5 py-2.5 text-right">Exact Profit</th>
                      {onOpenReceipt && <th className="px-3.5 py-2.5 text-right">Receipt</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {selectedDateSales.flatMap((sale) => {
                      const items =
                        sale.items && sale.items.length > 0
                          ? sale.items
                          : [
                              {
                                varietyId: sale.varietyId,
                                varietyName: sale.varietyName,
                                bagsCount: sale.bagsCount,
                                netWeightKg: sale.netWeightKg,
                                ratePerKg: sale.ratePerKg,
                                costBasisPerKg: sale.costBasisPerKg,
                                lineTotal: sale.totalAmount,
                                lineGrossProfit: sale.grossProfit,
                                lotAllocations: undefined,
                              },
                            ];

                      return items.map((item, idx) => {
                        const profitPerKg =
                          item.netWeightKg > 0
                            ? Math.round((item.lineGrossProfit / item.netWeightKg) * 10) / 10
                            : 0;
                        return (
                          <tr key={`${sale.id}-${idx}`} className="hover:bg-slate-800/30">
                            <td className="px-3.5 py-2.5">
                              <div className="font-semibold text-white">{sale.buyerName}</div>
                              <div className="text-[11px] text-slate-400 font-mono">{sale.invoiceNo}</div>
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="font-semibold text-emerald-300">{item.varietyName} Chilli</div>
                              {item.lotAllocations && item.lotAllocations.length > 0 ? (
                                <div className="space-y-0.5 mt-0.5">
                                  {item.lotAllocations.map((alloc, aIdx) => (
                                    <div key={aIdx} className="text-[11px] text-slate-400 font-mono">
                                      • {alloc.weightKg} kg from {alloc.lotLabel} (@ Rs. {alloc.purchaseRatePerKg}/kg)
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-[11px] text-slate-500">Weighted avg stock cost</div>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono text-white">
                              {formatWeight(item.netWeightKg)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono text-slate-300">
                              Rs. {item.costBasisPerKg}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono text-white">
                              Rs. {item.ratePerKg}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-emerald-400">
                              {profitPerKg >= 0 ? '+' : ''}Rs. {profitPerKg}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-bold text-emerald-400">
                              {item.lineGrossProfit >= 0 ? '+' : ''}
                              {formatCurrency(item.lineGrossProfit)}
                            </td>
                            {onOpenReceipt && (
                              <td className="px-3.5 py-2.5 text-right">
                                {idx === 0 && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenReceipt(sale)}
                                    title="View Buyer Receipt (No Profit Shown)"
                                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <FileText className="w-3 h-3 text-emerald-400" />
                                    <span>Receipt</span>
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Variety-Wise Contribution Split for the Day */}
          <div className="pt-4 border-t border-slate-800">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">
              Variety Profit Contribution on {selectedSummary.date}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Wanni */}
              <div className="bg-slate-800/30 border border-slate-700/50 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-sm">Wanni Chilli</span>
                  <span className="text-xs font-mono text-emerald-400 font-bold">
                    +{formatCurrency(selectedSummary.varietyBreakdown.wanniProfit)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-400 pt-1">
                  <div>
                    <span>Weight Sold:</span>
                    <p className="font-mono text-slate-200 font-semibold">
                      {formatWeight(selectedSummary.varietyBreakdown.wanniKg)}
                    </p>
                  </div>
                  <div>
                    <span>Revenue Generated:</span>
                    <p className="font-mono text-slate-200 font-semibold">
                      {formatCurrency(selectedSummary.varietyBreakdown.wanniRevenue)}
                    </p>
                  </div>
                </div>
              </div>

              {/* MICH */}
              <div className="bg-slate-800/30 border border-slate-700/50 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-sm">MICH Chilli</span>
                  <span className="text-xs font-mono text-emerald-400 font-bold">
                    +{formatCurrency(selectedSummary.varietyBreakdown.michProfit)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-400 pt-1">
                  <div>
                    <span>Weight Sold:</span>
                    <p className="font-mono text-slate-200 font-semibold">
                      {formatWeight(selectedSummary.varietyBreakdown.michKg)}
                    </p>
                  </div>
                  <div>
                    <span>Revenue Generated:</span>
                    <p className="font-mono text-slate-200 font-semibold">
                      {formatCurrency(selectedSummary.varietyBreakdown.michRevenue)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Historical Day-by-Day Ledger Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
        <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">Daily Profit Ledger (Day-by-Day History)</h2>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter history by chilli variety"
              value={varietyFilter}
              onChange={(e) => setVarietyFilter(e.target.value as 'ALL' | 'Wanni' | 'MICH')}
              className="bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-1.5 focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Varieties</option>
              <option value="Wanni">Wanni Sales Only</option>
              <option value="MICH">MICH Sales Only</option>
            </select>

            <div className="relative w-40">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search date..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-slate-500"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-800/70 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Volume Sold</th>
                <th className="px-4 py-3 text-right">Revenue</th>
                <th className="px-4 py-3 text-right">Exact Cost</th>
                <th className="px-4 py-3 text-right">Gross Profit</th>
                <th className="px-4 py-3 text-right">Expenses</th>
                <th className="px-4 py-3 text-right">Net Daily Profit</th>
                <th className="px-4 py-3 text-right">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No days found matching the selected filter.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((day) => {
                  const isSelected = day.date === selectedDate;
                  const isPositive = day.netDailyProfit >= 0;
                  const manualForDay = manualDailyProfits[day.date];

                  return (
                    <tr
                      key={day.date}
                      onClick={() => setSelectedDate(day.date)}
                      className={`hover:bg-slate-800/40 transition-colors cursor-pointer ${
                        isSelected ? 'bg-slate-800/50 font-semibold' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5 font-mono text-white">
                        <div className="flex items-center gap-2">
                          {day.date === todayDate && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                          )}
                          <span>{day.date}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono">
                        <div>{day.totalBagsSold} bags</div>
                        <div className="text-slate-400 text-[11px]">{formatWeight(day.totalKgSold)}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-white">
                        {formatCurrency(day.salesRevenue)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-400">
                        {formatCurrency(day.costOfGoodsSold)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-emerald-400">
                        +{formatCurrency(day.grossProfit)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-rose-400">
                        {day.operatingExpenses > 0 ? `-${formatCurrency(day.operatingExpenses)}` : 'Rs. 0'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-sm">
                        <div className={isPositive ? 'text-emerald-400' : 'text-rose-400'}>
                          {isPositive ? `+${formatCurrency(day.netDailyProfit)}` : formatCurrency(day.netDailyProfit)}
                        </div>
                        {manualForDay && (
                          <div className="text-[10px] text-blue-300 font-normal">
                            Manual: {formatCurrency(manualForDay.netManualProfit)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-300">
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px]">
                          {day.profitMarginPercent}%
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
