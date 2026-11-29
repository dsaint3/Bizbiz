import React from 'react';
import { PlusCircle, Receipt } from 'lucide-react';

interface BottomActionDockProps {
  onOpenBuy: () => void;
  onOpenSell: () => void;
  onOpenExpense: () => void;
}

export const BottomActionDock: React.FC<BottomActionDockProps> = ({
  onOpenBuy,
  onOpenSell,
  onOpenExpense,
}) => {
  return (
    <div
      data-testid="bottom-action-dock"
      role="region"
      aria-label="Quick Daily Actions"
      className="fixed bottom-0 left-0 right-0 z-40 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 shadow-[0_-8px_24px_rgba(0,0,0,0.45)]"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onOpenBuy}
            className="px-2.5 sm:px-4 py-2.5 sm:py-3 bg-red-600 hover:bg-red-500 active:scale-[0.99] text-white rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>Buy</span>
          </button>

          <button
            type="button"
            onClick={onOpenSell}
            className="px-2.5 sm:px-4 py-2.5 sm:py-3 bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>Sell</span>
          </button>

          <button
            type="button"
            onClick={onOpenExpense}
            className="px-2 sm:px-4 py-2.5 sm:py-3 bg-slate-800 hover:bg-slate-700 active:scale-[0.99] text-rose-300 border border-rose-500/40 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm cursor-pointer"
          >
            <Receipt className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="whitespace-nowrap">Expenses</span>
          </button>
        </div>
      </div>
    </div>
  );
};
