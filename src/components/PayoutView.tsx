import React, { useState, useEffect, useRef } from 'react';
import { useChili } from '../context/ChiliContext';
import { MoneyLocation, ProfitPayout } from '../types';
import {
  ALL_MONEY_LOCATIONS,
  MONEY_LOCATION_LABELS,
} from '../utils/treasuryMath';
import { formatCurrency } from '../utils/tradingMath';
import {
  HandCoins,
  TrendingUp,
  Wallet,
  AlertCircle,
  CheckCircle2,
  Pencil,
  Trash2,
  X,
  Calendar,
  Landmark,
  Banknote,
  ShieldCheck,
} from 'lucide-react';

export const PayoutView: React.FC = () => {
  const {
    drawerCash,
    bankBalance,
    walletBalance,
    totalEarnedNetProfit,
    totalPaidOut,
    availableRetainedProfit,
    profitPayouts,
    todayDate,
    recordProfitPayout,
    updateProfitPayout,
    deleteProfitPayout,
  } = useChili();

  const balances: Record<MoneyLocation, number> = {
    DRAWER: drawerCash,
    BANK: bankBalance,
    WALLET: walletBalance,
  };

  const prevTodayRef = useRef(todayDate);
  // Create form state
  const [location, setLocation] = useState<MoneyLocation>('DRAWER');
  const [amountInput, setAmountInput] = useState<string>('');
  const [date, setDate] = useState<string>(todayDate);
  const [description, setDescription] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

  useEffect(() => {
    if (prevTodayRef.current !== todayDate) {
      setDate((prev) => (prev === prevTodayRef.current ? todayDate : prev));
      prevTodayRef.current = todayDate;
    }
  }, [todayDate]);

  // Edit modal state
  const [editingPayout, setEditingPayout] = useState<ProfitPayout | null>(null);
  const [editLocation, setEditLocation] = useState<MoneyLocation>('DRAWER');
  const [editAmountInput, setEditAmountInput] = useState<string>('');
  const [editDate, setEditDate] = useState<string>(todayDate);
  const [editDescription, setEditDescription] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [deletingPayout, setDeletingPayout] = useState<ProfitPayout | null>(null);

  const eligibleProfit = Math.max(0, availableRetainedProfit);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const amount = Math.round(parseFloat(amountInput) || 0);
    const res = recordProfitPayout({
      location,
      amount,
      date,
      description,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setAmountInput('');
    setDescription('');
  };

  const openEditModal = (payout: ProfitPayout) => {
    setEditingPayout(payout);
    setEditLocation(payout.location);
    setEditAmountInput(String(payout.amount));
    setEditDate(payout.date);
    setEditDescription(payout.description || '');
    setEditError(null);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayout) return;
    setEditError(null);
    const amount = Math.round(parseFloat(editAmountInput) || 0);
    const res = updateProfitPayout({
      id: editingPayout.id,
      location: editLocation,
      amount,
      date: editDate,
      description: editDescription,
    });

    if (!res.success) {
      setEditError(res.message);
      return;
    }

    setEditingPayout(null);
    setFeedback({ type: 'success', message: res.message });
  };

  const handleConfirmDelete = () => {
    if (!deletingPayout) return;
    const res = deleteProfitPayout(deletingPayout.id);
    setDeletingPayout(null);
    setFeedback({
      type: res.success ? 'success' : 'error',
      message: res.message,
    });
  };

  const renderLocationBadge = (loc: MoneyLocation) => {
    if (loc === 'DRAWER') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
          <Banknote className="w-3 h-3" />
          Drawer
        </span>
      );
    }
    if (loc === 'BANK') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[11px] font-semibold">
          <Landmark className="w-3 h-3" />
          Bank Account
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30 text-[11px] font-semibold">
        <Wallet className="w-3 h-3" />
        Wallet
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <HandCoins className="w-6 h-6 text-amber-400" />
            <h1 className="text-2xl font-bold text-white tracking-tight">Owner Profit Payouts</h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Withdraw earned business profits for personal use. Working capital and operating expenses remain protected.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Strict Earned-Profit Guard Active</span>
        </div>
      </div>

      {/* Profit & Cash Guard Summary KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-emerald-500/30 rounded-xl p-4 shadow">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Available Retained Profit</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div
            data-testid="available-retained-profit"
            className={`text-2xl font-extrabold font-mono mt-1 tabular-nums ${
              availableRetainedProfit > 0 ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {formatCurrency(eligibleProfit)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Maximum eligible for withdrawal right now
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Paid Out</span>
            <HandCoins className="w-4 h-4 text-amber-400" />
          </div>
          <div
            data-testid="total-paid-out"
            className="text-2xl font-extrabold text-amber-400 font-mono mt-1 tabular-nums"
          >
            {formatCurrency(totalPaidOut)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Across {profitPayouts.length} payout{profitPayouts.length === 1 ? '' : 's'} taken home
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Earned Net Profit</span>
            <ShieldCheck className="w-4 h-4 text-blue-400" />
          </div>
          <div
            data-testid="total-earned-net-profit"
            className="text-2xl font-extrabold text-white font-mono mt-1 tabular-nums"
          >
            {formatCurrency(totalEarnedNetProfit)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Historical trading profit (unaffected by payouts)
          </p>
        </div>
      </div>

      {/* Location Cash Balances Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {ALL_MONEY_LOCATIONS.map((loc) => (
          <div
            key={loc}
            className="bg-slate-900/70 border border-slate-800 rounded-lg px-4 py-3 flex items-center justify-between"
          >
            <div>
              <span className="text-[11px] text-slate-400 block">
                {MONEY_LOCATION_LABELS[loc]} Cash Available
              </span>
              <span
                data-testid={`payout-cash-${loc}`}
                className="text-base font-bold font-mono text-white tabular-nums"
              >
                {formatCurrency(balances[loc])}
              </span>
            </div>
            {renderLocationBadge(loc)}
          </div>
        ))}
      </div>

      {/* Main Content Split: Record Payout Form + Payout History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Record New Payout Form */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow">
          <h2 className="text-base font-bold text-white flex items-center gap-2 pb-3 border-b border-slate-800">
            <HandCoins className="w-4 h-4 text-amber-400" />
            <span>Record New Payout</span>
          </h2>

          <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="payout-location-select"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Cash Location *
              </label>
              <select
                id="payout-location-select"
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value as MoneyLocation);
                  setFeedback(null);
                }}
                className="w-full px-3 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400 cursor-pointer"
              >
                {ALL_MONEY_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {MONEY_LOCATION_LABELS[loc]} ({formatCurrency(balances[loc])})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-400 mt-1">
                Selected location cash: <strong className="font-mono text-slate-200">{formatCurrency(balances[location])}</strong> · Eligible profit: <strong className="font-mono text-emerald-400">{formatCurrency(eligibleProfit)}</strong>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="payout-amount-input"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Payout Amount (Rs.) *
                </label>
                <input
                  id="payout-amount-input"
                  type="number"
                  min="1"
                  step="1"
                  required
                  placeholder="e.g. 10000"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setFeedback(null);
                  }}
                  className="w-full px-3 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label
                  htmlFor="payout-date-input"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Date *
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    id="payout-date-input"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="payout-description-input"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Description (Optional)
              </label>
              <input
                id="payout-description-input"
                type="text"
                placeholder="e.g. Owner monthly home expenses"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            {feedback && (
              <div
                role="alert"
                className={`p-3 rounded-lg text-xs flex items-start gap-2 border ${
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

            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm rounded-lg transition-colors cursor-pointer shadow"
            >
              Record Profit Payout
            </button>
          </form>
        </div>

        {/* Complete Payout History */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white">Payout History</h2>
              <p className="text-xs text-slate-400">
                Complete log of profit withdrawals with instant edit and delete reversal
              </p>
            </div>
            <span className="text-xs font-mono px-2.5 py-1 rounded bg-slate-800 text-amber-300 font-semibold whitespace-nowrap shrink-0">
              Total: {formatCurrency(totalPaidOut)}
            </span>
          </div>

          {profitPayouts.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-sm">
              No profit payouts recorded yet. Use the form on the left to record your first owner profit withdrawal.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-3">Date & Time</th>
                      <th className="px-4 py-3">Location</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {profitPayouts.map((payout) => (
                      <tr key={payout.id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3 font-mono whitespace-nowrap">
                          <div className="text-white font-semibold">{payout.date}</div>
                          <div className="text-[10px] text-slate-500">{payout.time}</div>
                        </td>
                        <td className="px-4 py-3">{renderLocationBadge(payout.location)}</td>
                        <td className="px-4 py-3 text-slate-300">
                          {payout.description || (
                            <span className="text-slate-500 italic">No description</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-amber-400 whitespace-nowrap">
                          {formatCurrency(payout.amount)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(payout)}
                              aria-label={`Edit payout ${payout.id}`}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3 text-emerald-400" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingPayout(payout)}
                              aria-label={`Delete payout ${payout.id}`}
                              className="px-2 py-1 rounded bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-800/70 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3 text-rose-400" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-800">
                {profitPayouts.map((payout) => (
                  <div key={payout.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-mono text-white font-semibold">
                          {payout.date} <span className="text-slate-500">· {payout.time}</span>
                        </div>
                        <div className="mt-1">{renderLocationBadge(payout.location)}</div>
                      </div>
                      <div className="text-base font-extrabold font-mono text-amber-400">
                        {formatCurrency(payout.amount)}
                      </div>
                    </div>
                    <p className="text-xs text-slate-300">
                      {payout.description || (
                        <span className="text-slate-500 italic">No description</span>
                      )}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(payout)}
                        className="flex-1 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingPayout(payout)}
                        className="flex-1 py-1.5 rounded bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-800/70 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Edit Payout Modal */}
      {editingPayout && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-payout-modal-title"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 id="edit-payout-modal-title" className="font-bold text-white text-base">
                Edit Profit Payout
              </h3>
              <button
                type="button"
                onClick={() => setEditingPayout(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs text-slate-300">
              Saving reverses the original{' '}
              <strong className="text-amber-300 font-mono">
                {formatCurrency(editingPayout.amount)}
              </strong>{' '}
              from <strong>{MONEY_LOCATION_LABELS[editingPayout.location]}</strong> back to cash and retained profit before applying the updated payout.
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="edit-payout-location"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Source Cash Location *
                </label>
                <select
                  id="edit-payout-location"
                  value={editLocation}
                  onChange={(e) => {
                    setEditLocation(e.target.value as MoneyLocation);
                    setEditError(null);
                  }}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  {ALL_MONEY_LOCATIONS.map((loc) => {
                    const effectiveAvailable =
                      loc === editingPayout.location
                        ? balances[loc] + editingPayout.amount
                        : balances[loc];
                    return (
                      <option key={loc} value={loc}>
                        {MONEY_LOCATION_LABELS[loc]} (After reversal: {formatCurrency(effectiveAvailable)})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-payout-amount"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Amount (Rs.) *
                </label>
                <input
                  id="edit-payout-amount"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={editAmountInput}
                  onChange={(e) => {
                    setEditAmountInput(e.target.value);
                    setEditError(null);
                  }}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-payout-date"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Date *
                </label>
                <input
                  id="edit-payout-date"
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-payout-description"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Description
                </label>
                <input
                  id="edit-payout-description"
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Optional note"
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              {editError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingPayout(null)}
                  className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Payout Confirmation Modal */}
      {deletingPayout && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-payout-modal-title"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 id="delete-payout-modal-title" className="font-bold text-white text-base">
                Delete Profit Payout?
              </h3>
              <button
                type="button"
                onClick={() => setDeletingPayout(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to delete this{' '}
              <strong className="text-amber-400 font-mono">
                {formatCurrency(deletingPayout.amount)}
              </strong>{' '}
              payout from{' '}
              <strong>{MONEY_LOCATION_LABELS[deletingPayout.location]}</strong> ({deletingPayout.date})?
            </p>

            <div className="bg-emerald-950/30 border border-emerald-800/50 rounded-lg p-3 text-xs text-emerald-200">
              Deleting this payout will automatically restore{' '}
              <strong className="font-mono">{formatCurrency(deletingPayout.amount)}</strong> back to{' '}
              <strong>{MONEY_LOCATION_LABELS[deletingPayout.location]}</strong> and to{' '}
              <strong>Available Retained Profit</strong>.
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingPayout(null)}
                className="w-1/2 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="w-1/2 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
