import React, { useRef, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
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
  RefreshCw,
  FileSpreadsheet,
  AlertTriangle,
  TrendingUp,
  Warehouse,
  Users,
  Wallet,
  Check,
  FileText,
  Scale,
} from 'lucide-react';

export const AnalyticsView: React.FC = () => {
  const {
    totalWorkingCapital,
    drawerCash,
    bankBalance,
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
    exportDataJson,
    importDataJson,
    resetToDemoData,
  } = useChili();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importText, setImportText] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [copiedBackup, setCopiedBackup] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  // Cumulative numbers
  const totalPurchasedKg = farmerPurchases.reduce((acc, p) => acc + p.netWeightKg, 0);
  const totalSoldKg = buyerSales.reduce((acc, s) => acc + s.netWeightKg, 0);
  const totalRealizedProfit = buyerSales.reduce((acc, s) => acc + s.grossProfit, 0);
  const totalShrinkageLostKg = shrinkageLogs.reduce((acc, s) => acc + s.lostKg, 0);
  const totalShrinkageLossValue = shrinkageLogs.reduce((acc, s) => acc + s.estimatedCostLoss, 0);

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
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Audit & Business Analytics</h1>
        <p className="text-xs text-slate-400 mt-1">
          Long-term capital growth tracking, trading volume metrics, and data backup safety.
        </p>
      </div>

      {/* Capital Performance Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Total Realized Margin:</span>
          <div className="text-xl font-bold text-emerald-400 font-mono mt-1 tabular-nums">
            +{formatCurrency(totalRealizedProfit)}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Net gross profit earned across all sales</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Cumulative Volume Traded:</span>
          <div className="text-xl font-bold text-white font-mono mt-1 tabular-nums">
            {formatWeight(totalSoldKg)}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Bought: {formatWeight(totalPurchasedKg)}</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Moisture Shrinkage Loss:</span>
          <div className="text-xl font-bold text-rose-400 font-mono mt-1 tabular-nums">
            -{formatCurrency(totalShrinkageLossValue)}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">{totalShrinkageLostKg} kg weight lost to drying</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Overdue Capital at Risk:</span>
          <div className="text-xl font-bold text-amber-400 font-mono mt-1 tabular-nums">
            {formatCurrency(creditAging.fourToSevenDays + creditAging.severeOverdue)}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Credits pending &gt;3 days</span>
        </div>
      </div>

      {/* Capital Allocation & Health Breakdown */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow">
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
              <span className="font-mono">{(( (drawerCash + bankBalance) / totalWorkingCapital) * 100).toFixed(1)}%</span>
            </div>
            <div className="text-lg font-bold text-white font-mono">
              {formatCurrency(drawerCash + bankBalance)}
            </div>
            <div className="text-slate-400 space-y-1 pt-1 border-t border-slate-700/40">
              <div className="flex justify-between">
                <span>Shop Cash Drawer:</span>
                <span className="font-mono text-slate-200">{formatCurrency(drawerCash)}</span>
              </div>
              <div className="flex justify-between">
                <span>Bank Account:</span>
                <span className="font-mono text-slate-200">{formatCurrency(bankBalance)}</span>
              </div>
            </div>
          </div>

          <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700/50 space-y-2">
            <div className="flex justify-between items-center text-slate-400">
              <span className="flex items-center gap-1.5 text-amber-400 font-semibold">
                <Warehouse className="w-4 h-4" />
                <span>Chili Stock</span>
              </span>
              <span className="font-mono">{((inventoryValue / totalWorkingCapital) * 100).toFixed(1)}%</span>
            </div>
            <div className="text-lg font-bold text-white font-mono">
              {formatCurrency(inventoryValue)}
            </div>
            <div className="text-slate-400 space-y-1 pt-1 border-t border-slate-700/40">
              {varieties.map((v) => (
                <div key={v.id} className="flex justify-between">
                  <span className="truncate pr-2">{v.name}:</span>
                  <span className="font-mono text-slate-200 shrink-0">{formatCurrency(v.netKgInStock * v.avgCostPerKg)}</span>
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
              <span className="font-mono">{((uncollectedCredits / totalWorkingCapital) * 100).toFixed(1)}%</span>
            </div>
            <div className="text-lg font-bold text-white font-mono">
              {formatCurrency(uncollectedCredits)}
            </div>
            <div className="text-slate-400 space-y-1 pt-1 border-t border-slate-700/40">
              <div className="flex justify-between">
                <span>Within 3 Days:</span>
                <span className="font-mono text-slate-200">{formatCurrency(creditAging.withinThreeDays)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delayed (&gt;3 Days):</span>
                <span className="font-mono text-rose-400 font-semibold">{formatCurrency(creditAging.fourToSevenDays + creditAging.severeOverdue)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Data Export Hub: Spreadsheets & Reports */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
              <span>Export Trading Data & Spreadsheets (CSV)</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Download clean spreadsheet files (.csv) compatible with Microsoft Excel, Google Sheets, or Apple Numbers.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Export Daily Profits */}
          <div className="p-4 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <span>Daily Profits & Margins</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Full history of daily gross profit, store expenses, net margin, and Wanni vs MICH breakdown.
              </p>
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
          <div className="p-4 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm">
                <FileText className="w-4 h-4 text-blue-400" />
                <span>Buyer Sales & Invoices</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Every outward invoice issued: bags, weights, selling rates, spot cash received, and remaining credit.
              </p>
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
          <div className="p-4 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm">
                <Scale className="w-4 h-4 text-amber-400" />
                <span>Farmer Purchases & Pay-Later</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                All farmer weigh-in vouchers, tare deductions, cash handed over, and pending pay-later debts.
              </p>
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
          <div className="p-4 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm">
                <Users className="w-4 h-4 text-rose-400" />
                <span>Buyer Credits & Aging</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Active debts, due dates, payments collected so far, and overdue risk status (1-3d, 4-7d, &gt;7d).
              </p>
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
          <div className="p-4 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm">
                <Users className="w-4 h-4 text-emerald-400" />
                <span>Wholesale Buyers Directory</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Full buyer phonebook, towns, total bags/kg traded, lifetime revenue, and outstanding balance.
              </p>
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
          <div className="p-4 bg-slate-800/50 rounded-xl border border-slate-700/60 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm">
                <Wallet className="w-4 h-4 text-cyan-400" />
                <span>Cash Register Ledger</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Complete chronological log of cash in, farmer cash out, expenses, and drawer reconciliations.
              </p>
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
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow space-y-4">
        <div>
          <h2 className="text-base font-bold text-white">Backup, Restore &amp; Settings (JSON)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            All your stock batches, ledger entries, and settings are auto-saved offline. Download a JSON backup to your phone&apos;s Downloads folder or restore anytime.
          </p>
        </div>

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

          {confirmingReset ? (
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => {
                  resetToDemoData();
                  setConfirmingReset(false);
                  setImportStatus('Ledger reset back to demo starting data.');
                }}
                className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="px-4 py-2.5 bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer border border-slate-700 ml-auto"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reset Demo Data</span>
            </button>
          )}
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
    </div>
  );
};
