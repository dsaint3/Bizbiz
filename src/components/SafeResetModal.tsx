import React, { useEffect, useState } from 'react';
import { AlertTriangle, Award, Trash2, X } from 'lucide-react';
import { PreservedLifetimeTotals } from '../types';
import { formatCurrency, formatWeight } from '../utils/tradingMath';

interface SafeResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmReset: (options?: { keepLifetimeTotals?: boolean }) => Promise<void> | void;
  lifetimeTotalsPreview?: PreservedLifetimeTotals;
}

export const SafeResetModal: React.FC<SafeResetModalProps> = ({
  isOpen,
  onClose,
  onConfirmReset,
  lifetimeTotalsPreview,
}) => {
  const [confirmInput, setConfirmInput] = useState('');
  const [keepLifetimeTotals, setKeepLifetimeTotals] = useState(true);
  const [isWiping, setIsWiping] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setConfirmInput('');
      setKeepLifetimeTotals(true);
      setIsWiping(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isWiping) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isWiping, onClose]);

  if (!isOpen) return null;

  const isExactReset = confirmInput === 'RESET';

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isExactReset || isWiping) return;
    setIsWiping(true);
    try {
      await onConfirmReset({ keepLifetimeTotals });
      onClose();
    } finally {
      setIsWiping(false);
    }
  };

  const previewNetProfit = lifetimeTotalsPreview?.netProfit ?? 0;
  const previewBoughtKg = lifetimeTotalsPreview?.kgBought ?? 0;
  const previewSoldKg = lifetimeTotalsPreview?.kgSold ?? 0;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm overflow-y-auto p-4 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safe-reset-title"
    >
      <div className="bg-slate-900 border border-rose-800/70 rounded-2xl max-w-md w-full text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-rose-950/30">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-rose-500/20 text-rose-400 rounded-lg border border-rose-500/30">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="safe-reset-title" className="text-base font-bold text-white">
                {keepLifetimeTotals
                  ? 'Clear Active Ledger Data?'
                  : 'Permanently Erase All Ledger Data?'}
              </h2>
              <p className="text-[11px] text-rose-300">
                Irreversible action · Local device storage reset
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isWiping}
            aria-label="Close reset confirmation modal"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleConfirm} className="p-4 sm:p-5 space-y-4">
          <div className="bg-rose-950/40 border border-rose-800/60 rounded-xl p-3.5 text-xs text-rose-100 space-y-2 leading-relaxed">
            <p className="font-semibold text-white">
              Warning: This will clear active transactions, open batches, loans, advances, and cash bucket balances.
            </p>
            <p className="text-rose-200/90">
              All warehouse stock batches, farmer purchases, buyer sales, pending credits, loans, buyer advances, cash drawer, bank &amp; wallet balances, shrinkage logs, and buyer contacts will be reset to zero.
            </p>
            <p className="text-[11px] text-amber-300 font-medium">
              Tip: Export a JSON backup first if you may need to restore detailed records later.
            </p>
          </div>

          {/* Keep All-Time Lifetime Totals Option */}
          <div
            className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
              keepLifetimeTotals
                ? 'bg-emerald-950/30 border-emerald-700/60'
                : 'bg-slate-950/70 border-slate-800'
            }`}
          >
            <label
              htmlFor="keep-lifetime-totals-toggle"
              className="flex items-start gap-3 cursor-pointer select-none"
            >
              <input
                id="keep-lifetime-totals-toggle"
                data-testid="keep-lifetime-totals-toggle"
                type="checkbox"
                checked={keepLifetimeTotals}
                onChange={(e) => setKeepLifetimeTotals(e.target.checked)}
                disabled={isWiping}
                className="mt-0.5 h-4 w-4 rounded accent-emerald-500 cursor-pointer shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Award className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Keep All-Time Lifetime Totals</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {keepLifetimeTotals
                    ? 'All-Time Profit, Kilos Bought, and Kilos Sold stay saved for Reports while active buckets, stock, loans, advances, and records clear to 0.'
                    : 'Off: Lifetime totals will also be wiped to zero.'}
                </p>
              </div>
            </label>

            {keepLifetimeTotals && lifetimeTotalsPreview && (
              <div
                data-testid="reset-lifetime-preview"
                className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-800/40 text-[11px]"
              >
                <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2">
                  <span className="text-slate-400 block text-[10px]">All-Time Profit</span>
                  <strong
                    className={`font-mono tabular-nums ${
                      previewNetProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {previewNetProfit >= 0 ? '' : '-'}
                    {formatCurrency(Math.abs(previewNetProfit))}
                  </strong>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2">
                  <span className="text-slate-400 block text-[10px]">Kg Bought</span>
                  <strong className="font-mono text-white tabular-nums">
                    {formatWeight(previewBoughtKg)}
                  </strong>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2">
                  <span className="text-slate-400 block text-[10px]">Kg Sold</span>
                  <strong className="font-mono text-white tabular-nums">
                    {formatWeight(previewSoldKg)}
                  </strong>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="safe-reset-confirm-input"
              className="block text-xs font-semibold text-slate-200"
            >
              Type{' '}
              <span className="font-mono font-bold text-rose-400 px-1 py-0.5 bg-rose-950/60 border border-rose-800/60 rounded">
                RESET
              </span>{' '}
              (in all caps) to confirm:
            </label>
            <input
              id="safe-reset-confirm-input"
              type="text"
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder="RESET"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              autoFocus
              className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 focus:border-rose-500 focus:outline-none rounded-lg text-sm text-white font-mono tracking-wider"
            />
            {confirmInput.length > 0 && !isExactReset && (
              <p className="text-[11px] text-amber-400">
                Must match <span className="font-mono font-bold">RESET</span> in all capital letters.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isWiping}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isExactReset || isWiping}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:border disabled:border-slate-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed shadow-sm"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isWiping ? 'Erasing Storage...' : 'Confirm Reset'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
