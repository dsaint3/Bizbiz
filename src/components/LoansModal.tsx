import React, { useMemo, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { LoanMovement, LoanRecord, MoneyLocation } from '../types';
import { formatCurrency } from '../utils/tradingMath';
import { ALL_MONEY_LOCATIONS, MONEY_LOCATION_LABELS } from '../utils/treasuryMath';
import { formatTime24h, sortRecordsNewestFirst } from '../utils/recordsFeed';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
import {
  X,
  PlusCircle,
  Send,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Pencil,
  Trash2,
  HandCoins,
  History,
} from 'lucide-react';

interface LoansModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LoansModal: React.FC<LoansModalProps> = ({ isOpen, onClose }) => {
  const {
    loans,
    loanMovements,
    drawerCash,
    bankBalance,
    walletBalance,
    todayDate,
    createLoan,
    sendLoanToLocation,
    repayLoan,
    updateLoan,
    deleteLoan,
    updateLoanMovement,
    deleteLoanMovement,
  } = useChili();

  const [isNewOpen, setIsNewOpen] = useState(false);
  const [lenderName, setLenderName] = useState('');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [loanDate, setLoanDate] = useState(todayDate);
  const [loanNotes, setLoanNotes] = useState('');

  // Active inline action on a specific loan card
  const [activeAction, setActiveAction] = useState<
    | { type: 'SEND'; loanId: string }
    | { type: 'REPAY'; loanId: string }
    | { type: 'EDIT_LOAN'; loanId: string }
    | { type: 'DELETE_LOAN'; loanId: string }
    | null
  >(null);

  const [actionLocation, setActionLocation] = useState<MoneyLocation>('WALLET');
  const [actionAmount, setActionAmount] = useState('');
  const [actionDate, setActionDate] = useState(todayDate);
  const [actionNotes, setActionNotes] = useState('');

  // Edit Loan state
  const [editLender, setEditLender] = useState('');
  const [editTotal, setEditTotal] = useState('');
  const [editLoanDate, setEditLoanDate] = useState('');
  const [editLoanNotes, setEditLoanNotes] = useState('');

  // Inline Edit/Delete on movement log
  const [editingMov, setEditingMov] = useState<LoanMovement | null>(null);
  const [movLocation, setMovLocation] = useState<MoneyLocation>('DRAWER');
  const [movAmount, setMovAmount] = useState('');
  const [movDate, setMovDate] = useState('');
  const [movNotes, setMovNotes] = useState('');
  const [deletingMovId, setDeletingMovId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const balances: Record<MoneyLocation, number> = {
    DRAWER: drawerCash,
    WALLET: walletBalance,
    BANK: bankBalance,
  };

  const sortedLoans = useMemo(() => sortRecordsNewestFirst(loans || []), [loans]);
  const sortedMovements = useMemo(
    () => sortRecordsNewestFirst(loanMovements || []),
    [loanMovements]
  );

  const summary = useMemo(() => {
    const activeLoans = (loans || []).filter((l) => l.status !== 'SETTLED' && l.remainingBalance > 0);
    const totalRemaining = (loans || []).reduce((acc, l) => acc + (l.remainingBalance || 0), 0);
    const totalUnallocated = (loans || []).reduce(
      (acc, l) => acc + (l.unallocatedBalance || 0),
      0
    );
    return {
      activeCount: activeLoans.length,
      totalRemaining,
      totalUnallocated,
    };
  }, [loans]);

  if (!isOpen) return null;

  const handleCreateLoan = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const parsedAmt = parseFloat(totalAmountInput);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setFeedback({ type: 'error', message: 'Please enter a valid loan amount greater than zero.' });
      return;
    }

    const res = createLoan({
      lenderName,
      totalAmount: parsedAmt,
      date: loanDate || todayDate,
      notes: loanNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setLenderName('');
    setTotalAmountInput('');
    setLoanDate(todayDate);
    setLoanNotes('');
    setIsNewOpen(false);
  };

  const openSendForm = (loan: LoanRecord) => {
    setFeedback(null);
    setActiveAction({ type: 'SEND', loanId: loan.id });
    setActionLocation('WALLET');
    setActionAmount('');
    setActionDate(todayDate);
    setActionNotes('');
  };

  const openRepayForm = (loan: LoanRecord) => {
    setFeedback(null);
    setActiveAction({ type: 'REPAY', loanId: loan.id });
    setActionLocation('DRAWER');
    setActionAmount('');
    setActionDate(todayDate);
    setActionNotes('');
  };

  const openEditLoanForm = (loan: LoanRecord) => {
    setFeedback(null);
    setActiveAction({ type: 'EDIT_LOAN', loanId: loan.id });
    setEditLender(loan.lenderName);
    setEditTotal(String(loan.totalAmount));
    setEditLoanDate(loan.date);
    setEditLoanNotes(loan.notes || '');
  };

  const handleSendSubmit = (e: React.FormEvent, loan: LoanRecord) => {
    e.preventDefault();
    setFeedback(null);
    const amt = parseFloat(actionAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'error', message: 'Enter an amount greater than zero to send.' });
      return;
    }

    const res = sendLoanToLocation({
      loanId: loan.id,
      location: actionLocation,
      amount: amt,
      date: actionDate || todayDate,
      notes: actionNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setActiveAction(null);
    setActionAmount('');
    setActionNotes('');
  };

  const handleRepaySubmit = (e: React.FormEvent, loan: LoanRecord) => {
    e.preventDefault();
    setFeedback(null);
    const amt = parseFloat(actionAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'error', message: 'Enter a repayment amount greater than zero.' });
      return;
    }

    const res = repayLoan({
      loanId: loan.id,
      location: actionLocation,
      amount: amt,
      date: actionDate || todayDate,
      notes: actionNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setActiveAction(null);
    setActionAmount('');
    setActionNotes('');
  };

  const handleEditLoanSubmit = (e: React.FormEvent, loanId: string) => {
    e.preventDefault();
    setFeedback(null);
    const parsedTotal = parseFloat(editTotal);
    if (!Number.isFinite(parsedTotal) || parsedTotal <= 0) {
      setFeedback({ type: 'error', message: 'Total loan amount must be greater than zero.' });
      return;
    }

    const res = updateLoan({
      id: loanId,
      lenderName: editLender,
      totalAmount: parsedTotal,
      date: editLoanDate || todayDate,
      notes: editLoanNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setActiveAction(null);
  };

  const handleDeleteLoanConfirm = (loanId: string) => {
    const res = deleteLoan(loanId);
    setActiveAction(null);
    setFeedback({ type: res.success ? 'success' : 'error', message: res.message });
  };

  const startEditMovement = (mov: LoanMovement) => {
    setDeletingMovId(null);
    setEditingMov(mov);
    setMovLocation(mov.location);
    setMovAmount(String(mov.amount));
    setMovDate(mov.date);
    setMovNotes(mov.notes || '');
    setFeedback(null);
  };

  const handleSaveMovementEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMov) return;
    const amt = parseFloat(movAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'error', message: 'Amount must be greater than zero.' });
      return;
    }

    const res = updateLoanMovement({
      id: editingMov.id,
      location: movLocation,
      amount: amt,
      date: movDate || todayDate,
      notes: movNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }
    setEditingMov(null);
    setFeedback({ type: 'success', message: res.message });
  };

  const handleDeleteMovementConfirm = (movId: string) => {
    const res = deleteLoanMovement(movId);
    setDeletingMovId(null);
    setFeedback({ type: res.success ? 'success' : 'error', message: res.message });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loans-modal-title"
      data-testid="loans-modal"
    >
      <div
        onFocusCapture={handleFocusCenterScroll}
        className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full p-4 sm:p-5 text-slate-100 shadow-2xl my-4 space-y-4 max-h-[92vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <HandCoins className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <h3 id="loans-modal-title" className="font-bold text-white text-base sm:text-lg">
                External Loans &amp; Cash Allocations
              </h3>
              <p className="text-[11px] text-slate-400">
                Track borrowed funds separately — send to Drawer, Wallet, or Bank without affecting Base Capital or Profit.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close loans modal"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Strip + "+ New Loan" Action */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
            <span className="text-[11px] text-slate-400 block">Remaining Loan Owed</span>
            <span
              data-testid="loans-total-remaining"
              className="text-lg font-extrabold font-mono text-amber-400 tabular-nums"
            >
              {formatCurrency(summary.totalRemaining)}
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
            <span className="text-[11px] text-slate-400 block">Unallocated Pool</span>
            <span
              data-testid="loans-total-unallocated"
              className="text-lg font-extrabold font-mono text-cyan-300 tabular-nums"
            >
              {formatCurrency(summary.totalUnallocated)}
            </span>
          </div>
          <div className="flex items-stretch">
            <button
              type="button"
              data-testid="new-loan-toggle-btn"
              onClick={() => {
                setIsNewOpen((prev) => !prev);
                setFeedback(null);
              }}
              className="w-full px-3 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{isNewOpen ? 'Cancel New Loan' : '+ New Loan'}</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
              feedback.type === 'error'
                ? 'bg-rose-950/60 border-rose-800 text-rose-200'
                : 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
            }`}
          >
            {feedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* New Loan Form */}
        {isNewOpen && (
          <form
            onSubmit={handleCreateLoan}
            data-testid="new-loan-form"
            className="bg-slate-950 border border-amber-500/40 rounded-xl p-3.5 space-y-3"
          >
            <div className="text-xs font-bold text-amber-300">Add New Loan Record</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="loan-lender-name" className="block text-xs font-medium text-slate-300 mb-1">
                  Lender Name *
                </label>
                <input
                  id="loan-lender-name"
                  type="text"
                  required
                  placeholder="e.g. Kamal / Local Lender"
                  value={lenderName}
                  onChange={(e) => setLenderName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-700 focus:border-amber-400 rounded-lg text-sm font-semibold text-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="loan-total-amount" className="block text-xs font-medium text-slate-300 mb-1">
                  Total Loan Amount (Rs.) *
                </label>
                <input
                  id="loan-total-amount"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  required
                  placeholder="e.g. 100000"
                  value={totalAmountInput}
                  onChange={(e) => setTotalAmountInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-700 focus:border-amber-400 rounded-lg text-sm font-bold text-white font-mono focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="loan-date" className="block text-xs font-medium text-slate-300 mb-1">
                  Date *
                </label>
                <input
                  id="loan-date"
                  type="date"
                  required
                  value={loanDate}
                  onChange={(e) => setLoanDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label htmlFor="loan-notes" className="block text-xs font-medium text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  id="loan-notes"
                  type="text"
                  placeholder="Terms or reminder"
                  value={loanNotes}
                  onChange={(e) => setLoanNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsNewOpen(false)}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="submit-new-loan-btn"
                className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Save Loan
              </button>
            </div>
          </form>
        )}

        {/* Active & Settled Loans List */}
        <div className="space-y-3" data-testid="loans-list">
          {sortedLoans.length === 0 ? (
            <div className="py-8 px-4 text-center text-slate-400 text-xs bg-slate-950/60 border border-dashed border-slate-800 rounded-xl">
              No loans recorded yet. Tap <strong className="text-amber-300">+ New Loan</strong> to track borrowed funds.
            </div>
          ) : (
            sortedLoans.map((loan) => {
              const isSettled = loan.status === 'SETTLED' || loan.remainingBalance <= 0;
              const isSending = activeAction?.type === 'SEND' && activeAction.loanId === loan.id;
              const isRepaying = activeAction?.type === 'REPAY' && activeAction.loanId === loan.id;
              const isEditing =
                activeAction?.type === 'EDIT_LOAN' && activeAction.loanId === loan.id;
              const isDeleting =
                activeAction?.type === 'DELETE_LOAN' && activeAction.loanId === loan.id;

              const repayMax = Math.max(
                0,
                Math.min(loan.remainingBalance, balances[actionLocation] ?? 0)
              );

              return (
                <div
                  key={loan.id}
                  data-testid={`loan-card-${loan.id}`}
                  className={`bg-slate-950/80 border rounded-xl p-3.5 space-y-3 ${
                    isSettled ? 'border-slate-800/80 opacity-85' : 'border-slate-700'
                  }`}
                >
                  {/* Top Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="text-sm sm:text-base font-bold text-white break-words">
                          {loan.lenderName}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase tracking-wide ${
                            isSettled
                              ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                              : 'bg-amber-950/70 text-amber-300 border-amber-700/60'
                          }`}
                        >
                          {isSettled ? 'Settled' : 'Active'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {loan.date}
                        {loan.notes ? ` · ${loan.notes}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditLoanForm(loan)}
                        aria-label={`Edit loan ${loan.lenderName}`}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveAction(isDeleting ? null : { type: 'DELETE_LOAN', loanId: loan.id })
                        }
                        aria-label={`Delete loan ${loan.lenderName}`}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 4 Key Loan Figures */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                      <span className="text-[10px] text-slate-400 block">Total Amount</span>
                      <span className="font-bold text-white font-mono tabular-nums">
                        {formatCurrency(loan.totalAmount)}
                      </span>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                      <span className="text-[10px] text-slate-400 block">Unallocated</span>
                      <span className="font-bold text-cyan-300 font-mono tabular-nums">
                        {formatCurrency(loan.unallocatedBalance)}
                      </span>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                      <span className="text-[10px] text-slate-400 block">Sent to Locations</span>
                      <span className="font-bold text-emerald-400 font-mono tabular-nums">
                        {formatCurrency(loan.allocatedAmount)}
                      </span>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                      <span className="text-[10px] text-slate-400 block">Remaining Owed</span>
                      <span className="font-bold text-amber-400 font-mono tabular-nums">
                        {formatCurrency(loan.remainingBalance)}
                      </span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={loan.unallocatedBalance <= 0}
                      data-testid={`loan-send-btn-${loan.id}`}
                      onClick={() =>
                        isSending ? setActiveAction(null) : openSendForm(loan)
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                        loan.unallocatedBalance <= 0
                          ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                          : isSending
                          ? 'bg-cyan-700 border-cyan-500 text-white cursor-pointer'
                          : 'bg-cyan-950/60 hover:bg-cyan-900/70 border-cyan-700/70 text-cyan-200 cursor-pointer'
                      }`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send to Location</span>
                    </button>

                    <button
                      type="button"
                      disabled={loan.remainingBalance <= 0}
                      data-testid={`loan-repay-btn-${loan.id}`}
                      onClick={() =>
                        isRepaying ? setActiveAction(null) : openRepayForm(loan)
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                        loan.remainingBalance <= 0
                          ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                          : isRepaying
                          ? 'bg-emerald-700 border-emerald-500 text-white cursor-pointer'
                          : 'bg-emerald-950/60 hover:bg-emerald-900/70 border-emerald-700/70 text-emerald-200 cursor-pointer'
                      }`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Settle / Return</span>
                    </button>
                  </div>

                  {/* Inline Delete Loan Confirmation */}
                  {isDeleting && (
                    <div className="p-2.5 rounded-lg bg-rose-950/50 border border-rose-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-rose-200">
                        Delete loan and reverse all linked cash movements?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveAction(null)}
                          className="px-2.5 py-1 bg-slate-800 text-slate-300 rounded cursor-pointer"
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLoanConfirm(loan.id)}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded cursor-pointer"
                        >
                          Delete Loan
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Edit Loan Form */}
                  {isEditing && (
                    <form
                      onSubmit={(e) => handleEditLoanSubmit(e, loan.id)}
                      className="p-3 rounded-lg bg-slate-900 border border-slate-700 space-y-2.5"
                    >
                      <div className="text-xs font-bold text-white">Edit Loan Details</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          required
                          aria-label="Edit lender name"
                          value={editLender}
                          onChange={(e) => setEditLender(e.target.value)}
                          className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-semibold"
                        />
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          required
                          aria-label="Edit total loan amount"
                          value={editTotal}
                          onChange={(e) => setEditTotal(e.target.value)}
                          className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono font-bold"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="date"
                          required
                          aria-label="Edit loan date"
                          value={editLoanDate}
                          onChange={(e) => setEditLoanDate(e.target.value)}
                          className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white font-mono"
                        />
                        <input
                          type="text"
                          placeholder="Notes"
                          aria-label="Edit loan notes"
                          value={editLoanNotes}
                          onChange={(e) => setEditLoanNotes(e.target.value)}
                          className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded text-xs text-white"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveAction(null)}
                          className="px-3 py-1 bg-slate-800 text-slate-300 rounded text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded text-xs cursor-pointer"
                        >
                          Save Loan
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Inline Send to Location Form */}
                  {isSending && (
                    <form
                      onSubmit={(e) => handleSendSubmit(e, loan)}
                      data-testid={`loan-send-form-${loan.id}`}
                      className="p-3 rounded-lg bg-slate-900 border border-cyan-700/60 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-cyan-300">
                          Send Unallocated Loan Funds to Money Location
                        </span>
                        <span className="font-mono text-slate-400">
                          Available: {formatCurrency(loan.unallocatedBalance)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Destination Location
                          </label>
                          <select
                            aria-label="Destination money location"
                            value={actionLocation}
                            onChange={(e) => setActionLocation(e.target.value as MoneyLocation)}
                            className="w-full px-2.5 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-semibold"
                          >
                            {ALL_MONEY_LOCATIONS.map((loc) => (
                              <option key={loc} value={loc}>
                                {MONEY_LOCATION_LABELS[loc]} (Live: {formatCurrency(balances[loc])})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-slate-400">Amount (Rs.) *</label>
                            <button
                              type="button"
                              onClick={() => setActionAmount(String(loan.unallocatedBalance))}
                              className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                            >
                              Max ({formatCurrency(loan.unallocatedBalance)})
                            </button>
                          </div>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            required
                            placeholder="e.g. 50000"
                            value={actionAmount}
                            onChange={(e) => setActionAmount(e.target.value)}
                            className="w-full px-2.5 py-2 bg-slate-950 border-2 border-slate-700 focus:border-cyan-400 rounded-lg text-xs font-bold text-white font-mono focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="date"
                          required
                          aria-label="Allocation date"
                          value={actionDate}
                          onChange={(e) => setActionDate(e.target.value)}
                          className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                        />
                        <input
                          type="text"
                          placeholder="Note (optional)"
                          value={actionNotes}
                          onChange={(e) => setActionNotes(e.target.value)}
                          className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveAction(null)}
                          className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          data-testid={`loan-send-submit-${loan.id}`}
                          className="px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-lg text-xs cursor-pointer"
                        >
                          Confirm Send to {MONEY_LOCATION_LABELS[actionLocation]}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Inline Settle / Return Form */}
                  {isRepaying && (
                    <form
                      onSubmit={(e) => handleRepaySubmit(e, loan)}
                      data-testid={`loan-repay-form-${loan.id}`}
                      className="p-3 rounded-lg bg-slate-900 border border-emerald-700/60 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-emerald-300">
                          Settle / Repay Loan from Location
                        </span>
                        <span className="font-mono text-slate-400">
                          Owed: {formatCurrency(loan.remainingBalance)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Pay From Location
                          </label>
                          <select
                            aria-label="Source location for loan repayment"
                            value={actionLocation}
                            onChange={(e) => setActionLocation(e.target.value as MoneyLocation)}
                            className="w-full px-2.5 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-semibold"
                          >
                            {ALL_MONEY_LOCATIONS.map((loc) => (
                              <option key={loc} value={loc}>
                                {MONEY_LOCATION_LABELS[loc]} (Available: {formatCurrency(balances[loc])})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-slate-400">Repay Amount (Rs.) *</label>
                            <button
                              type="button"
                              onClick={() => setActionAmount(String(repayMax))}
                              className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                            >
                              Max ({formatCurrency(repayMax)})
                            </button>
                          </div>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            required
                            placeholder="e.g. 25000"
                            value={actionAmount}
                            onChange={(e) => setActionAmount(e.target.value)}
                            className="w-full px-2.5 py-2 bg-slate-950 border-2 border-slate-700 focus:border-emerald-400 rounded-lg text-xs font-bold text-white font-mono focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="date"
                          required
                          aria-label="Repayment date"
                          value={actionDate}
                          onChange={(e) => setActionDate(e.target.value)}
                          className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                        />
                        <input
                          type="text"
                          placeholder="Repayment note (optional)"
                          value={actionNotes}
                          onChange={(e) => setActionNotes(e.target.value)}
                          className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveAction(null)}
                          className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          data-testid={`loan-repay-submit-${loan.id}`}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs cursor-pointer"
                        >
                          Confirm Return from {MONEY_LOCATION_LABELS[actionLocation]}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Inline Movement Edit Form */}
        {editingMov && (
          <form
            onSubmit={handleSaveMovementEdit}
            className="p-3 bg-slate-950 border border-cyan-700/60 rounded-xl space-y-2.5"
          >
            <div className="flex items-center justify-between text-xs font-bold text-cyan-300">
              <span>
                Edit {editingMov.kind === 'ALLOCATE_TO_LOCATION' ? 'Send to Location' : 'Loan Repayment'} ({editingMov.lenderName})
              </span>
              <button
                type="button"
                onClick={() => setEditingMov(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                aria-label="Edit loan movement location"
                value={movLocation}
                onChange={(e) => setMovLocation(e.target.value as MoneyLocation)}
                className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-xs text-white"
              >
                {ALL_MONEY_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {MONEY_LOCATION_LABELS[loc]}
                  </option>
                ))}
              </select>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                required
                aria-label="Edit loan movement amount"
                value={movAmount}
                onChange={(e) => setMovAmount(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-xs text-white font-mono font-bold"
              />
              <input
                type="date"
                required
                aria-label="Edit loan movement date"
                value={movDate}
                onChange={(e) => setMovDate(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-xs text-white font-mono"
              />
            </div>
            <input
              type="text"
              placeholder="Notes"
              value={movNotes}
              onChange={(e) => setMovNotes(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMov(null)}
                className="px-3 py-1 bg-slate-800 text-slate-300 rounded text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded text-xs cursor-pointer"
              >
                Save Movement
              </button>
            </div>
          </form>
        )}

        {/* Recent Loan Cash Movements */}
        {sortedMovements.length > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-400" />
                <span>Loan Allocation &amp; Repayment History</span>
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {sortedMovements.length} movements
              </span>
            </div>

            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {sortedMovements.map((mov) => {
                const isAlloc = mov.kind === 'ALLOCATE_TO_LOCATION';
                const locLabel = MONEY_LOCATION_LABELS[mov.location];
                const time24 = formatTime24h(mov);
                const isConfirming = deletingMovId === mov.id;
                return (
                  <div
                    key={mov.id}
                    data-testid={`loan-movement-row-${mov.id}`}
                    className="bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">
                          {isAlloc
                            ? `${mov.lenderName} → ${locLabel}`
                            : `Repaid ${mov.lenderName} (${locLabel})`}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {mov.date}
                          {time24 ? ` · ${time24}` : ''}
                          {mov.notes ? ` · ${mov.notes}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono font-bold ${
                            isAlloc ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {isAlloc ? '+' : '-'}
                          {formatCurrency(mov.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditMovement(mov)}
                          aria-label={`Edit loan movement ${mov.id}`}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingMovId(isConfirming ? null : mov.id)}
                          aria-label={`Delete loan movement ${mov.id}`}
                          className="p-1 rounded bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {typeof mov.locationBefore === 'number' &&
                      typeof mov.locationAfter === 'number' && (
                        <div className="text-[11px] font-mono text-cyan-300/90 bg-cyan-950/30 border border-cyan-900/50 rounded px-2 py-0.5 inline-block">
                          {locLabel}: {formatCurrency(mov.locationBefore)} →{' '}
                          {formatCurrency(mov.locationAfter)}
                        </div>
                      )}

                    {isConfirming && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800 text-[11px]">
                        <span className="text-rose-300">Reverse &amp; delete this movement?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDeletingMovId(null)}
                            className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded cursor-pointer"
                          >
                            Keep
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMovementConfirm(mov.id)}
                            className="px-2 py-0.5 bg-rose-600 text-white font-bold rounded cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
