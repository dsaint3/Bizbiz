import React, { useEffect, useMemo, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { MoneyLocation, MoneyTransfer } from '../types';
import {
  ALL_MONEY_LOCATIONS,
  MONEY_LOCATION_LABELS,
  getOwnCashAtLocation,
  roundMoney,
} from '../utils/treasuryMath';
import { formatCurrency } from '../utils/tradingMath';
import { formatTime24h, formatTransferSnapshotLine, sortRecordsNewestFirst } from '../utils/recordsFeed';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
import { LocationHistoryModal } from './LocationHistoryModal';
import {
  X,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRight,
  Landmark,
  Wallet,
  Banknote,
  AlertCircle,
  CheckCircle2,
  History,
  Pencil,
  Trash2,
} from 'lucide-react';

interface MoneyLocationModalProps {
  location: MoneyLocation | null;
  initialMode?: 'SEND' | 'FILL';
  onClose: () => void;
  onOpenHistory?: (loc: MoneyLocation) => void;
}

const LOCATION_STYLES: Record<
  MoneyLocation,
  {
    accentText: string;
    accentBg: string;
    border: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  DRAWER: {
    accentText: 'text-emerald-400',
    accentBg: 'bg-emerald-500/15',
    border: 'border-emerald-500/30',
    Icon: Banknote,
  },
  BANK: {
    accentText: 'text-blue-400',
    accentBg: 'bg-blue-500/15',
    border: 'border-blue-500/30',
    Icon: Landmark,
  },
  WALLET: {
    accentText: 'text-violet-400',
    accentBg: 'bg-violet-500/15',
    border: 'border-violet-500/30',
    Icon: Wallet,
  },
};

export const MoneyLocationModal: React.FC<MoneyLocationModalProps> = ({
  location,
  initialMode = 'SEND',
  onClose,
  onOpenHistory,
}) => {
  const {
    drawerCash,
    bankBalance,
    walletBalance,
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    moneyTransfers,
    moneyLocationHistory,
    transferMoney,
    updateMoneyTransfer,
    deleteMoneyTransfer,
  } = useChili();

  const [mode, setMode] = useState<'SEND' | 'FILL'>(initialMode);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [counterparty, setCounterparty] = useState<MoneyLocation>('BANK');
  const [amountInput, setAmountInput] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

  // Inline Edit & Delete state for Recent Transfers
  const [editingTransfer, setEditingTransfer] = useState<MoneyTransfer | null>(null);
  const [editFrom, setEditFrom] = useState<MoneyLocation>('DRAWER');
  const [editTo, setEditTo] = useState<MoneyLocation>('BANK');
  const [editAmount, setEditAmount] = useState<string>('');
  const [editDate, setEditDate] = useState<string>('');
  const [editDesc, setEditDesc] = useState<string>('');
  const [deletingTransferId, setDeletingTransferId] = useState<string | null>(null);

  const balances: Record<MoneyLocation, number> = {
    DRAWER: drawerCash,
    BANK: bankBalance,
    WALLET: walletBalance,
  };

  useEffect(() => {
    if (!location) return;
    const otherLocations = ALL_MONEY_LOCATIONS.filter((loc) => loc !== location);
    setMode(initialMode);
    setCounterparty(otherLocations[0]);
    setAmountInput('');
    setDescription('');
    setFeedback(null);
    setEditingTransfer(null);
    setDeletingTransferId(null);
    setIsHistoryOpen(false);
  }, [location, initialMode]);

  const relatedTransfers = useMemo(() => {
    if (!location) return [];
    const list = moneyTransfers.filter(
      (t) => t.fromLocation === location || t.toLocation === location
    );
    return sortRecordsNewestFirst(list);
  }, [moneyTransfers, location]);

  const locationHistoryCount = useMemo(() => {
    if (!location) return 0;
    return moneyLocationHistory.filter((e) => e.location === location).length;
  }, [moneyLocationHistory, location]);

  if (!location) return null;

  const otherLocations = ALL_MONEY_LOCATIONS.filter((loc) => loc !== location);
  const safeCounterparty = otherLocations.includes(counterparty)
    ? counterparty
    : otherLocations[0];

  const currentBalance = balances[location];
  const sourceLocation = mode === 'SEND' ? location : safeCounterparty;
  const destinationLocation = mode === 'SEND' ? safeCounterparty : location;
  const maxTransferable = balances[sourceLocation];

  const locationMeta = LOCATION_STYLES[location];
  const LocationIcon = locationMeta.Icon;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const parsedAmount = roundMoney(parseFloat(amountInput) || 0);
    const res = transferMoney(
      sourceLocation,
      destinationLocation,
      parsedAmount,
      description
    );
    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }

    setFeedback({ type: 'success', message: res.message });
    setAmountInput('');
    setDescription('');
  };

  const startEditTransfer = (trf: MoneyTransfer) => {
    setDeletingTransferId(null);
    setEditingTransfer(trf);
    setEditFrom(trf.fromLocation);
    setEditTo(trf.toLocation);
    setEditAmount(String(trf.amount));
    setEditDate(trf.date);
    setEditDesc(trf.description || '');
    setFeedback(null);
  };

  const handleSaveEditTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTransfer) return;
    const amt = roundMoney(parseFloat(editAmount) || 0);
    const res = updateMoneyTransfer({
      id: editingTransfer.id,
      fromLocation: editFrom,
      toLocation: editTo,
      amount: amt,
      description: editDesc,
      date: editDate,
    });
    if (!res.success) {
      setFeedback({ type: 'error', message: res.message });
      return;
    }
    setEditingTransfer(null);
    setFeedback({ type: 'success', message: res.message });
  };

  const handleConfirmDeleteTransfer = (trfId: string) => {
    const res = deleteMoneyTransfer(trfId);
    setDeletingTransferId(null);
    setFeedback({
      type: res.success ? 'success' : 'error',
      message: res.message,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="money-location-modal-title"
    >
      <div
        onFocusCapture={handleFocusCenterScroll}
        className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-4 sm:p-5 text-slate-100 shadow-2xl my-4 space-y-3.5"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-lg ${locationMeta.accentBg} ${locationMeta.border} border flex items-center justify-center shrink-0`}>
              <LocationIcon className={`w-4 h-4 ${locationMeta.accentText}`} />
            </div>
            <h3 id="money-location-modal-title" className="font-bold text-white text-base sm:text-lg">
              {MONEY_LOCATION_LABELS[location]}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="modal-location-history-btn"
              onClick={() => {
                if (onOpenHistory) {
                  onOpenHistory(location);
                } else {
                  setIsHistoryOpen(true);
                }
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <History className={`w-3.5 h-3.5 ${locationMeta.accentText}`} />
              <span>History ({locationHistoryCount})</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close money location dialog"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Live Balance Card */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-4">
          <div>
            <span className="text-xs text-slate-400 block">Current Balance</span>
            <span
              data-testid="modal-location-balance"
              className={`text-2xl font-extrabold font-mono tabular-nums ${locationMeta.accentText}`}
            >
              {formatCurrency(currentBalance)}
            </span>
            {(() => {
              const locLoan = loanCashByLocation[location] || 0;
              const locAdv = buyerAdvanceCashByLocation[location] || 0;
              const locOwn = getOwnCashAtLocation(currentBalance, locLoan, locAdv);
              return (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                  <span className="text-slate-300">
                    Own Cash: <strong className="text-white">{formatCurrency(locOwn)}</strong>
                  </span>
                  <span className={locLoan > 0 ? 'text-amber-300 font-semibold' : 'text-slate-500'}>
                    Loan Money: {formatCurrency(locLoan)}
                  </span>
                  {locAdv > 0 && (
                    <span className="text-cyan-300 font-semibold">
                      Buyer Advance: {formatCurrency(locAdv)}
                    </span>
                  )}
                </div>
              );
            })()}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMode('SEND');
                setFeedback(null);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                mode === 'SEND'
                  ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500 shadow'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('FILL');
                setFeedback(null);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                mode === 'FILL'
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 shadow'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Fill</span>
            </button>
          </div>
        </div>

        {/* Send / Fill Transfer Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="bg-slate-800/40 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-300 flex items-center justify-between gap-2">
            <span className="font-semibold text-white">
              {MONEY_LOCATION_LABELS[sourceLocation]}
            </span>
            <ArrowRight className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold text-white">
              {MONEY_LOCATION_LABELS[destinationLocation]}
            </span>
          </div>

          <div>
            <label
              htmlFor="location-counterparty-select"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              {mode === 'SEND'
                ? `Destination (From ${MONEY_LOCATION_LABELS[location]})`
                : `Source (Fill ${MONEY_LOCATION_LABELS[location]})`}
            </label>
            <select
              id="location-counterparty-select"
              value={safeCounterparty}
              onChange={(e) => {
                setCounterparty(e.target.value as MoneyLocation);
                setFeedback(null);
              }}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              {otherLocations.map((loc) => {
                const locTotal = balances[loc];
                const locLoan = loanCashByLocation[loc] || 0;
                const locAdv = buyerAdvanceCashByLocation[loc] || 0;
                const locOwn = getOwnCashAtLocation(locTotal, locLoan, locAdv);
                return (
                  <option key={loc} value={loc}>
                    {MONEY_LOCATION_LABELS[loc]} (Total: {formatCurrency(locTotal)} · Own: {formatCurrency(locOwn)} · Loan: {formatCurrency(locLoan)}{locAdv > 0 ? ` · Adv: ${formatCurrency(locAdv)}` : ''})
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="location-transfer-amount"
                className="block text-xs font-medium text-slate-300"
              >
                Amount (Rs.) *
              </label>
              <span className="text-[11px] text-slate-400 font-mono">
                Max: {formatCurrency(maxTransferable)}
              </span>
            </div>
            <input
              id="location-transfer-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              required
              placeholder="e.g. 25000"
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                setFeedback(null);
              }}
              className="w-full px-3 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="location-transfer-desc"
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Description (Optional)
            </label>
            <input
              id="location-transfer-desc"
              type="text"
              placeholder={
                mode === 'SEND'
                  ? `e.g. Moving cash from ${MONEY_LOCATION_LABELS[location]} to ${MONEY_LOCATION_LABELS[safeCounterparty]}`
                  : `e.g. Topping up ${MONEY_LOCATION_LABELS[location]} from ${MONEY_LOCATION_LABELS[safeCounterparty]}`
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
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

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              className={`w-2/3 py-2.5 rounded-lg text-xs font-bold text-white transition-colors cursor-pointer shadow ${
                mode === 'SEND'
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {mode === 'SEND'
                ? `Confirm Send to ${MONEY_LOCATION_LABELS[destinationLocation]}`
                : `Confirm Fill from ${MONEY_LOCATION_LABELS[sourceLocation]}`}
            </button>
          </div>
        </form>

        {/* Inline Edit Transfer Panel */}
        {editingTransfer && (
          <form
            onSubmit={handleSaveEditTransfer}
            className="p-3 bg-slate-950 border border-cyan-700/60 rounded-xl space-y-2.5"
          >
            <div className="flex items-center justify-between text-xs font-bold text-cyan-300">
              <span>Edit Transfer</span>
              <button
                type="button"
                onClick={() => setEditingTransfer(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Edit transfer source"
                value={editFrom}
                onChange={(e) => setEditFrom(e.target.value as MoneyLocation)}
                className="px-2 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
              >
                {ALL_MONEY_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    From: {MONEY_LOCATION_LABELS[loc]}
                  </option>
                ))}
              </select>
              <select
                aria-label="Edit transfer destination"
                value={editTo}
                onChange={(e) => setEditTo(e.target.value as MoneyLocation)}
                className="px-2 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
              >
                {ALL_MONEY_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    To: {MONEY_LOCATION_LABELS[loc]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                required
                aria-label="Edit transfer amount"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono"
              />
              <input
                type="date"
                required
                aria-label="Edit transfer date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono"
              />
            </div>
            <input
              type="text"
              placeholder="Description"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTransfer(null)}
                className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold cursor-pointer"
              >
                Save Transfer
              </button>
            </div>
          </form>
        )}

        {/* Recent Transfers Involving This Location */}
        <div className="pt-3 border-t border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-slate-400" />
              <span>Recent {MONEY_LOCATION_LABELS[location]} Transfers</span>
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              {relatedTransfers.length} total
            </span>
          </div>

          {relatedTransfers.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              No transfers involving {MONEY_LOCATION_LABELS[location]} recorded yet.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {relatedTransfers.slice(0, 8).map((trf) => {
                const isSent = trf.fromLocation === location;
                const time24 = formatTime24h(trf);
                const isConfirmingDelete = deletingTransferId === trf.id;
                const snapshotLine = formatTransferSnapshotLine(trf);

                return (
                  <div
                    key={trf.id}
                    className="bg-slate-950/70 border border-slate-800/80 rounded-lg px-3 py-2 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-200 truncate">
                          {isSent
                            ? `Sent to ${MONEY_LOCATION_LABELS[trf.toLocation]}`
                            : `Filled from ${MONEY_LOCATION_LABELS[trf.fromLocation]}`}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono truncate">
                          {trf.date}
                          {time24 ? ` · ${time24}` : ''}
                          {trf.description ? ` — ${trf.description}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`font-mono font-bold ${
                            isSent ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {isSent ? '-' : '+'}
                          {formatCurrency(trf.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditTransfer(trf)}
                          aria-label={`Edit transfer ${trf.id}`}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeletingTransferId(isConfirmingDelete ? null : trf.id)
                          }
                          aria-label={`Delete transfer ${trf.id}`}
                          className="p-1 rounded bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {snapshotLine && (
                      <div
                        data-testid={`transfer-modal-snapshot-${trf.id}`}
                        className="text-[11px] font-mono text-cyan-300/95 bg-cyan-950/30 border border-cyan-900/50 rounded px-2 py-0.5 break-words"
                      >
                        {snapshotLine}
                      </div>
                    )}

                    {isConfirmingDelete && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-[11px]">
                        <span className="text-rose-300">Reverse &amp; delete transfer?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDeletingTransferId(null)}
                            className="px-2 py-0.5 bg-slate-800 text-slate-300 rounded cursor-pointer"
                          >
                            Keep
                          </button>
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteTransfer(trf.id)}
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
          )}
        </div>
      </div>

      {!onOpenHistory && (
        <LocationHistoryModal
          isOpen={isHistoryOpen}
          initialLocation={location}
          onClose={() => setIsHistoryOpen(false)}
        />
      )}
    </div>
  );
};
