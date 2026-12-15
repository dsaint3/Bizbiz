import React, { useState, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale, FarmerPurchase } from '../types';
import { formatCurrency, formatWeight, getSalePaymentTotals } from '../utils/tradingMath';
import {
  channelToLocation,
  computeLoanCoveredPaymentSplit,
  getOwnCashAtLocation,
  roundMoney,
} from '../utils/treasuryMath';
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
  Pencil,
  Trash2,
  Banknote,
} from 'lucide-react';

interface BuyerCreditsViewProps {
  onOpenReceipt?: (sale: BuyerSale) => void;
}

type UnifiedCreditEntry =
  | { kind: 'BUYER'; id: string; dueDate: string; date: string; timestamp: number; sale: BuyerSale }
  | {
      kind: 'FARMER';
      id: string;
      dueDate: string;
      date: string;
      timestamp: number;
      purchase: FarmerPurchase;
    };

export const BuyerCreditsView: React.FC<BuyerCreditsViewProps> = ({ onOpenReceipt }) => {
  const {
    buyerSales,
    farmerPurchases,
    cashTransactions,
    drawerCash,
    bankBalance,
    walletBalance,
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    recordCreditPayment,
    writeOffBuyerCredit,
    settleFarmerPayment,
    updateOpeningBuyerCredit,
    deleteOpeningBuyerCredit,
    updateOpeningFarmerPayable,
    deleteOpeningFarmerPayable,
    todayDate,
    creditAging,
    uncollectedCredits,
    totalFarmerPayables,
  } = useChili();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'ALL' | 'DUE_TODAY' | 'OVERDUE' | 'PAID'>('ALL');
  const [partyScope, setPartyScope] = useState<'ALL' | 'BUYER' | 'FARMER'>('ALL');
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const [selectedSaleForPayment, setSelectedSaleForPayment] = useState<BuyerSale | null>(null);
  const [selectedSaleForReminder, setSelectedSaleForReminder] = useState<BuyerSale | null>(null);

  // Buyer Payment modal state
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'BANK_UPI' | 'WALLET' | ''>('');
  const [referenceNo, setReferenceNo] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Farmer Pay-Later Settlement modal state
  const [settlingPurchase, setSettlingPurchase] = useState<FarmerPurchase | null>(null);
  const [settleAmount, setSettleAmount] = useState<string>('');
  const [settleMode, setSettleMode] = useState<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | ''>('');
  const [settleCoverFromLoan, setSettleCoverFromLoan] = useState(false);
  const [settlePayFullyFromLoan, setSettlePayFullyFromLoan] = useState(false);
  const [settleNotes, setSettleNotes] = useState('');
  const [settleError, setSettleError] = useState<string | null>(null);

  // Opening Credit / Payable Edit Modal state
  const [editingOpening, setEditingOpening] = useState<
    | { kind: 'BUYER'; sale: BuyerSale; alreadyPaid: number; alreadyWriteOff: number }
    | { kind: 'FARMER'; purchase: FarmerPurchase; alreadyPaid: number; alreadyWriteOff: number }
    | null
  >(null);
  const [editPartyName, setEditPartyName] = useState('');
  const [editTotalAmount, setEditTotalAmount] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // Buyer Credit Write-Off / Price Adjustment Modal state
  const [writingOffSale, setWritingOffSale] = useState<BuyerSale | null>(null);
  const [writeOffAmountInput, setWriteOffAmountInput] = useState('');
  const [writeOffReasonInput, setWriteOffReasonInput] = useState('');
  const [writeOffError, setWriteOffError] = useState<string | null>(null);

  // Opening Credit / Payable Delete Confirm state
  const [deletingOpening, setDeletingOpening] = useState<
    | { kind: 'BUYER'; sale: BuyerSale; alreadyPaid: number; remaining: number }
    | { kind: 'FARMER'; purchase: FarmerPurchase; alreadyPaid: number; remaining: number }
    | null
  >(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const farmerSettlementPurchaseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const tx of cashTransactions) {
      if (
        tx.type === 'FARMER_PAYOUT' &&
        tx.category === 'Farmer Pay-Later Settlement' &&
        tx.relatedEntityId
      ) {
        ids.add(tx.relatedEntityId);
      }
    }
    return ids;
  }, [cashTransactions]);

  const netCredit = useMemo(
    () => roundMoney(uncollectedCredits - totalFarmerPayables),
    [uncollectedCredits, totalFarmerPayables]
  );

  // Unified filtered entries (Buyer Receivables + Farmer/Supplier Payables)
  const filteredEntries = useMemo<UnifiedCreditEntry[]>(() => {
    const items: UnifiedCreditEntry[] = [];
    const nowTime = new Date(todayDate).getTime();
    const q = searchQuery.trim().toLowerCase();

    if (partyScope === 'ALL' || partyScope === 'BUYER') {
      for (const sale of buyerSales) {
        const { remainingCredit } = getSalePaymentTotals(sale);
        const isPaid = remainingCredit <= 0.01;

        if (filterTab === 'PAID' && !isPaid) continue;
        if (filterTab === 'ALL' && isPaid) continue;

        if (filterTab === 'DUE_TODAY') {
          if (isPaid || sale.dueDate !== todayDate) continue;
        }
        if (filterTab === 'OVERDUE') {
          if (isPaid) continue;
          const dueTime = new Date(sale.dueDate).getTime();
          const diffDays = Math.floor((nowTime - dueTime) / (24 * 60 * 60 * 1000));
          if (diffDays <= 0) continue;
        }

        if (q) {
          const matched =
            sale.buyerName.toLowerCase().includes(q) ||
            sale.buyerPhone.toLowerCase().includes(q) ||
            sale.invoiceNo.toLowerCase().includes(q) ||
            sale.varietyName.toLowerCase().includes(q) ||
            (sale.notes || '').toLowerCase().includes(q);
          if (!matched) continue;
        }

        items.push({
          kind: 'BUYER',
          id: sale.id,
          dueDate: sale.dueDate,
          date: sale.date,
          timestamp: sale.timestamp || new Date(sale.date).getTime() || 0,
          sale,
        });
      }
    }

    if (partyScope === 'ALL' || partyScope === 'FARMER') {
      for (const purchase of farmerPurchases) {
        const hasCreditBasis =
          Boolean(purchase.isOpeningBaseline) ||
          purchase.paymentStatus === 'PAY_LATER' ||
          purchase.paymentStatus === 'PARTIAL' ||
          (purchase.unpaidPayableToFarmer || 0) > 0.01 ||
          farmerSettlementPurchaseIds.has(purchase.id);
        if (!hasCreditBasis) continue;

        const remaining = roundMoney(purchase.unpaidPayableToFarmer || 0);
        const isPaid = remaining <= 0.01;
        const dueDate = purchase.paymentDueDate || purchase.date;

        if (filterTab === 'PAID' && !isPaid) continue;
        if (filterTab === 'ALL' && isPaid) continue;

        if (filterTab === 'DUE_TODAY') {
          if (isPaid || dueDate !== todayDate) continue;
        }
        if (filterTab === 'OVERDUE') {
          if (isPaid) continue;
          const dueTime = new Date(dueDate).getTime();
          const diffDays = Math.floor((nowTime - dueTime) / (24 * 60 * 60 * 1000));
          if (diffDays <= 0) continue;
        }

        if (q) {
          const matched =
            purchase.farmerName.toLowerCase().includes(q) ||
            (purchase.phone || '').toLowerCase().includes(q) ||
            (purchase.village || '').toLowerCase().includes(q) ||
            purchase.invoiceNo.toLowerCase().includes(q) ||
            purchase.varietyName.toLowerCase().includes(q) ||
            (purchase.notes || '').toLowerCase().includes(q);
          if (!matched) continue;
        }

        items.push({
          kind: 'FARMER',
          id: purchase.id,
          dueDate,
          date: purchase.date,
          timestamp: purchase.timestamp || new Date(purchase.date).getTime() || 0,
          purchase,
        });
      }
    }

    return items.sort((a, b) => b.timestamp - a.timestamp);
  }, [
    buyerSales,
    farmerPurchases,
    farmerSettlementPurchaseIds,
    filterTab,
    partyScope,
    searchQuery,
    todayDate,
  ]);

  const handleOpenPayment = (sale: BuyerSale) => {
    const { remainingCredit } = getSalePaymentTotals(sale);
    setSelectedSaleForPayment(sale);
    setPaymentAmount(remainingCredit > 0 ? String(remainingCredit) : '');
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
      setFeedbackBanner(res.message);
    }
  };

  const handleOpenSettleFarmer = (purchase: FarmerPurchase) => {
    setSettlingPurchase(purchase);
    setSettleAmount(String(purchase.unpaidPayableToFarmer || 0));
    setSettleMode('');
    setSettleCoverFromLoan(false);
    setSettlePayFullyFromLoan(false);
    setSettleNotes('');
    setSettleError(null);
  };

  const handleSettleFarmerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingPurchase) return;
    setSettleError(null);

    const amt = roundMoney(parseFloat(settleAmount) || 0);
    if (amt <= 0) {
      setSettleError('Please enter a valid payment amount.');
      return;
    }

    if (!settleMode) {
      setSettleError('Please choose Drawer, Bank Account, or Wallet explicitly before confirming.');
      return;
    }

    const res = settleFarmerPayment(settlingPurchase.id, amt, settleMode, settleNotes, {
      coverShortfallFromLoan: settleCoverFromLoan,
      payFullyFromLoan: settlePayFullyFromLoan,
    });
    if (!res.success) {
      setSettleError(res.message);
    } else {
      setSettlingPurchase(null);
      setFeedbackBanner(res.message);
    }
  };

  const openEditOpeningBuyer = (sale: BuyerSale) => {
    const payTotals = getSalePaymentTotals(sale);
    setEditingOpening({
      kind: 'BUYER',
      sale,
      alreadyPaid: payTotals.totalPaid,
      alreadyWriteOff: payTotals.writeOffAmount,
    });
    setEditPartyName(sale.buyerName);
    setEditTotalAmount(String(sale.totalAmount));
    setEditDueDate(sale.dueDate || sale.date);
    setEditNote(sale.notes || '');
    setEditError(null);
  };

  const openEditOpeningFarmer = (purchase: FarmerPurchase) => {
    const alreadyPaid = roundMoney(purchase.netCashPaidToFarmer || 0);
    setEditingOpening({ kind: 'FARMER', purchase, alreadyPaid, alreadyWriteOff: 0 });
    setEditPartyName(purchase.farmerName);
    setEditTotalAmount(String(purchase.totalGrossAmount));
    setEditDueDate(purchase.paymentDueDate || purchase.date);
    setEditNote(purchase.notes || '');
    setEditError(null);
  };

  const openWriteOffModal = (sale: BuyerSale) => {
    const { remainingCredit } = getSalePaymentTotals(sale);
    setWritingOffSale(sale);
    setWriteOffAmountInput(remainingCredit > 0 ? String(remainingCredit) : '');
    setWriteOffReasonInput('');
    setWriteOffError(null);
  };

  const handleWriteOffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!writingOffSale) return;
    setWriteOffError(null);
    const amt = roundMoney(parseFloat(writeOffAmountInput) || 0);
    if (amt <= 0) {
      setWriteOffError('Please enter a valid price adjustment / write-off amount.');
      return;
    }
    const res = writeOffBuyerCredit({
      saleId: writingOffSale.id,
      amount: amt,
      reason: writeOffReasonInput.trim() || undefined,
      date: todayDate,
    });
    if (!res.success) {
      setWriteOffError(res.message);
      return;
    }
    setWritingOffSale(null);
    setFeedbackBanner(res.message);
  };

  const handleSaveOpeningEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOpening) return;
    setEditError(null);

    const cleanAmt = roundMoney(parseFloat(editTotalAmount) || 0);
    if (!editPartyName.trim()) {
      setEditError('Party name is required.');
      return;
    }
    if (cleanAmt <= 0) {
      setEditError('Total opening amount (Rs.) must be greater than zero.');
      return;
    }
    const minRequired = roundMoney(editingOpening.alreadyPaid + editingOpening.alreadyWriteOff);
    if (cleanAmt < minRequired - 0.01) {
      setEditError(
        editingOpening.alreadyWriteOff > 0
          ? `New total amount (${formatCurrency(cleanAmt)}) cannot be less than ${formatCurrency(
              minRequired
            )} (already collected + written off).`
          : `New total amount (${formatCurrency(cleanAmt)}) cannot be less than ${formatCurrency(
              editingOpening.alreadyPaid
            )} already settled.`
      );
      return;
    }
    if (!editDueDate.trim()) {
      setEditError('Due date is required.');
      return;
    }

    const res =
      editingOpening.kind === 'BUYER'
        ? updateOpeningBuyerCredit({
            id: editingOpening.sale.id,
            buyerName: editPartyName,
            totalAmount: cleanAmt,
            dueDate: editDueDate,
            notes: editNote,
          })
        : updateOpeningFarmerPayable({
            id: editingOpening.purchase.id,
            farmerName: editPartyName,
            totalAmount: cleanAmt,
            dueDate: editDueDate,
            notes: editNote,
          });

    if (!res.success) {
      setEditError(res.message);
      return;
    }
    setEditingOpening(null);
    setFeedbackBanner(res.message);
  };

  const handleConfirmDeleteOpening = () => {
    if (!deletingOpening) return;
    setDeleteError(null);
    const res =
      deletingOpening.kind === 'BUYER'
        ? deleteOpeningBuyerCredit(deletingOpening.sale.id)
        : deleteOpeningFarmerPayable(deletingOpening.purchase.id);
    if (!res.success) {
      setDeleteError(res.message);
      return;
    }
    setDeletingOpening(null);
    setFeedbackBanner(res.message);
  };

  return (
    <div className="space-y-4">
      {/* Top Header & Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-white tracking-tight">Credits & Payables</h1>
          <button
            onClick={() => exportBuyerCreditsCSV(buyerSales)}
            className="lg:hidden px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Download Buyer Credits Ledger (CSV)"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 w-full lg:w-auto">
            <div className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 min-w-0">
              <span className="text-[11px] text-slate-400 block leading-tight">
                Total Buyer Receivables
              </span>
              <div
                data-testid="total-buyer-receivables"
                className="text-sm sm:text-base font-bold text-blue-400 font-mono tabular-nums whitespace-nowrap mt-0.5"
              >
                {formatCurrency(uncollectedCredits)}
              </div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 min-w-0">
              <span className="text-[11px] text-slate-400 block leading-tight">
                Total Farmer Payables
              </span>
              <div
                data-testid="total-farmer-payables"
                className="text-sm sm:text-base font-bold text-amber-400 font-mono tabular-nums whitespace-nowrap mt-0.5"
              >
                {formatCurrency(totalFarmerPayables)}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 min-w-0 flex sm:block items-center justify-between">
              <span className="text-[11px] text-slate-400 block leading-tight">Net Credit</span>
              <div
                data-testid="net-credit-total"
                className={`text-sm sm:text-base font-bold font-mono tabular-nums whitespace-nowrap sm:mt-0.5 ${
                  netCredit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {netCredit < 0
                  ? `-${formatCurrency(Math.abs(netCredit))}`
                  : formatCurrency(netCredit)}
              </div>
            </div>
          </div>

          <button
            onClick={() => exportBuyerCreditsCSV(buyerSales)}
            className="hidden lg:flex px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Download Buyer Credits Ledger (CSV)"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div
          role="status"
          className="bg-emerald-950/60 border border-emerald-700/70 rounded-xl px-3.5 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedbackBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Dismiss notification"
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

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

      {/* Filter Tabs (1-Row) + Party Scope & Search Input */}
      <div className="flex flex-col gap-2.5 bg-slate-900 p-2.5 sm:p-3 rounded-xl border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div
            data-testid="credit-filter-tabs"
            className="grid grid-cols-4 gap-1 p-1 bg-slate-800/80 rounded-lg text-[10px] sm:text-xs font-medium w-full sm:w-auto"
          >
            <button
              type="button"
              onClick={() => setFilterTab('ALL')}
              className={`min-h-[38px] px-1 sm:px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center text-center leading-tight ${
                filterTab === 'ALL'
                  ? 'bg-slate-700 text-white shadow-sm font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Active Credits
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('DUE_TODAY')}
              className={`min-h-[38px] px-1 sm:px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center text-center leading-tight ${
                filterTab === 'DUE_TODAY'
                  ? 'bg-slate-700 text-white shadow-sm font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Due Today
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('OVERDUE')}
              className={`min-h-[38px] px-1 sm:px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center text-center leading-tight ${
                filterTab === 'OVERDUE'
                  ? 'bg-rose-900/60 text-rose-300 shadow-sm font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Overdue
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('PAID')}
              className={`min-h-[38px] px-1 sm:px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center text-center leading-tight ${
                filterTab === 'PAID'
                  ? 'bg-slate-700 text-white shadow-sm font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Fully Settled
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search buyer, farmer, voucher..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-slate-500"
            />
          </div>
        </div>

        <div
          data-testid="credit-party-scope"
          className="grid grid-cols-3 gap-1 p-1 bg-slate-800/60 rounded-lg text-[11px] font-medium w-full sm:w-fit"
        >
          <button
            type="button"
            onClick={() => setPartyScope('ALL')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              partyScope === 'ALL'
                ? 'bg-slate-700 text-white font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            All Parties
          </button>
          <button
            type="button"
            onClick={() => setPartyScope('BUYER')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              partyScope === 'BUYER'
                ? 'bg-blue-900/60 text-blue-200 font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Buyer Receivables
          </button>
          <button
            type="button"
            onClick={() => setPartyScope('FARMER')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              partyScope === 'FARMER'
                ? 'bg-amber-900/60 text-amber-200 font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Farmer Payables
          </button>
        </div>
      </div>

      {/* Full-Width Stacked Credit & Payable Cards */}
      <div data-testid="credit-cards-list" className="space-y-2.5">
        {filteredEntries.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-8 text-center text-slate-500 text-sm">
            No credit or payable records found for the selected filter.
          </div>
        ) : (
          filteredEntries.map((item) => {
            if (item.kind === 'BUYER') {
              const sale = item.sale;
              const {
                totalPaid,
                writeOffAmount,
                remainingCredit: remaining,
              } = getSalePaymentTotals(sale);
              const isSettled = remaining <= 0.01;
              const isOpening = Boolean(sale.isOpeningBaseline);

              const dueTime = new Date(sale.dueDate).getTime();
              const nowTime = new Date(todayDate).getTime();
              const diffDays = Math.floor((nowTime - dueTime) / (24 * 60 * 60 * 1000));

              let agingLabel = '';
              let agingBadgeClass = 'bg-slate-800 text-slate-300 border-slate-700';

              if (isSettled) {
                agingLabel = writeOffAmount > 0 ? 'Settled · Price Adj.' : 'Fully Settled';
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

              return (
                <div
                  key={`buyer-${sale.id}`}
                  data-testid="credit-ledger-card"
                  data-credit-kind="BUYER"
                  data-opening={isOpening ? 'true' : 'false'}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 shadow space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm sm:text-base font-bold text-white leading-snug break-words">
                          {sale.buyerName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-blue-950/70 border border-blue-700/60 text-[10px] font-bold text-blue-300 whitespace-nowrap">
                          Buyer Receivable
                        </span>
                        {isOpening && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/40 text-[10px] font-bold text-blue-300 whitespace-nowrap">
                            Opening Credit
                          </span>
                        )}
                        {writeOffAmount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-300 whitespace-nowrap">
                            Price Adj. -{formatCurrency(writeOffAmount)}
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
                          remaining > 0.01 ? 'text-blue-400' : 'text-emerald-400'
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
                              <span className="text-slate-400 font-normal">
                                {' '}
                                · {sale.bagsCount} bags
                              </span>
                            ) : null}
                          </>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        Paid {formatCurrency(totalPaid)} / {formatCurrency(sale.totalAmount)}
                        {writeOffAmount > 0 ? (
                          <span className="text-amber-300">
                            {' '}
                            · Adj. -{formatCurrency(writeOffAmount)}
                          </span>
                        ) : null}
                        {' '}· Due {sale.dueDate}
                      </div>
                      {writeOffAmount > 0 && sale.writeOffReason && (
                        <div className="text-[11px] text-amber-300/90">
                          Adj. Note: {sale.writeOffReason}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 ml-auto flex-wrap">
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
                      {isOpening && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditOpeningBuyer(sale)}
                            aria-label={`Edit opening credit ${sale.invoiceNo}`}
                            title="Edit Opening Credit"
                            className="min-h-[34px] px-2.5 py-1 bg-slate-800 hover:bg-emerald-600/20 text-emerald-300 border border-emerald-700/60 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeletingOpening({
                                kind: 'BUYER',
                                sale,
                                alreadyPaid: totalPaid,
                                remaining,
                              });
                            }}
                            aria-label={`Delete opening credit ${sale.invoiceNo}`}
                            title="Delete Opening Credit"
                            className="min-h-[34px] px-2.5 py-1 bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-800/60 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </>
                      )}
                      {!isSettled ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openWriteOffModal(sale)}
                            aria-label={`Write off or price adjustment for ${sale.invoiceNo}`}
                            title="Write Off / Buyer Price Adjustment (keeps collected cash untouched)"
                            className="min-h-[34px] px-2.5 py-1 bg-amber-950/70 hover:bg-amber-900/70 text-amber-200 border border-amber-700/70 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                          >
                            Write Off / Adj.
                          </button>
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
                        <span className="text-xs text-emerald-400 font-semibold px-1.5">
                          {writeOffAmount > 0 ? 'Settled ✓' : 'Paid ✓'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            }

            // FARMER / SUPPLIER PAYABLE CARD
            const purchase = item.purchase;
            const totalPaid = roundMoney(purchase.netCashPaidToFarmer || 0);
            const remaining = roundMoney(purchase.unpaidPayableToFarmer || 0);
            const netBill = Math.max(
              0,
              roundMoney(
                purchase.totalGrossAmount -
                  (purchase.unloadingLaborFee || 0) -
                  (purchase.weighScaleFee || 0)
              )
            );
            const isSettled = remaining <= 0.01;
            const isOpening = Boolean(purchase.isOpeningBaseline);
            const dueDate = purchase.paymentDueDate || purchase.date;

            const dueTime = new Date(dueDate).getTime();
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
              agingBadgeClass = 'bg-amber-950/60 text-amber-200 border-amber-700/60';
            } else {
              agingLabel = `${diffDays}d Overdue`;
              agingBadgeClass = 'bg-rose-950/70 text-rose-300 border-rose-700/70';
            }

            return (
              <div
                key={`farmer-${purchase.id}`}
                data-testid="credit-ledger-card"
                data-credit-kind="FARMER"
                data-opening={isOpening ? 'true' : 'false'}
                className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 shadow space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm sm:text-base font-bold text-white leading-snug break-words">
                        {purchase.farmerName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-700/60 text-[10px] font-bold text-amber-300 whitespace-nowrap">
                        Farmer Payable
                      </span>
                      {isOpening && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-300 whitespace-nowrap">
                          Opening Credit
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      {purchase.invoiceNo} · {purchase.date}
                    </div>
                    {(purchase.phone || purchase.village) && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {[purchase.village, purchase.phone].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <div
                      className={`text-sm sm:text-base font-bold font-mono tabular-nums whitespace-nowrap ${
                        remaining > 0.01 ? 'text-amber-400' : 'text-emerald-400'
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-medium text-slate-200">
                      {isOpening ? (
                        <span>
                          Opening Supplier Payable
                          {purchase.notes ? (
                            <span className="text-slate-400 font-normal"> · {purchase.notes}</span>
                          ) : null}
                        </span>
                      ) : (
                        <>
                          {purchase.varietyName} · {formatWeight(purchase.netWeightKg)}
                          {purchase.bagsCount > 0 ? (
                            <span className="text-slate-400 font-normal">
                              {' '}
                              · {purchase.bagsCount} bags
                            </span>
                          ) : null}
                        </>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Paid {formatCurrency(totalPaid)} / {formatCurrency(netBill)} · Due {dueDate}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                    {isOpening && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditOpeningFarmer(purchase)}
                          aria-label={`Edit opening credit ${purchase.invoiceNo}`}
                          title="Edit Opening Payable"
                          className="min-h-[34px] px-2.5 py-1 bg-slate-800 hover:bg-emerald-600/20 text-emerald-300 border border-emerald-700/60 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeletingOpening({
                              kind: 'FARMER',
                              purchase,
                              alreadyPaid: totalPaid,
                              remaining,
                            });
                          }}
                          aria-label={`Delete opening credit ${purchase.invoiceNo}`}
                          title="Delete Opening Payable"
                          className="min-h-[34px] px-2.5 py-1 bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-800/60 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </>
                    )}
                    {!isSettled ? (
                      <button
                        type="button"
                        onClick={() => handleOpenSettleFarmer(purchase)}
                        className="min-h-[34px] px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Settle Pay Later
                      </button>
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

      {/* Buyer Payment Collection Modal */}
      {selectedSaleForPayment && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-4 sm:p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-base">Record Payment Collection</h3>
                <p className="text-xs text-slate-400">
                  {selectedSaleForPayment.buyerName} · {selectedSaleForPayment.invoiceNo}
                </p>
              </div>
              <button
                onClick={() => setSelectedSaleForPayment(null)}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleRecordPaymentSubmit}
              onFocusCapture={handleFocusCenterScroll}
              className="mt-3 space-y-3"
            >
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
                    <div
                      className={`text-[10px] font-mono tabular-nums mt-0.5 whitespace-nowrap ${
                        paymentMode === 'CASH' ? 'text-emerald-100' : 'text-slate-400'
                      }`}
                    >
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
                    <div
                      className={`text-[10px] font-mono tabular-nums mt-0.5 whitespace-nowrap ${
                        paymentMode === 'BANK_UPI' ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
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
                    <div
                      className={`text-[10px] font-mono tabular-nums mt-0.5 whitespace-nowrap ${
                        paymentMode === 'WALLET' ? 'text-violet-100' : 'text-slate-400'
                      }`}
                    >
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
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes</label>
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

      {/* Settle Farmer Pay-Later Debt Modal */}
      {settlingPurchase && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 sm:p-6 text-slate-100 shadow-2xl my-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Banknote className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-white text-base">Settle Farmer Pay-Later Debt</h3>
              </div>
              <button
                onClick={() => setSettlingPurchase(null)}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSettleFarmerSubmit}
              onFocusCapture={handleFocusCenterScroll}
              className="mt-4 space-y-4"
            >
              {settleError && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded text-rose-300 text-xs">
                  {settleError}
                </div>
              )}

              <div className="p-3 bg-slate-800/60 rounded-lg text-xs space-y-1.5 border border-slate-700/60 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-400">Farmer / Supplier:</span>
                  <span className="font-bold text-white">{settlingPurchase.farmerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Voucher No:</span>
                  <span className="text-slate-200">{settlingPurchase.invoiceNo}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Remaining Owed:</span>
                  <span className="text-amber-400 font-bold">
                    {formatCurrency(settlingPurchase.unpaidPayableToFarmer)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Payment Amount to Settle (Rs.) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  max={settlingPurchase.unpaidPayableToFarmer}
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Pay from Money Location *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  {([
                    {
                      mode: 'CASH_DRAWER' as const,
                      loc: 'DRAWER' as const,
                      label: 'Drawer',
                      total: drawerCash,
                      activeCls: 'bg-emerald-600 border-emerald-500 text-white font-bold shadow-sm',
                      subCls: 'text-emerald-100',
                    },
                    {
                      mode: 'BANK_UPI' as const,
                      loc: 'BANK' as const,
                      label: 'Bank Account',
                      total: bankBalance,
                      activeCls: 'bg-blue-600 border-blue-500 text-white font-bold shadow-sm',
                      subCls: 'text-blue-100',
                    },
                    {
                      mode: 'WALLET' as const,
                      loc: 'WALLET' as const,
                      label: 'Wallet',
                      total: walletBalance,
                      activeCls: 'bg-violet-600 border-violet-500 text-white font-bold shadow-sm',
                      subCls: 'text-violet-100',
                    },
                  ]).map((locItem) => {
                    const selected = settleMode === locItem.mode;
                    const loanBal = loanCashByLocation[locItem.loc] || 0;
                    const advBal = buyerAdvanceCashByLocation[locItem.loc] || 0;
                    const ownBal = getOwnCashAtLocation(locItem.total, loanBal, advBal);
                    return (
                      <button
                        key={locItem.mode}
                        type="button"
                        onClick={() => {
                          setSettleMode(locItem.mode);
                          setSettleCoverFromLoan(false);
                          setSettlePayFullyFromLoan(false);
                          setSettleError(null);
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          selected
                            ? locItem.activeCls
                            : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div>{locItem.label}</div>
                        <div
                          className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                            selected ? locItem.subCls : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(locItem.total)}
                        </div>
                        {loanBal > 0 && (
                          <div className="text-[9px] font-mono tabular-nums mt-0.5 text-amber-200">
                            Own {formatCurrency(ownBal)} · Loan {formatCurrency(loanBal)}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                {!settleMode && (
                  <p className="text-[11px] text-amber-300 mt-1.5">
                    Choose Drawer, Bank Account, or Wallet explicitly before confirming payout.
                  </p>
                )}

                {settleMode &&
                  (() => {
                    const parsedSettleAmt = roundMoney(parseFloat(settleAmount) || 0);
                    const loc = channelToLocation(settleMode);
                    const totalBal =
                      loc === 'DRAWER'
                        ? drawerCash
                        : loc === 'BANK'
                        ? bankBalance
                        : walletBalance;
                    const loanBal = loanCashByLocation[loc] || 0;
                    const advBal = buyerAdvanceCashByLocation[loc] || 0;
                    const ownBal = getOwnCashAtLocation(totalBal, loanBal, advBal);
                    const split = computeLoanCoveredPaymentSplit({
                      locationLabel:
                        loc === 'DRAWER' ? 'Drawer' : loc === 'BANK' ? 'Bank Account' : 'Wallet',
                      amount: parsedSettleAmt,
                      ownCash: ownBal,
                      loanCash: loanBal,
                      coverShortfallFromLoan: settleCoverFromLoan,
                      payFullyFromLoan: settlePayFullyFromLoan,
                    });
                    const isTotalInsufficient = !split.ok && !split.needsLoanCoverPrompt;

                    if (parsedSettleAmt <= 0) return null;
                    if (isTotalInsufficient) {
                      return (
                        <p className="text-[11px] text-rose-300 mt-1.5 font-medium">
                          Insufficient funds in{' '}
                          {loc === 'DRAWER' ? 'Drawer' : loc === 'BANK' ? 'Bank Account' : 'Wallet'}{' '}
                          (Own: {formatCurrency(ownBal)}, Loan: {formatCurrency(loanBal)}).
                        </p>
                      );
                    }

                    const hasShortfall =
                      loanBal > 0 && !isTotalInsufficient && parsedSettleAmt > ownBal + 0.005;
                    const shortfallAmt = roundMoney(Math.max(0, parsedSettleAmt - ownBal));

                    if (loanBal > 0 && (hasShortfall || loanBal + 0.005 >= parsedSettleAmt)) {
                      return (
                        <div className="mt-2 p-2.5 rounded-lg bg-amber-950/35 border border-amber-700/50 space-y-1.5 text-[11px]">
                          <div className="text-amber-200 font-mono">
                            Own Cash: {formatCurrency(ownBal)} · Loan Money:{' '}
                            {formatCurrency(loanBal)}
                          </div>
                          {hasShortfall && (
                            <label className="flex items-start gap-2 cursor-pointer text-amber-100">
                              <input
                                type="checkbox"
                                checked={settleCoverFromLoan}
                                onChange={(e) => {
                                  setSettleCoverFromLoan(e.target.checked);
                                  if (e.target.checked) setSettlePayFullyFromLoan(false);
                                }}
                                className="mt-0.5 accent-amber-500"
                              />
                              <span>
                                Cover remaining{' '}
                                <strong className="font-mono">
                                  {formatCurrency(shortfallAmt)}
                                </strong>{' '}
                                shortfall from Loan Money
                              </span>
                            </label>
                          )}
                          {loanBal + 0.005 >= parsedSettleAmt && (
                            <label className="flex items-start gap-2 cursor-pointer text-amber-200">
                              <input
                                type="checkbox"
                                checked={settlePayFullyFromLoan}
                                onChange={(e) => {
                                  setSettlePayFullyFromLoan(e.target.checked);
                                  if (e.target.checked) setSettleCoverFromLoan(false);
                                }}
                                className="mt-0.5 accent-amber-500"
                              />
                              <span>
                                Pay full{' '}
                                <strong className="font-mono">
                                  {formatCurrency(parsedSettleAmt)}
                                </strong>{' '}
                                from Loan Money
                              </span>
                            </label>
                          )}
                        </div>
                      );
                    }
                    return null;
                  })()}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Settlement Notes / Memo (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Paid balance at shop"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setSettlingPurchase(null)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!settleMode}
                  className={`w-2/3 py-2 rounded-lg text-xs font-bold transition-colors ${
                    !settleMode
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-amber-600 hover:bg-amber-500 text-white cursor-pointer'
                  }`}
                >
                  Confirm & Pay Farmer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Opening Credit / Payable Modal */}
      {editingOpening && (
        <div
          data-testid="edit-opening-credit-modal"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-base">
                  {editingOpening.kind === 'BUYER'
                    ? 'Edit Opening Buyer Credit'
                    : 'Edit Opening Farmer Payable'}
                </h3>
                <p className="text-xs text-slate-400 font-mono">
                  {editingOpening.kind === 'BUYER'
                    ? editingOpening.sale.invoiceNo
                    : editingOpening.purchase.invoiceNo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOpening(null)}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveOpeningEdit}
              onFocusCapture={handleFocusCenterScroll}
              className="mt-3 space-y-3"
            >
              {editError && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded text-rose-300 text-xs">
                  {editError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {editingOpening.kind === 'BUYER' ? 'Buyer Name *' : 'Farmer / Supplier Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={editPartyName}
                  onChange={(e) => setEditPartyName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Total Opening Amount (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={editTotalAmount}
                    onChange={(e) => setEditTotalAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Due Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>Already Paid / Settled:</span>
                  <span className="text-emerald-400 font-bold">
                    {formatCurrency(editingOpening.alreadyPaid)}
                  </span>
                </div>
                {editingOpening.alreadyWriteOff > 0 && (
                  <div className="flex justify-between text-slate-400">
                    <span>Price Adj. / Written Off:</span>
                    <span className="text-amber-300 font-bold">
                      -{formatCurrency(editingOpening.alreadyWriteOff)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-300 font-bold">
                  <span>New Remaining Balance:</span>
                  <span className="text-amber-400">
                    {formatCurrency(
                      Math.max(
                        0,
                        roundMoney(
                          (parseFloat(editTotalAmount) || 0) -
                            editingOpening.alreadyPaid -
                            editingOpening.alreadyWriteOff
                        )
                      )
                    )}
                  </span>
                </div>
                <p className="text-[11px] font-sans text-slate-400 pt-1">
                  Updates this opening card in place without adding or subtracting cash from Drawer, Wallet, Bank, or Held Up.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Note</label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Optional reference or pre-reset note..."
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditingOpening(null)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                >
                  Save Opening Balance
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Opening Credit / Payable Confirmation Modal */}
      {deletingOpening && (
        <div
          data-testid="delete-opening-credit-modal"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 text-slate-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
              <div className="flex items-center gap-2 text-rose-400">
                <Trash2 className="w-5 h-5" />
                <h3 className="font-bold text-white text-base">
                  {deletingOpening.kind === 'BUYER'
                    ? 'Delete Opening Buyer Credit'
                    : 'Delete Opening Farmer Payable'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingOpening(null)}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {deleteError && (
              <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded text-rose-300 text-xs">
                {deleteError}
              </div>
            )}

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-xs space-y-1 font-mono">
              <div className="flex justify-between">
                <span className="text-slate-400">Party:</span>
                <span className="font-bold text-white">
                  {deletingOpening.kind === 'BUYER'
                    ? deletingOpening.sale.buyerName
                    : deletingOpening.purchase.farmerName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Voucher:</span>
                <span className="text-slate-200">
                  {deletingOpening.kind === 'BUYER'
                    ? deletingOpening.sale.invoiceNo
                    : deletingOpening.purchase.invoiceNo}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Already Settled:</span>
                <span className="text-emerald-400">
                  {formatCurrency(deletingOpening.alreadyPaid)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Remaining Open:</span>
                <span className="text-amber-400 font-bold">
                  {formatCurrency(deletingOpening.remaining)}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {deletingOpening.alreadyPaid > 0.01
                ? `This opening record already has ${formatCurrency(
                    deletingOpening.alreadyPaid
                  )} in recorded settlements. Deleting it will remove the card and reverse ONLY those recorded settlement amounts out of their exact money locations.`
                : 'No cash has been paid or collected on this opening record. Deleting it will remove the card cleanly with zero changes to Drawer, Wallet, Bank, Held Up, or Profit.'}
            </p>

            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={() => setDeletingOpening(null)}
                className="w-1/2 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteOpening}
                className="w-1/2 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Delete Opening Record
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Write Off / Price Adjustment Modal */}
      {writingOffSale && (() => {
        const payTotals = getSalePaymentTotals(writingOffSale);
        return (
          <div
            data-testid="write-off-credit-modal"
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 text-slate-100 shadow-2xl">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
                <div>
                  <h3 className="font-bold text-white text-base">
                    Write Off / Price Adjustment
                  </h3>
                  <p className="text-xs text-slate-400 font-mono">
                    {writingOffSale.buyerName} · {writingOffSale.invoiceNo}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWritingOffSale(null)}
                  className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                onSubmit={handleWriteOffSubmit}
                onFocusCapture={handleFocusCenterScroll}
                className="mt-3 space-y-3"
              >
                {writeOffError && (
                  <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded text-rose-300 text-xs">
                    {writeOffError}
                  </div>
                )}

                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>Original Credit Total:</span>
                    <span className="text-white font-bold">
                      {formatCurrency(writingOffSale.totalAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Cash Already Collected (Untouched):</span>
                    <span className="text-emerald-400 font-bold">
                      {formatCurrency(payTotals.totalPaid)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-300 font-bold pt-1 border-t border-slate-800">
                    <span>Current Unpaid Balance:</span>
                    <span className="text-amber-400">
                      {formatCurrency(payTotals.remainingCredit)}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Amount to Write Off / Reduce Price (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    data-testid="write-off-amount-input"
                    value={writeOffAmountInput}
                    onChange={(e) => setWriteOffAmountInput(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Reason / Price Adjustment Note
                  </label>
                  <input
                    type="text"
                    data-testid="write-off-reason-input"
                    value={writeOffReasonInput}
                    onChange={(e) => setWriteOffReasonInput(e.target.value)}
                    placeholder="e.g. Buyer quality price reduction, short-settlement discount..."
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>

                <div className="p-2.5 rounded-lg bg-amber-950/35 border border-amber-800/50 text-[11px] text-amber-200 leading-relaxed">
                  Already-collected cash ({formatCurrency(payTotals.totalPaid)}) stays safely untouched in its cash bucket. Only the remaining unpaid shortfall is written off as a price adjustment and reflected in net profit.
                </div>

                <div className="pt-2 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setWritingOffSale(null)}
                    className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-testid="confirm-write-off-button"
                    className="w-2/3 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Confirm Write-Off / Price Adj.
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* WhatsApp Reminder Modal */}
      <WhatsAppReminderModal
        isOpen={!!selectedSaleForReminder}
        onClose={() => setSelectedSaleForReminder(null)}
        sale={selectedSaleForReminder}
      />
    </div>
  );
};
