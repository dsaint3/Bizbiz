import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale, CashTransaction } from '../types';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { exportDailyProfitsCSV } from '../utils/exportData';
import { ManualProfitCalculatorWindow } from './ManualProfitCalculatorWindow';
import { DailyExpenseModal } from './DailyExpenseModal';
import {
  TrendingUp,
  Calendar,
  Search,
  Download,
  Calculator,
  Package,
  FileText,
  Receipt,
  Pencil,
  Trash2,
  CheckCircle2,
  X,
} from 'lucide-react';

interface DailyProfitsViewProps {
  onOpenReceipt?: (sale: BuyerSale) => void;
}

export const DailyProfitsView: React.FC<DailyProfitsViewProps> = ({ onOpenReceipt }) => {
  const {
    dailyProfitsHistory,
    buyerSales,
    cashTransactions,
    shrinkageLogs,
    todayDate,
    manualDailyProfits,
    saveManualDailyProfit,
    clearManualDailyProfit,
    deleteCashExpense,
  } = useChili();

  const prevTodayRef = useRef(todayDate);
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  useEffect(() => {
    if (prevTodayRef.current !== todayDate) {
      setSelectedDate((prev) => (prev === prevTodayRef.current ? todayDate : prev));
      prevTodayRef.current = todayDate;
    }
  }, [todayDate]);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [varietyFilter, setVarietyFilter] = useState<'ALL' | 'Wanni' | 'MICH'>('ALL');
  const [showManualWindow, setShowManualWindow] = useState<boolean>(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState<boolean>(false);
  const [editingExpense, setEditingExpense] = useState<CashTransaction | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<CashTransaction | null>(null);
  const [expenseFeedback, setExpenseFeedback] = useState<string | null>(null);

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
    return buyerSales.filter((s) => s.date === selectedSummary.date && !s.isOpeningBaseline);
  }, [buyerSales, selectedSummary]);

  const selectedDateExpenses = useMemo(() => {
    if (!selectedSummary) return [];
    return cashTransactions.filter(
      (t) => t.date === selectedSummary.date && t.type === 'OPERATING_EXPENSE'
    );
  }, [cashTransactions, selectedSummary]);

  const selectedDateShrinkageLogs = useMemo(() => {
    if (!selectedSummary) return [];
    return shrinkageLogs.filter((l) => l.date === selectedSummary.date);
  }, [shrinkageLogs, selectedSummary]);

  const savedManualForSelectedDay = selectedSummary
    ? manualDailyProfits[selectedSummary.date]
    : undefined;

  const openEditExpenseModal = (tx: CashTransaction) => {
    setEditingExpense(tx);
    setIsExpenseModalOpen(true);
  };

  const handleConfirmDeleteExpense = () => {
    if (!deletingExpense) return;
    const res = deleteCashExpense(deletingExpense.id);
    setDeletingExpense(null);
    if (res.success) {
      setExpenseFeedback(res.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-1.5">
          <Calendar className="w-4 h-4 text-emerald-400 ml-1.5 shrink-0" />
          <select
            aria-label="Select date for daily profits"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="bg-transparent text-xs text-white font-semibold focus:outline-none pr-2 cursor-pointer"
          >
            {dailyProfitsHistory.map((d) => (
              <option key={d.date} value={d.date} className="bg-slate-900 text-white">
                {d.date === todayDate ? `Today (${d.date})` : d.date}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="manual-profit-toggle"
            onClick={() => setShowManualWindow((v) => !v)}
            aria-expanded={showManualWindow}
            className={`px-3 py-2 border rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              showManualWindow
                ? 'bg-emerald-950/80 border-emerald-600 text-emerald-300'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
            }`}
          >
            <Calculator className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Manual Profit Calculator</span>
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

      {expenseFeedback && (
        <div
          role="status"
          className="p-3 bg-emerald-950/60 border border-emerald-700/70 rounded-xl text-emerald-200 text-xs flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{expenseFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setExpenseFeedback(null)}
            aria-label="Dismiss expense notification"
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-800 gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span>
                  {selectedSummary.date === todayDate ? "Today's Net Profit" : `Net Profit · ${selectedSummary.date}`}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-2.5 mt-1.5">
                <span
                  data-testid="selected-day-net-profit"
                  className={`text-3xl sm:text-4xl font-extrabold font-mono tabular-nums ${
                    selectedSummary.netDailyProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatCurrency(selectedSummary.netDailyProfit)}
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-800 font-semibold">
                  {selectedSummary.profitMarginPercent}% Net Margin
                </span>
                {savedManualForSelectedDay && (
                  <span className="text-xs px-2 py-0.5 rounded bg-blue-950/70 text-blue-300 border border-blue-800 font-mono font-semibold">
                    Manual: {formatCurrency(savedManualForSelectedDay.netManualProfit)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex sm:flex-col items-center sm:items-end justify-between sm:text-right shrink-0 bg-slate-800/60 px-3.5 py-2.5 rounded-lg border border-slate-700/60">
              <span className="text-xs text-slate-400">Volume Sold</span>
              <div className="text-sm sm:text-base font-bold text-white font-mono">
                {selectedSummary.totalBagsSold} Bags ({formatWeight(selectedSummary.totalKgSold)})
              </div>
              <div className="hidden sm:block text-[11px] text-slate-400">
                {selectedSummary.salesCount} Invoices
              </div>
            </div>
          </div>

          {/* 4-Column Mathematical Breakdown */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="bg-slate-800/40 border border-slate-700/50 rounded-lg p-3">
              <span className="text-xs text-slate-400">Sales Revenue</span>
              <div className="text-base sm:text-lg font-bold text-white font-mono mt-0.5 tabular-nums">
                {formatCurrency(selectedSummary.salesRevenue)}
              </div>
            </div>

            <div className="bg-slate-800/40 border border-slate-700/50 rounded-lg p-3">
              <span className="text-xs text-slate-400">Exact Cost</span>
              <div className="text-base sm:text-lg font-bold text-slate-300 font-mono mt-0.5 tabular-nums">
                -{formatCurrency(selectedSummary.costOfGoodsSold)}
              </div>
            </div>

            <div className="bg-slate-800/40 border border-slate-700/50 rounded-lg p-3">
              <span className="text-xs text-slate-400">Gross Profit</span>
              <div className="text-base sm:text-lg font-bold text-emerald-400 font-mono mt-0.5 tabular-nums">
                +{formatCurrency(selectedSummary.grossProfit)}
              </div>
            </div>

            <div className="bg-slate-800/40 border border-slate-700/50 rounded-lg p-3">
              <span className="text-xs text-slate-400">Expenses</span>
              <div
                data-testid="selected-day-expenses"
                className="text-base sm:text-lg font-bold text-rose-400 font-mono mt-0.5 tabular-nums"
              >
                -{formatCurrency(selectedSummary.operatingExpenses)}
              </div>
              {(() => {
                const dayLoss =
                  selectedSummary.shrinkageLosses ??
                  Math.round(
                    selectedDateShrinkageLogs.reduce(
                      (acc, l) => acc + (Number.isFinite(l.estimatedCostLoss) ? l.estimatedCostLoss : 0),
                      0
                    )
                  );
                const dayCash =
                  selectedSummary.cashExpenses ??
                  Math.max(0, selectedSummary.operatingExpenses - dayLoss);
                const dayWriteOff = selectedSummary.writeOffLosses ?? 0;
                if (dayLoss <= 0 && dayWriteOff <= 0) return null;
                return (
                  <div
                    data-testid="selected-day-stock-loss"
                    className="text-[10px] sm:text-[11px] font-mono text-amber-400 tabular-nums mt-0.5 space-y-0.5"
                  >
                    {dayLoss > 0 && (
                      <div>
                        {dayCash > 0
                          ? `Cash: -${formatCurrency(dayCash)} · Loss: -${formatCurrency(dayLoss)}`
                          : `Non-cash: -${formatCurrency(dayLoss)}`}
                      </div>
                    )}
                    {dayWriteOff > 0 && (
                      <div>Credit Price Adj.: -{formatCurrency(dayWriteOff)}</div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Sale-by-Sale Breakdown */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
              <Package className="w-4 h-4 text-emerald-400" />
              <span>
                Sales Breakdown ({selectedSummary.date === todayDate ? 'Today' : selectedSummary.date})
              </span>
            </h3>

            {selectedDateSales.length === 0 ? (
              <div className="p-4 rounded-lg bg-slate-800/30 border border-slate-800 text-xs text-slate-500 text-center">
                No sales invoices recorded on {selectedSummary.date}.
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-2">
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

                    return items.map((item, idx) => (
                      <div
                        key={`${sale.id}-m-${idx}`}
                        className="p-3 rounded-lg bg-slate-800/40 border border-slate-800 space-y-1.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">{sale.buyerName}</div>
                            <div className="text-[11px] text-emerald-300 font-medium">
                              {item.varietyName} · {formatWeight(item.netWeightKg)}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono font-bold text-emerald-400">
                              {item.lineGrossProfit >= 0 ? '+' : ''}
                              {formatCurrency(item.lineGrossProfit)}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              Rs. {item.costBasisPerKg} → {item.ratePerKg}/kg
                            </div>
                          </div>
                        </div>
                        {onOpenReceipt && idx === 0 && (
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(sale)}
                              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="w-3 h-3 text-emerald-400" />
                              <span>Receipt</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ));
                  })}
                </div>
                <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-800">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-800/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="px-3.5 py-2.5">Invoice &amp; Buyer</th>
                        <th className="px-3.5 py-2.5">Variety &amp; Purchase Stock Batch</th>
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
                                <div className="font-semibold text-emerald-300">{item.varietyName}</div>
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
              </>
            )}
          </div>

          {/* Daily Expenses Deducted Breakdown */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-rose-400" />
              <span>
                Expenses ({selectedSummary.date === todayDate ? 'Today' : selectedSummary.date})
              </span>
            </h3>

            {selectedDateExpenses.length === 0 && selectedDateShrinkageLogs.length === 0 ? (
              <div className="p-3 rounded-lg bg-slate-800/30 border border-slate-800 text-xs text-slate-400 text-center">
                No expenses recorded on {selectedSummary.date}.
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-2">
                  {selectedDateExpenses.map((exp) => {
                    const channelLabel =
                      exp.paymentMode === 'CASH_DRAWER'
                        ? 'Drawer'
                        : exp.paymentMode === 'WALLET'
                        ? 'Wallet'
                        : 'Bank Account';
                    return (
                      <div
                        key={`m-${exp.id}`}
                        className="p-3 rounded-lg bg-slate-800/40 border border-slate-800 space-y-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="px-2 py-0.5 rounded bg-rose-950/60 text-rose-200 border border-rose-800/60 font-semibold text-[11px] inline-block">
                              {exp.category}
                            </span>
                            {exp.description && (
                              <div className="text-slate-300 mt-1 break-words">{exp.description}</div>
                            )}
                            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                              {exp.time} · {channelLabel}
                            </div>
                          </div>
                          <div className="font-mono font-bold text-rose-400 shrink-0 tabular-nums">
                            -{formatCurrency(exp.amount)}
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => openEditExpenseModal(exp)}
                            aria-label={`Edit expense ${exp.category} ${exp.amount}`}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 text-emerald-400" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingExpense(exp)}
                            aria-label={`Delete expense ${exp.category} ${exp.amount}`}
                            className="px-2 py-1 rounded bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-800/70 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3 text-rose-400" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {selectedDateShrinkageLogs.map((log) => {
                    const lossLabel =
                      log.reason === 'SPOILAGE_LOSS'
                        ? 'Spoilage Loss'
                        : log.reason === 'HANDLING_DAMAGE'
                        ? 'Handling Damage'
                        : log.reason === 'STORAGE_INSPECTION'
                        ? 'Storage Shrinkage'
                        : 'Moisture Loss';
                    return (
                      <div
                        key={`m-loss-${log.id}`}
                        data-testid={`profits-shrinkage-card-${log.id}`}
                        className="p-3 rounded-lg bg-amber-950/20 border border-amber-800/40 space-y-1 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="px-2 py-0.5 rounded bg-amber-950/70 text-amber-200 border border-amber-700/60 font-semibold text-[11px] inline-block">
                              Non-cash · {lossLabel}
                            </span>
                            <div className="text-slate-200 mt-1 break-words">
                              {log.varietyName} · -{formatWeight(log.lostKg)}
                              {log.notes ? ` (${log.notes})` : ''}
                            </div>
                          </div>
                          <div className="font-mono font-bold text-rose-400 shrink-0 tabular-nums">
                            -{formatCurrency(log.estimatedCostLoss)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-800">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-800/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="px-3.5 py-2.5">Time</th>
                        <th className="px-3.5 py-2.5">Expense Type</th>
                        <th className="px-3.5 py-2.5">Notes / Details</th>
                        <th className="px-3.5 py-2.5">Paid From</th>
                        <th className="px-3.5 py-2.5 text-right">Deducted</th>
                        <th className="px-3.5 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {selectedDateExpenses.map((exp) => {
                        const channelLabel =
                          exp.paymentMode === 'CASH_DRAWER'
                            ? 'Drawer'
                            : exp.paymentMode === 'WALLET'
                            ? 'Wallet'
                            : 'Bank Account';
                        return (
                          <tr key={exp.id} className="hover:bg-slate-800/30">
                            <td className="px-3.5 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                              {exp.time}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span className="px-2 py-0.5 rounded bg-rose-950/60 text-rose-200 border border-rose-800/60 font-semibold text-[11px] whitespace-nowrap">
                                {exp.category}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-200">{exp.description}</td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[11px]">
                                {channelLabel}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-bold text-rose-400 whitespace-nowrap tabular-nums">
                              -{formatCurrency(exp.amount)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditExpenseModal(exp)}
                                  aria-label={`Edit expense ${exp.category} ${exp.amount}`}
                                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3 text-emerald-400" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingExpense(exp)}
                                  aria-label={`Delete expense ${exp.category} ${exp.amount}`}
                                  className="px-2 py-1 rounded bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-800/70 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3 text-rose-400" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {selectedDateShrinkageLogs.map((log) => {
                        const lossLabel =
                          log.reason === 'SPOILAGE_LOSS'
                            ? 'Spoilage Loss'
                            : log.reason === 'HANDLING_DAMAGE'
                            ? 'Handling Damage'
                            : log.reason === 'STORAGE_INSPECTION'
                            ? 'Storage Shrinkage'
                            : 'Moisture Loss';
                        return (
                          <tr
                            key={`d-loss-${log.id}`}
                            data-testid={`profits-shrinkage-row-${log.id}`}
                            className="bg-amber-950/10 hover:bg-amber-950/20"
                          >
                            <td className="px-3.5 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                              Stock Log
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span className="px-2 py-0.5 rounded bg-amber-950/70 text-amber-200 border border-amber-700/60 font-semibold text-[11px] whitespace-nowrap">
                                {lossLabel}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-200">
                              {log.varietyName} · -{formatWeight(log.lostKg)}
                              {log.notes ? ` · ${log.notes}` : ''}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[11px]">
                                Non-cash Stock
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-bold text-rose-400 whitespace-nowrap tabular-nums">
                              -{formatCurrency(log.estimatedCostLoss)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right text-[11px] text-slate-500 whitespace-nowrap">
                              Stock Loss
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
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
                  <span className="font-bold text-white text-sm">Wanni</span>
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
                  <span className="font-bold text-white text-sm">MICH</span>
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

      {/* Historical Day-by-Day Cards (Zero Horizontal Scroll) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
        <div className="p-3.5 sm:p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">Daily Profit Ledger</h2>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              aria-label="Filter history by chilli variety"
              value={varietyFilter}
              onChange={(e) => setVarietyFilter(e.target.value as 'ALL' | 'Wanni' | 'MICH')}
              className="bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-1.5 focus:outline-none cursor-pointer shrink-0"
            >
              <option value="ALL">All Varieties</option>
              <option value="Wanni">Wanni Only</option>
              <option value="MICH">MICH Only</option>
            </select>

            <div className="relative flex-1 sm:w-40">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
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

        <div data-testid="daily-profit-cards" className="p-3 sm:p-4 space-y-2.5">
          {filteredHistory.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No days found matching the selected filter.
            </div>
          ) : (
            filteredHistory.map((day) => {
              const isSelected = day.date === selectedDate;
              const isPositive = day.netDailyProfit >= 0;
              const manualForDay = manualDailyProfits[day.date];

              return (
                <button
                  key={day.date}
                  type="button"
                  data-testid={`daily-profit-card-${day.date}`}
                  onClick={() => setSelectedDate(day.date)}
                  className={`w-full text-left rounded-xl p-3 sm:p-3.5 border transition-colors cursor-pointer space-y-2.5 ${
                    isSelected
                      ? 'bg-slate-800/75 border-emerald-500/60'
                      : 'bg-slate-950/60 hover:bg-slate-800/40 border-slate-800'
                  }`}
                >
                  {/* Top Row: Date + Volume Sold on Left | Net Daily Profit + Margin % Badge on Right */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono text-xs sm:text-sm font-bold text-white">
                        {day.date === todayDate && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>
                        )}
                        <span>{day.date}</span>
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-400 font-mono mt-0.5">
                        {formatWeight(day.totalKgSold)} ({day.totalBagsSold} bags)
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <span
                          className={`font-mono font-extrabold text-sm sm:text-base tabular-nums ${
                            isPositive ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {isPositive
                            ? `+${formatCurrency(day.netDailyProfit)}`
                            : formatCurrency(day.netDailyProfit)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] sm:text-[11px] font-mono text-slate-200 tabular-nums">
                          {day.profitMarginPercent}%
                        </span>
                      </div>
                      {manualForDay && (
                        <div className="text-[10px] text-blue-300 font-mono mt-0.5">
                          Manual: {formatCurrency(manualForDay.netManualProfit)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Second Row: Compact 3-Item Strip (Revenue | Exact Cost | Expenses) */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
                    <div className="min-w-0">
                      <span className="text-slate-400 block">Revenue</span>
                      <span className="font-mono font-semibold text-white truncate block tabular-nums">
                        {formatCurrency(day.salesRevenue)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-slate-400 block">Exact Cost</span>
                      <span className="font-mono font-semibold text-slate-300 truncate block tabular-nums">
                        {formatCurrency(day.costOfGoodsSold)}
                      </span>
                    </div>
                    <div className="min-w-0 text-right">
                      <span className="text-slate-400 block">Expenses</span>
                      <span className="font-mono font-semibold text-rose-400 truncate block tabular-nums">
                        {day.operatingExpenses > 0
                          ? `-${formatCurrency(day.operatingExpenses)}`
                          : 'Rs. 0'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Add / Edit Daily Expense Modal */}
      <DailyExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => {
          setIsExpenseModalOpen(false);
          setEditingExpense(null);
        }}
        defaultDate={selectedSummary?.date || todayDate}
        editingExpense={editingExpense}
        onSaved={(savedDate, message) => {
          setSelectedDate(savedDate);
          setExpenseFeedback(message);
        }}
      />

      {/* Delete Expense Confirmation Modal */}
      {deletingExpense && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-expense-modal-title"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 id="delete-expense-modal-title" className="font-bold text-white text-base">
                Delete Daily Expense?
              </h3>
              <button
                type="button"
                onClick={() => setDeletingExpense(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Delete <strong className="text-white">{deletingExpense.category}</strong> (
              <strong className="text-rose-400 font-mono">
                {formatCurrency(deletingExpense.amount)}
              </strong>
              ) on {deletingExpense.date}?
            </p>
            <div className="bg-emerald-950/30 border border-emerald-800/50 rounded-lg p-3 text-xs text-emerald-200">
              This will restore{' '}
              <strong className="font-mono">{formatCurrency(deletingExpense.amount)}</strong> back to{' '}
              <strong>
                {deletingExpense.paymentMode === 'CASH_DRAWER'
                  ? 'Drawer'
                  : deletingExpense.paymentMode === 'WALLET'
                  ? 'Wallet'
                  : 'Bank Account'}
              </strong>{' '}
              and add it back to {deletingExpense.date}&apos;s net profit.
            </div>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingExpense(null)}
                className="w-1/2 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteExpense}
                className="w-1/2 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
