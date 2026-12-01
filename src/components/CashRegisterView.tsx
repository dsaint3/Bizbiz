import React, { useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency } from '../utils/tradingMath';
import { CashTransaction, MoneyLocation } from '../types';
import { EXPENSE_CATEGORIES, MONEY_LOCATION_LABELS } from '../utils/treasuryMath';
import { buildEodBackupFilename } from '../utils/ledgerStorage';
import { MoneyLocationModal } from './MoneyLocationModal';
import { DailyExpenseModal } from './DailyExpenseModal';
import {
  Wallet,
  Calculator,
  PlusCircle,
  Receipt,
  CheckCircle2,
  AlertCircle,
  X,
  Search,
  Landmark,
  Banknote,
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownLeft,
  Pencil,
  Trash2,
} from 'lucide-react';

export const CashRegisterView: React.FC = () => {
  const {
    drawerCash,
    bankBalance,
    walletBalance,
    totalLiquidCash,
    cashTransactions,
    moneyTransfers,
    recordCashExpense,
    deleteCashExpense,
    recordCapitalInjection,
    saveEodReconciliation,
    eodHistory,
    exportDataJson,
    todayDate,
  } = useChili();

  const [activeTab, setActiveTab] = useState<'ALL' | 'CASH_DRAWER' | 'BANK' | 'WALLET'>('ALL');
  const [logMode, setLogMode] = useState<'DAYBOOK' | 'TRANSFERS'>('DAYBOOK');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Opened Money Location modal (hosts Send & Fill actions inside each location)
  const [openedLocation, setOpenedLocation] = useState<MoneyLocation | null>(null);
  const [openedLocationMode, setOpenedLocationMode] = useState<'SEND' | 'FILL'>('SEND');

  // Expense modal + Edit/Delete state
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<CashTransaction | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<CashTransaction | null>(null);
  const [expenseFeedback, setExpenseFeedback] = useState<string | null>(null);

  // Capital in modal
  const [isCapitalInOpen, setIsCapitalInOpen] = useState(false);
  const [capitalAmount, setCapitalAmount] = useState<number | ''>('');
  const [capitalMode, setCapitalMode] = useState<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET'>('CASH_DRAWER');
  const [capitalDesc, setCapitalDesc] = useState('Personal cash addition to drawer');

  // EOD Denomination modal
  const [isEodOpen, setIsEodOpen] = useState(false);
  const [d5000, setD5000] = useState<number | ''>('');
  const [d1000, setD1000] = useState<number | ''>('');
  const [d500, setD500] = useState<number | ''>('');
  const [d100, setD100] = useState<number | ''>('');
  const [d50, setD50] = useState<number | ''>('');
  const [d20, setD20] = useState<number | ''>('');
  const [coins, setCoins] = useState<number | ''>('');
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

  // Filter Daybook transactions (Transfers match when fromLocation OR toLocation matches the selected channel)
  const filteredTxs = cashTransactions.filter((tx) => {
    if (activeTab === 'CASH_DRAWER') {
      const matchesDrawer =
        tx.type === 'TRANSFER'
          ? tx.fromLocation === 'DRAWER' || tx.toLocation === 'DRAWER'
          : tx.paymentMode === 'CASH_DRAWER';
      if (!matchesDrawer) return false;
    }
    if (activeTab === 'BANK') {
      const matchesBank =
        tx.type === 'TRANSFER'
          ? tx.fromLocation === 'BANK' || tx.toLocation === 'BANK'
          : tx.paymentMode === 'BANK_UPI';
      if (!matchesBank) return false;
    }
    if (activeTab === 'WALLET') {
      const matchesWallet =
        tx.type === 'TRANSFER'
          ? tx.fromLocation === 'WALLET' || tx.toLocation === 'WALLET'
          : tx.paymentMode === 'WALLET';
      if (!matchesWallet) return false;
    }

    if (txTypeFilter !== 'ALL' && tx.type !== txTypeFilter) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const descMatch = tx.description ? tx.description.toLowerCase().includes(q) : false;
      const catMatch = tx.category.toLowerCase().includes(q);
      const dateMatch = tx.date.toLowerCase().includes(q);
      return descMatch || catMatch || dateMatch;
    }

    return true;
  });

  const filteredTransfers = moneyTransfers.filter((trf) => {
    if (activeTab === 'CASH_DRAWER' && trf.fromLocation !== 'DRAWER' && trf.toLocation !== 'DRAWER') {
      return false;
    }
    if (activeTab === 'BANK' && trf.fromLocation !== 'BANK' && trf.toLocation !== 'BANK') {
      return false;
    }
    if (activeTab === 'WALLET' && trf.fromLocation !== 'WALLET' && trf.toLocation !== 'WALLET') {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const fromText = MONEY_LOCATION_LABELS[trf.fromLocation].toLowerCase();
      const toText = MONEY_LOCATION_LABELS[trf.toLocation].toLowerCase();
      const descText = trf.description?.toLowerCase() || '';
      return (
        fromText.includes(q) ||
        toText.includes(q) ||
        descText.includes(q) ||
        trf.date.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleConfirmDeleteExpense = () => {
    if (!deletingExpense) return;
    const res = deleteCashExpense(deletingExpense.id);
    if (res.success) {
      setExpenseFeedback(res.message);
    }
    setDeletingExpense(null);
  };

  const handleCapitalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = typeof capitalAmount === 'number' ? capitalAmount : 0;
    if (amt <= 0) return;
    recordCapitalInjection(amt, capitalMode, capitalDesc);
    setIsCapitalInOpen(false);
    setCapitalAmount('');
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
      coins: typeof coins === 'number' ? coins : 0,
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
    const amt = Math.round(parseFloat(eodExpAmount) || 0);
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
  const currentPhysicalSum =
    (typeof d5000 === 'number' ? d5000 * 5000 : 0) +
    (typeof d1000 === 'number' ? d1000 * 1000 : 0) +
    (typeof d500 === 'number' ? d500 * 500 : 0) +
    (typeof d100 === 'number' ? d100 * 100 : 0) +
    (typeof d50 === 'number' ? d50 * 50 : 0) +
    (typeof d20 === 'number' ? d20 * 20 : 0) +
    (typeof coins === 'number' ? coins : 0);

  const currentDiff = currentPhysicalSum - drawerCash;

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
            onClick={() => setIsCapitalInOpen(true)}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-700"
          >
            <PlusCircle className="w-3.5 h-3.5 text-emerald-400" />
            <span>Deposit Capital</span>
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

      {/* 3 Money Location Cards: Drawer, Bank Account, Wallet */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Drawer */}
        <div
          role="button"
          tabIndex={0}
          data-testid="location-card-DRAWER"
          onClick={() => openLocationModal('DRAWER', 'SEND')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openLocationModal('DRAWER', 'SEND');
            }
          }}
          className="bg-slate-900 hover:bg-slate-900/80 border border-slate-800 hover:border-emerald-500/50 rounded-xl p-3.5 transition-colors cursor-pointer group text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Banknote className="w-4 h-4 text-emerald-400" />
              <span className="text-sm font-bold text-white">Drawer</span>
            </div>
            <span className="text-[11px] font-semibold text-emerald-400 group-hover:underline">
              Open · Send / Fill →
            </span>
          </div>
          <div
            data-testid="balance-DRAWER"
            className="text-2xl font-bold text-emerald-400 font-mono mt-1.5 tabular-nums"
          >
            {formatCurrency(drawerCash)}
          </div>
        </div>

        {/* Bank Account */}
        <div
          role="button"
          tabIndex={0}
          data-testid="location-card-BANK"
          onClick={() => openLocationModal('BANK', 'SEND')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openLocationModal('BANK', 'SEND');
            }
          }}
          className="bg-slate-900 hover:bg-slate-900/80 border border-slate-800 hover:border-blue-500/50 rounded-xl p-3.5 transition-colors cursor-pointer group text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-blue-400" />
              <span className="text-sm font-bold text-white">Bank Account</span>
            </div>
            <span className="text-[11px] font-semibold text-blue-400 group-hover:underline">
              Open · Send / Fill →
            </span>
          </div>
          <div
            data-testid="balance-BANK"
            className="text-2xl font-bold text-blue-400 font-mono mt-1.5 tabular-nums"
          >
            {formatCurrency(bankBalance)}
          </div>
        </div>

        {/* Wallet */}
        <div
          role="button"
          tabIndex={0}
          data-testid="location-card-WALLET"
          onClick={() => openLocationModal('WALLET', 'SEND')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openLocationModal('WALLET', 'SEND');
            }
          }}
          className="bg-slate-900 hover:bg-slate-900/80 border border-slate-800 hover:border-violet-500/50 rounded-xl p-3.5 transition-colors cursor-pointer group text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-violet-400" />
              <span className="text-sm font-bold text-white">Wallet</span>
            </div>
            <span className="text-[11px] font-semibold text-violet-400 group-hover:underline">
              Open · Send / Fill →
            </span>
          </div>
          <div
            data-testid="balance-WALLET"
            className="text-2xl font-bold text-violet-400 font-mono mt-1.5 tabular-nums"
          >
            {formatCurrency(walletBalance)}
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

      {/* Daybook & Transfer History Log */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
        <div className="p-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">Daybook & Transfer Log</h2>
            <div className="flex items-center gap-1 p-0.5 bg-slate-800 rounded-lg text-xs sm:ml-1">
              <button
                type="button"
                onClick={() => setLogMode('DAYBOOK')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  logMode === 'DAYBOOK' ? 'bg-slate-700 text-white font-semibold' : 'text-slate-400'
                }`}
              >
                All Cash Log
              </button>
              <button
                type="button"
                onClick={() => setLogMode('TRANSFERS')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer flex items-center gap-1 ${
                  logMode === 'TRANSFERS' ? 'bg-slate-700 text-cyan-300 font-semibold' : 'text-slate-400'
                }`}
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>Transfers ({moneyTransfers.length})</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Transaction Type Filter (shown in All Cash Log mode) */}
            {logMode === 'DAYBOOK' && (
              <select
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value)}
                className="min-h-[38px] bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-1.5 focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Transaction Types</option>
                <option value="TRANSFER">Location Transfers</option>
                <option value="PROFIT_PAYOUT">Owner Profit Payouts</option>
                <option value="FARMER_PAYOUT">Farmer Cash Payouts</option>
                <option value="BUYER_CASH_SALE">Buyer Cash Sales</option>
                <option value="CREDIT_COLLECTION">Credit Collections</option>
                <option value="OPERATING_EXPENSE">Store Expenses</option>
                <option value="CAPITAL_IN">Capital Injections</option>
              </select>
            )}

            {/* Search Input */}
            <div className="relative w-full sm:w-44">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-3" />
              <input
                type="text"
                placeholder="Search memo, notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-h-[38px] pl-8 pr-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-slate-500"
              />
            </div>

            {/* Channel Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-800 rounded-lg text-xs">
              <button
                onClick={() => setActiveTab('ALL')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  activeTab === 'ALL' ? 'bg-slate-700 text-white font-semibold' : 'text-slate-400'
                }`}
              >
                All
              </button>
              <button
                onClick={() => setActiveTab('CASH_DRAWER')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  activeTab === 'CASH_DRAWER' ? 'bg-slate-700 text-white font-semibold' : 'text-slate-400'
                }`}
              >
                Drawer
              </button>
              <button
                onClick={() => setActiveTab('BANK')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  activeTab === 'BANK' ? 'bg-slate-700 text-white font-semibold' : 'text-slate-400'
                }`}
              >
                Bank
              </button>
              <button
                onClick={() => setActiveTab('WALLET')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  activeTab === 'WALLET' ? 'bg-slate-700 text-white font-semibold' : 'text-slate-400'
                }`}
              >
                Wallet
              </button>
            </div>
          </div>
        </div>

        {logMode === 'TRANSFERS' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">From</th>
                  <th className="px-4 py-3">To</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredTransfers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No transfers recorded yet. Click Drawer, Bank Account, or Wallet above to Send or Fill funds.
                    </td>
                  </tr>
                ) : (
                  filteredTransfers.map((trf) => (
                    <tr key={trf.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                        <div className="text-white">{trf.time}</div>
                        <div className="text-[10px] text-slate-500">{trf.date}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-rose-300">
                        <span className="inline-flex items-center gap-1">
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          {MONEY_LOCATION_LABELS[trf.fromLocation]}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-emerald-300">
                        <span className="inline-flex items-center gap-1">
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                          {MONEY_LOCATION_LABELS[trf.toLocation]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        {trf.description || (
                          <span className="text-slate-500 italic">Internal cash transfer</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-cyan-300 whitespace-nowrap">
                        {formatCurrency(trf.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Time & Date</th>
                  <th className="px-4 py-3">Transaction Type</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Inflow (+)</th>
                  <th className="px-4 py-3 text-right">Outflow (-)</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredTxs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No transactions recorded for this filter.
                    </td>
                  </tr>
                ) : (
                  filteredTxs.map((tx) => {
                    const isTransfer = tx.type === 'TRANSFER' && tx.fromLocation && tx.toLocation;
                    const activeLoc: MoneyLocation | null =
                      activeTab === 'CASH_DRAWER'
                        ? 'DRAWER'
                        : activeTab === 'BANK'
                        ? 'BANK'
                        : activeTab === 'WALLET'
                        ? 'WALLET'
                        : null;

                    const isInflow = isTransfer
                      ? activeLoc !== null && tx.toLocation === activeLoc
                      : tx.type === 'BUYER_CASH_SALE' ||
                        tx.type === 'CREDIT_COLLECTION' ||
                        tx.type === 'CAPITAL_IN';

                    const isOutflow = isTransfer
                      ? activeLoc !== null && tx.fromLocation === activeLoc
                      : !isInflow;

                    const channelLabel = isTransfer
                      ? `${MONEY_LOCATION_LABELS[tx.fromLocation!]} → ${MONEY_LOCATION_LABELS[tx.toLocation!]}`
                      : tx.paymentMode === 'CASH_DRAWER'
                      ? 'Drawer'
                      : tx.paymentMode === 'BANK_UPI'
                      ? 'Bank Account'
                      : 'Wallet';

                    return (
                      <tr key={tx.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                          <div>{tx.time}</div>
                          <div className="text-[10px] text-slate-500">{tx.date}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-white">{tx.category}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-[11px] font-mono px-2 py-0.5 rounded whitespace-nowrap ${
                              isTransfer
                                ? 'bg-cyan-950/60 text-cyan-300 border border-cyan-800/60'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {channelLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-300">{tx.description}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                          {isTransfer && activeLoc === null ? (
                            <span className="text-cyan-300">{formatCurrency(tx.amount)}</span>
                          ) : isInflow ? (
                            `+${formatCurrency(tx.amount)}`
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-rose-400 whitespace-nowrap">
                          {isTransfer && activeLoc === null ? (
                            <span className="text-slate-500 font-normal">Internal</span>
                          ) : isOutflow ? (
                            `-${formatCurrency(tx.amount)}`
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {tx.type === 'OPERATING_EXPENSE' ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingExpense(tx);
                                  setIsExpenseOpen(true);
                                }}
                                aria-label={`Edit ${tx.category} expense`}
                                className="p-1.5 text-slate-400 hover:text-white bg-slate-800/70 hover:bg-slate-700 rounded cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingExpense(tx)}
                                aria-label={`Delete ${tx.category} expense`}
                                className="p-1.5 text-slate-400 hover:text-rose-400 bg-slate-800/70 hover:bg-rose-950/60 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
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

      {/* Delete Expense Confirmation Modal */}
      {deletingExpense && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cash-delete-expense-title"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="cash-delete-expense-title" className="font-bold text-white text-base">
                  Delete Expense?
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  This will remove the{' '}
                  <strong className="text-white">{deletingExpense.category}</strong> expense of{' '}
                  <strong className="text-rose-400 font-mono">
                    {formatCurrency(deletingExpense.amount)}
                  </strong>{' '}
                  on {deletingExpense.date}, restoring the cash balance and daily net profit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeletingExpense(null)}
                aria-label="Close delete confirmation"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingExpense(null)}
                className="w-1/2 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Keep Expense
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteExpense}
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
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-4 sm:p-5 text-slate-100 shadow-2xl">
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
                  min="1"
                  required
                  placeholder="e.g. 500000"
                  value={capitalAmount}
                  onChange={(e) => setCapitalAmount(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Destination Channel</label>
                <select
                  value={capitalMode}
                  onChange={(e) => setCapitalMode(e.target.value as 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET')}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  <option value="CASH_DRAWER">Drawer (Physical Cash)</option>
                  <option value="BANK_UPI">Bank Account</option>
                  <option value="WALLET">Wallet</option>
                </select>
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
                            min="1"
                            step="1"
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
                      placeholder="Total coins"
                      value={coins}
                      onChange={(e) => setCoins(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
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
      />
    </div>
  );
};
