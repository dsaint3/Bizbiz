import React, { useState, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale } from '../types';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { roundMoney } from '../utils/treasuryMath';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
import { WhatsAppReminderModal } from './WhatsAppReminderModal';
import { exportBuyerCreditsCSV } from '../utils/exportData';
import {
  Search,
  AlertTriangle,
  Clock,
  CheckCircle2,
  MessageSquare,
  X,
  Download,
  FileText,
} from 'lucide-react';

interface BuyerCreditsViewProps {
  onOpenReceipt?: (sale: BuyerSale) => void;
}

export const BuyerCreditsView: React.FC<BuyerCreditsViewProps> = ({ onOpenReceipt }) => {
  const {
    buyerSales,
    drawerCash,
    bankBalance,
    walletBalance,
    recordCreditPayment,
    todayDate,
    creditAging,
    uncollectedCredits,
  } = useChili();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'ALL' | 'DUE_TODAY' | 'OVERDUE' | 'PAID'>('ALL');
  const [selectedSaleForPayment, setSelectedSaleForPayment] = useState<BuyerSale | null>(null);
  const [selectedSaleForReminder, setSelectedSaleForReminder] = useState<BuyerSale | null>(null);

  // Payment modal state
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'BANK_UPI' | 'WALLET' | ''>('');
  const [referenceNo, setReferenceNo] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Filter sales
  const filteredSales = useMemo(() => {
    return buyerSales.filter((sale) => {
      const totalPaid = sale.paymentHistory.reduce((acc, p) => acc + p.amount, 0);
      const remaining = sale.creditAmount - totalPaid;
      const isPaid = remaining <= 0;

      // Tab filter
      if (filterTab === 'PAID' && !isPaid) return false;
      if (filterTab === 'ALL' && isPaid) return false; // Default active debts

      if (filterTab === 'DUE_TODAY') {
        if (isPaid || sale.dueDate !== todayDate) return false;
      }

      if (filterTab === 'OVERDUE') {
        if (isPaid) return false;
        const dueTime = new Date(sale.dueDate).getTime();
        const nowTime = new Date(todayDate).getTime();
        const diffDays = Math.floor((nowTime - dueTime) / (24 * 60 * 60 * 1000));
        if (diffDays <= 0) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          sale.buyerName.toLowerCase().includes(q) ||
          sale.buyerPhone.toLowerCase().includes(q) ||
          sale.invoiceNo.toLowerCase().includes(q) ||
          sale.varietyName.toLowerCase().includes(q)
        );
      }

      return true;
    });
  }, [buyerSales, filterTab, searchQuery, todayDate]);

  const handleOpenPayment = (sale: BuyerSale) => {
    const totalPaid = sale.paymentHistory.reduce((acc, p) => acc + p.amount, 0);
    const remaining = roundMoney(sale.creditAmount - totalPaid);
    setSelectedSaleForPayment(sale);
    setPaymentAmount(remaining > 0 ? String(remaining) : '');
    setPaymentMode('');
    setReferenceNo('');
    setPaymentNotes('');
    setPaymentError(null);
  };

  const handleRecordPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleForPayment) return;

    const amt = roundMoney(parseFloat(paymentAmount) || 0);
    if (amt <= 0) {
      setPaymentError('Please enter a valid amount');
      return;
    }

    if (!paymentMode) {
      setPaymentError('Please choose Drawer, Bank Account, or Wallet before confirming.');
      return;
    }

    const res = recordCreditPayment(
      selectedSaleForPayment.id,
      amt,
      paymentMode,
      referenceNo,
      paymentNotes
    );

    if (!res.success) {
      setPaymentError(res.message);
    } else {
      setSelectedSaleForPayment(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h1 className="text-2xl font-bold text-white tracking-tight">Buyer Credits & Debt Recovery</h1>

        <div className="flex items-center gap-3">
          <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 flex items-center gap-4">
            <div>
              <span className="text-xs text-slate-400">Total Outstanding Credits:</span>
              <div className="text-xl font-bold text-blue-400 font-mono tabular-nums">
                {formatCurrency(uncollectedCredits)}
              </div>
            </div>
          </div>

          <button
            onClick={() => exportBuyerCreditsCSV(buyerSales)}
            className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Download Buyer Credits Ledger (CSV)"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
        </div>
      </div>

      {/* Credit Risk Meter Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Due Today</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-lg font-bold text-white font-mono tabular-nums">
            {formatCurrency(creditAging.dueToday)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Within Normal Term (1-3d)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-lg font-bold text-emerald-400 font-mono tabular-nums">
            {formatCurrency(creditAging.withinThreeDays)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Delayed (4-7 Days)</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-lg font-bold text-amber-400 font-mono tabular-nums">
            {formatCurrency(creditAging.fourToSevenDays)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Severe Overdue (&gt;7 Days)</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-lg font-bold text-rose-400 font-mono tabular-nums">
            {formatCurrency(creditAging.severeOverdue)}
          </div>
        </div>
      </div>

      {/* Filter Tabs (1-Row) & Search Input */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-900 p-2.5 sm:p-3 rounded-xl border border-slate-800">
        <div
          data-testid="credit-filter-tabs"
          className="grid grid-cols-4 gap-1 p-1 bg-slate-800/80 rounded-lg text-[10px] sm:text-xs font-medium w-full sm:w-auto"
        >
          <button
            type="button"
            onClick={() => setFilterTab('ALL')}
            className={`min-h-[38px] px-1 sm:px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center text-center leading-tight ${
              filterTab === 'ALL' ? 'bg-slate-700 text-white shadow-sm font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            Active Credits
          </button>
          <button
            type="button"
            onClick={() => setFilterTab('DUE_TODAY')}
            className={`min-h-[38px] px-1 sm:px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center text-center leading-tight ${
              filterTab === 'DUE_TODAY' ? 'bg-slate-700 text-white shadow-sm font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            Due Today
          </button>
          <button
            type="button"
            onClick={() => setFilterTab('OVERDUE')}
            className={`min-h-[38px] px-1 sm:px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center text-center leading-tight ${
              filterTab === 'OVERDUE' ? 'bg-rose-900/60 text-rose-300 shadow-sm font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            Overdue
          </button>
          <button
            type="button"
            onClick={() => setFilterTab('PAID')}
            className={`min-h-[38px] px-1 sm:px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center text-center leading-tight ${
              filterTab === 'PAID' ? 'bg-slate-700 text-white shadow-sm font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            Fully Settled
          </button>
        </div>

        <div className="relative w-full sm:w-60">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search buyer, phone, invoice..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-slate-500"
          />
        </div>
      </div>

      {/* Full-Width Stacked Credit Cards */}
      <div data-testid="credit-cards-list" className="space-y-2.5">
        {filteredSales.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-8 text-center text-slate-500 text-sm">
            No credit records found for the selected filter.
          </div>
        ) : (
          filteredSales.map((sale) => {
            const totalPaid = sale.paymentHistory.reduce((acc, p) => acc + p.amount, 0);
            const remaining = sale.creditAmount - totalPaid;
            const isSettled = remaining <= 0;

            const dueTime = new Date(sale.dueDate).getTime();
            const nowTime = new Date(todayDate).getTime();
            const diffDays = Math.floor((nowTime - dueTime) / (24 * 60 * 60 * 1000));

            let agingLabel = '';
            let agingBadgeClass = 'bg-slate-800 text-slate-300 border-slate-700';

            if (isSettled) {
              agingLabel = 'Fully Settled';
              agingBadgeClass = 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70';
            } else if (diffDays === 0) {
              agingLabel = 'Due Today';
              agingBadgeClass = 'bg-amber-950/70 text-amber-300 border-amber-700/70';
            } else if (diffDays < 0) {
              agingLabel = `Due in ${Math.abs(diffDays)}d`;
              agingBadgeClass = 'bg-blue-950/70 text-blue-300 border-blue-700/70';
            } else {
              agingLabel = `${diffDays}d Overdue`;
              agingBadgeClass =
                diffDays > 7
                  ? 'bg-rose-950/70 text-rose-300 border-rose-700/70'
                  : 'bg-amber-950/70 text-amber-300 border-amber-700/70';
            }

            const isOpening = Boolean(sale.isOpeningBaseline);
            return (
              <div
                key={sale.id}
                data-testid="credit-ledger-card"
                className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 shadow space-y-2.5"
              >
                {/* Top row: Bold Buyer Name + Invoice/Date on left; Bold Balance Due + status/aging badge on right */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm sm:text-base font-bold text-white leading-snug break-words">
                        {sale.buyerName}
                      </span>
                      {isOpening && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/40 text-[10px] font-bold text-blue-300 whitespace-nowrap">
                          Opening Credit
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      {sale.invoiceNo} · {sale.date}
                    </div>
                    {sale.buyerPhone && sale.buyerPhone !== 'Not provided' && (
                      <div className="text-[11px] text-slate-500 mt-0.5">{sale.buyerPhone}</div>
                    )}
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <div
                      className={`text-sm sm:text-base font-bold font-mono tabular-nums whitespace-nowrap ${
                        remaining > 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {formatCurrency(Math.max(0, remaining))}
                    </div>
                    <span
                      className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border whitespace-nowrap ${agingBadgeClass}`}
                    >
                      {agingLabel}
                    </span>
                  </div>
                </div>

                {/* Bottom row: Item/Quantity & Paid vs Total summary on left; Record Payment + actions on right */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-medium text-slate-200">
                      {isOpening ? (
                        <span>
                          Opening Receivable
                          {sale.notes ? (
                            <span className="text-slate-400 font-normal"> · {sale.notes}</span>
                          ) : null}
                        </span>
                      ) : (
                        <>
                          {sale.varietyName} · {formatWeight(sale.netWeightKg)}
                          {sale.bagsCount > 0 ? (
                            <span className="text-slate-400 font-normal"> · {sale.bagsCount} bags</span>
                          ) : null}
                        </>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Paid {formatCurrency(totalPaid)} / {formatCurrency(sale.totalAmount)} · Due{' '}
                      {sale.dueDate}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto">
                    {onOpenReceipt && !isOpening && (
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(sale)}
                        title="View / Download Buyer Receipt"
                        aria-label={`View receipt for ${sale.invoiceNo}`}
                        className="min-h-[34px] px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Receipt</span>
                      </button>
                    )}
                    {!isSettled ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenPayment(sale)}
                          className="min-h-[34px] px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Record Payment
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedSaleForReminder(sale)}
                          title="Draft WhatsApp Reminder"
                          aria-label={`Draft WhatsApp reminder for ${sale.invoiceNo}`}
                          className="min-h-[34px] p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-emerald-400 font-semibold px-1.5">Paid ✓</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Payment Recording Modal */}
      {selectedSaleForPayment && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-4 sm:p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-base">Record Payment Collection</h3>
                <p className="text-xs text-slate-400">{selectedSaleForPayment.buyerName} · {selectedSaleForPayment.invoiceNo}</p>
              </div>
              <button
                onClick={() => setSelectedSaleForPayment(null)}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRecordPaymentSubmit} onFocusCapture={handleFocusCenterScroll} className="mt-3 space-y-3">
              {paymentError && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded text-rose-300 text-xs">
                  {paymentError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Amount Collected (Rs.) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Payment Destination *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMode('CASH');
                      setPaymentError(null);
                    }}
                    className={`py-2 px-2 rounded-lg text-[11px] sm:text-xs font-semibold border transition-all cursor-pointer text-left ${
                      paymentMode === 'CASH'
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="truncate">Drawer</div>
                    <div className={`text-[10px] font-mono tabular-nums mt-0.5 whitespace-nowrap ${paymentMode === 'CASH' ? 'text-emerald-100' : 'text-slate-400'}`}>
                      {formatCurrency(drawerCash)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMode('BANK_UPI');
                      setPaymentError(null);
                    }}
                    className={`py-2 px-2 rounded-lg text-[11px] sm:text-xs font-semibold border transition-all cursor-pointer text-left ${
                      paymentMode === 'BANK_UPI'
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="truncate">Bank Account</div>
                    <div className={`text-[10px] font-mono tabular-nums mt-0.5 whitespace-nowrap ${paymentMode === 'BANK_UPI' ? 'text-blue-100' : 'text-slate-400'}`}>
                      {formatCurrency(bankBalance)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMode('WALLET');
                      setPaymentError(null);
                    }}
                    className={`py-2 px-2 rounded-lg text-[11px] sm:text-xs font-semibold border transition-all cursor-pointer text-left ${
                      paymentMode === 'WALLET'
                        ? 'bg-violet-600 border-violet-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="truncate">Wallet</div>
                    <div className={`text-[10px] font-mono tabular-nums mt-0.5 whitespace-nowrap ${paymentMode === 'WALLET' ? 'text-violet-100' : 'text-slate-400'}`}>
                      {formatCurrency(walletBalance)}
                    </div>
                  </button>
                </div>
                {!paymentMode && (
                  <p className="text-[11px] text-amber-300 mt-1.5">
                    Choose Drawer, Bank Account, or Wallet explicitly.
                  </p>
                )}
              </div>

              {paymentMode === 'BANK_UPI' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Bank Reference / Slip No.
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. TXN-998822"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Handed over at store"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedSaleForPayment(null)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!paymentMode}
                  className={`w-2/3 py-2 rounded-lg text-xs font-bold transition-colors ${
                    !paymentMode
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                  }`}
                >
                  Confirm & Update Ledger
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WhatsApp Reminder Modal */}
      <WhatsAppReminderModal
        isOpen={!!selectedSaleForReminder}
        onClose={() => setSelectedSaleForReminder(null)}
        sale={selectedSaleForReminder}
      />
    </div>
  );
};
