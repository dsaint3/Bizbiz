import React, { useEffect, useMemo, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { LentLoanRecord, LoanMovement, LoanRecord, MoneyLocation } from '../types';
import { formatCurrency } from '../utils/tradingMath';
import {
  ALL_MONEY_LOCATIONS,
  MONEY_LOCATION_LABELS,
  computeLoanCoveredPaymentSplit,
  getOwnCashAtLocation,
  roundMoney,
} from '../utils/treasuryMath';
import { LocationAmountMap } from '../utils/loansMath';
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
  ArrowUpRight,
  ArrowDownLeft,
  Ban,
} from 'lucide-react';

interface LoansModalProps {
  isOpen: boolean;
  initialTab?: 'BORROWED' | 'LENT_OUT';
  onClose: () => void;
}

export const LoansModal: React.FC<LoansModalProps> = ({
  isOpen,
  initialTab = 'BORROWED',
  onClose,
}) => {
  const {
    loans,
    loanMovements,
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    loanUsageSummary,
    heldUpBalance,
    lentLoans,
    lentLoanMovements,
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
    giveLoanOut,
    recoverLentLoan,
    writeOffLentLoan,
    deleteLentLoan,
  } = useChili();

  const [activeTab, setActiveTab] = useState<'BORROWED' | 'LENT_OUT'>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setFeedback(null);
    }
  }, [isOpen, initialTab]);

  // New Borrowed Loan state
  const [isNewOpen, setIsNewOpen] = useState(false);
  const [lenderName, setLenderName] = useState('');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [newLoanLocation, setNewLoanLocation] = useState<MoneyLocation | ''>('');
  const [loanDate, setLoanDate] = useState(todayDate);
  const [loanNotes, setLoanNotes] = useState('');

  // Active inline action on a specific Borrowed loan card
  const [activeAction, setActiveAction] = useState<
    | { type: 'SEND'; loanId: string }
    | { type: 'REPAY'; loanId: string }
    | { type: 'EDIT_LOAN'; loanId: string }
    | { type: 'DELETE_LOAN'; loanId: string }
    | null
  >(null);

  // Explicit empty location default so nothing is ever pre-routed into Drawer
  const [actionLocation, setActionLocation] = useState<MoneyLocation | ''>('');
  const [actionAmount, setActionAmount] = useState('');
  const [actionDate, setActionDate] = useState(todayDate);
  const [actionNotes, setActionNotes] = useState('');
  const [repaySource, setRepaySource] = useState<'OWN_CASH' | 'LOAN_MONEY'>('OWN_CASH');
  const [repayCoverShortfall, setRepayCoverShortfall] = useState(false);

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

  // Give Loan Out (Held Up) state
  const [isNewLentOpen, setIsNewLentOpen] = useState(false);
  const [borrowerName, setBorrowerName] = useState('');
  const [lentAmountInput, setLentAmountInput] = useState('');
  const [lentSourceLocation, setLentSourceLocation] = useState<MoneyLocation | ''>('');
  const [lentCoverFromLoan, setLentCoverFromLoan] = useState(false);
  const [lentPayFullyFromLoan, setLentPayFullyFromLoan] = useState(false);
  const [lentDate, setLentDate] = useState(todayDate);
  const [lentNotes, setLentNotes] = useState('');

  // Inline action on a specific Lent Out card
  const [activeLentAction, setActiveLentAction] = useState<
    | { type: 'RECOVER'; lentLoanId: string }
    | { type: 'NEVER_RECEIVED'; lentLoanId: string }
    | { type: 'DELETE_LENT'; lentLoanId: string }
    | null
  >(null);
  const [recoverLocation, setRecoverLocation] = useState<MoneyLocation | ''>('');
  const [recoverAmount, setRecoverAmount] = useState('');
  const [recoverDate, setRecoverDate] = useState(todayDate);
  const [recoverNotes, setRecoverNotes] = useState('');
  const [writeOffAmount, setWriteOffAmount] = useState('');
  const [writeOffDate, setWriteOffDate] = useState(todayDate);
  const [writeOffNotes, setWriteOffNotes] = useState('');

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

  const sortedLentLoans = useMemo(() => sortRecordsNewestFirst(lentLoans || []), [lentLoans]);
  const sortedLentMovements = useMemo(
    () => sortRecordsNewestFirst(lentLoanMovements || []),
    [lentLoanMovements]
  );

  const summary = useMemo(() => {
    const activeLoans = (loans || []).filter((l) => l.status !== 'SETTLED' && l.remainingBalance > 0);
    const totalRemaining = (loans || []).reduce((acc, l) => acc + (l.remainingBalance || 0), 0);
    const totalUnallocated = (loans || []).reduce(
      (acc, l) => acc + (l.unallocatedBalance || 0),
      0
    );
    const activeLentCount = (lentLoans || []).filter(
      (l) => l.status !== 'SETTLED' && l.remainingBalance > 0
    ).length;
    return {
      activeCount: activeLoans.length,
      totalRemaining,
      totalUnallocated,
      activeLentCount,
    };
  }, [loans, lentLoans]);

  if (!isOpen) return null;

  const renderLocationBreakdownList = (
    map: LocationAmountMap,
    activeValueClass: string,
    compact = false
  ) => (
    <div className={compact ? 'space-y-0.5 text-[11px] font-mono tabular-nums' : 'space-y-1 text-[11px] font-mono tabular-nums'}>
      {ALL_MONEY_LOCATIONS.map((loc) => {
        const val = map[loc] || 0;
        const shortLabel = loc === 'BANK' ? 'Bank' : MONEY_LOCATION_LABELS[loc];
        return (
          <div
            key={loc}
            className={`flex items-center justify-between gap-2 ${
              val > 0 ? activeValueClass : 'text-slate-500'
            }`}
          >
            <span>{shortLabel}:</span>
            <span className={val > 0 ? 'font-bold' : ''}>{formatCurrency(val)}</span>
          </div>
        );
      })}
    </div>
  );

  const renderLocationPickerRow = (
    selected: MoneyLocation | '',
    onPick: (loc: MoneyLocation) => void,
    testIdPrefix: string
  ) => (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      {ALL_MONEY_LOCATIONS.map((loc) => {
        const total = balances[loc] || 0;
        const loanBal = loanCashByLocation[loc] || 0;
        const advBal = buyerAdvanceCashByLocation[loc] || 0;
        const ownBal = getOwnCashAtLocation(total, loanBal, advBal);
        const isSel = selected === loc;
        return (
          <button
            key={loc}
            type="button"
            data-testid={`${testIdPrefix}-${loc}`}
            onClick={() => onPick(loc)}
            className={`p-2 rounded-lg border text-left transition-all cursor-pointer ${
              isSel
                ? loc === 'DRAWER'
                  ? 'bg-emerald-600 border-emerald-400 text-white font-bold shadow-sm'
                  : loc === 'BANK'
                  ? 'bg-blue-600 border-blue-400 text-white font-bold shadow-sm'
                  : 'bg-violet-600 border-violet-400 text-white font-bold shadow-sm'
                : 'bg-slate-950 border-slate-700 text-slate-200 hover:border-slate-500'
            }`}
          >
            <div className="text-xs font-bold">{MONEY_LOCATION_LABELS[loc]}</div>
            <div className={`text-[11px] font-mono tabular-nums ${isSel ? 'text-white/95' : 'text-slate-300'}`}>
              {formatCurrency(total)}
            </div>
            <div className={`text-[10px] font-mono tabular-nums leading-tight mt-0.5 ${isSel ? 'text-amber-100' : 'text-slate-400'}`}>
              <div>Own Cash: {formatCurrency(ownBal)}</div>
              <div>Loan (Unused): {formatCurrency(loanBal)}</div>
              {advBal > 0 && <div>Buyer Adv: {formatCurrency(advBal)}</div>}
            </div>
          </button>
        );
      })}
    </div>
  );

  // Borrowed Loan Handlers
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
      initialLocation: newLoanLocation || undefined,
      notes: loanNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setLenderName('');
    setTotalAmountInput('');
    setNewLoanLocation('');
    setLoanDate(todayDate);
    setLoanNotes('');
    setIsNewOpen(false);
  };

  const openSendForm = (loan: LoanRecord) => {
    setFeedback(null);
    setActiveAction({ type: 'SEND', loanId: loan.id });
    setActionLocation('');
    setActionAmount('');
    setActionDate(todayDate);
    setActionNotes('');
  };

  const openRepayForm = (loan: LoanRecord) => {
    setFeedback(null);
    setActiveAction({ type: 'REPAY', loanId: loan.id });
    setActionLocation('');
    setActionAmount('');
    setActionDate(todayDate);
    setActionNotes('');
    setRepaySource('OWN_CASH');
    setRepayCoverShortfall(false);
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
    if (!actionLocation) {
      setFeedback({ type: 'error', message: 'Please select a destination location first.' });
      return;
    }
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
    setActionLocation('');
    setActionAmount('');
    setActionNotes('');
  };

  const handleRepaySubmit = (e: React.FormEvent, loan: LoanRecord) => {
    e.preventDefault();
    setFeedback(null);
    if (!actionLocation) {
      setFeedback({ type: 'error', message: 'Please select which location is paying this loan back.' });
      return;
    }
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
      repaySource,
      coverShortfallFromLoan: repayCoverShortfall,
      notes: actionNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setActiveAction(null);
    setActionLocation('');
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

  // Lent Out (Held Up) Handlers
  const parsedLentAmt = parseFloat(lentAmountInput) || 0;
  const lentLocTotal = lentSourceLocation ? balances[lentSourceLocation] || 0 : 0;
  const lentLocLoan = lentSourceLocation ? loanCashByLocation[lentSourceLocation] || 0 : 0;
  const lentLocAdv = lentSourceLocation ? buyerAdvanceCashByLocation[lentSourceLocation] || 0 : 0;
  const lentLocOwn = getOwnCashAtLocation(lentLocTotal, lentLocLoan, lentLocAdv);
  const lentSplit = lentSourceLocation
    ? computeLoanCoveredPaymentSplit({
        locationLabel: MONEY_LOCATION_LABELS[lentSourceLocation],
        amount: parsedLentAmt,
        ownCash: lentLocOwn,
        loanCash: lentLocLoan,
        coverShortfallFromLoan: lentCoverFromLoan,
        payFullyFromLoan: lentPayFullyFromLoan,
      })
    : null;
  const isLentTotalInsufficient = Boolean(lentSplit && !lentSplit.ok && !lentSplit.needsLoanCoverPrompt);

  const handleGiveLoanOutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!lentSourceLocation) {
      setFeedback({ type: 'error', message: 'Please select a money location (Drawer, Bank Account, or Wallet) first.' });
      return;
    }
    if (!Number.isFinite(parsedLentAmt) || parsedLentAmt <= 0) {
      setFeedback({ type: 'error', message: 'Please enter a valid lent amount greater than zero.' });
      return;
    }

    const res = giveLoanOut({
      borrowerName,
      amount: parsedLentAmt,
      location: lentSourceLocation,
      date: lentDate || todayDate,
      coverShortfallFromLoan: lentCoverFromLoan,
      payFullyFromLoan: lentPayFullyFromLoan,
      notes: lentNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setBorrowerName('');
    setLentAmountInput('');
    setLentSourceLocation('');
    setLentCoverFromLoan(false);
    setLentPayFullyFromLoan(false);
    setLentDate(todayDate);
    setLentNotes('');
    setIsNewLentOpen(false);
  };

  const openRecoverForm = (ll: LentLoanRecord) => {
    setFeedback(null);
    setActiveLentAction({ type: 'RECOVER', lentLoanId: ll.id });
    setRecoverLocation('');
    setRecoverAmount(String(ll.remainingBalance));
    setRecoverDate(todayDate);
    setRecoverNotes('');
  };

  const handleRecoverSubmit = (e: React.FormEvent, ll: LentLoanRecord) => {
    e.preventDefault();
    setFeedback(null);
    if (!recoverLocation) {
      setFeedback({ type: 'error', message: 'Please select where the recovered money is deposited.' });
      return;
    }
    const amt = parseFloat(recoverAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'error', message: 'Enter a recovery amount greater than zero.' });
      return;
    }

    const res = recoverLentLoan({
      lentLoanId: ll.id,
      location: recoverLocation,
      amount: amt,
      date: recoverDate || todayDate,
      notes: recoverNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setActiveLentAction(null);
    setRecoverLocation('');
    setRecoverAmount('');
    setRecoverNotes('');
  };

  const openWriteOffForm = (ll: LentLoanRecord) => {
    setFeedback(null);
    setActiveLentAction({ type: 'NEVER_RECEIVED', lentLoanId: ll.id });
    setWriteOffAmount(String(ll.remainingBalance));
    setWriteOffDate(todayDate);
    setWriteOffNotes('');
  };

  const handleWriteOffSubmit = (e: React.FormEvent, ll: LentLoanRecord) => {
    e.preventDefault();
    setFeedback(null);
    const amt = parseFloat(writeOffAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ type: 'error', message: 'Enter a write-off amount greater than zero.' });
      return;
    }

    const res = writeOffLentLoan({
      lentLoanId: ll.id,
      amount: amt,
      date: writeOffDate || todayDate,
      reason: writeOffNotes,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setActiveLentAction(null);
    setWriteOffAmount('');
    setWriteOffNotes('');
  };

  const handleDeleteLentConfirm = (lentLoanId: string) => {
    const res = deleteLentLoan(lentLoanId);
    setActiveLentAction(null);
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
        className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full p-4 sm:p-5 text-slate-100 shadow-2xl my-4 space-y-4 max-h-[92vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <HandCoins className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <h3 id="loans-modal-title" className="font-bold text-white text-base sm:text-lg">
                Loans &amp; Held Up Money
              </h3>
              <p className="text-[11px] text-slate-400">
                Track borrowed funds separately from Own Cash, or manage money lent out to people.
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

        {/* Top Segmented Tabs: Borrowed (Loans In) vs Lent Out (Held Up) */}
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2 p-1 bg-slate-950 border border-slate-800 rounded-xl text-[11px] sm:text-xs font-bold">
          <button
            type="button"
            data-testid="loans-tab-borrowed"
            onClick={() => {
              setActiveTab('BORROWED');
              setFeedback(null);
            }}
            className={`py-2 px-2 sm:px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'BORROWED'
                ? 'bg-amber-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
            <span>Borrowed (Loans In)</span>
          </button>
          <button
            type="button"
            data-testid="loans-tab-lent-out"
            onClick={() => {
              setActiveTab('LENT_OUT');
              setFeedback(null);
            }}
            className={`py-2 px-2 sm:px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'LENT_OUT'
                ? 'bg-cyan-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            <span>Lent Out (Held Up)</span>
          </button>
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

        {activeTab === 'BORROWED' ? (
          <>
            {/* Summary Strip + "+ New Loan" Action */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">Remaining Owed</span>
                  <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap shrink-0">
                    Total: {formatCurrency(loanUsageSummary.portfolio.totalLoanAmount)}
                  </span>
                </div>
                <span
                  data-testid="loans-total-remaining"
                  className="text-lg font-extrabold font-mono text-amber-400 tabular-nums block mt-0.5"
                >
                  {formatCurrency(summary.totalRemaining)}
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <span className="text-[11px] text-slate-400 block">Unallocated Pool</span>
                <span
                  data-testid="loans-total-unallocated"
                  className="text-lg font-extrabold font-mono text-cyan-300 tabular-nums block mt-0.5"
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

            {/* Portfolio Loan Flow Summary: Where Sent · Used / Spent · Unused / Remaining */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div
                data-testid="loans-summary-sent"
                className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1">
                  <span className="text-[11px] font-semibold text-slate-300 whitespace-nowrap">Where Sent</span>
                  <span className="text-xs font-extrabold font-mono text-emerald-400 tabular-nums whitespace-nowrap shrink-0">
                    {formatCurrency(loanUsageSummary.portfolio.totalSent)}
                  </span>
                </div>
                {renderLocationBreakdownList(
                  loanUsageSummary.portfolio.sentByLocation,
                  'text-emerald-300',
                  true
                )}
              </div>

              <div
                data-testid="loans-summary-used"
                className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1">
                  <span className="text-[11px] font-semibold text-slate-300 whitespace-nowrap">Used / Spent</span>
                  <span className="text-xs font-extrabold font-mono text-rose-400 tabular-nums whitespace-nowrap shrink-0">
                    {formatCurrency(loanUsageSummary.portfolio.totalUsed)}
                  </span>
                </div>
                {renderLocationBreakdownList(
                  loanUsageSummary.portfolio.usedByLocation,
                  'text-rose-300',
                  true
                )}
              </div>

              <div
                data-testid="loans-summary-unused"
                className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1">
                  <span className="text-[11px] font-semibold text-slate-300 whitespace-nowrap">
                    Unused / Remaining
                  </span>
                  <span className="text-xs font-extrabold font-mono text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                    {formatCurrency(loanUsageSummary.portfolio.totalUnused)}
                  </span>
                </div>
                {renderLocationBreakdownList(
                  loanUsageSummary.portfolio.unusedByLocation,
                  'text-amber-200',
                  true
                )}
              </div>
            </div>

            {/* New Loan Form */}
            {isNewOpen && (
              <form
                onSubmit={handleCreateLoan}
                data-testid="new-loan-form"
                className="bg-slate-950 border border-amber-500/40 rounded-xl p-3.5 space-y-3"
              >
                <div className="text-xs font-bold text-amber-300">Add New Borrowed Loan</div>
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

                <div>
                  <label htmlFor="loan-initial-location" className="block text-xs font-medium text-slate-300 mb-1">
                    Keep in Pool or Put Directly Into Location (Optional)
                  </label>
                  <select
                    id="loan-initial-location"
                    data-testid="loan-initial-location"
                    value={newLoanLocation}
                    onChange={(e) => setNewLoanLocation(e.target.value as MoneyLocation | '')}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-semibold"
                  >
                    <option value="">Keep in Unallocated Pool (allocate later)</option>
                    {ALL_MONEY_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        Put directly into {MONEY_LOCATION_LABELS[loc]} (Loan Money)
                      </option>
                    ))}
                  </select>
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
                  No borrowed loans recorded yet. Tap <strong className="text-amber-300">+ New Loan</strong> to track borrowed funds.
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

                  const selectedLocBal = actionLocation ? balances[actionLocation] ?? 0 : 0;
                  const selectedLocLoan = actionLocation ? loanCashByLocation[actionLocation] || 0 : 0;
                  const selectedLocAdv = actionLocation ? buyerAdvanceCashByLocation[actionLocation] || 0 : 0;
                  const selectedLocOwn = getOwnCashAtLocation(selectedLocTotalOrZero(selectedLocBal), selectedLocLoan, selectedLocAdv);
                  const repayMax = actionLocation
                    ? Math.max(0, Math.min(loan.remainingBalance, Math.max(0, selectedLocBal - selectedLocAdv)))
                    : loan.remainingBalance;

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

                      {/* Key Loan Totals + Per-Location Sent / Used / Unused Breakdown */}
                      {(() => {
                        const usage = loanUsageSummary.byLoanId[loan.id] || {
                          sentByLocation: { DRAWER: 0, WALLET: 0, BANK: 0 },
                          totalSent: loan.allocatedAmount || 0,
                          usedByLocation: { DRAWER: 0, WALLET: 0, BANK: 0 },
                          totalUsed: 0,
                          returnedFromLoanByLocation: { DRAWER: 0, WALLET: 0, BANK: 0 },
                          totalReturnedFromLoan: 0,
                          unusedByLocation: { DRAWER: 0, WALLET: 0, BANK: 0 },
                          totalUnused: loan.allocatedAmount || 0,
                        };
                        return (
                          <div className="space-y-2">
                            <div className="grid grid-cols-3 gap-2 text-xs">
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
                                <span className="text-[10px] text-slate-400 block">Remaining Owed</span>
                                <span className="font-bold text-amber-400 font-mono tabular-nums">
                                  {formatCurrency(loan.remainingBalance)}
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                              <div
                                data-testid={`loan-card-where-sent-${loan.id}`}
                                className="bg-slate-900/90 border border-slate-800 rounded-lg p-2 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-800">
                                  <span className="text-[10px] font-semibold text-slate-300 uppercase tracking-wide whitespace-nowrap">
                                    Where Sent
                                  </span>
                                  <span className="font-bold text-emerald-400 font-mono tabular-nums text-[11px] whitespace-nowrap shrink-0">
                                    {formatCurrency(usage.totalSent)}
                                  </span>
                                </div>
                                {renderLocationBreakdownList(
                                  usage.sentByLocation,
                                  'text-emerald-300',
                                  true
                                )}
                              </div>

                              <div
                                data-testid={`loan-card-used-${loan.id}`}
                                className="bg-slate-900/90 border border-slate-800 rounded-lg p-2 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-800">
                                  <span className="text-[10px] font-semibold text-slate-300 uppercase tracking-wide whitespace-nowrap">
                                    Used / Spent
                                  </span>
                                  <span className="font-bold text-rose-400 font-mono tabular-nums text-[11px] whitespace-nowrap shrink-0">
                                    {formatCurrency(usage.totalUsed)}
                                  </span>
                                </div>
                                {renderLocationBreakdownList(
                                  usage.usedByLocation,
                                  'text-rose-300',
                                  true
                                )}
                              </div>

                              <div
                                data-testid={`loan-card-unused-${loan.id}`}
                                className="bg-slate-900/90 border border-slate-800 rounded-lg p-2 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-800">
                                  <span className="text-[10px] font-semibold text-slate-300 uppercase tracking-wide whitespace-nowrap">
                                    Unused / Remaining
                                  </span>
                                  <span className="font-bold text-amber-300 font-mono tabular-nums text-[11px] whitespace-nowrap shrink-0">
                                    {formatCurrency(usage.totalUnused)}
                                  </span>
                                </div>
                                {renderLocationBreakdownList(
                                  usage.unusedByLocation,
                                  'text-amber-200',
                                  true
                                )}
                              </div>
                            </div>

                            {usage.totalReturnedFromLoan > 0 && (
                              <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-[11px] font-mono text-slate-300 flex flex-wrap items-center justify-between gap-2">
                                <span>Returned Unused to Lender:</span>
                                <span className="text-emerald-300 font-bold">
                                  {formatCurrency(usage.totalReturnedFromLoan)} (
                                  {ALL_MONEY_LOCATIONS.filter(
                                    (loc) => usage.returnedFromLoanByLocation[loc] > 0
                                  )
                                    .map(
                                      (loc) =>
                                        `${loc === 'BANK' ? 'Bank' : MONEY_LOCATION_LABELS[loc]}: ${formatCurrency(
                                          usage.returnedFromLoanByLocation[loc]
                                        )}`
                                    )
                                    .join(', ')}
                                  )
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })()}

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
                      {isEditing && (() => {
                        const editUsage = loanUsageSummary.byLoanId[loan.id];
                        return (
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
                            {editUsage && (
                              <div
                                data-testid={`loan-edit-breakdown-${loan.id}`}
                                className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 space-y-1.5"
                              >
                                <div className="text-[11px] font-semibold text-slate-300">
                                  Where Each Rupee Sits (Location Breakdown)
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono">
                                  <div>
                                    <span className="text-emerald-400 font-bold block mb-0.5">
                                      Where Sent ({formatCurrency(editUsage.totalSent)})
                                    </span>
                                    {renderLocationBreakdownList(
                                      editUsage.sentByLocation,
                                      'text-emerald-300',
                                      true
                                    )}
                                  </div>
                                  <div>
                                    <span className="text-rose-400 font-bold block mb-0.5">
                                      Used / Spent ({formatCurrency(editUsage.totalUsed)})
                                    </span>
                                    {renderLocationBreakdownList(
                                      editUsage.usedByLocation,
                                      'text-rose-300',
                                      true
                                    )}
                                  </div>
                                  <div>
                                    <span className="text-amber-300 font-bold block mb-0.5">
                                      Unused / Remaining ({formatCurrency(editUsage.totalUnused)})
                                    </span>
                                    {renderLocationBreakdownList(
                                      editUsage.unusedByLocation,
                                      'text-amber-200',
                                      true
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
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
                        );
                      })()}

                      {/* Inline Send to Location Form (Explicit Location Pick Required) */}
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

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Choose Destination Location *
                            </label>
                            {renderLocationPickerRow(
                              actionLocation,
                              (loc) => {
                                setActionLocation(loc);
                                setFeedback(null);
                              },
                              `loan-send-loc-${loan.id}`
                            )}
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
                              disabled={!actionLocation}
                              data-testid={`loan-send-submit-${loan.id}`}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                                !actionLocation
                                  ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                                  : 'bg-cyan-600 hover:bg-cyan-500 text-white cursor-pointer'
                              }`}
                            >
                              {actionLocation
                                ? `Confirm Send to ${MONEY_LOCATION_LABELS[actionLocation]}`
                                : 'Pick a Location First'}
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

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Pay From Location *
                            </label>
                            {renderLocationPickerRow(
                              actionLocation,
                              (loc) => {
                                setActionLocation(loc);
                                setRepayCoverShortfall(false);
                                setFeedback(null);
                              },
                              `loan-repay-loc-${loan.id}`
                            )}
                          </div>

                          {actionLocation && (
                            <div className="grid grid-cols-2 gap-2 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setRepaySource('OWN_CASH')}
                                className={`py-1.5 px-2.5 rounded-lg border font-semibold cursor-pointer ${
                                  repaySource === 'OWN_CASH'
                                    ? 'bg-emerald-950/70 border-emerald-500 text-emerald-200'
                                    : 'bg-slate-950 border-slate-700 text-slate-400'
                                }`}
                              >
                                Repay from Own Cash ({formatCurrency(selectedLocOwn)})
                              </button>
                              <button
                                type="button"
                                onClick={() => setRepaySource('LOAN_MONEY')}
                                className={`py-1.5 px-2.5 rounded-lg border font-semibold cursor-pointer ${
                                  repaySource === 'LOAN_MONEY'
                                    ? 'bg-amber-950/70 border-amber-500 text-amber-200'
                                    : 'bg-slate-950 border-slate-700 text-slate-400'
                                }`}
                              >
                                Return Loan Money ({formatCurrency(selectedLocLoan)})
                              </button>
                            </div>
                          )}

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

                          {actionLocation &&
                            repaySource === 'OWN_CASH' &&
                            (parseFloat(actionAmount) || 0) > selectedLocOwn &&
                            (parseFloat(actionAmount) || 0) <= selectedLocBal && (
                              <label className="flex items-start gap-2 p-2 rounded-lg bg-amber-950/40 border border-amber-700/50 text-[11px] text-amber-100 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={repayCoverShortfall}
                                  onChange={(e) => setRepayCoverShortfall(e.target.checked)}
                                  className="mt-0.5 accent-amber-500"
                                />
                                <span>
                                  Cover remaining{' '}
                                  <strong className="font-mono">
                                    {formatCurrency(Math.max(0, (parseFloat(actionAmount) || 0) - selectedLocOwn))}
                                  </strong>{' '}
                                  shortfall from Loan Money
                                </span>
                              </label>
                            )}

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
                              disabled={!actionLocation}
                              data-testid={`loan-repay-submit-${loan.id}`}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                                !actionLocation
                                  ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                              }`}
                            >
                              {actionLocation
                                ? `Confirm Return from ${MONEY_LOCATION_LABELS[actionLocation]}`
                                : 'Pick a Location First'}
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
          </>
        ) : (
          /* LENT OUT (HELD UP) TAB */
          <div className="space-y-4" data-testid="lent-out-section">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="bg-slate-950 border border-amber-500/35 rounded-xl p-3">
                <span className="text-[11px] text-slate-400 block">Held Up Balance</span>
                <span
                  data-testid="lent-total-held-up"
                  className="text-lg font-extrabold font-mono text-amber-400 tabular-nums"
                >
                  {formatCurrency(heldUpBalance)}
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <span className="text-[11px] text-slate-400 block">Active Borrowers</span>
                <span className="text-lg font-extrabold font-mono text-white tabular-nums">
                  {summary.activeLentCount}
                </span>
              </div>
              <div className="flex items-stretch">
                <button
                  type="button"
                  data-testid="new-lent-loan-toggle-btn"
                  onClick={() => {
                    setIsNewLentOpen((prev) => !prev);
                    setFeedback(null);
                  }}
                  className="w-full px-3 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{isNewLentOpen ? 'Cancel' : '+ Give Loan Out'}</span>
                </button>
              </div>
            </div>

            {isNewLentOpen && (
              <form
                onSubmit={handleGiveLoanOutSubmit}
                data-testid="new-lent-loan-form"
                className="bg-slate-950 border border-cyan-500/40 rounded-xl p-3.5 space-y-3"
              >
                <div className="text-xs font-bold text-cyan-300">Give Loan Out (Moves Cash to Held Up)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="lent-borrower-name" className="block text-xs font-medium text-slate-300 mb-1">
                      Borrower / Person Name *
                    </label>
                    <input
                      id="lent-borrower-name"
                      type="text"
                      required
                      placeholder="e.g. Nimal / Driver"
                      value={borrowerName}
                      onChange={(e) => setBorrowerName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-700 focus:border-cyan-400 rounded-lg text-sm font-semibold text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="lent-amount" className="block text-xs font-medium text-slate-300 mb-1">
                      Amount Lent (Rs.) *
                    </label>
                    <input
                      id="lent-amount"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      required
                      placeholder="e.g. 15000"
                      value={lentAmountInput}
                      onChange={(e) => {
                        setLentAmountInput(e.target.value);
                        setLentCoverFromLoan(false);
                        setLentPayFullyFromLoan(false);
                      }}
                      className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-700 focus:border-cyan-400 rounded-lg text-sm font-bold text-white font-mono focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Pay Out From Money Location *
                  </label>
                  {renderLocationPickerRow(
                    lentSourceLocation,
                    (loc) => {
                      setLentSourceLocation(loc);
                      setLentCoverFromLoan(false);
                      setLentPayFullyFromLoan(false);
                      setFeedback(null);
                    },
                    'lent-source-loc'
                  )}
                  {!lentSourceLocation && (
                    <p className="text-[11px] text-amber-300 mt-1.5">
                      Pick Drawer, Bank Account, or Wallet explicitly (nothing auto-selected).
                    </p>
                  )}

                  {lentSourceLocation && parsedLentAmt > 0 && lentSplit && (
                    <>
                      {isLentTotalInsufficient && (
                        <p className="text-[11px] text-rose-300 mt-1.5 font-medium">
                          Insufficient funds in {MONEY_LOCATION_LABELS[lentSourceLocation]} (Own: {formatCurrency(lentLocOwn)}, Loan: {formatCurrency(lentLocLoan)}).
                        </p>
                      )}
                      {(() => {
                        const hasLentShortfall =
                          lentLocLoan > 0 &&
                          !isLentTotalInsufficient &&
                          parsedLentAmt > lentLocOwn + 0.005;
                        const lentShortfallAmt = roundMoney(Math.max(0, parsedLentAmt - lentLocOwn));
                        if (
                          isLentTotalInsufficient ||
                          lentLocLoan <= 0 ||
                          (!hasLentShortfall && lentLocLoan + 0.005 < parsedLentAmt)
                        ) {
                          return null;
                        }
                        return (
                          <div className="mt-2 p-2.5 rounded-lg bg-amber-950/35 border border-amber-700/50 space-y-1.5 text-[11px]">
                            <div className="text-amber-200 font-mono">
                              Own Cash: {formatCurrency(lentLocOwn)} · Loan Money (Unused / Available): {formatCurrency(lentLocLoan)}
                            </div>
                            {hasLentShortfall && (
                              <label className="flex items-start gap-2 cursor-pointer text-amber-100">
                                <input
                                  type="checkbox"
                                  data-testid="lent-cover-from-loan-checkbox"
                                  checked={lentCoverFromLoan}
                                  onChange={(e) => {
                                    setLentCoverFromLoan(e.target.checked);
                                    if (e.target.checked) setLentPayFullyFromLoan(false);
                                  }}
                                  className="mt-0.5 accent-amber-500"
                                />
                                <span>
                                  Cover remaining <strong className="font-mono">{formatCurrency(lentShortfallAmt)}</strong> shortfall from Loan Money
                                </span>
                              </label>
                            )}
                            {lentLocLoan + 0.005 >= parsedLentAmt && (
                              <label className="flex items-start gap-2 cursor-pointer text-amber-200">
                                <input
                                  type="checkbox"
                                  checked={lentPayFullyFromLoan}
                                  onChange={(e) => {
                                    setLentPayFullyFromLoan(e.target.checked);
                                    if (e.target.checked) setLentCoverFromLoan(false);
                                  }}
                                  className="mt-0.5 accent-amber-500"
                                />
                                <span>
                                  Lend full <strong className="font-mono">{formatCurrency(parsedLentAmt)}</strong> from Loan Money
                                </span>
                              </label>
                            )}
                          </div>
                        );
                      })()}
                    </>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="lent-date" className="block text-xs font-medium text-slate-300 mb-1">
                      Date *
                    </label>
                    <input
                      id="lent-date"
                      type="date"
                      required
                      value={lentDate}
                      onChange={(e) => setLentDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="lent-notes" className="block text-xs font-medium text-slate-300 mb-1">
                      Notes (Optional)
                    </label>
                    <input
                      id="lent-notes"
                      type="text"
                      placeholder="Short-term advance / loan"
                      value={lentNotes}
                      onChange={(e) => setLentNotes(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsNewLentOpen(false)}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      !lentSourceLocation ||
                      parsedLentAmt <= 0 ||
                      isLentTotalInsufficient ||
                      Boolean(lentSplit?.needsLoanCoverPrompt && !lentCoverFromLoan && !lentPayFullyFromLoan)
                    }
                    data-testid="submit-new-lent-loan-btn"
                    className={`px-4 py-2 rounded-lg text-xs font-bold ${
                      !lentSourceLocation ||
                      parsedLentAmt <= 0 ||
                      isLentTotalInsufficient ||
                      Boolean(lentSplit?.needsLoanCoverPrompt && !lentCoverFromLoan && !lentPayFullyFromLoan)
                        ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                        : 'bg-cyan-600 hover:bg-cyan-500 text-white cursor-pointer'
                    }`}
                  >
                    Confirm Loan Out
                  </button>
                </div>
              </form>
            )}

            {/* Active & Settled Lent Out Loans */}
            <div className="space-y-3" data-testid="lent-loans-list">
              {sortedLentLoans.length === 0 ? (
                <div className="py-8 px-4 text-center text-slate-400 text-xs bg-slate-950/60 border border-dashed border-slate-800 rounded-xl">
                  No money lent out yet. Tap <strong className="text-cyan-300">+ Give Loan Out</strong> to track money lent to someone under Held Up.
                </div>
              ) : (
                sortedLentLoans.map((ll) => {
                  const writtenOffTotal = roundMoney(ll.writtenOffAmount || 0);
                  const isSettled = ll.status === 'SETTLED' || ll.remainingBalance <= 0;
                  const isRecovering =
                    activeLentAction?.type === 'RECOVER' && activeLentAction.lentLoanId === ll.id;
                  const isWritingOff =
                    activeLentAction?.type === 'NEVER_RECEIVED' && activeLentAction.lentLoanId === ll.id;
                  const isDeleting =
                    activeLentAction?.type === 'DELETE_LENT' && activeLentAction.lentLoanId === ll.id;
                  const statusLabel = isSettled
                    ? writtenOffTotal > 0
                      ? ll.repaidAmount > 0
                        ? 'Closed · Written Off'
                        : 'Never Received'
                      : 'Recovered'
                    : writtenOffTotal > 0
                    ? 'Held Up · Partial Write-Off'
                    : 'Held Up';
                  return (
                    <div
                      key={ll.id}
                      data-testid={`lent-loan-card-${ll.id}`}
                      className={`bg-slate-950/80 border rounded-xl p-3.5 space-y-3 ${
                        isSettled ? 'border-slate-800/80 opacity-85' : 'border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-2">
                            <span className="text-sm sm:text-base font-bold text-white break-words">
                              {ll.borrowerName}
                            </span>
                            <span
                              data-testid={`lent-status-${ll.id}`}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase tracking-wide ${
                                isSettled
                                  ? writtenOffTotal > 0
                                    ? 'bg-rose-950/70 text-rose-300 border-rose-700/60'
                                    : 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                                  : 'bg-amber-950/70 text-amber-300 border-amber-700/60'
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            {ll.date} · From {MONEY_LOCATION_LABELS[ll.sourceLocation]}
                            {ll.notes ? ` · ${ll.notes}` : ''}
                            {ll.writeOffReason ? ` · Write-Off: ${ll.writeOffReason}` : ''}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setActiveLentAction(
                              isDeleting ? null : { type: 'DELETE_LENT', lentLoanId: ll.id }
                            )
                          }
                          aria-label={`Delete lent loan ${ll.borrowerName}`}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className={`grid gap-2 text-xs ${writtenOffTotal > 0 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
                        <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                          <span className="text-[10px] text-slate-400 block">Total Lent</span>
                          <span className="font-bold text-white font-mono tabular-nums">
                            {formatCurrency(ll.totalAmount)}
                          </span>
                        </div>
                        <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                          <span className="text-[10px] text-slate-400 block">Recovered</span>
                          <span className="font-bold text-emerald-400 font-mono tabular-nums">
                            {formatCurrency(ll.repaidAmount)}
                          </span>
                        </div>
                        {writtenOffTotal > 0 && (
                          <div className="bg-slate-900 border border-rose-900/50 rounded-lg p-2">
                            <span className="text-[10px] text-slate-400 block">Never Received</span>
                            <span
                              data-testid={`lent-written-off-${ll.id}`}
                              className="font-bold text-rose-400 font-mono tabular-nums"
                            >
                              {formatCurrency(writtenOffTotal)}
                            </span>
                          </div>
                        )}
                        <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                          <span className="text-[10px] text-slate-400 block">Still Held Up</span>
                          <span
                            data-testid={`lent-remaining-${ll.id}`}
                            className="font-bold text-amber-400 font-mono tabular-nums"
                          >
                            {formatCurrency(ll.remainingBalance)}
                          </span>
                        </div>
                      </div>

                      {!isSettled && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid={`lent-recover-btn-${ll.id}`}
                            onClick={() =>
                              isRecovering ? setActiveLentAction(null) : openRecoverForm(ll)
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                              isRecovering
                                ? 'bg-emerald-700 border-emerald-500 text-white'
                                : 'bg-emerald-950/60 hover:bg-emerald-900/70 border-emerald-700/70 text-emerald-200'
                            }`}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Recover Money</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`lent-never-received-btn-${ll.id}`}
                            onClick={() =>
                              isWritingOff ? setActiveLentAction(null) : openWriteOffForm(ll)
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                              isWritingOff
                                ? 'bg-rose-700 border-rose-500 text-white'
                                : 'bg-rose-950/50 hover:bg-rose-900/70 border-rose-700/70 text-rose-200'
                            }`}
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Never Received</span>
                          </button>
                        </div>
                      )}

                      {isDeleting && (
                        <div className="p-2.5 rounded-lg bg-rose-950/50 border border-rose-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-rose-200">
                            Delete this lent record and reverse its cash movements?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveLentAction(null)}
                              className="px-2.5 py-1 bg-slate-800 text-slate-300 rounded cursor-pointer"
                            >
                              Keep
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLentConfirm(ll.id)}
                              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded cursor-pointer"
                            >
                              Delete Record
                            </button>
                          </div>
                        </div>
                      )}

                      {isRecovering && (
                        <form
                          onSubmit={(e) => handleRecoverSubmit(e, ll)}
                          data-testid={`lent-recover-form-${ll.id}`}
                          className="p-3 rounded-lg bg-slate-900 border border-emerald-700/60 space-y-2.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-emerald-300">
                              Recover Money into Location
                            </span>
                            <span className="font-mono text-slate-400">
                              Still Owed: {formatCurrency(ll.remainingBalance)}
                            </span>
                          </div>

                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Deposit Recovered Money Into *
                            </label>
                            {renderLocationPickerRow(
                              recoverLocation,
                              (loc) => {
                                setRecoverLocation(loc);
                                setFeedback(null);
                              },
                              `lent-recover-loc-${ll.id}`
                            )}
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] text-slate-400">Recovered Amount (Rs.) *</label>
                              <button
                                type="button"
                                onClick={() => setRecoverAmount(String(ll.remainingBalance))}
                                className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                              >
                                Max ({formatCurrency(ll.remainingBalance)})
                              </button>
                            </div>
                            <input
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min="0"
                              required
                              value={recoverAmount}
                              onChange={(e) => setRecoverAmount(e.target.value)}
                              className="w-full px-2.5 py-2 bg-slate-950 border-2 border-slate-700 focus:border-emerald-400 rounded-lg text-xs font-bold text-white font-mono focus:outline-none"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              type="date"
                              required
                              aria-label="Recovery date"
                              value={recoverDate}
                              onChange={(e) => setRecoverDate(e.target.value)}
                              className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                            />
                            <input
                              type="text"
                              placeholder="Recovery note (optional)"
                              value={recoverNotes}
                              onChange={(e) => setRecoverNotes(e.target.value)}
                              className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                            />
                          </div>

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveLentAction(null)}
                              className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-xs cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={!recoverLocation}
                              data-testid={`lent-recover-submit-${ll.id}`}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                                !recoverLocation
                                  ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                              }`}
                            >
                              {recoverLocation
                                ? `Confirm Deposit to ${MONEY_LOCATION_LABELS[recoverLocation]}`
                                : 'Pick a Location First'}
                            </button>
                          </div>
                        </form>
                      )}
                      {isWritingOff && (
                        <form
                          onSubmit={(e) => handleWriteOffSubmit(e, ll)}
                          data-testid={`lent-writeoff-form-${ll.id}`}
                          className="p-3 rounded-lg bg-slate-900 border border-rose-700/60 space-y-2.5"
                        >
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-bold text-rose-300 flex items-center gap-1.5">
                              <Ban className="w-3.5 h-3.5 shrink-0" />
                              <span>Confirm Never Received (Write-Off)</span>
                            </span>
                            <span className="font-mono text-slate-400 shrink-0">
                              Open: {formatCurrency(ll.remainingBalance)}
                            </span>
                          </div>

                          <div className="p-2 rounded-lg bg-rose-950/40 border border-rose-800/60 text-[11px] text-rose-200 leading-snug">
                            Reduces Held Up &amp; {ll.borrowerName}&apos;s open balance without adding cash to Drawer, Bank Account, or Wallet. Logged in Money Location History.
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label htmlFor={`writeoff-amt-${ll.id}`} className="text-[11px] text-slate-300">
                                Write-Off Amount (Rs.) *
                              </label>
                              <button
                                type="button"
                                onClick={() => setWriteOffAmount(String(ll.remainingBalance))}
                                className="text-[11px] font-semibold text-rose-300 hover:text-rose-200 cursor-pointer"
                              >
                                Full ({formatCurrency(ll.remainingBalance)})
                              </button>
                            </div>
                            <input
                              id={`writeoff-amt-${ll.id}`}
                              data-testid={`lent-writeoff-amount-${ll.id}`}
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min="0"
                              max={ll.remainingBalance}
                              required
                              value={writeOffAmount}
                              onChange={(e) => setWriteOffAmount(e.target.value)}
                              className="w-full px-2.5 py-2 bg-slate-950 border-2 border-slate-700 focus:border-rose-400 rounded-lg text-xs font-bold text-white font-mono focus:outline-none"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              type="date"
                              required
                              aria-label="Write-off date"
                              value={writeOffDate}
                              onChange={(e) => setWriteOffDate(e.target.value)}
                              className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                            />
                            <input
                              type="text"
                              data-testid={`lent-writeoff-note-${ll.id}`}
                              placeholder="Reason / note (optional)"
                              aria-label="Write-off reason or note"
                              value={writeOffNotes}
                              onChange={(e) => setWriteOffNotes(e.target.value)}
                              className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                            />
                          </div>

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveLentAction(null)}
                              className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-xs cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              data-testid={`lent-writeoff-submit-${ll.id}`}
                              className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                            >
                              Confirm Never Received
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {sortedLentMovements.length > 0 && (
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-slate-400" />
                    <span>Held Up Activity History</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {sortedLentMovements.length} movements
                  </span>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {sortedLentMovements.map((mov) => {
                    const isGive = mov.kind === 'GIVE_LOAN';
                    const isWriteOff = mov.kind === 'WRITE_OFF_LOAN';
                    const locLabel = MONEY_LOCATION_LABELS[mov.location];
                    const time24 = formatTime24h(mov);
                    return (
                      <div
                        key={mov.id}
                        className="bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {isWriteOff
                                ? `Held-Up Write-Off · ${mov.borrowerName} (Never Received)`
                                : isGive
                                ? `Lent to ${mov.borrowerName} (from ${locLabel})`
                                : `Recovered from ${mov.borrowerName} (into ${locLabel})`}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {mov.date}
                              {time24 ? ` · ${time24}` : ''}
                              {mov.notes ? ` · ${mov.notes}` : ''}
                            </div>
                          </div>
                          <span
                            className={`font-mono font-bold shrink-0 ${
                              isWriteOff
                                ? 'text-amber-400'
                                : isGive
                                ? 'text-rose-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {isWriteOff || isGive ? '-' : '+'}
                            {formatCurrency(mov.amount)}
                          </span>
                        </div>
                        {isWriteOff ? (
                          typeof mov.heldUpBefore === 'number' &&
                          typeof mov.heldUpAfter === 'number' && (
                            <div className="text-[11px] font-mono text-rose-300/90 bg-rose-950/30 border border-rose-900/50 rounded px-2 py-0.5 inline-block">
                              Held Up: {formatCurrency(mov.heldUpBefore)} →{' '}
                              {formatCurrency(mov.heldUpAfter)} · No Cash Added
                            </div>
                          )
                        ) : (
                          typeof mov.locationBefore === 'number' &&
                          typeof mov.locationAfter === 'number' && (
                            <div className="text-[11px] font-mono text-cyan-300/90 bg-cyan-950/30 border border-cyan-900/50 rounded px-2 py-0.5 inline-block">
                              {locLabel}: {formatCurrency(mov.locationBefore)} →{' '}
                              {formatCurrency(mov.locationAfter)} | Held Up:{' '}
                              {formatCurrency(mov.heldUpBefore ?? 0)} →{' '}
                              {formatCurrency(mov.heldUpAfter ?? 0)}
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

function selectedLocTotalOrZero(v: number): number {
  return Number.isFinite(v) ? v : 0;
}
