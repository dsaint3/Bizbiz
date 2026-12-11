import React, { useEffect, useMemo, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerAdvanceRecord, MoneyLocation } from '../types';
import { formatCurrency } from '../utils/tradingMath';
import { ALL_MONEY_LOCATIONS, MONEY_LOCATION_LABELS, roundMoney } from '../utils/treasuryMath';
import { formatTime24h, sortRecordsNewestFirst } from '../utils/recordsFeed';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
import {
  X,
  PlusCircle,
  CheckCircle2,
  AlertCircle,
  Pencil,
  Trash2,
  Briefcase,
  History,
  UserCheck,
  Banknote,
  Landmark,
  Wallet,
} from 'lucide-react';

interface BuyerAdvanceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BuyerAdvanceModal: React.FC<BuyerAdvanceModalProps> = ({ isOpen, onClose }) => {
  const {
    buyerAdvances,
    buyerAdvanceMovements,
    buyerAdvanceCashByLocation,
    unspentBuyerAdvances,
    buyersDirectory,
    todayDate,
    createBuyerAdvance,
    updateBuyerAdvance,
    deleteBuyerAdvance,
  } = useChili();

  const [isNewOpen, setIsNewOpen] = useState(false);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [amountInput, setAmountInput] = useState('');
  // Explicit empty location default — user MUST choose Drawer, Bank, or Wallet
  const [location, setLocation] = useState<MoneyLocation | ''>('');
  const [date, setDate] = useState(todayDate);
  const [notes, setNotes] = useState('');

  // Edit / Delete inline state
  const [editingAdv, setEditingAdv] = useState<BuyerAdvanceRecord | null>(null);
  const [editBuyerName, setEditBuyerName] = useState('');
  const [editBuyerPhone, setEditBuyerPhone] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editLocation, setEditLocation] = useState<MoneyLocation | ''>('');
  const [editDate, setEditDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [deletingAdvId, setDeletingAdvId] = useState<string | null>(null);
  const [expandedAdvId, setExpandedAdvId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      setDate(todayDate);
    }
  }, [isOpen, todayDate]);

  const sortedAdvances = useMemo(
    () => sortRecordsNewestFirst(buyerAdvances || []),
    [buyerAdvances]
  );

  const knownBuyers = useMemo(() => {
    return (buyersDirectory || []).slice(0, 12);
  }, [buyersDirectory]);

  const summary = useMemo(() => {
    const active = (buyerAdvances || []).filter((a) => a.status !== 'SETTLED');
    const totalOriginal = (buyerAdvances || []).reduce((acc, a) => acc + (a.originalAmount || 0), 0);
    const totalSpentOnStock = (buyerAdvances || []).reduce(
      (acc, a) => acc + (a.cashSpentOnPurchases || 0),
      0
    );
    const totalWorkedOff = (buyerAdvances || []).reduce(
      (acc, a) => acc + (a.deliveredBilledAmount || 0),
      0
    );
    return {
      activeCount: active.length,
      totalOriginal: roundMoney(totalOriginal),
      totalSpentOnStock: roundMoney(totalSpentOnStock),
      totalWorkedOff: roundMoney(totalWorkedOff),
    };
  }, [buyerAdvances]);

  if (!isOpen) return null;

  const resetNewForm = () => {
    setBuyerName('');
    setBuyerPhone('');
    setAmountInput('');
    setLocation('');
    setDate(todayDate);
    setNotes('');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmedName = buyerName.trim();
    if (!trimmedName) {
      setFeedback({ type: 'error', message: 'Please enter the buyer name.' });
      return;
    }
    const amt = roundMoney(parseFloat(amountInput) || 0);
    if (amt <= 0) {
      setFeedback({ type: 'error', message: 'Advance amount must be greater than zero.' });
      return;
    }
    if (!location) {
      setFeedback({
        type: 'error',
        message: 'Please select which location received this advance (Drawer, Bank, or Wallet).',
      });
      return;
    }

    const res = createBuyerAdvance({
      buyerName: trimmedName,
      buyerPhone: buyerPhone.trim() || undefined,
      amount: amt,
      location,
      date,
      notes: notes.trim() || undefined,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    resetNewForm();
    setIsNewOpen(false);
  };

  const startEdit = (adv: BuyerAdvanceRecord) => {
    setDeletingAdvId(null);
    setEditingAdv(adv);
    setEditBuyerName(adv.buyerName);
    setEditBuyerPhone(adv.buyerPhone || '');
    setEditAmount(String(adv.originalAmount));
    setEditLocation(adv.location);
    setEditDate(adv.date);
    setEditNotes(adv.notes || '');
    setFeedback(null);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdv) return;
    setFeedback(null);
    const trimmedName = editBuyerName.trim();
    const amt = roundMoney(parseFloat(editAmount) || 0);
    if (!trimmedName) {
      setFeedback({ type: 'error', message: 'Buyer name is required.' });
      return;
    }
    if (amt <= 0) {
      setFeedback({ type: 'error', message: 'Advance amount must be greater than zero.' });
      return;
    }
    if (!editLocation) {
      setFeedback({ type: 'error', message: 'Please select a location.' });
      return;
    }

    const res = updateBuyerAdvance({
      id: editingAdv.id,
      buyerName: trimmedName,
      buyerPhone: editBuyerPhone.trim() || undefined,
      originalAmount: amt,
      location: editLocation,
      date: editDate,
      notes: editNotes.trim() || undefined,
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }
    setEditingAdv(null);
    setFeedback({ type: 'success', message: res.message });
  };

  const handleConfirmDelete = (id: string) => {
    const res = deleteBuyerAdvance(id);
    setDeletingAdvId(null);
    setFeedback({
      type: res.success ? 'success' : 'error',
      message: res.message,
    });
  };

  const renderLocationButtons = (
    selected: MoneyLocation | '',
    onSelect: (loc: MoneyLocation) => void
  ) => (
    <div className="grid grid-cols-3 gap-2">
      {ALL_MONEY_LOCATIONS.map((loc) => {
        const isActive = selected === loc;
        const Icon = loc === 'DRAWER' ? Banknote : loc === 'BANK' ? Landmark : Wallet;
        return (
          <button
            key={loc}
            type="button"
            data-testid={`buyer-advance-loc-${loc}`}
            onClick={() => onSelect(loc)}
            className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
              isActive
                ? 'bg-cyan-950/70 border-cyan-400 text-white shadow-sm'
                : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Icon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">{MONEY_LOCATION_LABELS[loc]}</span>
            </div>
            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
              Held: {formatCurrency(buyerAdvanceCashByLocation[loc] || 0)}
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="buyer-advance-modal-title"
    >
      <div
        onFocusCapture={handleFocusCenterScroll}
        className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full p-4 sm:p-5 text-slate-100 shadow-2xl my-4 space-y-4 max-h-[92vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center shrink-0">
              <Briefcase className="w-4 h-4 text-cyan-400" />
            </div>
            <div>
              <h3 id="buyer-advance-modal-title" className="font-bold text-white text-base sm:text-lg">
                Buyer Advance Funds
              </h3>
              <p className="text-[11px] text-slate-400">
                Earmarked buyer prepayments used to buy stock &amp; worked off on Rs. 0 delivery bills
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close buyer advance modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5">
            <span className="text-[10px] text-slate-400 uppercase block">Total Received</span>
            <span className="text-sm font-bold text-white font-mono tabular-nums">
              {formatCurrency(summary.totalOriginal)}
            </span>
          </div>
          <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5">
            <span className="text-[10px] text-slate-400 uppercase block">Spent on Stock</span>
            <span className="text-sm font-bold text-amber-300 font-mono tabular-nums">
              {formatCurrency(summary.totalSpentOnStock)}
            </span>
          </div>
          <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5">
            <span className="text-[10px] text-slate-400 uppercase block">Worked Off Bills</span>
            <span className="text-sm font-bold text-emerald-300 font-mono tabular-nums">
              {formatCurrency(summary.totalWorkedOff)}
            </span>
          </div>
          <div className="bg-cyan-950/35 border border-cyan-700/50 rounded-lg p-2.5">
            <span className="text-[10px] text-cyan-300 uppercase block">
              Earmarked Unspent Cash
            </span>
            <span
              data-testid="buyer-advance-total-unspent"
              className="text-sm font-bold text-cyan-200 font-mono tabular-nums"
            >
              {formatCurrency(unspentBuyerAdvances)}
            </span>
          </div>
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

        {/* Record New Buyer Advance Button / Form */}
        {!isNewOpen ? (
          <button
            type="button"
            data-testid="open-new-buyer-advance-btn"
            onClick={() => {
              setIsNewOpen(true);
              setEditingAdv(null);
              setFeedback(null);
            }}
            className="w-full py-2.5 px-4 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Record New Buyer Advance Deposit</span>
          </button>
        ) : (
          <form
            onSubmit={handleCreateSubmit}
            data-testid="new-buyer-advance-form"
            className="p-3.5 bg-slate-950/80 border border-cyan-600/50 rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                New Buyer Advance
              </span>
              <button
                type="button"
                aria-label="Close new buyer advance form"
                onClick={() => setIsNewOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {knownBuyers.length > 0 && (
              <div>
                <span className="block text-[11px] text-slate-400 mb-1">
                  Quick-pick Existing Buyer
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {knownBuyers.map((b) => (
                    <button
                      key={`${b.name}-${b.phone}`}
                      type="button"
                      onClick={() => {
                        setBuyerName(b.name);
                        setBuyerPhone(b.phone || '');
                      }}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <UserCheck className="w-3 h-3 text-cyan-400" />
                      <span>{b.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Buyer Name *
                </label>
                <input
                  type="text"
                  required
                  data-testid="buyer-advance-name-input"
                  placeholder="e.g. Nimal Traders"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Phone (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 0771234567"
                  value={buyerPhone}
                  onChange={(e) => setBuyerPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Advance Amount (Rs.) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  required
                  data-testid="buyer-advance-amount-input"
                  placeholder="e.g. 100000"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Deposit Date *
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Where Was This Advance Received? * (Select one)
              </span>
              {renderLocationButtons(location, (loc) => {
                setLocation(loc);
                setFeedback(null);
              })}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Notes (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Advance for buying Wanni dry chillies"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setIsNewOpen(false)}
                className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="save-buyer-advance-btn"
                className="w-2/3 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Save Buyer Advance
              </button>
            </div>
          </form>
        )}

        {/* Inline Edit Form */}
        {editingAdv && (
          <form
            onSubmit={handleEditSubmit}
            className="p-3.5 bg-slate-950 border border-emerald-600/60 rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between text-xs font-bold text-emerald-300">
              <span>Edit Buyer Advance ({editingAdv.buyerName})</span>
              <button
                type="button"
                aria-label="Close edit buyer advance form"
                onClick={() => setEditingAdv(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                aria-label="Edit buyer name"
                value={editBuyerName}
                onChange={(e) => setEditBuyerName(e.target.value)}
                className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
              />
              <input
                type="text"
                aria-label="Edit buyer phone"
                placeholder="Phone"
                value={editBuyerPhone}
                onChange={(e) => setEditBuyerPhone(e.target.value)}
                className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
              />
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                required
                aria-label="Edit advance amount"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
              />
              <input
                type="date"
                required
                aria-label="Edit advance date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
              />
            </div>
            <div>
              <span className="block text-[11px] text-slate-400 mb-1">Location Held</span>
              {renderLocationButtons(editLocation, (loc) => setEditLocation(loc))}
            </div>
            <input
              type="text"
              placeholder="Notes"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingAdv(null)}
                className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}

        {/* Buyer Advance Cards */}
        <div className="space-y-3" data-testid="buyer-advances-list">
          {sortedAdvances.length === 0 ? (
            <div className="py-8 px-4 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl">
              No buyer advances recorded yet. Use this when a buyer deposits cash ahead of stock
              purchases &amp; deliveries.
            </div>
          ) : (
            sortedAdvances.map((adv) => {
              const remPurchaseCash = roundMoney(
                typeof adv.remainingPurchaseCash === 'number'
                  ? adv.remainingPurchaseCash
                  : Math.max(0, adv.originalAmount - (adv.cashSpentOnPurchases || 0))
              );
              const remDeliveryBalance = roundMoney(
                typeof adv.remainingDeliveryBalance === 'number'
                  ? adv.remainingDeliveryBalance
                  : Math.max(
                      0,
                      adv.originalAmount - (adv.deliveredBilledAmount || 0) - (adv.refundedAmount || 0)
                    )
              );
              const isSettled = adv.status === 'SETTLED';
              const movements = (buyerAdvanceMovements || []).filter(
                (m) => m.advanceId === adv.id
              );
              const isExpanded = expandedAdvId === adv.id;
              const isConfirmingDelete = deletingAdvId === adv.id;

              return (
                <div
                  key={adv.id}
                  data-testid={`buyer-advance-card-${adv.id}`}
                  className={`bg-slate-950/70 border rounded-xl p-3.5 space-y-2.5 ${
                    isSettled ? 'border-slate-800 opacity-85' : 'border-cyan-700/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="text-sm font-bold text-white">{adv.buyerName}</span>
                        {adv.buyerPhone && (
                          <span className="text-[11px] font-mono text-slate-400">
                            {adv.buyerPhone}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase border ${
                            isSettled
                              ? 'bg-emerald-950/70 border-emerald-700/60 text-emerald-300'
                              : 'bg-cyan-950/70 border-cyan-700/60 text-cyan-300'
                          }`}
                        >
                          {isSettled ? 'Settled' : 'Active'}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                          Held in {MONEY_LOCATION_LABELS[adv.location]}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                        {adv.date}
                        {adv.notes ? ` · ${adv.notes}` : ''}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-[10px] text-slate-400 block">Original Advance</span>
                      <span className="text-base font-bold text-white font-mono tabular-nums">
                        {formatCurrency(adv.originalAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Two Progress Tracks: Purchase Cash vs Delivery Work-off */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Used to Buy Stock:</span>
                        <span className="font-mono font-semibold text-amber-300">
                          {formatCurrency(adv.cashSpentOnPurchases || 0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-300 font-medium">Remaining Purchase Cash:</span>
                        <span
                          data-testid={`adv-rem-cash-${adv.id}`}
                          className="font-mono font-bold text-cyan-300"
                        >
                          {formatCurrency(remPurchaseCash)}
                        </span>
                      </div>
                    </div>

                    <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Worked Off via Bills:</span>
                        <span className="font-mono font-semibold text-emerald-300">
                          {formatCurrency(adv.deliveredBilledAmount || 0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-300 font-medium">Remaining Delivery Bal:</span>
                        <span
                          data-testid={`adv-rem-delivery-${adv.id}`}
                          className="font-mono font-bold text-white"
                        >
                          {formatCurrency(remDeliveryBalance)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => setExpandedAdvId(isExpanded ? null : adv.id)}
                      className="text-[11px] font-semibold text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>
                        {isExpanded ? 'Hide' : 'Show'} History ({movements.length})
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(adv)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingAdvId(isConfirmingDelete ? null : adv.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-950/50 hover:bg-rose-900/70 border border-rose-800/60 text-xs font-semibold text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {isConfirmingDelete && (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-rose-950/50 border border-rose-800/70 text-xs">
                      <span className="text-rose-200">
                        Reverse &amp; delete this buyer advance?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDeletingAdvId(null)}
                          className="px-2.5 py-1 rounded bg-slate-800 text-slate-200 cursor-pointer"
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(adv.id)}
                          className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                      </div>
                    </div>
                  )}

                  {isExpanded && movements.length > 0 && (
                    <div className="space-y-1.5 pt-1 max-h-40 overflow-y-auto">
                      {movements.map((mov) => {
                        const t24 = formatTime24h(mov);
                        return (
                          <div
                            key={mov.id}
                            className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="text-slate-200 font-medium block truncate">
                                {mov.notes || mov.kind}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500">
                                {mov.date}
                                {t24 ? ` · ${t24}` : ''}
                                {mov.location ? ` · ${MONEY_LOCATION_LABELS[mov.location]}` : ''}
                              </span>
                            </div>
                            <span className="font-mono font-bold text-cyan-300 shrink-0">
                              {formatCurrency(mov.amount)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
