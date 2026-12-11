import React, { useEffect, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { CashTransaction } from '../types';
import {
  EXPENSE_CATEGORIES,
  channelToLocation,
  getOwnCashAtLocation,
  MONEY_LOCATION_LABELS,
  roundMoney,
} from '../utils/treasuryMath';
import { formatCurrency } from '../utils/tradingMath';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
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
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    recordCashExpense,
    updateCashExpense,
  } = useChili();

  const [selectedPreset, setSelectedPreset] = useState<string>('Food & Tea');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [date, setDate] = useState<string>(defaultDate || todayDate);
  const [paymentMode, setPaymentMode] = useState<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET'>('CASH_DRAWER');
  const [coverShortfallFromLoan, setCoverShortfallFromLoan] = useState(false);
  const [payFullyFromLoan, setPayFullyFromLoan] = useState(false);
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
      const oldLoanPortion = editingExpense.loanMoneyPortion || 0;
      const oldOwnPortion = editingExpense.ownCashPortion ?? (editingExpense.amount - oldLoanPortion);
      setCoverShortfallFromLoan(oldLoanPortion > 0 && oldOwnPortion > 0);
      setPayFullyFromLoan(oldLoanPortion > 0 && oldOwnPortion <= 0.001);
      setDescription(editingExpense.description || '');
    } else {
      setSelectedPreset('Food & Tea');
      setCustomCategory('');
      setAmountInput('');
      setDate(defaultDate || todayDate);
      setPaymentMode('CASH_DRAWER');
      setCoverShortfallFromLoan(false);
      setPayFullyFromLoan(false);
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

  const parsedAmount = roundMoney(parseFloat(amountInput) || 0);

  // Calculate available balance per channel (accounting for reversal when editing)
  const oldMode = editingExpense?.paymentMode;
  const oldAmt = editingExpense?.amount || 0;
  const oldLoanAmt = editingExpense?.loanMoneyPortion || 0;
  const availableByMode: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', number> = {
    CASH_DRAWER: drawerCash + (isEditMode && oldMode === 'CASH_DRAWER' ? oldAmt : 0),
    BANK_UPI: bankBalance + (isEditMode && oldMode === 'BANK_UPI' ? oldAmt : 0),
    WALLET: walletBalance + (isEditMode && oldMode === 'WALLET' ? oldAmt : 0),
  };
  const availableLoanByMode: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', number> = {
    CASH_DRAWER:
      Math.min(availableByMode.CASH_DRAWER, (loanCashByLocation.DRAWER || 0) + (isEditMode && oldMode === 'CASH_DRAWER' ? oldLoanAmt : 0)),
    BANK_UPI:
      Math.min(availableByMode.BANK_UPI, (loanCashByLocation.BANK || 0) + (isEditMode && oldMode === 'BANK_UPI' ? oldLoanAmt : 0)),
    WALLET:
      Math.min(availableByMode.WALLET, (loanCashByLocation.WALLET || 0) + (isEditMode && oldMode === 'WALLET' ? oldLoanAmt : 0)),
  };

  const availableAdvanceByMode: Record<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET', number> = {
    CASH_DRAWER: Math.min(availableByMode.CASH_DRAWER, buyerAdvanceCashByLocation.DRAWER || 0),
    BANK_UPI: Math.min(availableByMode.BANK_UPI, buyerAdvanceCashByLocation.BANK || 0),
    WALLET: Math.min(availableByMode.WALLET, buyerAdvanceCashByLocation.WALLET || 0),
  };

  const selectedLocationLabel = MONEY_LOCATION_LABELS[channelToLocation(paymentMode)];
  const selectedAdvanceBalance = availableAdvanceByMode[paymentMode];
  const selectedBalance = roundMoney(Math.max(0, availableByMode[paymentMode] - selectedAdvanceBalance));
  const selectedLoanBalance = availableLoanByMode[paymentMode];
  const selectedOwnBalance = getOwnCashAtLocation(
    availableByMode[paymentMode],
    selectedLoanBalance,
    selectedAdvanceBalance
  );
  const exceedsSelectedBalance = parsedAmount > 0 && parsedAmount > selectedBalance;
  const needsLoanShortfallCover =
    parsedAmount > 0 &&
    !exceedsSelectedBalance &&
    selectedLoanBalance > 0 &&
    parsedAmount > selectedOwnBalance + 0.005;
  const canPayFullFromLoan =
    parsedAmount > 0 && selectedLoanBalance + 0.005 >= parsedAmount;
  const shortfallAmt = roundMoney(Math.max(0, parsedAmount - selectedOwnBalance));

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
            coverShortfallFromLoan,
            payFullyFromLoan,
          })
        : recordCashExpense(effectiveCategory, parsedAmount, description, paymentMode, date, {
            coverShortfallFromLoan,
            payFullyFromLoan,
          });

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
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-4 sm:p-5 text-slate-100 shadow-2xl my-4 space-y-3">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4 text-rose-400" />
            </div>
            <h3 id="daily-expense-modal-title" className="font-bold text-white text-base">
              {isEditMode ? 'Edit Expense' : 'Expenses'}
            </h3>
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

        <form onSubmit={handleSubmit} onFocusCapture={handleFocusCenterScroll} className="space-y-3">
          {/* Expense Category Quick Selector */}
          <div>
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Expense Type *
            </span>
            <div className="flex flex-wrap gap-1.5">
              {EXPENSE_CATEGORIES.map((cat) => {
                const Icon = PRESET_ICONS[cat.id] || Receipt;
                const isActive = selectedPreset === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedPreset(cat.id);
                      setError(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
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
                inputMode="decimal"
                min="0"
                step="any"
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
                  setCoverShortfallFromLoan(false);
                  setPayFullyFromLoan(false);
                  setError(null);
                }}
                className={`px-2 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  paymentMode === 'CASH_DRAWER'
                    ? 'bg-emerald-950/60 border-emerald-500 text-white'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold">
                  <Banknote className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Drawer</span>
                </div>
                <div className="text-[10px] sm:text-[11px] font-mono text-emerald-300 mt-0.5 tabular-nums whitespace-nowrap">
                  {formatCurrency(availableByMode.CASH_DRAWER)}
                </div>
                {(availableLoanByMode.CASH_DRAWER > 0 || availableAdvanceByMode.CASH_DRAWER > 0) && (
                  <div className="text-[9px] font-mono text-amber-300 mt-0.5 leading-tight">
                    Own {formatCurrency(getOwnCashAtLocation(availableByMode.CASH_DRAWER, availableLoanByMode.CASH_DRAWER, availableAdvanceByMode.CASH_DRAWER))}
                    {availableLoanByMode.CASH_DRAWER > 0 ? ` · Loan ${formatCurrency(availableLoanByMode.CASH_DRAWER)}` : ''}
                    {availableAdvanceByMode.CASH_DRAWER > 0 ? ` · Adv ${formatCurrency(availableAdvanceByMode.CASH_DRAWER)}` : ''}
                  </div>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setPaymentMode('BANK_UPI');
                  setCoverShortfallFromLoan(false);
                  setPayFullyFromLoan(false);
                  setError(null);
                }}
                className={`px-2 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  paymentMode === 'BANK_UPI'
                    ? 'bg-blue-950/60 border-blue-500 text-white'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold">
                  <Landmark className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="truncate">Bank Account</span>
                </div>
                <div className="text-[10px] sm:text-[11px] font-mono text-blue-300 mt-0.5 tabular-nums whitespace-nowrap">
                  {formatCurrency(availableByMode.BANK_UPI)}
                </div>
                {(availableLoanByMode.BANK_UPI > 0 || availableAdvanceByMode.BANK_UPI > 0) && (
                  <div className="text-[9px] font-mono text-amber-300 mt-0.5 leading-tight">
                    Own {formatCurrency(getOwnCashAtLocation(availableByMode.BANK_UPI, availableLoanByMode.BANK_UPI, availableAdvanceByMode.BANK_UPI))}
                    {availableLoanByMode.BANK_UPI > 0 ? ` · Loan ${formatCurrency(availableLoanByMode.BANK_UPI)}` : ''}
                    {availableAdvanceByMode.BANK_UPI > 0 ? ` · Adv ${formatCurrency(availableAdvanceByMode.BANK_UPI)}` : ''}
                  </div>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setPaymentMode('WALLET');
                  setCoverShortfallFromLoan(false);
                  setPayFullyFromLoan(false);
                  setError(null);
                }}
                className={`px-2 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  paymentMode === 'WALLET'
                    ? 'bg-violet-950/60 border-violet-500 text-white'
                    : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold">
                  <Wallet className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span className="truncate">Wallet</span>
                </div>
                <div className="text-[10px] sm:text-[11px] font-mono text-violet-300 mt-0.5 tabular-nums whitespace-nowrap">
                  {formatCurrency(availableByMode.WALLET)}
                </div>
                {(availableLoanByMode.WALLET > 0 || availableAdvanceByMode.WALLET > 0) && (
                  <div className="text-[9px] font-mono text-amber-300 mt-0.5 leading-tight">
                    Own {formatCurrency(getOwnCashAtLocation(availableByMode.WALLET, availableLoanByMode.WALLET, availableAdvanceByMode.WALLET))}
                    {availableLoanByMode.WALLET > 0 ? ` · Loan ${formatCurrency(availableLoanByMode.WALLET)}` : ''}
                    {availableAdvanceByMode.WALLET > 0 ? ` · Adv ${formatCurrency(availableAdvanceByMode.WALLET)}` : ''}
                  </div>
                )}
              </button>
            </div>
            {!isEditMode && exceedsSelectedBalance && (
              <p className="text-[11px] text-rose-400 mt-1">
                Amount exceeds spendable {selectedLocationLabel} balance ({formatCurrency(selectedBalance)} available{selectedAdvanceBalance > 0 ? `; ${formatCurrency(selectedAdvanceBalance)} earmarked for Buyer Advances` : ''}).
              </p>
            )}
            {(needsLoanShortfallCover || (canPayFullFromLoan && selectedLoanBalance > 0)) && (
              <div className="mt-2 p-2.5 rounded-lg bg-amber-950/35 border border-amber-700/60 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="text-emerald-300">
                    Own Cash: {formatCurrency(selectedOwnBalance)}
                  </span>
                  <span className="text-amber-300">
                    Loan Money (Unused / Available): {formatCurrency(selectedLoanBalance)}
                  </span>
                </div>
                {needsLoanShortfallCover && (
                  <label className="flex items-start gap-2 cursor-pointer text-amber-100">
                    <input
                      type="checkbox"
                      checked={coverShortfallFromLoan}
                      onChange={(e) => {
                        setCoverShortfallFromLoan(e.target.checked);
                        if (e.target.checked) setPayFullyFromLoan(false);
                      }}
                      className="mt-0.5 accent-amber-500"
                    />
                    <span>
                      Cover remaining <strong className="font-mono text-amber-300">{formatCurrency(shortfallAmt)}</strong> shortfall from Loan Money
                    </span>
                  </label>
                )}
                {canPayFullFromLoan && (
                  <label className="flex items-start gap-2 cursor-pointer text-slate-200">
                    <input
                      type="checkbox"
                      checked={payFullyFromLoan}
                      onChange={(e) => {
                        setPayFullyFromLoan(e.target.checked);
                        if (e.target.checked) setCoverShortfallFromLoan(false);
                      }}
                      className="mt-0.5 accent-amber-500"
                    />
                    <span>
                      Pay full <strong className="font-mono text-amber-300">{formatCurrency(parsedAmount)}</strong> from Loan Money
                    </span>
                  </label>
                )}
              </div>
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
          <div className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2.5 text-xs flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-300">
              <TrendingDown className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong className="text-white">{date}</strong> profit ·{' '}
                <strong className="text-white">{selectedLocationLabel}</strong>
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
