import React, { useEffect, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { MoneyLocation } from '../types';
import {
  ALL_MONEY_LOCATIONS,
  MONEY_LOCATION_LABELS,
} from '../utils/treasuryMath';
import { formatCurrency } from '../utils/tradingMath';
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
} from 'lucide-react';

interface MoneyLocationModalProps {
  location: MoneyLocation | null;
  initialMode?: 'SEND' | 'FILL';
  onClose: () => void;
}

const LOCATION_STYLES: Record<
  MoneyLocation,
  {
    accentText: string;
    accentBg: string;
    border: string;
    subtitle: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  DRAWER: {
    accentText: 'text-emerald-400',
    accentBg: 'bg-emerald-500/15',
    border: 'border-emerald-500/30',
    subtitle: 'Physical currency drawer in store',
    Icon: Banknote,
  },
  BANK: {
    accentText: 'text-blue-400',
    accentBg: 'bg-blue-500/15',
    border: 'border-blue-500/30',
    subtitle: 'Bank account & online transfers',
    Icon: Landmark,
  },
  WALLET: {
    accentText: 'text-violet-400',
    accentBg: 'bg-violet-500/15',
    border: 'border-violet-500/30',
    subtitle: 'Cash-in-hand / personal business wallet',
    Icon: Wallet,
  },
};

export const MoneyLocationModal: React.FC<MoneyLocationModalProps> = ({
  location,
  initialMode = 'SEND',
  onClose,
}) => {
  const {
    drawerCash,
    bankBalance,
    walletBalance,
    moneyTransfers,
    transferMoney,
  } = useChili();

  const [mode, setMode] = useState<'SEND' | 'FILL'>(initialMode);
  const [counterparty, setCounterparty] = useState<MoneyLocation>('BANK');
  const [amountInput, setAmountInput] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null
  );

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
  }, [location, initialMode]);

  if (!location) return null;

  const otherLocations = ALL_MONEY_LOCATIONS.filter((loc) => loc !== location);
  const safeCounterparty = otherLocations.includes(counterparty)
    ? counterparty
    : otherLocations[0];

  const currentBalance = balances[location];
  const counterpartyBalance = balances[safeCounterparty];
  const sourceLocation = mode === 'SEND' ? location : safeCounterparty;
  const destinationLocation = mode === 'SEND' ? safeCounterparty : location;
  const maxTransferable = balances[sourceLocation];

  const locationMeta = LOCATION_STYLES[location];
  const LocationIcon = locationMeta.Icon;

  const relatedTransfers = moneyTransfers.filter(
    (t) => t.fromLocation === location || t.toLocation === location
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const parsedAmount = Math.round(parseFloat(amountInput) || 0);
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

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="money-location-modal-title"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-5 sm:p-6 text-slate-100 shadow-2xl my-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg ${locationMeta.accentBg} ${locationMeta.border} border flex items-center justify-center shrink-0`}>
              <LocationIcon className={`w-5 h-5 ${locationMeta.accentText}`} />
            </div>
            <div>
              <h3 id="money-location-modal-title" className="font-bold text-white text-base sm:text-lg">
                {MONEY_LOCATION_LABELS[location]}
              </h3>
              <p className="text-xs text-slate-400">{locationMeta.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close money location dialog"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Balance Card */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4">
          <div>
            <span className="text-xs text-slate-400 block">Current Balance</span>
            <span
              data-testid="modal-location-balance"
              className={`text-2xl font-extrabold font-mono tabular-nums ${locationMeta.accentText}`}
            >
              {formatCurrency(currentBalance)}
            </span>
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
        <form onSubmit={handleSubmit} className="space-y-4">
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
                ? `Destination (Send from ${MONEY_LOCATION_LABELS[location]} to)`
                : `Source (Fill ${MONEY_LOCATION_LABELS[location]} from)`}
            </label>
            <select
              id="location-counterparty-select"
              value={safeCounterparty}
              onChange={(e) => {
                setCounterparty(e.target.value as MoneyLocation);
                setFeedback(null);
              }}
              className="w-full px-3 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              {otherLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {MONEY_LOCATION_LABELS[loc]} (Available: {formatCurrency(balances[loc])})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400 mt-1">
              {mode === 'SEND'
                ? `Available in ${MONEY_LOCATION_LABELS[location]}: ${formatCurrency(currentBalance)}`
                : `Available in ${MONEY_LOCATION_LABELS[safeCounterparty]}: ${formatCurrency(counterpartyBalance)}`}
            </p>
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
              min="1"
              step="1"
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
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {relatedTransfers.slice(0, 6).map((trf) => {
                const isSent = trf.fromLocation === location;
                return (
                  <div
                    key={trf.id}
                    className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800/80 rounded-lg px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-200 truncate">
                        {isSent
                          ? `Sent to ${MONEY_LOCATION_LABELS[trf.toLocation]}`
                          : `Filled from ${MONEY_LOCATION_LABELS[trf.fromLocation]}`}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {trf.date} · {trf.time}
                        {trf.description ? ` — ${trf.description}` : ''}
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        isSent ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {isSent ? '-' : '+'}
                      {formatCurrency(trf.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
