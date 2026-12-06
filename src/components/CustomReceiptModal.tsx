import React, { useState, useEffect } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale, SaleItem } from '../types';
import { formatCurrency, formatWeight, shiftLocalDateString } from '../utils/tradingMath';
import { roundMoney } from '../utils/treasuryMath';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
import {
  downloadReceiptPNG,
  sendReceiptViaWhatsApp,
  generateReceiptWhatsAppText,
} from '../utils/receiptGenerator';
import {
  X,
  FileText,
  Download,
  MessageSquare,
  Printer,
  Copy,
  Check,
  Plus,
  Calendar,
  Phone,
  User,
  Scale,
  DollarSign,
  AlertCircle,
} from 'lucide-react';

interface CustomReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenReceiptViewer?: (sale: BuyerSale) => void;
}

export const CustomReceiptModal: React.FC<CustomReceiptModalProps> = ({
  isOpen,
  onClose,
  onOpenReceiptViewer,
}) => {
  const { varieties, buyersDirectory, todayDate, addBuyerSale } = useChili();

  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [receiptDate, setReceiptDate] = useState(todayDate);
  const [invoiceNo, setInvoiceNo] = useState(
    () => `INV-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`
  );

  // Varieties inclusion mode
  const [varietyMode, setVarietyMode] = useState<'BOTH' | 'WANNI_ONLY' | 'MICH_ONLY'>('BOTH');

  // Wanni
  const [wanniBags, setWanniBags] = useState<number | ''>(20);
  const [wanniWeight, setWanniWeight] = useState<number | ''>(800);
  const [wanniRate, setWanniRate] = useState<number | ''>(580);

  // MICH
  const [michBags, setMichBags] = useState<number | ''>(15);
  const [michWeight, setMichWeight] = useState<number | ''>(600);
  const [michRate, setMichRate] = useState<number | ''>(660);

  // Payment
  const [paymentType, setPaymentType] = useState<'FULL_CASH' | 'FULL_CREDIT' | 'SPLIT'>('FULL_CASH');
  const [cashPaidNow, setCashPaidNow] = useState<number | ''>('');
  const [paymentModeForCash, setPaymentModeForCash] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [dueDate, setDueDate] = useState<string>(() => shiftLocalDateString(2));
  const [notes, setNotes] = useState('');
  const [saveToLedger, setSaveToLedger] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setReceiptDate(todayDate);
    setDueDate(shiftLocalDateString(2));
  }, [isOpen, todayDate]);

  if (!isOpen) return null;

  const wanniVariety = varieties.find((v) => v.name === 'Wanni') || varieties[0];
  const michVariety = varieties.find((v) => v.name === 'MICH') || varieties[1];

  const includeWanni = varietyMode === 'BOTH' || varietyMode === 'WANNI_ONLY';
  const includeMich = varietyMode === 'BOTH' || varietyMode === 'MICH_ONLY';

  const numWanniBags = includeWanni && typeof wanniBags === 'number' ? wanniBags : 0;
  const numWanniWeight = includeWanni && typeof wanniWeight === 'number' ? wanniWeight : 0;
  const numWanniRate = includeWanni && typeof wanniRate === 'number' ? wanniRate : 0;
  const wanniTotal = roundMoney(numWanniWeight * numWanniRate);

  const numMichBags = includeMich && typeof michBags === 'number' ? michBags : 0;
  const numMichWeight = includeMich && typeof michWeight === 'number' ? michWeight : 0;
  const numMichRate = includeMich && typeof michRate === 'number' ? michRate : 0;
  const michTotal = roundMoney(numMichWeight * numMichRate);

  const totalBags = numWanniBags + numMichBags;
  const totalWeight = numWanniWeight + numMichWeight;
  const totalAmount = wanniTotal + michTotal;

  let actualCash = 0;
  let remainingCredit = 0;
  if (paymentType === 'FULL_CASH') {
    actualCash = totalAmount;
    remainingCredit = 0;
  } else if (paymentType === 'FULL_CREDIT') {
    actualCash = 0;
    remainingCredit = totalAmount;
  } else {
    actualCash = typeof cashPaidNow === 'number' ? Math.min(totalAmount, cashPaidNow) : 0;
    remainingCredit = Math.max(0, totalAmount - actualCash);
  }

  // Pre-fill buyer from directory dropdown
  const handleSelectExistingBuyer = (buyerId: string) => {
    const found = buyersDirectory.find((b) => b.id === buyerId);
    if (found) {
      setBuyerName(found.name);
      setBuyerPhone(found.phone);
    }
  };

  const buildSaleObject = (): BuyerSale | null => {
    if (!buyerName.trim()) {
      setError('Buyer name is required');
      return null;
    }
    if (totalWeight <= 0) {
      setError('Please enter weight in kg for at least one chilli variety');
      return null;
    }

    const items: SaleItem[] = [];
    if (includeWanni && numWanniWeight > 0) {
      items.push({
        varietyId: wanniVariety?.id || 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: numWanniBags,
        netWeightKg: numWanniWeight,
        ratePerKg: numWanniRate,
        costBasisPerKg: wanniVariety?.avgCostPerKg || 480,
        lineTotal: wanniTotal,
        lineGrossProfit: wanniTotal - numWanniWeight * (wanniVariety?.avgCostPerKg || 480),
      });
    }

    if (includeMich && numMichWeight > 0) {
      items.push({
        varietyId: michVariety?.id || 'var-mich',
        varietyName: 'MICH',
        bagsCount: numMichBags,
        netWeightKg: numMichWeight,
        ratePerKg: numMichRate,
        costBasisPerKg: michVariety?.avgCostPerKg || 540,
        lineTotal: michTotal,
        lineGrossProfit: michTotal - numMichWeight * (michVariety?.avgCostPerKg || 540),
      });
    }

    const primaryVariety = items[0] || {
      varietyId: 'var-wanni',
      varietyName: 'Wanni',
      bagsCount: totalBags,
      netWeightKg: totalWeight,
      ratePerKg: totalWeight > 0 ? totalAmount / totalWeight : 580,
    };

    return {
      id: `sale-custom-${Date.now()}`,
      invoiceNo,
      date: receiptDate,
      buyerName: buyerName.trim(),
      buyerPhone: buyerPhone.trim(),
      items,
      varietyId: primaryVariety.varietyId,
      varietyName: items.length > 1 ? 'Wanni & MICH' : primaryVariety.varietyName,
      bagsCount: totalBags,
      netWeightKg: totalWeight,
      ratePerKg: totalWeight > 0 ? roundMoney(totalAmount / totalWeight) : 0,
      totalAmount,
      costBasisPerKg: 500,
      grossProfit: items.reduce((acc, it) => acc + it.lineGrossProfit, 0),
      cashReceivedNow: actualCash,
      creditAmount: remainingCredit,
      dueDate: remainingCredit > 0 ? dueDate : receiptDate,
      status: remainingCredit === 0 ? 'PAID' : actualCash > 0 ? 'PARTIAL' : 'PENDING',
      paymentHistory: [],
      notes: notes.trim(),
    };
  };

  const handleDownloadPNG = () => {
    setError(null);
    const sale = buildSaleObject();
    if (!sale) return;

    if (saveToLedger) {
      addBuyerSale({
        buyerName: sale.buyerName,
        buyerPhone: sale.buyerPhone,
        items: sale.items,
        cashReceivedNow: actualCash,
        dueDate: sale.dueDate,
        paymentModeForCash,
        notes: sale.notes,
      });
    }

    downloadReceiptPNG(sale);
  };

  const handleSendWhatsApp = () => {
    setError(null);
    const sale = buildSaleObject();
    if (!sale) return;

    if (saveToLedger) {
      addBuyerSale({
        buyerName: sale.buyerName,
        buyerPhone: sale.buyerPhone,
        items: sale.items,
        cashReceivedNow: actualCash,
        dueDate: sale.dueDate,
        paymentModeForCash,
        notes: sale.notes,
      });
    }

    sendReceiptViaWhatsApp(sale);
  };

  const handlePreviewReceipt = () => {
    setError(null);
    const sale = buildSaleObject();
    if (!sale) return;

    if (saveToLedger) {
      addBuyerSale({
        buyerName: sale.buyerName,
        buyerPhone: sale.buyerPhone,
        items: sale.items,
        cashReceivedNow: actualCash,
        dueDate: sale.dueDate,
        paymentModeForCash,
        notes: sale.notes,
      });
    }

    if (onOpenReceiptViewer) {
      onOpenReceiptViewer(sale);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full text-slate-100 shadow-2xl my-3 sm:my-6 flex flex-col max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] overflow-hidden">
        {/* Sticky Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-900/95 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">Make & Download Buyer Receipt</h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div
          onFocusCapture={handleFocusCenterScroll}
          className="overflow-y-auto flex-1 p-4 sm:p-6 space-y-4.5"
        >
          {error && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 rounded-lg text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Quick Select from Registered Buyers */}
          {buyersDirectory.length > 0 && (
            <div className="bg-slate-800/40 p-3 rounded-xl border border-slate-700/60 flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">Select Registered Buyer:</span>
              <select
                onChange={(e) => handleSelectExistingBuyer(e.target.value)}
                defaultValue=""
                className="bg-slate-800 border border-slate-700 rounded-lg text-white px-2.5 py-1 text-xs cursor-pointer focus:outline-none"
              >
                <option value="" disabled>
                  Choose from {buyersDirectory.length} buyers...
                </option>
                {buyersDirectory.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.phone})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Buyer & Invoice Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Buyer / Customer Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Lanka Fresh Wholesalers"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Buyer Phone (for WhatsApp)
              </label>
              <input
                type="tel"
                placeholder="e.g. 077-991-2300"
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Invoice Number
              </label>
              <input
                type="text"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Receipt Date
              </label>
              <input
                type="date"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none"
              />
            </div>
          </div>

          {/* Variety Selection Switch */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Chilli Varieties in Receipt:
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setVarietyMode('BOTH')}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                  varietyMode === 'BOTH'
                    ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                    : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                Both Wanni & MICH
              </button>
              <button
                type="button"
                onClick={() => setVarietyMode('WANNI_ONLY')}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                  varietyMode === 'WANNI_ONLY'
                    ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                    : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                Wanni Only
              </button>
              <button
                type="button"
                onClick={() => setVarietyMode('MICH_ONLY')}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                  varietyMode === 'MICH_ONLY'
                    ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                    : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                MICH Only
              </button>
            </div>
          </div>

          {/* Wanni Line Items */}
          {includeWanni && (
            <div className="p-3.5 bg-slate-800/40 border border-slate-700/60 rounded-xl space-y-2.5">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-emerald-400">1. Wanni</span>
                <span className="font-mono text-slate-300 font-bold">
                  Subtotal: Rs. {wanniTotal.toLocaleString('en-LK')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Bags</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    placeholder="Bags"
                    value={wanniBags}
                    onChange={(e) => setWanniBags(e.target.value === '' ? '' : parseInt(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Net Weight (kg) *</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="Kg"
                    value={wanniWeight}
                    onChange={(e) => setWanniWeight(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Rate / kg (Rs.) *</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="Rate"
                    value={wanniRate}
                    onChange={(e) => setWanniRate(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* MICH Line Items */}
          {includeMich && (
            <div className="p-3.5 bg-slate-800/40 border border-slate-700/60 rounded-xl space-y-2.5">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-amber-400">2. MICH</span>
                <span className="font-mono text-slate-300 font-bold">
                  Subtotal: Rs. {michTotal.toLocaleString('en-LK')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Bags</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    placeholder="Bags"
                    value={michBags}
                    onChange={(e) => setMichBags(e.target.value === '' ? '' : parseInt(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Net Weight (kg) *</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="Kg"
                    value={michWeight}
                    onChange={(e) => setMichWeight(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Rate / kg (Rs.) *</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    placeholder="Rate"
                    value={michRate}
                    onChange={(e) => setMichRate(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Payment Terms on Receipt */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-300">
              Receipt Payment Terms:
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPaymentType('FULL_CASH')}
                className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                  paymentType === 'FULL_CASH'
                    ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                100% Paid on Spot
              </button>
              <button
                type="button"
                onClick={() => setPaymentType('FULL_CREDIT')}
                className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                  paymentType === 'FULL_CREDIT'
                    ? 'bg-amber-950/80 border-amber-500 text-amber-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                Sold on Credit
              </button>
              <button
                type="button"
                onClick={() => setPaymentType('SPLIT')}
                className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                  paymentType === 'SPLIT'
                    ? 'bg-blue-950/80 border-blue-500 text-blue-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                Deposit + Credit
              </button>
            </div>

            {paymentType === 'SPLIT' && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Advance Cash Paid (Rs.)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    max={totalAmount}
                    value={cashPaidNow}
                    placeholder="0"
                    onChange={(e) => setCashPaidNow(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Remaining Credit Due</label>
                  <div className="px-2.5 py-1.5 bg-slate-900/60 border border-slate-800 rounded-lg text-xs font-mono text-amber-400 font-bold">
                    Rs. {remainingCredit.toLocaleString('en-LK')}
                  </div>
                </div>
              </div>
            )}

            {remainingCredit > 0 && (
              <div>
                <label className="block text-[11px] text-amber-300 mb-1">
                  Agreed Payment Due Date:
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Trade Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Trade / Scale Notes (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Verified 35 sacks loaded onto buyer lorry"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
            />
          </div>

          {/* Option: Also Save to Ledger */}
          <div className="bg-slate-800/40 rounded-xl border border-slate-700/60 p-3 space-y-2.5">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={saveToLedger}
                onChange={(e) => setSaveToLedger(e.target.checked)}
                className="rounded text-emerald-500 focus:ring-0"
              />
              <span>Also save this transaction into my daily sales &amp; credit ledger</span>
            </label>

            {saveToLedger && actualCash > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-xs pt-2 border-t border-slate-700/60">
                <span className="text-slate-400">Deposit cash into:</span>
                {([
                  { id: 'CASH', label: 'Drawer' },
                  { id: 'BANK_UPI', label: 'Bank Account' },
                  { id: 'WALLET', label: 'Wallet' },
                ] as const).map((loc) => (
                  <label key={loc.id} className="flex items-center gap-1.5 cursor-pointer text-slate-200">
                    <input
                      type="radio"
                      checked={paymentModeForCash === loc.id}
                      onChange={() => setPaymentModeForCash(loc.id)}
                    />
                    <span>{loc.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Action Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-900/95 flex flex-col sm:flex-row items-center justify-between gap-3 sticky bottom-0 z-20 shrink-0">
          <div className="text-xs">
            <span className="text-slate-400">Total Billed: </span>
            <span className="font-bold text-white font-mono text-sm sm:text-base">
              {formatCurrency(totalAmount)}
            </span>
            {totalWeight > 0 && (
              <span className="text-slate-400 ml-1.5 font-mono text-[11px]">
                ({totalBags} bags · {formatWeight(totalWeight)})
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>

            {onOpenReceiptViewer && (
              <button
                type="button"
                onClick={handlePreviewReceipt}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-blue-400" />
                <span>Preview</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSendWhatsApp}
              className="px-3 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Send WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPNG}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-md"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Image (PNG)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
