import React, { useEffect, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { CashTransaction } from '../types';
import {
  EXPENSE_CATEGORIES,
  channelToLocation,
  MONEY_LOCATION_LABELS,
} from '../utils/treasuryMath';
import { formatCurrency } from '../utils/tradingMath';
import {
  X,
  Receipt,
  Utensils,
  Truck,
  Users,
  Package,
  Scale,
  Zap,
  AlertCircle,
  Banknote,
  Landmark,
  Wallet,
  TrendingDown,
} from 'lucide-react';

interface DailyExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDate?: string;
  editingExpense?: CashTransaction | null;
  onSaved?: (savedDate: string, message: string) => void;
}

const PRESET_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'Food & Tea': Utensils,
  'Transport & Fuel': Truck,
  'Unloading & Labor': Users,
  'Sacks & Packaging': Package,
  'Weighing Scale Fee': Scale,
  'Store Rent & Bills': Zap,
  'Other Expense': Receipt,
};

export const DailyExpenseModal: React.FC<DailyExpenseModalProps> = ({
  isOpen,
  onClose,
  defaultDate,
  editingExpense = null,
  onSaved,
}) => {
  const {
    todayDate,
    drawerCash,
    bankBalance,
    walletBalance,
    recordCashExpense,
    updateCashExpense,
  } = useChili();

  const [selectedPreset, setSelectedPreset] = useState<string>('Food & Tea');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [date, setDate] = useState<string>(defaultDate || todayDate);
  const [paymentMode, setPaymentMode] = useState<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET'>('CASH_DRAWER');
  const [description, setDescription] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);

    if (editingExpense) {
      const matchedPreset = EXPENSE_CATEGORIES.find(
        (c) => c.id.toLowerCase() === editingExpense.category.toLowerCase()
      );
      if (matchedPreset && matchedPreset.id !== 'Other Expense') {
        setSelectedPreset(matchedPreset.id);
        setCustomCategory('');
      } else {
        setSelectedPreset('Other Expense');
        setCustomCategory(
          editingExpense.category === 'Other Expense' ? '' : editingExpense.category
        );
      }
      setAmountInput(String(editingExpense.amount));
      setDate(editingExpense.date || defaultDate || todayDate);
      setPaymentMode(editingExpense.paymentMode);
      setDescription(editingExpense.description || '');
    } else {
      setSelectedPreset('Food & Tea');
      setCustomCategory('');
      setAmountInput('');
      setDate(defaultDate || todayDate);
      setPaymentMode('CASH_DRAWER');
      setDescription('');
    }
  }, [isOpen, editingExpense, defaultDate, todayDate]);

  if (!isOpen) return null;

  const isEditMode = Boolean(editingExpense);
  const effectiveCategory =
    selectedPreset === 'Other Expense'
      ? customCategory.trim() || 'Other Expense'
      : selectedPreset;

  const activePresetMeta =
    EXPENSE_CATEGORIES.find((c) => c.id === selectedPreset) || EXPENSE_CATEGORIES[0];

  const parsedAmount = Math.round(parseFloat(amountInput) || 0);

  // Calculate available balance per channel (accounting for reversal when editing)
  const oldMode = editingExpense?.paymentMode;
  const oldAmt = editingExpense?.amount || 0;
  const availableByMode: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', number> = {
    CASH_DRAWER: drawerCash + (isEditMode && oldMode === 'CASH_DRAWER' ? oldAmt : 0),
    BANK_UPI: bankBalance + (isEditMode && oldMode === 'BANK_UPI' ? oldAmt : 0),
    WALLET: walletBalance + (isEditMode && oldMode === 'WALLET' ? oldAmt : 0),
  };

  const selectedLocationLabel = MONEY_LOCATION_LABELS[channelToLocation(paymentMode)];
  const selectedBalance = availableByMode[paymentMode];
  const exceedsSelectedBalance = parsedAmount > 0 && parsedAmount > selectedBalance;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (parsedAmount <= 0) {
      setError('Please enter an expense amount greater than zero.');
      return;
    }

    const res =
      isEditMode && editingExpense
        ? updateCashExpense({
            id: editingExpense.id,
            category: effectiveCategory,
            amount: parsedAmount,
            description,
            mode: paymentMode,
            date,
          })
        : recordCashExpense(effectiveCategory, parsedAmount, description, paymentMode, date);

    if (!res.success) {
      setError(res.message);
      return;
    }

    onSaved?.(date, res.message);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-expense-modal-title"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-5 sm:p-6 text-slate-100 shadow-2xl my-6 space-y-4">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4 text-rose-400" />
            </div>
            <div>
              <h3 id="daily-expense-modal-title" className="font-bold text-white text-base">
                {isEditMode ? 'Edit Daily Expense' : 'Enter Daily Expense'}
              </h3>
              <p className="text-xs text-slate-400">
                Food, transport, labor &amp; store costs — automatically deducted from daily net profit
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily expense dialog"
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Expense Category Quick Selector */}
          <div>
            <span className="block text-xs font-medium text-slate-300 mb-2">
              Expense Type *
            </span>
            <div className="grid grid-cols-2 gap-2">
              {EXPENSE_CATEGORIES.map((cat) => {
                const Icon = PRESET_ICONS[cat.id] || Receipt;
                const isActive = selectedPreset === cat.id;
                const isOther = cat.id === 'Other Expense';
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedPreset(cat.id);
                      setError(null);
                    }}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border flex items-center gap-2 text-left transition-colors cursor-pointer ${
                      isOther ? 'col-span-2' : ''
                    } ${
                      isActive
                        ? 'bg-rose-950/70 border-rose-500 text-white shadow-sm'
                        : 'bg-slate-800/70 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-rose-400' : 'text-slate-400'
                      }`}
                    />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Category Name when 'Other Expense' is selected */}
          {selectedPreset === 'Other Expense' && (
            <div>
              <label
                htmlFor="expense-custom-category"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Custom Expense Name
              </label>
              <input
                id="expense-custom-category"
                type="text"
                placeholder="e.g. Generator fuel, Staff dinner, Telephone recharge"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-rose-400"
              />
            </div>
          )}

          {/* Amount & Date Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="daily-expense-amount"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Amount (Rs.) *
              </label>
              <input
                id="daily-expense-amount"
                type="number"
                min="1"
                step="1"
                required
                placeholder="e.g. 1500"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setError(null);
                }}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-rose-400"
              />
            </div>

            <div>
              <label
                htmlFor="daily-expense-date"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Expense Date *
              </label>
              <input
                id="daily-expense-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-rose-400"
              />
            </div>
          </div>

          {/* Paid From Money Location */}
          <div>
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Pay from Money Location *
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPaymentMode('CASH_DRAWER');
                  setError(null);
                }}
                className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  paymentMode === 'CASH_DRAWER'
                    ? 'bg-emerald-950/60 border-emerald-500 text-white'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Banknote className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Drawer</span>
                </div>
                <div className="text-[11px] font-mono text-emerald-300 mt-1 tabular-nums">
                  {formatCurrency(availableByMode.CASH_DRAWER)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPaymentMode('BANK_UPI');
                  setError(null);
                }}
                className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  paymentMode === 'BANK_UPI'
                    ? 'bg-blue-950/60 border-blue-500 text-white'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Landmark className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span>Bank Account</span>
                </div>
                <div className="text-[11px] font-mono text-blue-300 mt-1 tabular-nums">
                  {formatCurrency(availableByMode.BANK_UPI)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPaymentMode('WALLET');
                  setError(null);
                }}
                className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  paymentMode === 'WALLET'
                    ? 'bg-violet-950/60 border-violet-500 text-white'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Wallet className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span>Wallet</span>
                </div>
                <div className="text-[11px] font-mono text-violet-300 mt-1 tabular-nums">
                  {formatCurrency(availableByMode.WALLET)}
                </div>
              </button>
            </div>
            {exceedsSelectedBalance && (
              <p className="text-[11px] text-rose-400 mt-1">
                Amount exceeds {selectedLocationLabel} balance ({formatCurrency(selectedBalance)} available).
              </p>
            )}
          </div>

          {/* Description / Notes */}
          <div>
            <label
              htmlFor="daily-expense-description"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Notes / Details (Optional)
            </label>
            <input
              id="daily-expense-description"
              type="text"
              placeholder={activePresetMeta.placeholder}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-rose-400"
            />
          </div>

          {/* Profit Impact Summary */}
          <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-300">
              <TrendingDown className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                Deducted from <strong className="text-white">{date}</strong> profit &amp;{' '}
                <strong className="text-white">{selectedLocationLabel}</strong>:
              </span>
            </div>
            <span className="font-mono font-bold text-rose-400 shrink-0 tabular-nums">
              -{formatCurrency(Math.max(0, parsedAmount))}
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="w-2/3 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer shadow"
            >
              {isEditMode ? 'Save Expense Changes' : 'Save & Deduct from Profit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
