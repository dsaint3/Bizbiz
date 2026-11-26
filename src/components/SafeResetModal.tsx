import React, { useEffect, useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface SafeResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmReset: () => Promise<void> | void;
}

export const SafeResetModal: React.FC<SafeResetModalProps> = ({
  isOpen,
  onClose,
  onConfirmReset,
}) => {
  const [confirmInput, setConfirmInput] = useState('');
  const [isWiping, setIsWiping] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setConfirmInput('');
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
      await onConfirmReset();
      onClose();
    } finally {
      setIsWiping(false);
    }
  };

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
                Permanently Erase All Ledger Data?
              </h2>
              <p className="text-[11px] text-rose-300">
                Irreversible action · Local device storage wipe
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
              Warning: This will permanently erase all saved ledger records on this device.
            </p>
            <p className="text-rose-200/90">
              All warehouse stock batches, farmer purchases, buyer sales, pending credits, cash drawer &amp; bank balances, daily profits, shrinkage logs, and buyer contacts stored in localStorage and IndexedDB will be wiped.
            </p>
            <p className="text-[11px] text-amber-300 font-medium">
              Tip: Export a JSON backup first if you may need to restore these records later.
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="safe-reset-confirm-input"
              className="block text-xs font-semibold text-slate-200"
            >
              Type <span className="font-mono font-bold text-rose-400 px-1 py-0.5 bg-rose-950/60 border border-rose-800/60 rounded">RESET</span> (in all caps) to confirm:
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
