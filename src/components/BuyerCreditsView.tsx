import React, { useState, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale } from '../types';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { WhatsAppReminderModal } from './WhatsAppReminderModal';
import { exportBuyerCreditsCSV } from '../utils/exportData';
import {
  Users,
  Search,
  AlertTriangle,
  Clock,
  CheckCircle2,
  DollarSign,
  MessageSquare,
  ChevronRight,
  X,
  CreditCard,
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
  const [varietyFilter, setVarietyFilter] = useState<string>('ALL');
  const [selectedSaleForPayment, setSelectedSaleForPayment] = useState<BuyerSale | null>(null);
  const [selectedSaleForReminder, setSelectedSaleForReminder] = useState<BuyerSale | null>(null);

  // Payment modal state
  const [paymentAmount, setPaymentAmount] = useState<number | ''>('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [referenceNo, setReferenceNo] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Filter sales
  const filteredSales = useMemo(() => {
    return buyerSales.filter((sale) => {
      const totalPaid = sale.paymentHistory.reduce((acc, p) => acc + p.amount, 0);
      const remaining = sale.creditAmount - totalPaid;
      const isPaid = remaining <= 0;

      // Variety filter
      if (varietyFilter !== 'ALL') {
        const matchesVariety = sale.varietyName.toLowerCase().includes(varietyFilter.toLowerCase());
        if (!matchesVariety) return false;
      }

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
  }, [buyerSales, filterTab, varietyFilter, searchQuery, todayDate]);

  const handleOpenPayment = (sale: BuyerSale) => {
    const totalPaid = sale.paymentHistory.reduce((acc, p) => acc + p.amount, 0);
    const remaining = sale.creditAmount - totalPaid;
    setSelectedSaleForPayment(sale);
    setPaymentAmount(remaining);
    setPaymentMode('CASH');
    setReferenceNo('');
    setPaymentNotes('');
    setPaymentError(null);
  };

  const handleRecordPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSaleForPayment) return;

    const amt = typeof paymentAmount === 'number' ? paymentAmount : 0;
    if (amt <= 0) {
      setPaymentError('Please enter a valid amount');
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
    <div className="space-y-6">
      {/* Top Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Buyer Credits & Debt Recovery</h1>
          <p className="text-xs text-slate-400 mt-1">
            Track unpaid chili invoices, prevent capital freeze, and collect dues on time.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 flex items-center gap-4">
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Due Today</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-lg font-bold text-white font-mono tabular-nums">
            {formatCurrency(creditAging.dueToday)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Payment promised for today</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Within Normal Term (1-3d)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-lg font-bold text-emerald-400 font-mono tabular-nums">
            {formatCurrency(creditAging.withinThreeDays)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Standard 1-3 day credit window</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Delayed (4-7 Days)</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-lg font-bold text-amber-400 font-mono tabular-nums">
            {formatCurrency(creditAging.fourToSevenDays)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Follow up required</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Severe Overdue (&gt;7 Days)</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-lg font-bold text-rose-400 font-mono tabular-nums">
            {formatCurrency(creditAging.severeOverdue)}
          </div>
          <div className="text-[11px] text-rose-400/80 mt-0.5">High capital melting risk</div>
        </div>
      </div>

      {/* Filter Tabs & Search Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900 p-3 rounded-xl border border-slate-800">
        <div className="flex items-center gap-1 p-1 bg-slate-800/80 rounded-lg text-xs font-medium">
          <button
            onClick={() => setFilterTab('ALL')}
            className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filterTab === 'ALL' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            Active Credits
          </button>
          <button
            onClick={() => setFilterTab('DUE_TODAY')}
            className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filterTab === 'DUE_TODAY' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            Due Today
          </button>
          <button
            onClick={() => setFilterTab('OVERDUE')}
            className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filterTab === 'OVERDUE' ? 'bg-rose-900/60 text-rose-300 shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            Overdue
          </button>
          <button
            onClick={() => setFilterTab('PAID')}
            className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filterTab === 'PAID' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            Fully Settled
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={varietyFilter}
            onChange={(e) => setVarietyFilter(e.target.value)}
            className="bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-1.5 focus:outline-none cursor-pointer"
          >
            <option value="ALL">All Chilli Varieties</option>
            <option value="Wanni">Wanni Green Only</option>
            <option value="MICH">MICH Green Only</option>
          </select>

          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search buyer, phone, invoice..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-800/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Buyer & Invoice</th>
                <th className="px-4 py-3">Chili Variety</th>
                <th className="px-4 py-3">Quantity</th>
                <th className="px-4 py-3 text-right">Total Sale</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance Due</th>
                <th className="px-4 py-3">Due Date & Aging</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500 text-sm">
                    No credit records found for the selected filter.
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => {
                  const totalPaid = sale.paymentHistory.reduce((acc, p) => acc + p.amount, 0);
                  const remaining = sale.creditAmount - totalPaid;
                  const isSettled = remaining <= 0;

                  // Aging math
                  const dueTime = new Date(sale.dueDate).getTime();
                  const nowTime = new Date(todayDate).getTime();
                  const diffDays = Math.floor((nowTime - dueTime) / (24 * 60 * 60 * 1000));

                  let agingLabel = '';
                  let agingClass = 'text-slate-400';

                  if (isSettled) {
                    agingLabel = 'Fully Settled';
                    agingClass = 'text-emerald-400 font-semibold';
                  } else if (diffDays === 0) {
                    agingLabel = 'Due Today';
                    agingClass = 'text-amber-400 font-bold';
                  } else if (diffDays < 0) {
                    agingLabel = `Due in ${Math.abs(diffDays)}d`;
                    agingClass = 'text-blue-400';
                  } else {
                    agingLabel = `${diffDays}d Overdue`;
                    agingClass = diffDays > 7 ? 'text-rose-400 font-bold' : 'text-amber-400 font-semibold';
                  }

                  return (
                    <tr key={sale.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-white text-sm">{sale.buyerName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {sale.invoiceNo} · {sale.date}
                        </div>
                        {sale.buyerPhone && (
                          <div className="text-[11px] text-slate-500">{sale.buyerPhone}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-white font-medium">{sale.varietyName}</span>
                      </td>
                      <td className="px-4 py-3.5 font-mono">
                        <div>{sale.bagsCount} bags</div>
                        <div className="text-slate-400 text-[11px]">{sale.netWeightKg} kg</div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-medium text-white">
                        {formatCurrency(sale.totalAmount)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-emerald-400">
                        {formatCurrency(totalPaid)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-sm">
                        <span className={remaining > 0 ? 'text-rose-400' : 'text-slate-500'}>
                          {formatCurrency(remaining)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className={`text-xs ${agingClass}`}>{agingLabel}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{sale.dueDate}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {onOpenReceipt && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(sale)}
                              title="View / Download Buyer Receipt"
                              aria-label={`View receipt for ${sale.invoiceNo}`}
                              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
                            >
                              <FileText className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Receipt</span>
                            </button>
                          )}
                          {!isSettled && (
                            <>
                              <button
                                onClick={() => handleOpenPayment(sale)}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Receive Cash
                              </button>
                              <button
                                onClick={() => setSelectedSaleForReminder(sale)}
                                title="Draft WhatsApp Reminder"
                                aria-label={`Draft WhatsApp reminder for ${sale.invoiceNo}`}
                                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition-colors cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                              </button>
                            </>
                          )}
                          {isSettled && (
                            <span className="text-xs text-emerald-400 font-semibold ml-1">Paid ✓</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment Recording Modal */}
      {selectedSaleForPayment && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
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

            <form onSubmit={handleRecordPaymentSubmit} className="mt-4 space-y-4">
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
                  min="1"
                  required
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Payment Destination *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('CASH')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer text-left ${
                      paymentMode === 'CASH'
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    <div>Drawer</div>
                    <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${paymentMode === 'CASH' ? 'text-emerald-100' : 'text-slate-400'}`}>
                      {formatCurrency(drawerCash)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('BANK_UPI')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer text-left ${
                      paymentMode === 'BANK_UPI'
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    <div>Bank Account</div>
                    <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${paymentMode === 'BANK_UPI' ? 'text-blue-100' : 'text-slate-400'}`}>
                      {formatCurrency(bankBalance)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('WALLET')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer text-left ${
                      paymentMode === 'WALLET'
                        ? 'bg-violet-600 border-violet-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    <div>Wallet</div>
                    <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${paymentMode === 'WALLET' ? 'text-violet-100' : 'text-slate-400'}`}>
                      {formatCurrency(walletBalance)}
                    </div>
                  </button>
                </div>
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
                  className="w-2/3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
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
