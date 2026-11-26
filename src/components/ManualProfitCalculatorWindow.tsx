import React, { useState, useEffect } from 'react';
import { ManualDailyProfitEntry, ManualProfitRow } from '../types';
import { calculateManualDailyProfit, formatCurrency, formatWeight } from '../utils/tradingMath';
import { Calculator, Plus, Trash2, Save, RotateCcw, CheckCircle2, RefreshCw } from 'lucide-react';

interface ManualProfitCalculatorWindowProps {
  date: string;
  isToday: boolean;
  defaultWanniKg: number;
  defaultMichKg: number;
  operatingExpenses: number;
  autoNetProfit: number;
  savedEntry?: ManualDailyProfitEntry;
  onSave: (entry: ManualDailyProfitEntry) => void;
  onClear: (date: string) => void;
}

export const ManualProfitCalculatorWindow: React.FC<ManualProfitCalculatorWindowProps> = ({
  date,
  isToday,
  defaultWanniKg,
  defaultMichKg,
  operatingExpenses,
  autoNetProfit,
  savedEntry,
  onSave,
  onClear,
}) => {
  const buildDefaultRows = (): ManualProfitRow[] => {
    const rows: ManualProfitRow[] = [];
    if (defaultWanniKg > 0 || (defaultWanniKg === 0 && defaultMichKg === 0)) {
      rows.push({
        id: 'row-wanni',
        label: 'Wanni Green Chilli',
        weightKg: defaultWanniKg,
        profitPerKg: 0,
      });
    }
    if (defaultMichKg > 0 || (defaultWanniKg === 0 && defaultMichKg === 0)) {
      rows.push({
        id: 'row-mich',
        label: 'MICH Green Chilli',
        weightKg: defaultMichKg,
        profitPerKg: 0,
      });
    }
    return rows;
  };

  const [rows, setRows] = useState<ManualProfitRow[]>(() =>
    savedEntry ? savedEntry.rows : buildDefaultRows()
  );
  const [deductExpenses, setDeductExpenses] = useState<boolean>(
    savedEntry ? savedEntry.deductOperatingExpenses : true
  );
  const [justSaved, setJustSaved] = useState(false);

  // Sync rows when selected date or day's sold kg changes (unless user already saved an entry for this date)
  useEffect(() => {
    if (savedEntry) {
      setRows(savedEntry.rows);
      setDeductExpenses(savedEntry.deductOperatingExpenses);
    } else {
      setRows(buildDefaultRows());
      setDeductExpenses(true);
    }
  }, [date, savedEntry, defaultWanniKg, defaultMichKg]);

  useEffect(() => {
    setJustSaved(false);
  }, [date]);

  const result = calculateManualDailyProfit(rows, operatingExpenses, deductExpenses);
  const diffFromAuto = result.netManualProfit - autoNetProfit;

  const handleRowChange = (id: string, field: keyof ManualProfitRow, value: string | number) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: value } : r))
    );
    setJustSaved(false);
  };

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}`,
        label: `Batch / Rate ${prev.length + 1}`,
        weightKg: 0,
        profitPerKg: 0,
      },
    ]);
    setJustSaved(false);
  };

  const handleRemoveRow = (id: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
    setJustSaved(false);
  };

  const handleLoadDaySoldKg = () => {
    setRows(buildDefaultRows());
    setJustSaved(false);
  };

  const handleSaveEntry = () => {
    const entry: ManualDailyProfitEntry = {
      date,
      rows,
      deductOperatingExpenses: deductExpenses,
      operatingExpensesUsed: deductExpenses ? operatingExpenses : 0,
      totalKg: result.totalKg,
      grossManualProfit: result.grossManualProfit,
      netManualProfit: result.netManualProfit,
      updatedAt: new Date().toISOString(),
    };
    onSave(entry);
    setJustSaved(true);
  };

  return (
    <section
      id="manual-profit-calculator-window"
      aria-label="Manual Profit per Kilo Calculator Window"
      className="bg-slate-900 border border-emerald-700/60 rounded-xl overflow-hidden shadow-xl"
    >
      {/* Window Title Bar */}
      <div className="bg-slate-950/90 border-b border-slate-800 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg">
            <Calculator className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-white">
                Manual Profit per Kilo Calculator
              </h2>
              {savedEntry && (
                <span className="px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-700/70 text-[10px] font-semibold text-emerald-300">
                  Saved for {isToday ? 'Today' : date}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Manually enter your profit per kg (Rs./kg) for {isToday ? 'today' : date} to calculate total daily profits.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLoadDaySoldKg}
          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
          <span>Load Day&apos;s Sold Kg</span>
        </button>
      </div>

      {/* Calculator Body */}
      <div className="p-4 sm:p-5 space-y-4">
        {/* Editable Rows */}
        <div className="space-y-2.5">
          <div className="hidden sm:grid sm:grid-cols-12 gap-2.5 text-[11px] uppercase tracking-wider font-semibold text-slate-400 px-1">
            <div className="col-span-4">Variety / Batch Label</div>
            <div className="col-span-3">Weight Sold (kg)</div>
            <div className="col-span-3">Manual Profit / kg (Rs.)</div>
            <div className="col-span-2 text-right">Row Profit</div>
          </div>

          {rows.map((row, idx) => {
            const rowProfit = Math.round(
              Math.max(0, row.weightKg || 0) * (Number.isFinite(row.profitPerKg) ? row.profitPerKg : 0)
            );

            return (
              <div
                key={row.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center bg-slate-800/40 border border-slate-700/60 rounded-lg p-3 sm:p-2.5"
              >
                <div className="sm:col-span-4">
                  <label className="sm:hidden block text-[10px] text-slate-400 mb-0.5">
                    Variety / Batch Label
                  </label>
                  <input
                    type="text"
                    aria-label={`Row ${idx + 1} label`}
                    value={row.label}
                    onChange={(e) => handleRowChange(row.id, 'label', e.target.value)}
                    placeholder="e.g. Wanni Morning Stock"
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="sm:hidden block text-[10px] text-slate-400 mb-0.5">
                    Weight Sold (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    aria-label={`${row.label} weight in kg`}
                    value={row.weightKg === 0 ? '' : row.weightKg}
                    placeholder="0 kg"
                    onChange={(e) =>
                      handleRowChange(
                        row.id,
                        'weightKg',
                        e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0)
                      )
                    }
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="sm:hidden block text-[10px] text-slate-400 mb-0.5">
                    Manual Profit per kg (Rs.)
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-mono">
                      Rs.
                    </span>
                    <input
                      type="number"
                      step="1"
                      aria-label={`${row.label} manual profit per kg`}
                      value={row.profitPerKg === 0 ? '' : row.profitPerKg}
                      placeholder="e.g. 90"
                      onChange={(e) =>
                        handleRowChange(
                          row.id,
                          'profitPerKg',
                          e.target.value === '' ? 0 : parseFloat(e.target.value) || 0
                        )
                      }
                      className="w-full pl-9 pr-2.5 py-1.5 bg-slate-900 border border-emerald-700/70 rounded-lg text-xs text-emerald-300 font-mono font-bold focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                  <span
                    className={`font-mono font-bold text-xs sm:text-sm ${
                      rowProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {rowProfit >= 0 ? '+' : ''}
                    {formatCurrency(rowProfit)}
                  </span>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.id)}
                      aria-label={`Remove ${row.label}`}
                      className="p-1 text-slate-400 hover:text-rose-400 rounded hover:bg-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddRow}
            className="px-3 py-1.5 bg-slate-800/80 hover:bg-slate-800 text-emerald-300 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Another Variety / Rate Row</span>
          </button>
        </div>

        {/* Operating Expenses Deduction Toggle */}
        <label className="flex items-center justify-between gap-3 p-3 bg-slate-950/60 border border-slate-800 rounded-lg text-xs cursor-pointer">
          <div className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={deductExpenses}
              onChange={(e) => {
                setDeductExpenses(e.target.checked);
                setJustSaved(false);
              }}
              className="rounded text-emerald-500 focus:ring-0"
            />
            <span className="text-slate-300">
              Deduct {isToday ? "today's" : `${date}'s`} store operating expenses (food, transport, labor, etc.)
            </span>
          </div>
          <span className="font-mono font-semibold text-rose-400 shrink-0">
            -{formatCurrency(operatingExpenses)}
          </span>
        </label>

        {/* Live Calculation Result Banner */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
          <div>
            <span className="text-[11px] text-slate-400 block">Total Weight Entered</span>
            <span className="text-base font-bold text-white font-mono">
              {formatWeight(result.totalKg)}
            </span>
            <span className="text-[11px] text-slate-400 font-mono block">
              Avg Rs. {result.avgProfitPerKg}/kg
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-400 block">Gross Profit (kg × rate)</span>
            <span className="text-base font-bold text-emerald-300 font-mono">
              {formatCurrency(result.grossManualProfit)}
            </span>
            <span className="text-[11px] text-slate-500 block">Before expenses</span>
          </div>

          <div>
            <span className="text-[11px] text-slate-400 block">
              Total Daily Profit (Manual)
            </span>
            <span
              className={`text-2xl font-extrabold font-mono tabular-nums ${
                result.netManualProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatCurrency(result.netManualProfit)}
            </span>
            <span className="text-[11px] text-slate-400 font-mono block">
              vs Auto Lot Profit: {diffFromAuto >= 0 ? '+' : ''}
              {formatCurrency(diffFromAuto)}
            </span>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap md:flex-col gap-2 justify-end">
            <button
              type="button"
              onClick={handleSaveEntry}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-md"
            >
              {justSaved ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Saved for Day!</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Save Manual Profit</span>
                </>
              )}
            </button>

            {savedEntry && (
              <button
                type="button"
                onClick={() => onClear(date)}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Saved</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
