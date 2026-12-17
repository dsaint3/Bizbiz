import React, { useMemo, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency } from '../utils/tradingMath';
import { AuditMoneyLocation, CashTransaction, LoanMovement, MoneyLocation, MoneyTransfer } from '../types';
import { ALL_MONEY_LOCATIONS, EXPENSE_CATEGORIES, MONEY_LOCATION_LABELS, channelToLocation, getOwnCashAtLocation, roundMoney } from '../utils/treasuryMath';
import { buildEodBackupFilename } from '../utils/ledgerStorage';
import { formatTime24h, formatTransferSnapshotLine, sortRecordsNewestFirst } from '../utils/recordsFeed';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
import { MoneyLocationModal } from './MoneyLocationModal';
import { LocationHistoryModal } from './LocationHistoryModal';
import { DailyExpenseModal } from './DailyExpenseModal';
import { EditEntryModal, EditableLedgerEntry } from './EditEntryModal';
import { LoansModal } from './LoansModal';
import { BuyerAdvanceModal } from './BuyerAdvanceModal';
import {
  Wallet,
  Calculator,
  PlusCircle,
  Receipt,
  CheckCircle2,
  AlertCircle,
  X,
  Landmark,
  Banknote,
  ArrowLeftRight,
  Pencil,
  Trash2,
  HandCoins,
  CalendarClock,
  Briefcase,
  RotateCcw,
  History,
} from 'lucide-react';

type CashRegisterDeleteTarget =
  | { kind: 'EXPENSE'; tx: CashTransaction }
  | { kind: 'CAPITAL_IN'; tx: CashTransaction }
  | { kind: 'CAPITAL_OUT'; tx: CashTransaction }
  | { kind: 'BUYER_ADVANCE_IN'; id: string; tx: CashTransaction }
  | { kind: 'TRANSFER'; id: string; amount: number; label: string; date: string }
  | { kind: 'PAYOUT'; id: string; amount: number; label: string; date: string }
  | { kind: 'PURCHASE'; id: string; amount: number; label: string; date: string }
  | { kind: 'SALE'; id: string; amount: number; label: string; date: string }
  | { kind: 'LOAN_MOVEMENT'; id: string; amount: number; label: string; date: string };

export const CashRegisterView: React.FC = () => {
  const {
    drawerCash,
    bankBalance,
    walletBalance,
    totalLiquidCash,
    cashTransactions,
    moneyTransfers,
    farmerPurchases,
    buyerSales,
    profitPayouts,
    loans,
    loanMovements,
    loanCashByLocation,
    buyerAdvances,
    buyerAdvanceCashByLocation,
    unspentBuyerAdvances,
    heldUpBalance,
    lentLoans,
    dailyCashHistory,
    moneyLocationHistory,
    recordCashExpense,
    deleteCashExpense,
    recordCapitalInjection,
    deleteCapitalDeposit,
    recordCapitalWithdrawal,
    deleteCapitalWithdrawal,
    deleteBuyerAdvance,
    deleteMoneyTransfer,
    deleteProfitPayout,
    deleteFarmerPurchase,
    deleteBuyerSale,
    deleteLoanMovement,
    saveEodReconciliation,
    eodHistory,
    exportDataJson,
    todayDate,
  } = useChili();

  const [logMode, setLogMode] = useState<'DAYBOOK' | 'TRANSFERS' | 'DAILY_HISTORY'>('DAYBOOK');
  const [isLoansOpen, setIsLoansOpen] = useState(false);
  const [loansInitialTab, setLoansInitialTab] = useState<'BORROWED' | 'LENT_OUT'>('BORROWED');
  const [isBuyerAdvanceOpen, setIsBuyerAdvanceOpen] = useState(false);
  const [historyModalLocation, setHistoryModalLocation] = useState<AuditMoneyLocation | 'ALL' | null>(null);

  // Opened Money Location modal (hosts Send & Fill actions inside each location)
  const [openedLocation, setOpenedLocation] = useState<MoneyLocation | null>(null);
  const [openedLocationMode, setOpenedLocationMode] = useState<'SEND' | 'FILL'>('SEND');

  // Expense modal + Universal Edit/Delete state
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<CashTransaction | null>(null);
  const [editingEntry, setEditingEntry] = useState<EditableLedgerEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CashRegisterDeleteTarget | null>(null);
  const [expenseFeedback, setExpenseFeedback] = useState<string | null>(null);

  // Capital in modal (explicit selection — zero silent Drawer fallback)
  const [isCapitalInOpen, setIsCapitalInOpen] = useState(false);
  const [capitalAmount, setCapitalAmount] = useState<string>('');
  const [capitalMode, setCapitalMode] = useState<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | ''>('');
  const [capitalDesc, setCapitalDesc] = useState('Personal cash addition');
  const [capitalInError, setCapitalInError] = useState<string | null>(null);

  // Return Capital (Capital Withdrawal) modal
  const [isCapitalOutOpen, setIsCapitalOutOpen] = useState(false);
  const [capitalOutAmount, setCapitalOutAmount] = useState<string>('');
  const [capitalOutLocation, setCapitalOutLocation] = useState<MoneyLocation | ''>('');
  const [capitalOutDate, setCapitalOutDate] = useState<string>(todayDate);
  const [capitalOutDesc, setCapitalOutDesc] = useState<string>('Returning Base Capital');
  const [capitalOutError, setCapitalOutError] = useState<string | null>(null);

  // EOD Denomination modal
  const [isEodOpen, setIsEodOpen] = useState(false);
  const [d5000, setD5000] = useState<number | ''>('');
  const [d1000, setD1000] = useState<number | ''>('');
  const [d500, setD500] = useState<number | ''>('');
  const [d100, setD100] = useState<number | ''>('');
  const [d50, setD50] = useState<number | ''>('');
  const [d20, setD20] = useState<number | ''>('');
  const [coins, setCoins] = useState<string>('');
  const [eodNotes, setEodNotes] = useState('');
  const [eodResult, setEodResult] = useState<any | null>(null);
  const [eodBackupNotice, setEodBackupNotice] = useState<string | null>(null);

  // Inline Quick Expense inside EOD Cash Count (preserves all denomination counts)
  const [isEodInlineExpenseOpen, setIsEodInlineExpenseOpen] = useState(false);
  const [eodExpCategory, setEodExpCategory] = useState<string>(EXPENSE_CATEGORIES[0]?.id || 'Food & Tea');
  const [eodExpAmount, setEodExpAmount] = useState<string>('');
  const [eodExpNote, setEodExpNote] = useState<string>('');
  const [eodExpError, setEodExpError] = useState<string | null>(null);
  const [eodExpFeedback, setEodExpFeedback] = useState<string | null>(null);

  const openLocationModal = (loc: MoneyLocation, mode: 'SEND' | 'FILL' = 'SEND') => {
    setOpenedLocationMode(mode);
    setOpenedLocation(loc);
  };

  const filteredTxs = useMemo(
    () => sortRecordsNewestFirst(cashTransactions),
    [cashTransactions]
  );
  const filteredTransfers = useMemo(
    () => sortRecordsNewestFirst(moneyTransfers),
    [moneyTransfers]
  );
  const locationHistoryCounts = useMemo(() => {
    const counts: Record<AuditMoneyLocation, number> = {
      DRAWER: 0,
      BANK: 0,
      WALLET: 0,
      HELD_UP: 0,
    };
    for (const entry of moneyLocationHistory) {
      if (entry.location in counts) {
        counts[entry.location] += 1;
      }
    }
    return counts;
  }, [moneyLocationHistory]);

  const buildTransferForTx = (tx: CashTransaction): MoneyTransfer => {
    const existing = moneyTransfers.find((t) => t.id === tx.relatedEntityId || t.id === tx.id);
    if (existing) return existing;
    return {
      id: tx.relatedEntityId || tx.id,
      date: tx.date,
      time: tx.time,
      createdAt: tx.createdAt,
      timestamp: tx.timestamp,
      fromLocation: tx.fromLocation || channelToLocation(tx.paymentMode),
      toLocation: tx.toLocation || 'BANK',
      amount: tx.amount,
      description: tx.description,
    };
  };

  const openEditForCashTx = (tx: CashTransaction) => {
    if (tx.type === 'OPERATING_EXPENSE') {
      setEditingExpense(tx);
      setIsExpenseOpen(true);
      return;
    }
    if (tx.type === 'CAPITAL_IN') {
      setEditingEntry({ kind: 'CAPITAL_IN', capitalTx: tx });
      return;
    }
    if (tx.type === 'CAPITAL_OUT') {
      setEditingEntry({ kind: 'CAPITAL_OUT', capitalOutTx: tx });
      return;
    }
    if (tx.type === 'BUYER_ADVANCE_IN') {
      setIsBuyerAdvanceOpen(true);
      return;
    }
    if (tx.type === 'TRANSFER') {
      setEditingEntry({ kind: 'TRANSFER', transfer: buildTransferForTx(tx) });
      return;
    }
    if (tx.type === 'PROFIT_PAYOUT') {
      const existingPayout = profitPayouts.find(
        (p) => p.id === tx.relatedEntityId || p.id === tx.id
      );
      setEditingEntry({
        kind: 'PROFIT_PAYOUT',
        payout: existingPayout || {
          id: tx.relatedEntityId || tx.id,
          date: tx.date,
          time: tx.time,
          createdAt: tx.createdAt,
          timestamp: tx.timestamp,
          location: tx.fromLocation || channelToLocation(tx.paymentMode),
          amount: tx.amount,
          description: tx.description,
        },
      });
      return;
    }
    if (tx.type === 'FARMER_PAYOUT' && tx.relatedEntityId) {
      const linkedPurchase = farmerPurchases.find((p) => p.id === tx.relatedEntityId);
      if (linkedPurchase) {
        setEditingEntry({ kind: 'PURCHASE', purchase: linkedPurchase });
      }
      return;
    }
    if (tx.type === 'BUYER_CASH_SALE' && tx.relatedEntityId) {
      const linkedSale = buyerSales.find((s) => s.id === tx.relatedEntityId);
      if (linkedSale) {
        setEditingEntry({ kind: 'SALE', sale: linkedSale });
      }
      return;
    }
    if (tx.type === 'LOAN_ALLOCATION' || tx.type === 'LOAN_REPAYMENT') {
      const mov: LoanMovement | undefined = (loanMovements || []).find(
        (m) => m.id === tx.relatedEntityId || m.id === tx.id
      );
      if (mov) {
        setEditingEntry({ kind: 'LOAN_MOVEMENT', loanMovement: mov });
      }
    }
  };

  const openDeleteForCashTx = (tx: CashTransaction) => {
    if (tx.type === 'OPERATING_EXPENSE') {
      setDeleteTarget({ kind: 'EXPENSE', tx });
      return;
    }
    if (tx.type === 'CAPITAL_IN') {
      setDeleteTarget({ kind: 'CAPITAL_IN', tx });
      return;
    }
    if (tx.type === 'CAPITAL_OUT') {
      setDeleteTarget({ kind: 'CAPITAL_OUT', tx });
      return;
    }
    if (tx.type === 'BUYER_ADVANCE_IN' && tx.relatedEntityId) {
      setDeleteTarget({ kind: 'BUYER_ADVANCE_IN', id: tx.relatedEntityId, tx });
      return;
    }
    if (tx.type === 'TRANSFER') {
      const trf = buildTransferForTx(tx);
      setDeleteTarget({
        kind: 'TRANSFER',
        id: trf.id,
        amount: trf.amount,
        label: `${MONEY_LOCATION_LABELS[trf.fromLocation]} → ${MONEY_LOCATION_LABELS[trf.toLocation]}`,
        date: trf.date,
      });
      return;
    }
    if (tx.type === 'PROFIT_PAYOUT') {
      setDeleteTarget({
        kind: 'PAYOUT',
        id: tx.relatedEntityId || tx.id,
        amount: tx.amount,
        label: tx.category || 'Owner Profit Payout',
        date: tx.date,
      });
      return;
    }
    if (tx.type === 'FARMER_PAYOUT' && tx.relatedEntityId) {
      const linkedPurchase = farmerPurchases.find((p) => p.id === tx.relatedEntityId);
      if (linkedPurchase) {
        setDeleteTarget({
          kind: 'PURCHASE',
          id: linkedPurchase.id,
          amount: tx.amount,
          label: `Purchase #${linkedPurchase.invoiceNo} (${linkedPurchase.farmerName})`,
          date: linkedPurchase.date,
        });
      }
      return;
    }
    if (tx.type === 'BUYER_CASH_SALE' && tx.relatedEntityId) {
      const linkedSale = buyerSales.find((s) => s.id === tx.relatedEntityId);
      if (linkedSale) {
        setDeleteTarget({
          kind: 'SALE',
          id: linkedSale.id,
          amount: tx.amount,
          label: `Sale #${linkedSale.invoiceNo} (${linkedSale.buyerName})`,
          date: linkedSale.date,
        });
      }
      return;
    }
    if (tx.type === 'LOAN_ALLOCATION' || tx.type === 'LOAN_REPAYMENT') {
      setDeleteTarget({
        kind: 'LOAN_MOVEMENT',
        id: tx.relatedEntityId || tx.id,
        amount: tx.amount,
        label: tx.category || 'Loan Movement',
        date: tx.date,
      });
    }
  };

  const canModifyCashTx = (tx: CashTransaction): boolean => {
    if (
      tx.type === 'OPERATING_EXPENSE' ||
      tx.type === 'CAPITAL_IN' ||
      tx.type === 'CAPITAL_OUT' ||
      tx.type === 'TRANSFER' ||
      tx.type === 'PROFIT_PAYOUT'
    ) {
      return true;
    }
    if (tx.type === 'BUYER_ADVANCE_IN' && tx.relatedEntityId) {
      return (buyerAdvances || []).some((a) => a.id === tx.relatedEntityId);
    }
    if (tx.type === 'LOAN_ALLOCATION' || tx.type === 'LOAN_REPAYMENT') {
      return (loanMovements || []).some(
        (m) => m.id === tx.relatedEntityId || m.id === tx.id
      );
    }
    if (tx.type === 'FARMER_PAYOUT' && tx.relatedEntityId) {
      return farmerPurchases.some((p) => p.id === tx.relatedEntityId);
    }
    if (tx.type === 'BUYER_CASH_SALE' && tx.relatedEntityId) {
      return buyerSales.some((s) => s.id === tx.relatedEntityId);
    }
    return false;
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    let res: { success: boolean; message: string } = {
      success: false,
      message: 'Unable to delete entry.',
    };

    switch (deleteTarget.kind) {
      case 'EXPENSE':
        res = deleteCashExpense(deleteTarget.tx.id);
        break;
      case 'CAPITAL_IN':
        res = deleteCapitalDeposit(deleteTarget.tx.id);
        break;
      case 'CAPITAL_OUT':
        res = deleteCapitalWithdrawal(deleteTarget.tx.id);
        break;
      case 'BUYER_ADVANCE_IN':
        res = deleteBuyerAdvance(deleteTarget.id);
        break;
      case 'TRANSFER':
        res = deleteMoneyTransfer(deleteTarget.id);
        break;
      case 'PAYOUT':
        res = deleteProfitPayout(deleteTarget.id);
        break;
      case 'PURCHASE':
        res = deleteFarmerPurchase(deleteTarget.id);
        break;
      case 'SALE':
        res = deleteBuyerSale(deleteTarget.id);
        break;
      case 'LOAN_MOVEMENT':
        res = deleteLoanMovement(deleteTarget.id);
        break;
    }

    if (res.success || res.message) {
      setExpenseFeedback(res.message);
    }
    setDeleteTarget(null);
  };

  const handleCapitalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCapitalInError(null);
    const amt = roundMoney(parseFloat(capitalAmount) || 0);
    if (amt <= 0) {
      setCapitalInError('Amount must be greater than zero.');
      return;
    }
    if (!capitalMode) {
      setCapitalInError('Please select a destination location (Drawer, Bank, or Wallet).');
      return;
    }
    recordCapitalInjection(amt, capitalMode, capitalDesc);
    setIsCapitalInOpen(false);
    setCapitalAmount('');
    setCapitalMode('');
  };

  const handleCapitalOutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCapitalOutError(null);
    const amt = roundMoney(parseFloat(capitalOutAmount) || 0);
    if (amt <= 0) {
      setCapitalOutError('Withdrawal amount must be greater than zero.');
      return;
    }
    if (!capitalOutLocation) {
      setCapitalOutError('Please select which bucket is returning capital (Drawer, Bank, or Wallet).');
      return;
    }
    const res = recordCapitalWithdrawal({
      location: capitalOutLocation,
      amount: amt,
      date: capitalOutDate || todayDate,
      description: capitalOutDesc,
    });
    if (!res.success) {
      setCapitalOutError(res.message);
      return;
    }
    setIsCapitalOutOpen(false);
    setCapitalOutAmount('');
    setCapitalOutLocation('');
    setExpenseFeedback(res.message);
  };

  const handleEodSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const denoms = {
      d5000: typeof d5000 === 'number' ? d5000 : 0,
      d1000: typeof d1000 === 'number' ? d1000 : 0,
      d500: typeof d500 === 'number' ? d500 : 0,
      d100: typeof d100 === 'number' ? d100 : 0,
      d50: typeof d50 === 'number' ? d50 : 0,
      d20: typeof d20 === 'number' ? d20 : 0,
      coins: roundMoney(parseFloat(coins) || 0),
    };

    const res = saveEodReconciliation(denoms, eodNotes);
    setEodResult(res);

    try {
      const json = exportDataJson({ eodHistory: [res, ...eodHistory] });
      const filename = buildEodBackupFilename(res.date || todayDate);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setEodBackupNotice('Cash count saved & backup downloaded');
    } catch {
      setEodBackupNotice('Cash count saved');
    }
  };

  const handleEodInlineExpenseSave = () => {
    setEodExpError(null);
    setEodExpFeedback(null);
    const amt = roundMoney(parseFloat(eodExpAmount) || 0);
    if (amt <= 0) {
      setEodExpError('Please enter an expense amount greater than zero.');
      return;
    }

    const res = recordCashExpense(
      eodExpCategory,
      amt,
      eodExpNote.trim() || `${eodExpCategory} (EOD Drawer Adjustment)`,
      'CASH_DRAWER',
      todayDate
    );

    if (!res.success) {
      setEodExpError(res.message);
      return;
    }

    setEodExpAmount('');
    setEodExpNote('');
    setIsEodInlineExpenseOpen(false);
    setEodExpFeedback(`Logged ${formatCurrency(amt)} (${eodExpCategory}) from Drawer — variance updated.`);
  };

  // Live EOD physical sum
  const currentPhysicalSum = roundMoney(
    (typeof d5000 === 'number' ? d5000 * 5000 : 0) +
      (typeof d1000 === 'number' ? d1000 * 1000 : 0) +
      (typeof d500 === 'number' ? d500 * 500 : 0) +
      (typeof d100 === 'number' ? d100 * 100 : 0) +
      (typeof d50 === 'number' ? d50 * 50 : 0) +
      (typeof d20 === 'number' ? d20 * 20 : 0) +
      (parseFloat(coins) || 0)
  );

  const currentDiff = roundMoney(currentPhysicalSum - drawerCash);

  const activeLoans = useMemo(
    () => (loans || []).filter((l) => l.status !== 'SETTLED' && l.remainingBalance > 0),
    [loans]
  );
  const activeLentLoans = useMemo(
    () => (lentLoans || []).filter((l) => l.status !== 'SETTLED' && l.remainingBalance > 0),
    [lentLoans]
  );
  const totalLoanOwed = useMemo(
    () => (loans || []).reduce((acc, l) => acc + (l.remainingBalance || 0), 0),
    [loans]
  );
  const totalLoanUnallocated = useMemo(
    () => (loans || []).reduce((acc, l) => acc + (l.unallocatedBalance || 0), 0),
    [loans]
  );

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h1 className="text-2xl font-bold text-white tracking-tight">Money Locations & Daybook</h1>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-slate-300 font-mono">
            Total Liquid: <strong data-testid="total-liquid-cash" className="text-white">{formatCurrency(totalLiquidCash)}</strong>
          </div>
          <button
            onClick={() => {
              setEditingExpense(null);
              setIsExpenseOpen(true);
            }}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-700"
          >
            <PlusCircle className="w-3.5 h-3.5 text-rose-400" />
            <span>Expenses</span>
          </button>
          <button
            onClick={() => {
              setCapitalMode('');
              setCapitalInError(null);
              setIsCapitalInOpen(true);
            }}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-700"
          >
            <PlusCircle className="w-3.5 h-3.5 text-emerald-400" />
            <span>Deposit Capital</span>
          </button>
          <button
            type="button"
            data-testid="open-return-capital-btn"
            onClick={() => {
              setCapitalOutLocation('');
              setCapitalOutDate(todayDate);
              setCapitalOutError(null);
              setIsCapitalOutOpen(true);
            }}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-amber-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-amber-500/40"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>Return Capital</span>
          </button>
          <button
            onClick={() => {
              setIsEodOpen(true);
              setEodResult(null);
              setEodBackupNotice(null);
              setEodExpError(null);
              setEodExpFeedback(null);
            }}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow"
          >
            <Calculator className="w-4 h-4" />
            <span>End-of-Day Cash Count</span>
          </button>
        </div>
      </div>

      {/* Standalone Loans, Buyer Advances & Daily Cash History Shortcuts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" data-testid="loans-section-bar">
        <button
          type="button"
          data-testid="open-loans-btn"
          onClick={() => {
            setLoansInitialTab('BORROWED');
            setIsLoansOpen(true);
          }}
          className="bg-slate-900 hover:bg-slate-800/90 border border-amber-500/40 hover:border-amber-400/70 rounded-xl p-3.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <HandCoins className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">Loans</span>
                <span className="text-[11px] font-mono text-amber-300">
                  {activeLoans.length} in · {activeLentLoans.length} lent
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono truncate">
                Owed: {formatCurrency(totalLoanOwed)} · Unallocated: {formatCurrency(totalLoanUnallocated)} · Held Up: {formatCurrency(heldUpBalance)}
              </div>
            </div>
          </div>
          <span className="text-xs font-bold text-amber-300 shrink-0">
            Manage →
          </span>
        </button>

        <button
          type="button"
          data-testid="open-buyer-advances-btn"
          onClick={() => setIsBuyerAdvanceOpen(true)}
          className="bg-slate-900 hover:bg-slate-800/90 border border-cyan-500/40 hover:border-cyan-400/70 rounded-xl p-3.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0">
              <Briefcase className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">Buyer Advances</span>
                <span className="text-[11px] font-mono text-cyan-300">
                  {(buyerAdvances || []).filter((a) => a.status !== 'SETTLED').length} active
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono truncate">
                Earmarked Cash: {formatCurrency(unspentBuyerAdvances)}
              </div>
            </div>
          </div>
          <span className="text-xs font-bold text-cyan-300 shrink-0">
            Manage →
          </span>
        </button>

        <button
          type="button"
          data-testid="open-daily-cash-history-btn"
          onClick={() => {
            setLogMode('DAILY_HISTORY');
            document
              .getElementById('daybook-history-panel')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className="bg-slate-900 hover:bg-slate-800/90 border border-emerald-500/35 hover:border-emerald-400/70 rounded-xl p-3.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 sm:col-span-2 lg:col-span-1"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">Daily Cash History</div>
              <div className="text-[11px] text-slate-400 font-mono truncate">
                {dailyCashHistory.length} days · Opening, Net Change &amp; Closing
              </div>
            </div>
          </div>
          <span className="text-xs font-bold text-emerald-300 shrink-0">
            View →
          </span>
        </button>
      </div>

      {/* 4 Money Location Cards: Drawer, Bank Account, Wallet, Held Up */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {/* Drawer */}
        {(() => {
          const loanBal = loanCashByLocation.DRAWER || 0;
          const advBal = buyerAdvanceCashByLocation.DRAWER || 0;
          const ownBal = getOwnCashAtLocation(drawerCash, loanBal, advBal);
          return (
            <div
              data-testid="location-card-DRAWER"
              className="bg-slate-900 border border-slate-800 hover:border-emerald-500/50 rounded-xl p-3.5 transition-colors flex flex-col justify-between"
            >
              <button
                type="button"
                data-testid="open-location-DRAWER"
                onClick={() => openLocationModal('DRAWER', 'SEND')}
                className="w-full text-left cursor-pointer group focus:outline-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Banknote className="w-4 h-4 text-emerald-400" />
                    <span className="text-sm font-bold text-white">Drawer</span>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-400 group-hover:underline">
                    Send / Fill →
                  </span>
                </div>
                <div
                  data-testid="balance-DRAWER"
                  className="text-2xl font-bold text-emerald-400 font-mono mt-1.5 tabular-nums"
                >
                  {formatCurrency(drawerCash)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono tabular-nums">
                  <span data-testid="own-cash-DRAWER" className="text-slate-300">
                    Own Cash: <strong className="text-white">{formatCurrency(ownBal)}</strong>
                  </span>
                  <span
                    data-testid="loan-cash-DRAWER"
                    className={
                      loanBal > 0
                        ? 'text-amber-300 font-semibold'
                        : 'text-slate-500'
                    }
                  >
                    Loan Money: {formatCurrency(loanBal)}
                  </span>
                  {advBal > 0 && (
                    <span
                      data-testid="adv-cash-DRAWER"
                      className="text-cyan-300 font-semibold"
                    >
                      Buyer Adv: {formatCurrency(advBal)}
                    </span>
                  )}
                </div>
              </button>
              <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {locationHistoryCounts.DRAWER} logged
                </span>
                <button
                  type="button"
                  data-testid="history-btn-DRAWER"
                  onClick={() => setHistoryModalLocation('DRAWER')}
                  aria-label="View Drawer balance history"
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <History className="w-3 h-3 text-emerald-400" />
                  <span>History</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Bank Account */}
        {(() => {
          const loanBal = loanCashByLocation.BANK || 0;
          const advBal = buyerAdvanceCashByLocation.BANK || 0;
          const ownBal = getOwnCashAtLocation(bankBalance, loanBal, advBal);
          return (
            <div
              data-testid="location-card-BANK"
              className="bg-slate-900 border border-slate-800 hover:border-blue-500/50 rounded-xl p-3.5 transition-colors flex flex-col justify-between"
            >
              <button
                type="button"
                data-testid="open-location-BANK"
                onClick={() => openLocationModal('BANK', 'SEND')}
                className="w-full text-left cursor-pointer group focus:outline-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-blue-400" />
                    <span className="text-sm font-bold text-white">Bank Account</span>
                  </div>
                  <span className="text-[11px] font-semibold text-blue-400 group-hover:underline">
                    Send / Fill →
                  </span>
                </div>
                <div
                  data-testid="balance-BANK"
                  className="text-2xl font-bold text-blue-400 font-mono mt-1.5 tabular-nums"
                >
                  {formatCurrency(bankBalance)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono tabular-nums">
                  <span data-testid="own-cash-BANK" className="text-slate-300">
                    Own Cash: <strong className="text-white">{formatCurrency(ownBal)}</strong>
                  </span>
                  <span
                    data-testid="loan-cash-BANK"
                    className={
                      loanBal > 0
                        ? 'text-amber-300 font-semibold'
                        : 'text-slate-500'
                    }
                  >
                    Loan Money: {formatCurrency(loanBal)}
                  </span>
                  {advBal > 0 && (
                    <span
                      data-testid="adv-cash-BANK"
                      className="text-cyan-300 font-semibold"
                    >
                      Buyer Adv: {formatCurrency(advBal)}
                    </span>
                  )}
                </div>
              </button>
              <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {locationHistoryCounts.BANK} logged
                </span>
                <button
                  type="button"
                  data-testid="history-btn-BANK"
                  onClick={() => setHistoryModalLocation('BANK')}
                  aria-label="View Bank Account balance history"
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <History className="w-3 h-3 text-blue-400" />
                  <span>History</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Wallet */}
        {(() => {
          const loanBal = loanCashByLocation.WALLET || 0;
          const advBal = buyerAdvanceCashByLocation.WALLET || 0;
          const ownBal = getOwnCashAtLocation(walletBalance, loanBal, advBal);
          return (
            <div
              data-testid="location-card-WALLET"
              className="bg-slate-900 border border-slate-800 hover:border-violet-500/50 rounded-xl p-3.5 transition-colors flex flex-col justify-between"
            >
              <button
                type="button"
                data-testid="open-location-WALLET"
                onClick={() => openLocationModal('WALLET', 'SEND')}
                className="w-full text-left cursor-pointer group focus:outline-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-violet-400" />
                    <span className="text-sm font-bold text-white">Wallet</span>
                  </div>
                  <span className="text-[11px] font-semibold text-violet-400 group-hover:underline">
                    Send / Fill →
                  </span>
                </div>
                <div
                  data-testid="balance-WALLET"
                  className="text-2xl font-bold text-violet-400 font-mono mt-1.5 tabular-nums"
                >
                  {formatCurrency(walletBalance)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono tabular-nums">
                  <span data-testid="own-cash-WALLET" className="text-slate-300">
                    Own Cash: <strong className="text-white">{formatCurrency(ownBal)}</strong>
                  </span>
                  <span
                    data-testid="loan-cash-WALLET"
                    className={
                      loanBal > 0
                        ? 'text-amber-300 font-semibold'
                        : 'text-slate-500'
                    }
                  >
                    Loan Money: {formatCurrency(loanBal)}
                  </span>
                  {advBal > 0 && (
                    <span
                      data-testid="adv-cash-WALLET"
                      className="text-cyan-300 font-semibold"
                    >
                      Buyer Adv: {formatCurrency(advBal)}
                    </span>
                  )}
                </div>
              </button>
              <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {locationHistoryCounts.WALLET} logged
                </span>
                <button
                  type="button"
                  data-testid="history-btn-WALLET"
                  onClick={() => setHistoryModalLocation('WALLET')}
                  aria-label="View Wallet balance history"
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <History className="w-3 h-3 text-violet-400" />
                  <span>History</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Held Up (Money Lent Out) */}
        <div
          data-testid="location-card-HELD_UP"
          className="bg-slate-900 border border-amber-500/35 hover:border-amber-400/70 rounded-xl p-3.5 transition-colors flex flex-col justify-between"
        >
          <button
            type="button"
            data-testid="open-location-HELD_UP"
            onClick={() => {
              setLoansInitialTab('LENT_OUT');
              setIsLoansOpen(true);
            }}
            className="w-full text-left cursor-pointer group focus:outline-none"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HandCoins className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-bold text-white">Held Up</span>
              </div>
              <span className="text-[11px] font-semibold text-amber-300 group-hover:underline">
                Give / Recover →
              </span>
            </div>
            <div
              data-testid="balance-HELD_UP"
              className="text-2xl font-bold text-amber-400 font-mono mt-1.5 tabular-nums"
            >
              {formatCurrency(heldUpBalance)}
            </div>
            <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-slate-400">Money Lent Out</span>
              <span className="text-amber-300 font-semibold">
                {activeLentLoans.length} active
              </span>
            </div>
          </button>
          <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              {locationHistoryCounts.HELD_UP} logged
            </span>
            <button
              type="button"
              data-testid="history-btn-HELD_UP"
              onClick={() => setHistoryModalLocation('HELD_UP')}
              aria-label="View Held Up balance history"
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <History className="w-3 h-3 text-amber-400" />
              <span>History</span>
            </button>
          </div>
        </div>
      </div>

      {expenseFeedback && (
        <div
          role="status"
          className="bg-emerald-950/60 border border-emerald-700/70 rounded-xl px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{expenseFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setExpenseFeedback(null)}
            aria-label="Dismiss expense notification"
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Daybook, Transfer History & Daily Cash History Log */}
      <div
        id="daybook-history-panel"
        className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow"
      >
        <div className="p-3.5 sm:p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="text-sm font-bold text-white">Daybook, Transfers &amp; Daily History</h2>
          </div>

          <div className="flex items-center flex-wrap gap-1 p-0.5 bg-slate-800 rounded-lg text-xs">
            <button
              type="button"
              data-testid="tab-daybook"
              onClick={() => setLogMode('DAYBOOK')}
              className={`px-2.5 py-1.5 rounded transition-colors cursor-pointer ${
                logMode === 'DAYBOOK' ? 'bg-slate-700 text-white font-semibold' : 'text-slate-400'
              }`}
            >
              All Cash Log
            </button>
            <button
              type="button"
              data-testid="tab-transfers"
              onClick={() => setLogMode('TRANSFERS')}
              className={`px-2.5 py-1.5 rounded transition-colors cursor-pointer flex items-center gap-1 ${
                logMode === 'TRANSFERS' ? 'bg-slate-700 text-cyan-300 font-semibold' : 'text-slate-400'
              }`}
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>Transfers ({moneyTransfers.length})</span>
            </button>
            <button
              type="button"
              data-testid="tab-daily-history"
              onClick={() => setLogMode('DAILY_HISTORY')}
              className={`px-2.5 py-1.5 rounded transition-colors cursor-pointer flex items-center gap-1 ${
                logMode === 'DAILY_HISTORY'
                  ? 'bg-slate-700 text-emerald-300 font-semibold'
                  : 'text-slate-400'
              }`}
            >
              <CalendarClock className="w-3 h-3" />
              <span>Daily Cash History ({dailyCashHistory.length})</span>
            </button>
            <button
              type="button"
              data-testid="daybook-open-location-history-btn"
              onClick={() => setHistoryModalLocation('ALL')}
              className="px-2.5 py-1.5 rounded transition-colors cursor-pointer flex items-center gap-1 text-slate-200 hover:bg-slate-700"
            >
              <History className="w-3 h-3 text-emerald-400" />
              <span>Location History ({moneyLocationHistory.length})</span>
            </button>
          </div>
        </div>

        {logMode === 'DAILY_HISTORY' ? (
          <div data-testid="daily-cash-history-list" className="p-3 sm:p-4 space-y-3">
            {dailyCashHistory.length === 0 ? (
              <div className="py-8 px-4 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl">
                No daily cash movements recorded yet.
              </div>
            ) : (
              dailyCashHistory.map((day) => {
                const isTodayRow = Boolean(day.isToday || day.date === todayDate);
                const netTotal = day.netChange.total;
                const netPrefix = netTotal > 0 ? '+' : '';
                const netClass =
                  netTotal > 0
                    ? 'text-emerald-400'
                    : netTotal < 0
                    ? 'text-rose-400'
                    : 'text-slate-300';

                const formatSigned = (val: number) => {
                  const p = val > 0 ? '+' : '';
                  return `${p}${formatCurrency(val)}`;
                };

                return (
                  <div
                    key={day.date}
                    data-testid={`daily-cash-history-card-${day.date}`}
                    className={`bg-slate-950/70 border rounded-xl p-3.5 space-y-3 ${
                      isTodayRow ? 'border-emerald-600/50' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="text-sm font-bold font-mono text-white">{day.date}</span>
                        {isTodayRow && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-700/60 uppercase tracking-wide">
                            Today · Current Live Balance
                          </span>
                        )}
                      </div>
                      <span className={`text-xs sm:text-sm font-bold font-mono tabular-nums ${netClass}`}>
                        Net: {netPrefix}
                        {formatCurrency(netTotal)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                      {/* Opening Balance */}
                      <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Opening Balance
                        </div>
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-slate-400">Drawer:</span>
                          <span className="text-slate-200">{formatCurrency(day.opening.DRAWER)}</span>
                        </div>
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-slate-400">Wallet:</span>
                          <span className="text-slate-200">{formatCurrency(day.opening.WALLET)}</span>
                        </div>
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-slate-400">Bank:</span>
                          <span className="text-slate-200">{formatCurrency(day.opening.BANK)}</span>
                        </div>
                        <div className="flex justify-between font-mono text-xs font-bold pt-1 border-t border-slate-800">
                          <span className="text-slate-300">Total Cash:</span>
                          <span className="text-white">{formatCurrency(day.opening.total)}</span>
                        </div>
                      </div>

                      {/* Net Day Change */}
                      <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Net Day Change
                        </div>
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-slate-400">Drawer:</span>
                          <span
                            className={
                              day.netChange.DRAWER > 0
                                ? 'text-emerald-400'
                                : day.netChange.DRAWER < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                            }
                          >
                            {formatSigned(day.netChange.DRAWER)}
                          </span>
                        </div>
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-slate-400">Wallet:</span>
                          <span
                            className={
                              day.netChange.WALLET > 0
                                ? 'text-emerald-400'
                                : day.netChange.WALLET < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                            }
                          >
                            {formatSigned(day.netChange.WALLET)}
                          </span>
                        </div>
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-slate-400">Bank:</span>
                          <span
                            className={
                              day.netChange.BANK > 0
                                ? 'text-emerald-400'
                                : day.netChange.BANK < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                            }
                          >
                            {formatSigned(day.netChange.BANK)}
                          </span>
                        </div>
                        <div className="flex justify-between font-mono text-xs font-bold pt-1 border-t border-slate-800">
                          <span className="text-slate-300">Net Total:</span>
                          <span className={netClass}>{formatSigned(day.netChange.total)}</span>
                        </div>
                      </div>

                      {/* Closing Balance / Current Live Balance */}
                      <div
                        className={`border rounded-lg p-2.5 space-y-1 ${
                          isTodayRow
                            ? 'bg-emerald-950/25 border-emerald-800/60'
                            : 'bg-slate-900/90 border-slate-800'
                        }`}
                      >
                        <div
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            isTodayRow ? 'text-emerald-300' : 'text-slate-400'
                          }`}
                        >
                          {isTodayRow ? 'Current Live Balance' : 'Closing Balance'}
                        </div>
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-slate-400">Drawer:</span>
                          <span className="text-emerald-300 font-semibold">
                            {formatCurrency(day.closing.DRAWER)}
                          </span>
                        </div>
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-slate-400">Wallet:</span>
                          <span className="text-violet-300 font-semibold">
                            {formatCurrency(day.closing.WALLET)}
                          </span>
                        </div>
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-slate-400">Bank:</span>
                          <span className="text-blue-300 font-semibold">
                            {formatCurrency(day.closing.BANK)}
                          </span>
                        </div>
                        <div className="flex justify-between font-mono text-xs font-bold pt-1 border-t border-slate-800">
                          <span className="text-slate-200">Total Cash:</span>
                          <span className="text-white">{formatCurrency(day.closing.total)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : logMode === 'TRANSFERS' ? (
          <div data-testid="transfers-card-list" className="p-3 sm:p-4 space-y-2.5">
            {filteredTransfers.length === 0 ? (
              <div className="py-8 px-4 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl">
                No transfers recorded yet. Click Drawer, Bank Account, or Wallet above to Send or Fill funds.
              </div>
            ) : (
              filteredTransfers.map((trf) => {
                const time24 = formatTime24h(trf);
                const snapshotLine = formatTransferSnapshotLine(trf);
                return (
                  <div
                    key={trf.id}
                    data-testid="transfer-log-card"
                    className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 sm:p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-cyan-950/60 text-cyan-300 border border-cyan-800/60">
                        {MONEY_LOCATION_LABELS[trf.fromLocation]} → {MONEY_LOCATION_LABELS[trf.toLocation]}
                      </span>
                      <span className="text-sm sm:text-base font-bold font-mono text-cyan-300 tabular-nums whitespace-nowrap shrink-0">
                        {formatCurrency(trf.amount)}
                      </span>
                    </div>

                    {snapshotLine && (
                      <div
                        data-testid={`transfer-snapshot-${trf.id}`}
                        className="text-[11px] font-mono text-cyan-200 bg-cyan-950/35 border border-cyan-900/60 rounded-lg px-2.5 py-1 break-words"
                      >
                        {snapshotLine}
                      </div>
                    )}

                    <div className="text-xs text-slate-300 leading-relaxed break-words">
                      {trf.description || (
                        <span className="text-slate-500 italic">Internal cash transfer</span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70">
                      <span className="text-[11px] font-mono text-slate-400">
                        {trf.date}
                        {time24 ? ` · ${time24}` : ''}
                      </span>

                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingEntry({ kind: 'TRANSFER', transfer: trf })}
                          aria-label={`Edit transfer ${trf.id}`}
                          className="px-2 py-1 text-xs font-semibold text-emerald-300 bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'TRANSFER',
                              id: trf.id,
                              amount: trf.amount,
                              label: `${MONEY_LOCATION_LABELS[trf.fromLocation]} → ${MONEY_LOCATION_LABELS[trf.toLocation]}`,
                              date: trf.date,
                            })
                          }
                          aria-label={`Delete transfer ${trf.id}`}
                          className="px-2 py-1 text-xs font-semibold text-rose-300 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/70 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div data-testid="cash-log-card-list" className="p-3 sm:p-4 space-y-2.5">
            {filteredTxs.length === 0 ? (
              <div className="py-8 px-4 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl">
                No cash transactions recorded yet.
              </div>
            ) : (
              filteredTxs.map((tx) => {
                const isTransfer = tx.type === 'TRANSFER' && tx.fromLocation && tx.toLocation;
                const isInflow =
                  !isTransfer &&
                  (tx.type === 'BUYER_CASH_SALE' ||
                    tx.type === 'CREDIT_COLLECTION' ||
                    tx.type === 'CAPITAL_IN' ||
                    tx.type === 'LOAN_ALLOCATION' ||
                    tx.type === 'LENT_REPAYMENT' ||
                    tx.type === 'BUYER_ADVANCE_IN');

                const channelLabel = isTransfer
                  ? `${MONEY_LOCATION_LABELS[tx.fromLocation!]} → ${MONEY_LOCATION_LABELS[tx.toLocation!]}`
                  : tx.paymentMode === 'CASH_DRAWER'
                  ? 'Drawer'
                  : tx.paymentMode === 'BANK_UPI'
                  ? 'Bank'
                  : 'Wallet';

                const amountText = isTransfer
                  ? formatCurrency(tx.amount)
                  : isInflow
                  ? `+${formatCurrency(tx.amount)}`
                  : `-${formatCurrency(tx.amount)}`;

                const amountClass = isTransfer
                  ? 'text-cyan-300'
                  : isInflow
                  ? 'text-emerald-400'
                  : 'text-rose-400';

                const linkedTransfer = isTransfer
                  ? moneyTransfers.find((t) => t.id === tx.relatedEntityId || t.id === tx.id)
                  : undefined;

                const transferSnap = isTransfer
                  ? formatTransferSnapshotLine({
                      fromLocation: linkedTransfer?.fromLocation || tx.fromLocation!,
                      toLocation: linkedTransfer?.toLocation || tx.toLocation!,
                      fromBefore: linkedTransfer?.fromBefore ?? tx.fromBefore,
                      fromAfter: linkedTransfer?.fromAfter ?? tx.fromAfter,
                      toBefore: linkedTransfer?.toBefore ?? tx.toBefore,
                      toAfter: linkedTransfer?.toAfter ?? tx.toAfter,
                    })
                  : (tx.type === 'LOAN_ALLOCATION' || tx.type === 'LENT_REPAYMENT') &&
                    typeof tx.toBefore === 'number' &&
                    typeof tx.toAfter === 'number'
                  ? `${channelLabel}: ${formatCurrency(tx.toBefore)} → ${formatCurrency(tx.toAfter)}`
                  : (tx.type === 'LOAN_REPAYMENT' || tx.type === 'LENT_OUT') &&
                    typeof tx.fromBefore === 'number' &&
                    typeof tx.fromAfter === 'number'
                  ? `${channelLabel}: ${formatCurrency(tx.fromBefore)} → ${formatCurrency(tx.fromAfter)}`
                  : undefined;

                const time24 = formatTime24h(tx);
                const editable = canModifyCashTx(tx);

                return (
                  <div
                    key={tx.id}
                    data-testid="cash-log-card"
                    className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 sm:p-3.5 space-y-2"
                  >
                    {/* Top row: Bold Transaction Type + Channel badge on left; +Rs. / -Rs. on right */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                        <span className="text-sm font-bold text-white leading-snug">
                          {tx.category}
                        </span>
                        <span
                          className={`text-[11px] font-mono px-2 py-0.5 rounded whitespace-nowrap ${
                            isTransfer
                              ? 'bg-cyan-950/60 text-cyan-300 border border-cyan-800/60'
                              : 'bg-slate-800 text-slate-300 border border-slate-700/80'
                          }`}
                        >
                          {channelLabel}
                        </span>
                      </div>

                      <span
                        className={`text-sm sm:text-base font-bold font-mono tabular-nums whitespace-nowrap shrink-0 ${amountClass}`}
                      >
                        {amountText}
                      </span>
                    </div>

                    {transferSnap && (
                      <div className="text-[11px] font-mono text-cyan-200 bg-cyan-950/35 border border-cyan-900/60 rounded-lg px-2.5 py-1 break-words">
                        {transferSnap}
                      </div>
                    )}

                    {/* Middle row: Full wrapped Description text */}
                    {tx.description && (
                      <div className="text-xs text-slate-300 leading-relaxed break-words">
                        {tx.description}
                      </div>
                    )}

                    {/* Bottom row: Date & Exact HH:MM Time on left; Edit/Delete icons on right */}
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70">
                      <span className="text-[11px] font-mono text-slate-400">
                        {tx.date}
                        {time24 ? ` · ${time24}` : ''}
                      </span>

                      {editable && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForCashTx(tx)}
                            aria-label={`Edit ${tx.category}`}
                            className="px-2 py-1 text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Pencil className="w-3 h-3 text-emerald-400" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteForCashTx(tx)}
                            aria-label={`Delete ${tx.category}`}
                            className="px-2 py-1 text-rose-300 hover:text-rose-200 bg-rose-950/50 hover:bg-rose-900/70 border border-rose-800/60 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Daily Expense Modal (Add / Edit) */}
      <DailyExpenseModal
        isOpen={isExpenseOpen}
        onClose={() => {
          setIsExpenseOpen(false);
          setEditingExpense(null);
        }}
        editingExpense={editingExpense}
        onSaved={(_savedDate, msg) => setExpenseFeedback(msg)}
      />

      {/* Universal Edit Entry Modal (Capital, Transfer, Payout, Purchase, Sale) */}
      <EditEntryModal
        isOpen={Boolean(editingEntry)}
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSaved={(msg) => setExpenseFeedback(msg)}
      />

      {/* Universal Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cash-delete-confirm-title"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="cash-delete-confirm-title" className="font-bold text-white text-base">
                  Delete Entry?
                </h3>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  Delete{' '}
                  <strong className="text-white">
                    {deleteTarget.kind === 'EXPENSE' ||
                    deleteTarget.kind === 'CAPITAL_IN' ||
                    deleteTarget.kind === 'CAPITAL_OUT' ||
                    deleteTarget.kind === 'BUYER_ADVANCE_IN'
                      ? deleteTarget.tx.category
                      : deleteTarget.label}
                  </strong>{' '}
                  of{' '}
                  <strong className="text-rose-400 font-mono">
                    {formatCurrency(
                      deleteTarget.kind === 'EXPENSE' ||
                        deleteTarget.kind === 'CAPITAL_IN' ||
                        deleteTarget.kind === 'CAPITAL_OUT' ||
                        deleteTarget.kind === 'BUYER_ADVANCE_IN'
                        ? deleteTarget.tx.amount
                        : deleteTarget.amount
                    )}
                  </strong>{' '}
                  on{' '}
                  {deleteTarget.kind === 'EXPENSE' ||
                  deleteTarget.kind === 'CAPITAL_IN' ||
                  deleteTarget.kind === 'CAPITAL_OUT' ||
                  deleteTarget.kind === 'BUYER_ADVANCE_IN'
                    ? deleteTarget.tx.date
                    : deleteTarget.date}
                  ? Safe delta reversal will update the affected account balance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                aria-label="Close delete confirmation"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="w-1/2 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Keep Entry
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="w-1/2 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Delete &amp; Restore
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Capital Addition Modal */}
      {isCapitalInOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            onFocusCapture={handleFocusCenterScroll}
            className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-4 sm:p-5 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
              <h3 className="font-bold text-white text-base">Deposit Working Capital</h3>
              <button onClick={() => setIsCapitalInOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCapitalSubmit} className="mt-3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Amount to Add (Rs.) *</label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  required
                  placeholder="e.g. 500000"
                  value={capitalAmount}
                  onChange={(e) => setCapitalAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  Destination Location * (Select one)
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { mode: 'CASH_DRAWER', label: 'Drawer', Icon: Banknote },
                      { mode: 'BANK_UPI', label: 'Bank Account', Icon: Landmark },
                      { mode: 'WALLET', label: 'Wallet', Icon: Wallet },
                    ] as const
                  ).map(({ mode, label, Icon }) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setCapitalMode(mode);
                        setCapitalInError(null);
                      }}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        capitalMode === mode
                          ? 'bg-emerald-950/70 border-emerald-400 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Source / Note</label>
                <input
                  type="text"
                  value={capitalDesc}
                  onChange={(e) => setCapitalDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              {capitalInError && (
                <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800 text-xs text-rose-200">
                  {capitalInError}
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsCapitalInOpen(false)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  Confirm Deposit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Return Capital (Capital Withdrawal) Modal */}
      {isCapitalOutOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="return-capital-title"
        >
          <div
            onFocusCapture={handleFocusCenterScroll}
            className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-4 sm:p-5 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-amber-400" />
                <h3 id="return-capital-title" className="font-bold text-white text-base">
                  Return Base Capital
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close return base capital modal"
                onClick={() => setIsCapitalOutOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCapitalOutSubmit} className="mt-3 space-y-3">
              <div className="p-2.5 rounded-lg bg-amber-950/35 border border-amber-700/50 text-[11px] text-amber-200 leading-relaxed">
                Reduces Base Capital &amp; Own Cash at the selected location. Does{' '}
                <strong>not</strong> alter Daily Profit or Owner Profit Payouts.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Amount to Return (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    data-testid="return-capital-amount-input"
                    placeholder="e.g. 100000"
                    value={capitalOutAmount}
                    onChange={(e) => {
                      setCapitalOutAmount(e.target.value);
                      setCapitalOutError(null);
                    }}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={capitalOutDate}
                    onChange={(e) => setCapitalOutDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  Return From Which Location? * (Select one)
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {ALL_MONEY_LOCATIONS.map((loc) => {
                    const totalLoc =
                      loc === 'DRAWER'
                        ? drawerCash
                        : loc === 'BANK'
                        ? bankBalance
                        : walletBalance;
                    const ownLoc = getOwnCashAtLocation(
                      totalLoc,
                      loanCashByLocation[loc] || 0,
                      buyerAdvanceCashByLocation[loc] || 0
                    );
                    const isActive = capitalOutLocation === loc;
                    return (
                      <button
                        key={loc}
                        type="button"
                        data-testid={`return-capital-loc-${loc}`}
                        onClick={() => {
                          setCapitalOutLocation(loc);
                          setCapitalOutError(null);
                        }}
                        className={`px-2 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-amber-950/70 border-amber-400 text-white'
                            : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <div className="text-xs font-semibold truncate">
                          {MONEY_LOCATION_LABELS[loc]}
                        </div>
                        <div className="text-[10px] font-mono text-emerald-300 mt-0.5">
                          Own: {formatCurrency(ownLoc)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Recipient / Note
                </label>
                <input
                  type="text"
                  value={capitalOutDesc}
                  onChange={(e) => setCapitalOutDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              {capitalOutError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800 text-xs text-rose-200"
                >
                  {capitalOutError}
                </div>
              )}

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsCapitalOutOpen(false)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="confirm-return-capital-btn"
                  className="w-2/3 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  Confirm Capital Return
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* End-of-Day Physical Cash Drawer Count Modal */}
      {isEodOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-4 sm:p-5 text-slate-100 shadow-2xl my-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-white text-base">End-of-Day Cash Count</h3>
              </div>
              <button onClick={() => setIsEodOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {eodResult ? (
              <div className="py-6 space-y-4 text-center">
                <div className="flex items-center justify-center">
                  {eodResult.discrepancy === 0 ? (
                    <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                  ) : (
                    <div className="w-12 h-12 bg-amber-500/20 text-amber-400 rounded-full flex items-center justify-center">
                      <AlertCircle className="w-8 h-8" />
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-lg font-bold text-white">
                    {eodResult.discrepancy === 0 ? 'Drawer Perfectly Balanced!' : 'Cash Discrepancy Logged'}
                  </h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Book calculated balance: {formatCurrency(eodResult.calculatedDrawerCash)}
                  </p>
                  <p className="text-xs text-slate-400">
                    Physical counted cash: {formatCurrency(eodResult.physicalCashCount)}
                  </p>
                </div>

                {eodResult.discrepancy !== 0 && (
                  <div className={`p-3 rounded-lg text-sm font-bold font-mono ${eodResult.discrepancy < 0 ? 'bg-rose-950/60 text-rose-300 border border-rose-800' : 'bg-emerald-950/60 text-emerald-300 border border-emerald-800'}`}>
                    {eodResult.discrepancy < 0
                      ? `Shortage / Leak: -${formatCurrency(Math.abs(eodResult.discrepancy))}`
                      : `Surplus: +${formatCurrency(eodResult.discrepancy)}`}
                  </div>
                )}

                {eodBackupNotice && (
                  <div
                    role="status"
                    data-testid="eod-backup-confirmation"
                    className="px-3 py-2 rounded-lg bg-emerald-950/60 border border-emerald-700/60 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{eodBackupNotice}</span>
                  </div>
                )}

                <button
                  onClick={() => setIsEodOpen(false)}
                  className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm font-semibold cursor-pointer"
                >
                  Close & Continue
                </button>
              </div>
            ) : (
              <form onSubmit={handleEodSubmit} className="mt-3 space-y-3">
                <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 space-y-2">
                  <div className="flex justify-between items-center text-xs gap-2">
                    <span className="text-slate-400">Current Theoretical Drawer Cash:</span>
                    <span
                      data-testid="eod-theoretical-drawer"
                      className="text-base font-bold text-emerald-400 font-mono tabular-nums"
                    >
                      {formatCurrency(drawerCash)}
                    </span>
                  </div>

                  {/* Compact Inline + Add Expense Toggle & Drawer */}
                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Short because of a forgotten cash expense?
                    </span>
                    <button
                      type="button"
                      data-testid="eod-inline-expense-toggle"
                      onClick={() => {
                        setIsEodInlineExpenseOpen((prev) => !prev);
                        setEodExpError(null);
                      }}
                      className="px-2.5 py-1 rounded-md bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-500/40 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
                    >
                      <PlusCircle className="w-3 h-3" />
                      <span>{isEodInlineExpenseOpen ? 'Hide Expenses' : 'Expenses'}</span>
                    </button>
                  </div>

                  {eodExpFeedback && (
                    <div
                      role="status"
                      data-testid="eod-inline-expense-feedback"
                      className="px-2.5 py-1.5 rounded bg-emerald-950/60 border border-emerald-700/60 text-emerald-200 text-[11px] flex items-center justify-between gap-2"
                    >
                      <span>{eodExpFeedback}</span>
                      <button
                        type="button"
                        onClick={() => setEodExpFeedback(null)}
                        aria-label="Dismiss inline expense confirmation"
                        className="text-emerald-300 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {isEodInlineExpenseOpen && (
                    <div
                      data-testid="eod-inline-expense-drawer"
                      className="p-3 rounded-lg bg-slate-900 border border-rose-500/35 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-semibold text-rose-300">
                        <span>Log Forgotten Drawer Expense (Keeps Your Counts)</span>
                        <span className="text-slate-400 font-mono">Date: {todayDate}</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="eod-exp-category" className="block text-[10px] text-slate-400 mb-1">
                            Category
                          </label>
                          <select
                            id="eod-exp-category"
                            value={eodExpCategory}
                            onChange={(e) => setEodExpCategory(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white focus:outline-none focus:border-rose-400"
                          >
                            {EXPENSE_CATEGORIES.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label htmlFor="eod-exp-amount" className="block text-[10px] text-slate-400 mb-1">
                            Amount (Rs.) *
                          </label>
                          <input
                            id="eod-exp-amount"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            placeholder="e.g. 1500"
                            value={eodExpAmount}
                            onChange={(e) => {
                              setEodExpAmount(e.target.value);
                              setEodExpError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleEodInlineExpenseSave();
                              }
                            }}
                            className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono focus:outline-none focus:border-rose-400"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="eod-exp-note" className="block text-[10px] text-slate-400 mb-1">
                          Short Note (Optional)
                        </label>
                        <input
                          id="eod-exp-note"
                          type="text"
                          placeholder="e.g. Worker tea / transport"
                          value={eodExpNote}
                          onChange={(e) => setEodExpNote(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleEodInlineExpenseSave();
                            }
                          }}
                          className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white focus:outline-none focus:border-rose-400"
                        />
                      </div>

                      {eodExpError && (
                        <div className="p-2 rounded bg-rose-950/70 border border-rose-800 text-[11px] text-rose-200">
                          {eodExpError}
                        </div>
                      )}

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setIsEodInlineExpenseOpen(false);
                            setEodExpError(null);
                          }}
                          className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          data-testid="eod-inline-expense-submit"
                          onClick={handleEodInlineExpenseSave}
                          className="px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Save Drawer Expense
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Currency note counts */}
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 5,000 Notes</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder="Count"
                      value={d5000}
                      onChange={(e) => setD5000(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 1,000 Notes</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder="Count"
                      value={d1000}
                      onChange={(e) => setD1000(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 500 Notes</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder="Count"
                      value={d500}
                      onChange={(e) => setD500(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 100 Notes</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder="Count"
                      value={d100}
                      onChange={(e) => setD100(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 50 Notes</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder="Count"
                      value={d50}
                      onChange={(e) => setD50(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 20 Notes</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder="Count"
                      value={d20}
                      onChange={(e) => setD20(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Loose Coins (Total Rs.)</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="Total coins"
                      value={coins}
                      onChange={(e) => setCoins(e.target.value)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>
                </div>

                {/* Total Physical vs Book */}
                <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-400">Total Physical Cash Counted:</span>
                    <span
                      data-testid="eod-physical-sum"
                      className="text-lg font-bold text-white font-mono tabular-nums"
                    >
                      {formatCurrency(currentPhysicalSum)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-400">Difference (Variance):</span>
                    <span
                      data-testid="eod-variance"
                      className={`text-base font-bold font-mono tabular-nums ${currentDiff === 0 ? 'text-emerald-400' : currentDiff < 0 ? 'text-rose-400' : 'text-amber-400'}`}
                    >
                      {currentDiff === 0 ? 'Balanced (Rs. 0)' : currentDiff < 0 ? `Short by ${formatCurrency(Math.abs(currentDiff))}` : `Surplus of ${formatCurrency(currentDiff)}`}
                    </span>
                  </div>
                </div>

                <div className="pt-2 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setIsEodOpen(false)}
                    className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="w-2/3 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                  >
                    Save & Lock Daily Audit
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {/* Opened Money Location Modal (Send / Fill inside each location) */}
      <MoneyLocationModal
        location={openedLocation}
        initialMode={openedLocationMode}
        onClose={() => setOpenedLocation(null)}
        onOpenHistory={(loc) => setHistoryModalLocation(loc)}
      />

      {/* Per-Location Money Audit History Modal */}
      <LocationHistoryModal
        isOpen={historyModalLocation !== null}
        initialLocation={historyModalLocation || 'ALL'}
        onClose={() => setHistoryModalLocation(null)}
        onOpenLocationTransfer={(loc) => {
          setHistoryModalLocation(null);
          openLocationModal(loc, 'SEND');
        }}
      />

      {/* Standalone External Loans & Held Up Modal */}
      <LoansModal
        isOpen={isLoansOpen}
        initialTab={loansInitialTab}
        onClose={() => setIsLoansOpen(false)}
      />

      {/* Buyer Advance Funds Modal */}
      <BuyerAdvanceModal
        isOpen={isBuyerAdvanceOpen}
        onClose={() => setIsBuyerAdvanceOpen(false)}
      />
    </div>
  );
};
