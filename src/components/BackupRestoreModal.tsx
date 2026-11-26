import React, { useEffect, useRef, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { buildBackupFilename } from '../utils/ledgerStorage';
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
} from 'lucide-react';

interface BackupRestoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenResetModal: () => void;
  resetCompletedCount?: number;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  isOpen,
  onClose,
  onOpenResetModal,
  resetCompletedCount = 0,
}) => {
  const {
    stockLots,
    buyerSales,
    farmerPurchases,
    buyersDirectory,
    cashTransactions,
    exportDataJson,
    importDataJson,
  } = useChili();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (resetCompletedCount > 0) {
      setStatus({
        type: 'success',
        text: 'All saved ledger records on this device have been permanently erased.',
      });
    }
  }, [resetCompletedCount]);

  if (!isOpen) return null;

  const handleExportJsonFile = () => {
    const json = exportDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildBackupFilename();
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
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
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full text-slate-100 shadow-2xl my-6 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <FileJson className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">Settings, Backup &amp; Restore</h2>
              <p className="text-xs text-slate-400">
                Export your offline ledger to JSON, restore a saved backup, or erase device storage.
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
