import React, { useEffect, useRef, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { buildBackupFilename } from '../utils/ledgerStorage';
import { LedgerAuditReport } from '../utils/ledgerAudit';
import { MoneyLocation } from '../types';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import {
  ALL_MONEY_LOCATIONS,
  MONEY_LOCATION_LABELS,
  getOwnCashAtLocation,
  roundMoney,
} from '../utils/treasuryMath';
import {
  X,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  HardDrive,
  FileJson,
  Copy,
  Check,
  Trash2,
  ShieldCheck,
  Wrench,
  Lock,
  Unlock,
  RotateCcw,
  PackagePlus,
  Award,
} from 'lucide-react';

interface BackupRestoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenResetModal: () => void;
  resetCompletedCount?: number;
  lastResetKeptLifetime?: boolean;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  isOpen,
  onClose,
  onOpenResetModal,
  resetCompletedCount = 0,
  lastResetKeptLifetime = false,
}) => {
  const {
    varieties,
    stockLots,
    buyerSales,
    farmerPurchases,
    buyersDirectory,
    cashTransactions,
    drawerCash,
    bankBalance,
    walletBalance,
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    heldUpBalance,
    todayDate,
    developerOverrides,
    setDeveloperOverrides,
    lifetimeTotals,
    allTimeLifetimeTotals,
    updateLifetimeTotals,
    resetLifetimeTotals,
    applyDeveloperManualBalances,
    addDeveloperOpeningStockBatch,
    addDeveloperOpeningBuyerCredit,
    addDeveloperOpeningFarmerPayable,
    deleteDeveloperStockBatch,
    runLedgerAudit,
    exportDataJson,
    importDataJson,
  } = useChili();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Developer Mode state (OFF by default unless unlocked in context)
  const [showUnlockConfirm, setShowUnlockConfirm] = useState(false);
  const [auditReport, setAuditReport] = useState<LedgerAuditReport | null>(null);
  const [prevProfitInput, setPrevProfitInput] = useState('');
  const [baseCapitalInput, setBaseCapitalInput] = useState('');
  const [kgSoldInput, setKgSoldInput] = useState('');
  const [kgBoughtInput, setKgBoughtInput] = useState('');

  const [drawerOwnInput, setDrawerOwnInput] = useState('0');
  const [drawerLoanInput, setDrawerLoanInput] = useState('0');
  const [bankOwnInput, setBankOwnInput] = useState('0');
  const [bankLoanInput, setBankLoanInput] = useState('0');
  const [walletOwnInput, setWalletOwnInput] = useState('0');
  const [walletLoanInput, setWalletLoanInput] = useState('0');
  const [heldUpInput, setHeldUpInput] = useState('0');

  // Developer Mode Opening Stock Batch inputs
  const [openVarietyId, setOpenVarietyId] = useState<string>('');
  const [openCustomName, setOpenCustomName] = useState<string>('');
  const [openWeightInput, setOpenWeightInput] = useState<string>('');
  const [openCostRateInput, setOpenCostRateInput] = useState<string>('');
  const [openBagsInput, setOpenBagsInput] = useState<string>('');
  const [openDateInput, setOpenDateInput] = useState<string>('');
  const [openSupplierNote, setOpenSupplierNote] = useState<string>('');
  const [openBaselineChecked, setOpenBaselineChecked] = useState<boolean>(true);
  const [openPaymentLocation, setOpenPaymentLocation] = useState<MoneyLocation | ''>('');

  // Developer Mode Opening / Existing Credits (Receivables & Payables)
  const [openCreditType, setOpenCreditType] = useState<'BUYER_RECEIVABLE' | 'FARMER_PAYABLE'>(
    'BUYER_RECEIVABLE'
  );
  const [openCreditParty, setOpenCreditParty] = useState<string>('');
  const [openCreditAmount, setOpenCreditAmount] = useState<string>('');
  const [openCreditNote, setOpenCreditNote] = useState<string>('');

  // Developer Mode Manage / Delete Stock state
  const [confirmingDeleteLotId, setConfirmingDeleteLotId] = useState<string | null>(null);

  // Developer Mode Preserved Lifetime Totals inputs
  const [ltNetProfitInput, setLtNetProfitInput] = useState('0');
  const [ltGrossProfitInput, setLtGrossProfitInput] = useState('0');
  const [ltKgBoughtInput, setLtKgBoughtInput] = useState('0');
  const [ltKgSoldInput, setLtKgSoldInput] = useState('0');

  useEffect(() => {
    if (resetCompletedCount > 0) {
      setStatus({
        type: 'success',
        text: lastResetKeptLifetime
          ? 'Active ledger records cleared. All-Time Lifetime Totals were preserved.'
          : 'All saved ledger records on this device have been permanently erased.',
      });
    }
  }, [resetCompletedCount, lastResetKeptLifetime]);

  useEffect(() => {
    if (!isOpen) return;
    setShowUnlockConfirm(false);
    setConfirmingDeleteLotId(null);
    setPrevProfitInput(
      typeof developerOverrides.previousDaysProfitOverride === 'number'
        ? String(developerOverrides.previousDaysProfitOverride)
        : ''
    );
    setBaseCapitalInput(
      typeof developerOverrides.baseCapitalOverride === 'number'
        ? String(developerOverrides.baseCapitalOverride)
        : ''
    );
    setKgSoldInput(
      typeof developerOverrides.cumulativeKgSoldOverride === 'number'
        ? String(developerOverrides.cumulativeKgSoldOverride)
        : ''
    );
    setKgBoughtInput(
      typeof developerOverrides.cumulativeKgBoughtOverride === 'number'
        ? String(developerOverrides.cumulativeKgBoughtOverride)
        : ''
    );
    setDrawerOwnInput(
      String(
        getOwnCashAtLocation(
          drawerCash,
          loanCashByLocation.DRAWER || 0,
          buyerAdvanceCashByLocation.DRAWER || 0
        )
      )
    );
    setDrawerLoanInput(String(loanCashByLocation.DRAWER || 0));
    setBankOwnInput(
      String(
        getOwnCashAtLocation(
          bankBalance,
          loanCashByLocation.BANK || 0,
          buyerAdvanceCashByLocation.BANK || 0
        )
      )
    );
    setBankLoanInput(String(loanCashByLocation.BANK || 0));
    setWalletOwnInput(
      String(
        getOwnCashAtLocation(
          walletBalance,
          loanCashByLocation.WALLET || 0,
          buyerAdvanceCashByLocation.WALLET || 0
        )
      )
    );
    setWalletLoanInput(String(loanCashByLocation.WALLET || 0));
    setHeldUpInput(String(heldUpBalance || 0));
    setOpenVarietyId((prev) => prev || varieties[0]?.id || '__CUSTOM__');
    setOpenDateInput((prev) => prev || todayDate);
    setLtNetProfitInput(String(lifetimeTotals.netProfit || 0));
    setLtGrossProfitInput(String(lifetimeTotals.grossProfit || 0));
    setLtKgBoughtInput(String(lifetimeTotals.kgBought || 0));
    setLtKgSoldInput(String(lifetimeTotals.kgSold || 0));
  }, [
    isOpen,
    developerOverrides,
    lifetimeTotals,
    drawerCash,
    bankBalance,
    walletBalance,
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    heldUpBalance,
    varieties,
    todayDate,
  ]);

  if (!isOpen) return null;

  const parseOptionalNum = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  };

  const handleApplyMetricOverrides = () => {
    const nextPrev = parseOptionalNum(prevProfitInput);
    const nextBase = parseOptionalNum(baseCapitalInput);
    const nextKgSold = parseOptionalNum(kgSoldInput);
    const nextKgBought = parseOptionalNum(kgBoughtInput);

    if (prevProfitInput.trim() && nextPrev === null) {
      setStatus({ type: 'error', text: 'Previous Days Profit override must be a valid number.' });
      return;
    }
    if (baseCapitalInput.trim() && (nextBase === null || nextBase < 0)) {
      setStatus({ type: 'error', text: 'Base Capital override must be 0 or greater.' });
      return;
    }
    if (kgSoldInput.trim() && (nextKgSold === null || nextKgSold < 0)) {
      setStatus({ type: 'error', text: 'Cumulative Kg Sold override must be 0 or greater.' });
      return;
    }
    if (kgBoughtInput.trim() && (nextKgBought === null || nextKgBought < 0)) {
      setStatus({ type: 'error', text: 'Cumulative Kg Bought override must be 0 or greater.' });
      return;
    }

    setDeveloperOverrides({
      ...developerOverrides,
      enabled: true,
      previousDaysProfitOverride: nextPrev,
      baseCapitalOverride: nextBase,
      cumulativeKgSoldOverride: nextKgSold,
      cumulativeKgBoughtOverride: nextKgBought,
    });
    setStatus({ type: 'success', text: 'Developer metric overrides updated.' });
  };

  const handleResetAllMetricOverrides = () => {
    setPrevProfitInput('');
    setBaseCapitalInput('');
    setKgSoldInput('');
    setKgBoughtInput('');
    setDeveloperOverrides({
      ...developerOverrides,
      previousDaysProfitOverride: null,
      baseCapitalOverride: null,
      cumulativeKgSoldOverride: null,
      cumulativeKgBoughtOverride: null,
    });
    setStatus({
      type: 'success',
      text: 'Cleared all Developer metric overrides back to calculated ledger values.',
    });
  };

  const handleApplyLifetimeTotals = () => {
    const netProfit = Number(ltNetProfitInput.trim() || 0);
    const grossProfit = Number(ltGrossProfitInput.trim() || 0);
    const kgBought = Number(ltKgBoughtInput.trim() || 0);
    const kgSold = Number(ltKgSoldInput.trim() || 0);

    if (!Number.isFinite(netProfit) || !Number.isFinite(grossProfit)) {
      setStatus({ type: 'error', text: 'Lifetime Profit and Margin must be valid numbers.' });
      return;
    }
    if (!Number.isFinite(kgBought) || kgBought < 0 || !Number.isFinite(kgSold) || kgSold < 0) {
      setStatus({ type: 'error', text: 'Lifetime Kilos Bought and Sold must be 0 or greater.' });
      return;
    }

    updateLifetimeTotals({
      netProfit,
      grossProfit,
      kgBought,
      kgSold,
    });
    setStatus({ type: 'success', text: 'Updated preserved All-Time Lifetime Totals baseline.' });
  };

  const handleResetLifetimeTotals = () => {
    resetLifetimeTotals();
    setLtNetProfitInput('0');
    setLtGrossProfitInput('0');
    setLtKgBoughtInput('0');
    setLtKgSoldInput('0');
    setStatus({ type: 'success', text: 'Preserved All-Time Lifetime Totals reset to 0.' });
  };

  const handleApplyManualBuckets = () => {
    const dOwn = Number(drawerOwnInput) || 0;
    const dLoan = Number(drawerLoanInput) || 0;
    const bOwn = Number(bankOwnInput) || 0;
    const bLoan = Number(bankLoanInput) || 0;
    const wOwn = Number(walletOwnInput) || 0;
    const wLoan = Number(walletLoanInput) || 0;
    const heldUp = Number(heldUpInput) || 0;

    if ([dOwn, dLoan, bOwn, bLoan, wOwn, wLoan, heldUp].some((v) => !Number.isFinite(v) || v < 0)) {
      setStatus({ type: 'error', text: 'All manual bucket balances must be valid numbers >= 0.' });
      return;
    }

    const res = applyDeveloperManualBalances({
      drawerOwn: dOwn,
      drawerLoan: dLoan,
      bankOwn: bOwn,
      bankLoan: bLoan,
      walletOwn: wOwn,
      walletLoan: wLoan,
      heldUpBalance: heldUp,
    });
    setStatus({ type: res.success ? 'success' : 'error', text: res.message });
  };

  const handleRunAudit = () => {
    const report = runLedgerAudit();
    setAuditReport(report);
  };

  const handleAddOpeningStockBatch = () => {
    const weightKg = parseFloat(openWeightInput);
    const costRatePerKg = parseFloat(openCostRateInput);
    const bagsCount = parseInt(openBagsInput || '0', 10) || 0;

    if (!Number.isFinite(weightKg) || weightKg <= 0) {
      setStatus({ type: 'error', text: 'Opening batch weight (kg) must be greater than zero.' });
      return;
    }
    if (!Number.isFinite(costRatePerKg) || costRatePerKg < 0) {
      setStatus({ type: 'error', text: 'Opening batch cost rate (Rs./kg) must be 0 or greater.' });
      return;
    }
    if (openVarietyId === '__CUSTOM__' && !openCustomName.trim()) {
      setStatus({ type: 'error', text: 'Please enter a custom produce name.' });
      return;
    }
    const batchCost = roundMoney(weightKg * costRatePerKg);
    if (!openBaselineChecked && batchCost > 0 && !openPaymentLocation) {
      setStatus({
        type: 'error',
        text: 'Select Drawer, Bank Account, or Wallet explicitly when deducting from cash.',
      });
      return;
    }

    const res = addDeveloperOpeningStockBatch({
      varietyId: openVarietyId === '__CUSTOM__' ? '' : openVarietyId,
      customItemName: openVarietyId === '__CUSTOM__' ? openCustomName.trim() : undefined,
      weightKg,
      costRatePerKg,
      bagsCount,
      date: openDateInput || todayDate,
      supplierNote: openSupplierNote.trim() || undefined,
      openingBaseline: openBaselineChecked,
      paymentLocation: !openBaselineChecked && openPaymentLocation ? openPaymentLocation : undefined,
    });

    setStatus({ type: res.success ? 'success' : 'error', text: res.message });
    if (res.success) {
      setOpenCustomName('');
      setOpenWeightInput('');
      setOpenCostRateInput('');
      setOpenBagsInput('');
      setOpenSupplierNote('');
      setOpenBaselineChecked(true);
      setOpenPaymentLocation('');
    }
  };

  const handleConfirmDeleteStockBatch = (lotId: string) => {
    const res = deleteDeveloperStockBatch(lotId);
    setConfirmingDeleteLotId(null);
    setStatus({ type: res.success ? 'success' : 'error', text: res.message });
  };

  const activeStockBatches = stockLots
    .filter((l) => (Number(l.remainingWeightKg) || 0) > 0.0005)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.timestamp || 0) - (a.timestamp || 0));

  const handleAddOpeningCredit = () => {
    const cleanParty = openCreditParty.trim();
    const amount = roundMoney(parseFloat(openCreditAmount) || 0);

    if (!cleanParty) {
      setStatus({
        type: 'error',
        text:
          openCreditType === 'BUYER_RECEIVABLE'
            ? 'Please enter the Buyer Name.'
            : 'Please enter the Farmer / Supplier Name.',
      });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setStatus({ type: 'error', text: 'Amount Owed (Rs.) must be greater than zero.' });
      return;
    }

    const res =
      openCreditType === 'BUYER_RECEIVABLE'
        ? addDeveloperOpeningBuyerCredit({
            buyerName: cleanParty,
            amount,
            notes: openCreditNote.trim() || undefined,
            date: todayDate,
          })
        : addDeveloperOpeningFarmerPayable({
            farmerName: cleanParty,
            amount,
            notes: openCreditNote.trim() || undefined,
            date: todayDate,
          });

    setStatus({ type: res.success ? 'success' : 'error', text: res.message });
    if (res.success) {
      setOpenCreditParty('');
      setOpenCreditAmount('');
      setOpenCreditNote('');
    }
  };

  const handleExportJsonFile = () => {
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
    setStatus({
      type: 'success',
      text: `Exported JSON backup (${buildBackupFilename()}) with all stock batches, sales, purchases, and ledger records.`,
    });
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(exportDataJson());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatus({ type: 'error', text: 'Could not copy to clipboard. Use Download JSON File instead.' });
    }
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = importDataJson(content);
      if (res.success) {
        setStatus({ type: 'success', text: res.message });
      } else {
        setStatus({ type: 'error', text: res.message });
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setStatus({ type: 'error', text: 'Failed to read the selected backup file.' });
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-xl w-full text-slate-100 shadow-2xl my-6 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <FileJson className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">Settings, Backup &amp; Restore</h2>
              <p className="text-xs text-slate-400">
                Export your offline ledger to JSON, restore a saved backup, run math audit, or manage overrides.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backup and settings modal"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Current Stored Records Summary */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <HardDrive className="w-3.5 h-3.5" />
              <span>Auto-Saved Locally (IndexedDB + localStorage)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2">
                <span className="text-slate-400 block text-[11px]">Stock Batches</span>
                <strong className="font-mono text-white text-sm">{stockLots.length}</strong>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2">
                <span className="text-slate-400 block text-[11px]">Buyer Sales</span>
                <strong className="font-mono text-white text-sm">{buyerSales.length}</strong>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2">
                <span className="text-slate-400 block text-[11px]">Purchases</span>
                <strong className="font-mono text-white text-sm">{farmerPurchases.length}</strong>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2">
                <span className="text-slate-400 block text-[11px]">Buyers / Logs</span>
                <strong className="font-mono text-white text-sm">
                  {buyersDirectory.length} / {cashTransactions.length}
                </strong>
              </div>
            </div>
          </div>

          {status && (
            <div
              role="status"
              className={`p-3 rounded-lg text-xs font-medium flex items-start gap-2 border ${
                status.type === 'success'
                  ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                  : 'bg-rose-950/60 border-rose-700/70 text-rose-200'
              }`}
            >
              {status.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <span>{status.text}</span>
            </div>
          )}

          {/* Export Section */}
          <div className="bg-slate-800/40 border border-slate-700/60 rounded-xl p-4 space-y-2.5">
            <div>
              <h3 className="text-sm font-bold text-white">1. Export Ledger Backup</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Download a complete <span className="font-mono text-slate-300">.json</span> backup of all stock batches, sales, credits, profits, and cash records to save on your phone or computer.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportJsonFile}
                className="flex-1 py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>Export Backup (JSON)</span>
              </button>
              <button
                type="button"
                onClick={handleCopyJson}
                className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>
          </div>

          {/* Import Section */}
          <div className="bg-slate-800/40 border border-slate-700/60 rounded-xl p-4 space-y-2.5">
            <div>
              <h3 className="text-sm font-bold text-white">2. Import Ledger Backup</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Select a previously exported <span className="font-mono text-slate-300">.json</span> backup file from your Downloads folder to restore all stock batches, ledger entries, and settings immediately.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Import JSON backup file"
              onChange={handleImportFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-white border border-amber-500/50 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4 text-amber-400" />
              <span>Import Backup (JSON)</span>
            </button>
          </div>

          {/* Reset Storage Section */}
          <div className="bg-rose-950/20 border border-rose-900/50 rounded-xl p-4 space-y-2.5">
            <div>
              <h3 className="text-sm font-bold text-rose-200">3. Reset Saved Device Data</h3>
              <p className="text-xs text-rose-200/75 mt-0.5">
                Permanently erase all saved ledger records on this device and wipe local storage. Requires typing <span className="font-mono font-bold text-rose-300">RESET</span> to confirm.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenResetModal}
              className="w-full py-2.5 px-4 bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-700/70 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>Reset Data</span>
            </button>
          </div>

          {/* 4. Developer Mode & Ledger Math Audit */}
          <div className="bg-slate-950/70 border border-slate-700/70 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-white">4. Developer Mode &amp; Math Audit</h3>
                  <p className="text-[11px] text-slate-400">
                    Run live ledger integrity checks or manually reconcile summary metrics and money buckets.
                  </p>
                </div>
              </div>
              {developerOverrides.enabled ? (
                <button
                  type="button"
                  data-testid="dev-mode-lock-btn"
                  onClick={() => {
                    setDeveloperOverrides({ ...developerOverrides, enabled: false });
                    setShowUnlockConfirm(false);
                    setStatus({ type: 'success', text: 'Developer Mode locked.' });
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Lock className="w-3 h-3 text-slate-300" />
                  <span>Lock</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="dev-mode-unlock-btn"
                  onClick={() => setShowUnlockConfirm((prev) => !prev)}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-[11px] font-bold text-amber-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Unlock className="w-3 h-3" />
                  <span>Unlock</span>
                </button>
              )}
            </div>

            {/* In-App Confirmation Prompt (never window.confirm) */}
            {!developerOverrides.enabled && showUnlockConfirm && (
              <div
                data-testid="dev-mode-confirm-box"
                className="p-3 rounded-lg bg-amber-950/40 border border-amber-600/60 space-y-2.5 text-xs"
              >
                <p className="text-amber-200 leading-relaxed">
                  <strong>Enable Developer Mode?</strong> This exposes manual overrides for Base Capital, Previous Days Profit, Cumulative Kg Sold &amp; Bought, Opening Credits/Payables, and Drawer/Bank/Wallet/Held Up balances. Only use for advanced ledger audits or reconciliation.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="dev-mode-confirm-unlock-btn"
                    onClick={() => {
                      setDeveloperOverrides({ ...developerOverrides, enabled: true });
                      setShowUnlockConfirm(false);
                      setStatus({ type: 'success', text: 'Developer Mode unlocked.' });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    Yes, Unlock Developer Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowUnlockConfirm(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {developerOverrides.enabled && (
              <div className="space-y-4 pt-2 border-t border-slate-800">
                {/* Ledger Math Audit Button & Report */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    data-testid="run-ledger-audit-btn"
                    onClick={handleRunAudit}
                    className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Verify &amp; Audit All Ledger Math</span>
                  </button>

                  {auditReport && (
                    <div
                      data-testid="ledger-audit-report"
                      className={`p-3 rounded-lg border text-xs space-y-2 ${
                        auditReport.allPassed
                          ? 'bg-emerald-950/30 border-emerald-700/60'
                          : 'bg-rose-950/30 border-rose-700/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">
                          {auditReport.passedCount} / {auditReport.totalCount} Checks Passed
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${
                            auditReport.allPassed
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {auditReport.allPassed ? 'ALL PASS' : 'ISSUES FOUND'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] bg-slate-900/70 p-2 rounded border border-slate-800">
                        <div>
                          <span className="text-slate-400 block text-[10px]">Drawer</span>
                          <span className="font-mono text-white">{formatCurrency(auditReport.summary.drawerTotal)}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Bank</span>
                          <span className="font-mono text-white">{formatCurrency(auditReport.summary.bankTotal)}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Wallet</span>
                          <span className="font-mono text-violet-300">{formatCurrency(auditReport.summary.walletTotal)}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Held Up</span>
                          <span className="font-mono text-amber-300">{formatCurrency(auditReport.summary.heldUpBalance)}</span>
                        </div>
                      </div>
                      <div className="space-y-1.5 pt-1 border-t border-slate-800">
                        {auditReport.checks.map((chk) => (
                          <div
                            key={chk.id}
                            className="p-2 rounded bg-slate-900/90 border border-slate-800 space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-200">{chk.label}</span>
                              <span
                                className={`font-bold text-[10px] ${
                                  chk.passed ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {chk.passed ? 'PASS' : 'FAIL'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {chk.detail} (Expected: {chk.expected} · Actual: {chk.actual})
                            </div>
                          </div>
                        ))}
                      </div>
                      {auditReport.issues.length > 0 && (
                        <div className="pt-1 border-t border-rose-800/50 space-y-1">
                          <div className="font-bold text-rose-300 text-[11px]">Issues:</div>
                          {auditReport.issues.map((iss, idx) => (
                            <div key={idx} className="text-[11px] text-rose-200">
                              • {iss}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Metric Overrides */}
                <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">Summary Metric Overrides</span>
                    <button
                      type="button"
                      onClick={handleResetAllMetricOverrides}
                      className="text-[11px] text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset All Overrides</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Prev. Days Profit Baseline (Rs.)
                      </label>
                      <div className="flex gap-1">
                        <input
                          type="number"
                          step="1"
                          placeholder="Auto"
                          data-testid="dev-override-prev-profit"
                          value={prevProfitInput}
                          onChange={(e) => setPrevProfitInput(e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                        />
                        {prevProfitInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setPrevProfitInput('');
                              setDeveloperOverrides({
                                ...developerOverrides,
                                previousDaysProfitOverride: null,
                              });
                            }}
                            className="px-1.5 bg-slate-800 hover:bg-slate-700 rounded text-[10px] text-slate-300 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Base Capital (Rs.)
                      </label>
                      <div className="flex gap-1">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          placeholder="Auto"
                          data-testid="dev-override-base-capital"
                          value={baseCapitalInput}
                          onChange={(e) => setBaseCapitalInput(e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                        />
                        {baseCapitalInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setBaseCapitalInput('');
                              setDeveloperOverrides({
                                ...developerOverrides,
                                baseCapitalOverride: null,
                              });
                            }}
                            className="px-1.5 bg-slate-800 hover:bg-slate-700 rounded text-[10px] text-slate-300 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Cumul. Kg Sold (kg)
                      </label>
                      <div className="flex gap-1">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Auto"
                          data-testid="dev-override-kg-sold"
                          value={kgSoldInput}
                          onChange={(e) => setKgSoldInput(e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                        />
                        {kgSoldInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setKgSoldInput('');
                              setDeveloperOverrides({
                                ...developerOverrides,
                                cumulativeKgSoldOverride: null,
                              });
                            }}
                            className="px-1.5 bg-slate-800 hover:bg-slate-700 rounded text-[10px] text-slate-300 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Cumul. Kg Bought (kg)
                      </label>
                      <div className="flex gap-1">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Auto"
                          data-testid="dev-override-kg-bought"
                          value={kgBoughtInput}
                          onChange={(e) => setKgBoughtInput(e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                        />
                        {kgBoughtInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setKgBoughtInput('');
                              setDeveloperOverrides({
                                ...developerOverrides,
                                cumulativeKgBoughtOverride: null,
                              });
                            }}
                            className="px-1.5 bg-slate-800 hover:bg-slate-700 rounded text-[10px] text-slate-300 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="dev-apply-overrides-btn"
                    onClick={handleApplyMetricOverrides}
                    className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Apply Metric Overrides
                  </button>
                </div>

                {/* Preserved All-Time Lifetime Totals Editor */}
                <div
                  data-testid="dev-lifetime-totals-panel"
                  className="bg-slate-900/80 border border-emerald-800/50 rounded-lg p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Award className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Preserved All-Time Lifetime Totals</span>
                    </div>
                    <button
                      type="button"
                      data-testid="dev-lt-reset-btn"
                      onClick={handleResetLifetimeTotals}
                      className="text-[11px] text-rose-300 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Lifetime Totals to 0</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Baseline carried across resets (added to current active ledger in Reports without affecting Working Capital or Bucket cash). Combined All-Time:{' '}
                    <span className="font-mono text-emerald-300">
                      {allTimeLifetimeTotals.netProfit >= 0 ? '' : '-'}
                      {formatCurrency(Math.abs(allTimeLifetimeTotals.netProfit))}
                    </span>{' '}
                    · Bought{' '}
                    <span className="font-mono text-white">
                      {formatWeight(allTimeLifetimeTotals.kgBought)}
                    </span>{' '}
                    · Sold{' '}
                    <span className="font-mono text-white">
                      {formatWeight(allTimeLifetimeTotals.kgSold)}
                    </span>
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Net Profit (Rs.)
                      </label>
                      <input
                        type="number"
                        step="1"
                        data-testid="dev-lt-net-profit"
                        value={ltNetProfitInput}
                        onChange={(e) => setLtNetProfitInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Gross Margin (Rs.)
                      </label>
                      <input
                        type="number"
                        step="1"
                        data-testid="dev-lt-gross-profit"
                        value={ltGrossProfitInput}
                        onChange={(e) => setLtGrossProfitInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Kg Bought (kg)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        data-testid="dev-lt-kg-bought"
                        value={ltKgBoughtInput}
                        onChange={(e) => setLtKgBoughtInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Kg Sold (kg)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        data-testid="dev-lt-kg-sold"
                        value={ltKgSoldInput}
                        onChange={(e) => setLtKgSoldInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="dev-lt-apply-btn"
                    onClick={handleApplyLifetimeTotals}
                    className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Apply Lifetime Totals
                  </button>
                </div>

                {/* Manual Bucket Balances Editor */}
                <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">Manual Bucket Balances</span>
                    <span className="text-[11px] text-slate-400 font-mono">
                      Live Total: {formatCurrency(drawerCash + bankBalance + walletBalance + heldUpBalance)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">Drawer Own</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        data-testid="dev-bucket-drawer-own"
                        value={drawerOwnInput}
                        onChange={(e) => setDrawerOwnInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-amber-300 mb-0.5">Drawer Loan</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        data-testid="dev-bucket-drawer-loan"
                        value={drawerLoanInput}
                        onChange={(e) => setDrawerLoanInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-amber-700/60 rounded text-xs text-amber-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">Bank Own</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        data-testid="dev-bucket-bank-own"
                        value={bankOwnInput}
                        onChange={(e) => setBankOwnInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-amber-300 mb-0.5">Bank Loan</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        data-testid="dev-bucket-bank-loan"
                        value={bankLoanInput}
                        onChange={(e) => setBankLoanInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-amber-700/60 rounded text-xs text-amber-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">Wallet Own</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        data-testid="dev-bucket-wallet-own"
                        value={walletOwnInput}
                        onChange={(e) => setWalletOwnInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-amber-300 mb-0.5">Wallet Loan</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        data-testid="dev-bucket-wallet-loan"
                        value={walletLoanInput}
                        onChange={(e) => setWalletLoanInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-amber-700/60 rounded text-xs text-amber-200 font-mono"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <label className="block text-[11px] text-amber-300 mb-0.5">
                        Held Up Balance (Money Lent Out)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        data-testid="dev-bucket-held-up"
                        value={heldUpInput}
                        onChange={(e) => setHeldUpInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-amber-700/60 rounded text-xs text-amber-200 font-mono"
                      />
                    </div>
                  </div>
                  {(buyerAdvanceCashByLocation.DRAWER > 0 ||
                    buyerAdvanceCashByLocation.BANK > 0 ||
                    buyerAdvanceCashByLocation.WALLET > 0) && (
                    <div className="p-2 rounded bg-cyan-950/35 border border-cyan-800/60 text-[11px] font-mono text-cyan-200 flex flex-wrap gap-x-3 gap-y-1">
                      <span className="font-sans font-semibold text-cyan-300">
                        Earmarked Buyer Advances (Preserved):
                      </span>
                      <span>Drawer: {formatCurrency(buyerAdvanceCashByLocation.DRAWER || 0)}</span>
                      <span>Bank: {formatCurrency(buyerAdvanceCashByLocation.BANK || 0)}</span>
                      <span>Wallet: {formatCurrency(buyerAdvanceCashByLocation.WALLET || 0)}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    data-testid="dev-apply-buckets-btn"
                    onClick={handleApplyManualBuckets}
                    className="w-full py-2 px-3 bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-500/50 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Apply Manual Bucket Balances
                  </button>
                </div>

                {/* Add Opening / Existing Produce Stock Batch */}
                <div
                  data-testid="dev-opening-stock-panel"
                  className="bg-slate-900/80 border border-emerald-800/50 rounded-lg p-3 space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <PackagePlus className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-white">
                        Add Opening / Existing Produce Stock Batch
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Seed physical inventory on hand with optional cash isolation so FIFO sales work immediately.
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">Crop / Item *</label>
                      <select
                        data-testid="dev-open-stock-variety"
                        value={openVarietyId}
                        onChange={(e) => setOpenVarietyId(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white"
                      >
                        {varieties.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name}
                          </option>
                        ))}
                        <option value="__CUSTOM__">+ Add New Item</option>
                      </select>
                    </div>

                    {openVarietyId === '__CUSTOM__' ? (
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-0.5">
                          Custom Item Name *
                        </label>
                        <input
                          type="text"
                          data-testid="dev-open-stock-custom-name"
                          placeholder="e.g. Red Onion"
                          value={openCustomName}
                          onChange={(e) => setOpenCustomName(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-0.5">Batch Date</label>
                        <input
                          type="date"
                          data-testid="dev-open-stock-date"
                          value={openDateInput}
                          onChange={(e) => setOpenDateInput(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">Weight (kg) *</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        data-testid="dev-open-stock-weight"
                        placeholder="e.g. 50"
                        value={openWeightInput}
                        onChange={(e) => setOpenWeightInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">Cost Rs./kg *</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        data-testid="dev-open-stock-rate"
                        placeholder="e.g. 420"
                        value={openCostRateInput}
                        onChange={(e) => setOpenCostRateInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">Sacks (Opt)</label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        data-testid="dev-open-stock-bags"
                        placeholder="0"
                        value={openBagsInput}
                        onChange={(e) => setOpenBagsInput(e.target.value)}
                        className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {openVarietyId === '__CUSTOM__' && (
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-0.5">Batch Date</label>
                        <input
                          type="date"
                          data-testid="dev-open-stock-date"
                          value={openDateInput}
                          onChange={(e) => setOpenDateInput(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                        />
                      </div>
                    )}
                    <div className={openVarietyId === '__CUSTOM__' ? '' : 'sm:col-span-2'}>
                      <label className="block text-[11px] text-slate-400 mb-0.5">
                        Supplier / Note (Optional)
                      </label>
                      <input
                        type="text"
                        data-testid="dev-open-stock-note"
                        placeholder="Opening Stock Baseline"
                        value={openSupplierNote}
                        onChange={(e) => setOpenSupplierNote(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2 text-xs text-emerald-200 bg-emerald-950/30 border border-emerald-800/50 rounded-lg p-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="dev-open-stock-baseline-checkbox"
                      checked={openBaselineChecked}
                      onChange={(e) => {
                        setOpenBaselineChecked(e.target.checked);
                        if (e.target.checked) setOpenPaymentLocation('');
                      }}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <span>
                      <strong>Opening Baseline</strong> (Already Paid — Do Not Deduct From Cash Buckets)
                    </span>
                  </label>

                  {!openBaselineChecked && (
                    <div className="space-y-1.5 p-2.5 rounded-lg bg-slate-950 border border-amber-700/50">
                      <span className="block text-[11px] font-semibold text-amber-300">
                        Deduct batch cost ({formatCurrency(roundMoney((parseFloat(openWeightInput) || 0) * (parseFloat(openCostRateInput) || 0)))}) from: *
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {ALL_MONEY_LOCATIONS.map((loc) => {
                          const total = loc === 'DRAWER' ? drawerCash : loc === 'BANK' ? bankBalance : walletBalance;
                          const spendable = roundMoney(Math.max(0, total - (buyerAdvanceCashByLocation[loc] || 0)));
                          const isSel = openPaymentLocation === loc;
                          return (
                            <button
                              key={loc}
                              type="button"
                              data-testid={`dev-open-stock-loc-${loc}`}
                              onClick={() => setOpenPaymentLocation(loc)}
                              className={`p-2 rounded border text-left text-[11px] cursor-pointer ${
                                isSel
                                  ? 'bg-amber-600 border-amber-400 text-white font-bold'
                                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                              }`}
                            >
                              <div className="font-bold">
                                {loc === 'BANK' ? 'Bank' : MONEY_LOCATION_LABELS[loc]}
                              </div>
                              <div className="font-mono text-[10px]">{formatCurrency(spendable)}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    data-testid="dev-add-opening-stock-btn"
                    onClick={handleAddOpeningStockBatch}
                    className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Add Opening Stock Batch
                  </button>
                </div>

                {/* Manage / Delete Active Stock Batches */}
                <div
                  data-testid="dev-manage-stock-panel"
                  className="bg-slate-900/80 border border-rose-800/50 rounded-lg p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                      <span className="text-xs font-bold text-white">
                        Manage / Delete Stock Batches
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-mono text-slate-300 tabular-nums">
                      {activeStockBatches.length} active ·{' '}
                      {formatWeight(
                        activeStockBatches.reduce(
                          (sum, l) => sum + (Number(l.remainingWeightKg) || 0),
                          0
                        )
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Remove active stock batches from warehouse inventory without changing Drawer, Bank, Wallet, Held Up, loans, or past sales profits.
                  </p>

                  {activeStockBatches.length === 0 ? (
                    <div
                      data-testid="dev-manage-stock-empty"
                      className="py-3 px-3 rounded-lg bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 text-center"
                    >
                      No active produce stock batches in inventory.
                    </div>
                  ) : (
                    <div
                      data-testid="dev-manage-stock-list"
                      className="max-h-72 overflow-y-auto space-y-2 pr-0.5"
                    >
                      {activeStockBatches.map((lot) => {
                        const isConfirming = confirmingDeleteLotId === lot.id;
                        const usedKg = Math.max(
                          0,
                          Math.round(((Number(lot.initialWeightKg) || 0) - (Number(lot.remainingWeightKg) || 0)) * 1000) /
                            1000
                        );
                        const isPartial = usedKg > 0.005;
                        const sacksCount = Math.max(0, Math.round(Number(lot.remainingBags) || 0));

                        return (
                          <div
                            key={lot.id}
                            data-testid={`dev-stock-batch-row-${lot.id}`}
                            className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2"
                          >
                            <div className="space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-white truncate">
                                    {lot.varietyName}
                                  </span>
                                  {lot.isOpeningBaseline && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
                                      Opening Baseline
                                    </span>
                                  )}
                                  {isPartial && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-semibold text-amber-300 whitespace-nowrap">
                                      Partial ({formatWeight(usedKg)} used)
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-xs font-bold font-mono text-emerald-300 tabular-nums whitespace-nowrap">
                                    {formatWeight(lot.remainingWeightKg)}
                                  </span>
                                  {!isConfirming && (
                                    <button
                                      type="button"
                                      data-testid={`dev-delete-stock-btn-${lot.id}`}
                                      onClick={() => setConfirmingDeleteLotId(lot.id)}
                                      aria-label={`Delete ${lot.varietyName} batch ${lot.invoiceNo}`}
                                      className="px-2 py-1 rounded-md bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/60 text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                    >
                                      <Trash2 className="w-3 h-3 text-rose-400" />
                                      <span>Delete</span>
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span>{lot.date}</span>
                                <span>·</span>
                                <span>Rs. {lot.ratePerKg.toLocaleString('en-LK')}/kg</span>
                                <span>·</span>
                                <span>
                                  {sacksCount} {sacksCount === 1 ? 'sack' : 'sacks'}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {lot.invoiceNo}
                                {lot.farmerName ? ` · ${lot.farmerName}` : ''}
                              </div>
                            </div>

                            {isConfirming && (
                              <div
                                data-testid={`dev-delete-stock-confirm-box-${lot.id}`}
                                className="p-2 rounded-md bg-rose-950/40 border border-rose-700/60 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="text-rose-200">
                                  Delete{' '}
                                  <strong className="font-mono text-white">
                                    {formatWeight(lot.remainingWeightKg)}
                                  </strong>{' '}
                                  {lot.varietyName}? Cash &amp; profit stay untouched.
                                </span>
                                <div className="flex items-center gap-1.5 ml-auto">
                                  <button
                                    type="button"
                                    data-testid={`dev-cancel-delete-stock-btn-${lot.id}`}
                                    onClick={() => setConfirmingDeleteLotId(null)}
                                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`dev-confirm-delete-stock-btn-${lot.id}`}
                                    onClick={() => handleConfirmDeleteStockBatch(lot.id)}
                                    className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                                  >
                                    Confirm Delete
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Opening / Existing Credits (Receivables & Payables) */}
                <div
                  data-testid="dev-opening-credits-panel"
                  className="bg-slate-900/80 border border-blue-800/50 rounded-lg p-3 space-y-2.5"
                >
                  <div>
                    <div className="text-xs font-bold text-white">
                      Opening / Existing Credits (Receivables &amp; Payables)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Seed unpaid buyer credits or supplier payables from before a reset without creating fake sales, purchases, or cash changes.
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-lg">
                    <button
                      type="button"
                      data-testid="dev-open-credit-tab-buyer"
                      onClick={() => setOpenCreditType('BUYER_RECEIVABLE')}
                      className={`py-1.5 px-2 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                        openCreditType === 'BUYER_RECEIVABLE'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Buyer Credit (Receivable)
                    </button>
                    <button
                      type="button"
                      data-testid="dev-open-credit-tab-farmer"
                      onClick={() => setOpenCreditType('FARMER_PAYABLE')}
                      className={`py-1.5 px-2 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                        openCreditType === 'FARMER_PAYABLE'
                          ? 'bg-amber-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Farmer Credit (Payable)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">
                        {openCreditType === 'BUYER_RECEIVABLE'
                          ? 'Buyer Name *'
                          : 'Farmer / Supplier Name *'}
                      </label>
                      <input
                        type="text"
                        data-testid="dev-open-credit-party"
                        placeholder={
                          openCreditType === 'BUYER_RECEIVABLE'
                            ? 'e.g. Kandy Trader'
                            : 'e.g. Rathnayake Farms'
                        }
                        value={openCreditParty}
                        onChange={(e) => setOpenCreditParty(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-0.5">
                        Amount Owed (Rs.) *
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        data-testid="dev-open-credit-amount"
                        placeholder="e.g. 25000"
                        value={openCreditAmount}
                        onChange={(e) => setOpenCreditAmount(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-0.5">
                      Note (Optional)
                    </label>
                    <input
                      type="text"
                      data-testid="dev-open-credit-note"
                      placeholder="e.g. Pre-reset unpaid invoice balance"
                      value={openCreditNote}
                      onChange={(e) => setOpenCreditNote(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white"
                    />
                  </div>

                  <button
                    type="button"
                    data-testid="dev-add-opening-credit-btn"
                    onClick={handleAddOpeningCredit}
                    className={`w-full py-2 px-3 rounded-lg text-xs font-bold cursor-pointer text-white ${
                      openCreditType === 'BUYER_RECEIVABLE'
                        ? 'bg-blue-600 hover:bg-blue-500'
                        : 'bg-amber-600 hover:bg-amber-500'
                    }`}
                  >
                    {openCreditType === 'BUYER_RECEIVABLE'
                      ? 'Add Opening Buyer Credit (Receivable)'
                      : 'Add Opening Farmer Credit (Payable)'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3.5 border-t border-slate-800 bg-slate-900/95 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
