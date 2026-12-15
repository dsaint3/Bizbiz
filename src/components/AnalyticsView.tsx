import React, { useRef, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight, calculateVarietyStockValue } from '../utils/tradingMath';
import { buildBackupFilename } from '../utils/ledgerStorage';
import {
  exportDailyProfitsCSV,
  exportBuyerSalesCSV,
  exportFarmerPurchasesCSV,
  exportBuyerCreditsCSV,
  exportBuyersDirectoryCSV,
  exportCashRegisterCSV,
  exportWarehouseStockCSV,
} from '../utils/exportData';
import {
  ShieldCheck,
  Download,
  Upload,
  FileSpreadsheet,
  TrendingUp,
  Warehouse,
  Users,
  Wallet,
  Check,
  FileText,
  Scale,
  Trash2,
  Award,
} from 'lucide-react';
import { QuickGraphs } from './QuickGraphs';
import { PriceHistoryView } from './PriceHistoryView';
import {
  computeActiveLifetimeStats,
  hasAnyPreservedLifetimeTotals,
} from '../utils/lifetimeTotals';

type ReportsSubTab = 'REPORTS' | 'GRAPHS' | 'PRICES';

interface AnalyticsViewProps {
  onOpenResetModal: () => void;
  resetCompletedCount?: number;
  lastResetKeptLifetime?: boolean;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  onOpenResetModal,
  resetCompletedCount = 0,
  lastResetKeptLifetime = false,
}) => {
  const {
    totalWorkingCapital,
    totalLiquidCash,
    drawerCash,
    bankBalance,
    walletBalance,
    heldUpBalance,
    inventoryValue,
    uncollectedCredits,
    creditAging,
    shrinkageLogs,
    buyerSales,
    farmerPurchases,
    cashTransactions,
    dailyProfitsHistory,
    buyersDirectory,
    varieties,
    stockLots,
    todayDate,
    developerOverrides,
    lifetimeTotals,
    allTimeLifetimeTotals,
    exportDataJson,
    importDataJson,
  } = useChili();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<ReportsSubTab>('REPORTS');
  const [importText, setImportText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [copiedBackup, setCopiedBackup] = useState(false);

  React.useEffect(() => {
    if (resetCompletedCount > 0) {
      setImportStatus(
        lastResetKeptLifetime
          ? 'Active ledger records cleared. All-Time Lifetime Totals were preserved.'
          : 'All saved ledger records on this device have been permanently erased.'
      );
    }
  }, [resetCompletedCount, lastResetKeptLifetime]);

  // Cumulative numbers (excluding opening credit/payable baseline placeholders)
  const computedPurchasedKg = farmerPurchases
    .filter((p) => !p.isOpeningBaseline)
    .reduce((acc, p) => acc + p.netWeightKg, 0);
  const hasBoughtKgOverride =
    developerOverrides.enabled &&
    typeof developerOverrides.cumulativeKgBoughtOverride === 'number' &&
    Number.isFinite(developerOverrides.cumulativeKgBoughtOverride);
  const totalPurchasedKg = hasBoughtKgOverride
    ? developerOverrides.cumulativeKgBoughtOverride!
    : computedPurchasedKg;

  const computedSoldKg = buyerSales
    .filter((s) => !s.isOpeningBaseline)
    .reduce((acc, s) => acc + s.netWeightKg, 0);
  const hasSoldKgOverride =
    developerOverrides.enabled &&
    typeof developerOverrides.cumulativeKgSoldOverride === 'number' &&
    Number.isFinite(developerOverrides.cumulativeKgSoldOverride);
  const totalSoldKg = hasSoldKgOverride
    ? developerOverrides.cumulativeKgSoldOverride!
    : computedSoldKg;
  const totalRealizedProfit = buyerSales
    .filter((s) => !s.isOpeningBaseline)
    .reduce((acc, s) => acc + s.grossProfit, 0);
  const totalShrinkageLostKg = shrinkageLogs.reduce((acc, s) => acc + s.lostKg, 0);
  const totalShrinkageLossValue = Math.round(
    shrinkageLogs.reduce((acc, s) => acc + (Number.isFinite(s.estimatedCostLoss) ? s.estimatedCostLoss : 0), 0)
  );
  const totalCashExpenses = Math.round(
    cashTransactions
      .filter((t) => t.type === 'OPERATING_EXPENSE')
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
  );
  const totalWriteOffLosses = Math.round(
    buyerSales.reduce(
      (acc, s) => acc + (Number.isFinite(s.writeOffAmount) ? Math.max(0, s.writeOffAmount!) : 0),
      0
    )
  );
  const totalAllExpenses = totalCashExpenses + totalShrinkageLossValue;
  // Deduct moisture/shrinkage losses & credit write-offs from live recorded net profit
  const totalCumulativeNetProfit = Math.round(
    totalRealizedProfit - totalAllExpenses - totalWriteOffLosses
  );
  const hasPreservedLifetime = hasAnyPreservedLifetimeTotals(lifetimeTotals);
  const activeLifetimeStats = computeActiveLifetimeStats({
    farmerPurchases,
    buyerSales,
    cashTransactions,
    shrinkageLogs,
    todayDate,
    developerOverrides,
  });
  const hasPrevProfitOverride =
    developerOverrides.enabled &&
    typeof developerOverrides.previousDaysProfitOverride === 'number' &&
    Number.isFinite(developerOverrides.previousDaysProfitOverride);
  const combinedBaselineProfit = Math.round(
    lifetimeTotals.netProfit + activeLifetimeStats.baselineProfitOverride
  );
  const combinedLiveProfit = activeLifetimeStats.liveNetProfit;
  const allTimeAllExpenses =
    allTimeLifetimeTotals.cashExpenses +
    allTimeLifetimeTotals.shrinkageLossValue +
    (allTimeLifetimeTotals.writeOffLossValue || 0);

  const handleDownloadBackup = () => {
    const json = exportDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildBackupFilename();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setImportStatus(`Exported JSON backup file (${buildBackupFilename()}).`);
  };

  const handleCopyBackup = () => {
    navigator.clipboard.writeText(exportDataJson());
    setCopiedBackup(true);
    setTimeout(() => setCopiedBackup(false), 2000);
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus(null);

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = importDataJson(content);
      if (!res.success) {
        setImportStatus(`Error: ${res.message}`);
      } else {
        setImportStatus(res.message);
        setShowImport(false);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setImportStatus('Error: Failed to read selected JSON backup file.');
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setImportStatus(null);
    const res = importDataJson(importText);
    if (!res.success) {
      setImportStatus(`Error: ${res.message}`);
    } else {
      setImportStatus(res.message);
      setShowImport(false);
      setImportText('');
    }
  };

  return (
    <div className="space-y-4">
      {/* Segmented Toggle inside Reports: Reports | Business Graphs | Price History */}
      <div
        role="tablist"
        aria-label="Reports view mode"
        className="grid grid-cols-3 gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl max-w-xl"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'REPORTS'}
          data-testid="reports-subtab-reports"
          onClick={() => setActiveSubTab('REPORTS')}
          className={`py-2 px-1.5 sm:px-3 rounded-lg text-[11px] sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
            activeSubTab === 'REPORTS'
              ? 'bg-emerald-500/15 border border-emerald-500/70 text-emerald-300 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Reports
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'GRAPHS'}
          data-testid="reports-subtab-graphs"
          onClick={() => setActiveSubTab('GRAPHS')}
          className={`py-2 px-1.5 sm:px-3 rounded-lg text-[11px] sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
            activeSubTab === 'GRAPHS'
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
          data-testid="reports-subtab-prices"
          onClick={() => setActiveSubTab('PRICES')}
          className={`py-2 px-1.5 sm:px-3 rounded-lg text-[11px] sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
            activeSubTab === 'PRICES'
              ? 'bg-emerald-500/15 border border-emerald-500/70 text-emerald-300 shadow-sm'
              : 'border border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Price History
        </button>
      </div>

      {activeSubTab === 'GRAPHS' ? (
        <QuickGraphs hideSubTabToggle />
      ) : activeSubTab === 'PRICES' ? (
        <PriceHistoryView />
      ) : (
        <>
      {/* Header */}
      <h1 className="text-2xl font-bold text-white tracking-tight">Audit &amp; Business Analytics</h1>

      {/* Preserved / Override All-Time Lifetime Totals Summary */}
      {(hasPreservedLifetime || hasPrevProfitOverride || hasBoughtKgOverride || hasSoldKgOverride) && (
        <div
          data-testid="preserved-lifetime-summary"
          className="bg-emerald-950/25 border border-emerald-700/50 rounded-xl p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-400 shrink-0" />
              <h2 className="text-sm font-bold text-white">All-Time Lifetime Totals</h2>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300">
              {lifetimeTotals.resetCount > 0
                ? `Preserved across ${lifetimeTotals.resetCount} ${
                    lifetimeTotals.resetCount === 1 ? 'reset' : 'resets'
                  }${hasPrevProfitOverride ? ' + Override' : ''}`
                : hasPrevProfitOverride
                ? 'Baseline Override + Live Recorded'
                : 'Preserved Lifetime Baseline'}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-3">
              <span className="text-[11px] text-slate-400 block">All-Time Net Profit</span>
              <div
                data-testid="lifetime-all-time-profit"
                className={`text-lg font-bold font-mono mt-0.5 tabular-nums ${
                  allTimeLifetimeTotals.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {allTimeLifetimeTotals.netProfit >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(allTimeLifetimeTotals.netProfit))}
              </div>
              <span
                data-testid="lifetime-profit-origin-split"
                className="text-[11px] text-slate-300 font-mono block mt-0.5 tabular-nums"
              >
                Baseline: {combinedBaselineProfit >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(combinedBaselineProfit))} · Live:{' '}
                {combinedLiveProfit >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(combinedLiveProfit))}
              </span>
              <span className="text-[10px] text-slate-400 font-mono block mt-0.5 tabular-nums">
                Live Margin: {allTimeLifetimeTotals.grossProfit >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(allTimeLifetimeTotals.grossProfit))}
              </span>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-3">
              <span className="text-[11px] text-slate-400 block">All-Time Kilos Bought</span>
              <div
                data-testid="lifetime-all-time-kg-bought"
                className="text-lg font-bold text-white font-mono mt-0.5 tabular-nums"
              >
                {formatWeight(allTimeLifetimeTotals.kgBought)}
              </div>
              <span className="text-[11px] text-slate-400 font-mono block mt-0.5 tabular-nums">
                Prior: {formatWeight(lifetimeTotals.kgBought)} · Active:{' '}
                {formatWeight(activeLifetimeStats.kgBought)}
              </span>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-3">
              <span className="text-[11px] text-slate-400 block">All-Time Kilos Sold</span>
              <div
                data-testid="lifetime-all-time-kg-sold"
                className="text-lg font-bold text-white font-mono mt-0.5 tabular-nums"
              >
                {formatWeight(allTimeLifetimeTotals.kgSold)}
              </div>
              <span className="text-[11px] text-slate-400 font-mono block mt-0.5 tabular-nums">
                Prior: {formatWeight(lifetimeTotals.kgSold)} · Active:{' '}
                {formatWeight(activeLifetimeStats.kgSold)}
              </span>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-3">
              <span className="text-[11px] text-slate-400 block">All-Time Expenses &amp; Loss</span>
              <div
                data-testid="lifetime-all-time-expenses"
                className="text-lg font-bold text-rose-400 font-mono mt-0.5 tabular-nums"
              >
                -{formatCurrency(allTimeAllExpenses)}
              </div>
              <span className="text-[11px] text-slate-400 font-mono block mt-0.5 tabular-nums">
                Cash: {formatCurrency(allTimeLifetimeTotals.cashExpenses)} · Loss:{' '}
                {formatWeight(allTimeLifetimeTotals.shrinkageKg)}
                {(allTimeLifetimeTotals.writeOffLossValue || 0) > 0
                  ? ` · Adj: ${formatCurrency(allTimeLifetimeTotals.writeOffLossValue || 0)}`
                  : ''}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Capital Performance Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-xs text-slate-400">
            {hasPrevProfitOverride || hasPreservedLifetime
              ? 'All-Time Total Net Profit'
              : 'Total Realized Margin'}
          </span>
          <div
            data-testid="reports-primary-profit"
            className={`text-xl font-bold font-mono mt-1 tabular-nums ${
              (hasPrevProfitOverride || hasPreservedLifetime
                ? allTimeLifetimeTotals.netProfit
                : totalRealizedProfit) >= 0
                ? 'text-emerald-400'
                : 'text-rose-400'
            }`}
          >
            {(hasPrevProfitOverride || hasPreservedLifetime
              ? allTimeLifetimeTotals.netProfit
              : totalRealizedProfit) >= 0
              ? '+'
              : '-'}
            {formatCurrency(
              Math.abs(
                hasPrevProfitOverride || hasPreservedLifetime
                  ? allTimeLifetimeTotals.netProfit
                  : totalRealizedProfit
              )
            )}
          </div>
          <span
            data-testid="reports-net-after-expenses"
            className={`text-[11px] font-mono mt-0.5 block tabular-nums ${
              totalCumulativeNetProfit >= 0 ? 'text-slate-400' : 'text-rose-400'
            }`}
          >
            {hasPrevProfitOverride || hasPreservedLifetime ? (
              <>
                Baseline: {combinedBaselineProfit >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(combinedBaselineProfit))} · Live:{' '}
                {totalCumulativeNetProfit >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(totalCumulativeNetProfit))}
              </>
            ) : (
              <>
                Net after expenses: {totalCumulativeNetProfit >= 0 ? '' : '-'}
                {formatCurrency(Math.abs(totalCumulativeNetProfit))}
              </>
            )}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">Cumulative Volume Traded</span>
            {(hasSoldKgOverride || hasBoughtKgOverride) && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-semibold text-amber-300">
                Override
              </span>
            )}
          </div>
          <div
            data-testid="analytics-cumulative-kg-sold"
            className="text-xl font-bold text-white font-mono mt-1 tabular-nums"
          >
            {formatWeight(totalSoldKg)}
          </div>
          <span
            data-testid="analytics-cumulative-kg-bought"
            className="text-[11px] text-slate-400 mt-0.5 block font-mono tabular-nums"
          >
            Bought: {formatWeight(totalPurchasedKg)}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-xs text-slate-400">Total Expenses &amp; Adjustments</span>
          <div
            data-testid="reports-total-expenses"
            className="text-xl font-bold text-rose-400 font-mono mt-1 tabular-nums"
          >
            -{formatCurrency(totalAllExpenses + totalWriteOffLosses)}
          </div>
          <span
            data-testid="reports-expenses-breakdown"
            className="text-[11px] text-slate-400 font-mono mt-0.5 block tabular-nums"
          >
            Cash: {formatCurrency(totalCashExpenses)} · Loss: {formatCurrency(totalShrinkageLossValue)} ({totalShrinkageLostKg} kg)
            {totalWriteOffLosses > 0 ? ` · Adj: ${formatCurrency(totalWriteOffLosses)}` : ''}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-xs text-slate-400">Overdue Capital at Risk</span>
          <div className="text-xl font-bold text-amber-400 font-mono mt-1 tabular-nums">
            {formatCurrency(creditAging.fourToSevenDays + creditAging.severeOverdue)}
          </div>
        </div>
      </div>

      {/* Capital Allocation & Health Breakdown */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow">
        <h2 className="text-base font-bold text-white mb-3 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          <span>Capital Allocation Breakdown</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700/50 space-y-2">
            <div className="flex justify-between items-center text-slate-400">
              <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <Wallet className="w-4 h-4" />
                <span>Liquid Cash</span>
              </span>
              <span className="font-mono tabular-nums">
                {totalWorkingCapital > 0
                  ? ((totalLiquidCash / totalWorkingCapital) * 100).toFixed(1)
                  : '0.0'}
                %
              </span>
            </div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {formatCurrency(totalLiquidCash)}
            </div>
            <div className="text-slate-400 space-y-1 pt-1 border-t border-slate-700/40">
              <div className="flex justify-between">
                <span>Drawer:</span>
                <span className="font-mono text-slate-200 tabular-nums">{formatCurrency(drawerCash)}</span>
              </div>
              <div className="flex justify-between">
                <span>Bank Account:</span>
                <span className="font-mono text-slate-200 tabular-nums">{formatCurrency(bankBalance)}</span>
              </div>
              <div className="flex justify-between">
                <span>Wallet:</span>
                <span className="font-mono text-violet-300 tabular-nums">{formatCurrency(walletBalance)}</span>
              </div>
              {heldUpBalance > 0 && (
                <div className="flex justify-between text-amber-300 pt-1 border-t border-slate-700/40">
                  <span>Held Up (Lent Out):</span>
                  <span className="font-mono tabular-nums">{formatCurrency(heldUpBalance)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700/50 space-y-2">
            <div className="flex justify-between items-center text-slate-400">
              <span className="flex items-center gap-1.5 text-amber-400 font-semibold">
                <Warehouse className="w-4 h-4" />
                <span>Chili Stock</span>
              </span>
              <span className="font-mono tabular-nums">
                {totalWorkingCapital > 0
                  ? ((inventoryValue / totalWorkingCapital) * 100).toFixed(1)
                  : '0.0'}
                %
              </span>
            </div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {formatCurrency(inventoryValue)}
            </div>
            <div className="text-slate-400 space-y-1 pt-1 border-t border-slate-700/40">
              {varieties.map((v) => (
                <div key={v.id} className="flex justify-between gap-2 min-w-0">
                  <span className="truncate pr-2">{v.name}:</span>
                  <span className="font-mono tabular-nums text-slate-200 shrink-0">{formatCurrency(calculateVarietyStockValue(v, stockLots))}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700/50 space-y-2">
            <div className="flex justify-between items-center text-slate-400">
              <span className="flex items-center gap-1.5 text-blue-400 font-semibold">
                <Users className="w-4 h-4" />
                <span>Buyer Receivables</span>
              </span>
              <span className="font-mono tabular-nums">
                {totalWorkingCapital > 0
                  ? ((uncollectedCredits / totalWorkingCapital) * 100).toFixed(1)
                  : '0.0'}
                %
              </span>
            </div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {formatCurrency(uncollectedCredits)}
            </div>
            <div className="text-slate-400 space-y-1 pt-1 border-t border-slate-700/40">
              <div className="flex justify-between">
                <span>Within 3 Days:</span>
                <span className="font-mono tabular-nums text-slate-200">{formatCurrency(creditAging.withinThreeDays)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delayed (&gt;3 Days):</span>
                <span className="font-mono tabular-nums text-rose-400 font-semibold">{formatCurrency(creditAging.fourToSevenDays + creditAging.severeOverdue)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Data Export Hub: Spreadsheets & Reports */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow space-y-3">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
          <span>Export Trading Data &amp; Spreadsheets (CSV)</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Export Daily Profits */}
          <div className="p-3.5 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-2.5">
            <div className="flex items-center gap-2 text-white font-semibold text-sm">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span>Daily Profits &amp; Margins</span>
            </div>
            <button
              onClick={() => exportDailyProfitsCSV(dailyProfitsHistory)}
              className="w-full py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Download Daily Profits (.csv)</span>
            </button>
          </div>

          {/* Export Buyer Sales */}
          <div className="p-3.5 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-2.5">
            <div className="flex items-center gap-2 text-white font-semibold text-sm">
              <FileText className="w-4 h-4 text-blue-400" />
              <span>Buyer Sales &amp; Invoices</span>
            </div>
            <button
              onClick={() => exportBuyerSalesCSV(buyerSales)}
              className="w-full py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-400" />
              <span>Download Sales Ledger (.csv)</span>
            </button>
          </div>

          {/* Export Farmer Purchases */}
          <div className="p-3.5 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-2.5">
            <div className="flex items-center gap-2 text-white font-semibold text-sm">
              <Scale className="w-4 h-4 text-amber-400" />
              <span>Farmer Purchases &amp; Pay-Later</span>
            </div>
            <button
              onClick={() => exportFarmerPurchasesCSV(farmerPurchases)}
              className="w-full py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Download Purchases (.csv)</span>
            </button>
          </div>

          {/* Export Buyer Credits */}
          <div className="p-3.5 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-2.5">
            <div className="flex items-center gap-2 text-white font-semibold text-sm">
              <Users className="w-4 h-4 text-rose-400" />
              <span>Buyer Credits &amp; Aging</span>
            </div>
            <button
              onClick={() => exportBuyerCreditsCSV(buyerSales)}
              className="w-full py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-rose-400" />
              <span>Download Credits Report (.csv)</span>
            </button>
          </div>

          {/* Export Wholesale Buyers Directory */}
          <div className="p-3.5 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-2.5">
            <div className="flex items-center gap-2 text-white font-semibold text-sm">
              <Users className="w-4 h-4 text-emerald-400" />
              <span>Wholesale Buyers Directory</span>
            </div>
            <button
              onClick={() => exportBuyersDirectoryCSV(buyersDirectory)}
              className="w-full py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Download Directory (.csv)</span>
            </button>
          </div>

          {/* Export Cash Register */}
          <div className="p-3.5 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-2.5">
            <div className="flex items-center gap-2 text-white font-semibold text-sm">
              <Wallet className="w-4 h-4 text-cyan-400" />
              <span>Cash Register Ledger</span>
            </div>
            <button
              onClick={() => exportCashRegisterCSV(cashTransactions)}
              className="w-full py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Download Cash Log (.csv)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Backup, Portability, and Reset Options */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow space-y-3">
        <h2 className="text-base font-bold text-white">Backup, Restore &amp; Settings (JSON)</h2>

        {importStatus && (
          <div className={`p-3 rounded-lg text-xs font-semibold ${importStatus.startsWith('Error') ? 'bg-rose-950/60 text-rose-300 border border-rose-800' : 'bg-emerald-950/60 text-emerald-300 border border-emerald-800'}`}>
            {importStatus}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          aria-label="Import ledger JSON backup file"
          onChange={handleImportFileChange}
          className="hidden"
        />

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>Export Backup (JSON)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer border border-amber-500/50"
          >
            <Upload className="w-4 h-4 text-amber-400" />
            <span>Import Backup (JSON)</span>
          </button>

          <button
            type="button"
            onClick={handleCopyBackup}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer border border-slate-700"
          >
            {copiedBackup ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span>Backup Copied!</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="w-4 h-4 text-blue-400" />
                <span>Copy JSON</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowImport(!showImport)}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer border border-slate-700"
          >
            <span>Paste JSON Manually</span>
          </button>

          <button
            type="button"
            onClick={onOpenResetModal}
            className="w-full sm:w-auto sm:ml-auto justify-center px-4 py-2.5 bg-rose-950/50 hover:bg-rose-900/70 text-rose-200 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer border border-rose-700/70"
          >
            <Trash2 className="w-4 h-4 text-rose-400" />
            <span>Reset Data</span>
          </button>
        </div>

        {showImport && (
          <form onSubmit={handleImportSubmit} className="pt-3 border-t border-slate-800 space-y-3">
            <label className="block text-xs font-medium text-slate-300">
              Paste JSON Backup Content Below:
            </label>
            <textarea
              required
              rows={4}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Paste JSON text here..."
              className="w-full p-3 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white font-mono"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
              >
                Apply & Restore
              </button>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
        </>
      )}
    </div>
  );
};
