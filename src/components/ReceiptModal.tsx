import React, { useState } from 'react';
import { BuyerSale } from '../types';
import { formatCurrency, formatWeight, getSalePaymentTotals } from '../utils/tradingMath';
import {
  downloadReceiptPNG,
  sendReceiptViaWhatsApp,
  generateReceiptWhatsAppText,
} from '../utils/receiptGenerator';
import {
  X,
  Download,
  Share2,
  Printer,
  Copy,
  Check,
  MessageSquare,
  FileText,
  Calendar,
  Phone,
  User,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: BuyerSale | null;
  onMakeNewReceipt?: (customSale: BuyerSale) => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ isOpen, onClose, sale }) => {
  const [copiedText, setCopiedText] = useState(false);
  const [businessName, setBusinessName] = useState('Lanka Chilli Wholesale Traders');
  const [locationName, setLocationName] = useState('Dambulla & Anuradhapura, Sri Lanka');

  if (!isOpen || !sale) return null;

  const items = sale.items && sale.items.length > 0
    ? sale.items
    : [
        {
          varietyId: sale.varietyId,
          varietyName: sale.varietyName,
          bagsCount: sale.bagsCount,
          netWeightKg: sale.netWeightKg,
          ratePerKg: sale.ratePerKg,
          costBasisPerKg: sale.costBasisPerKg,
          lineTotal: sale.totalAmount,
          lineGrossProfit: sale.grossProfit,
        },
      ];

  const totalBags = items.reduce((acc, it) => acc + it.bagsCount, 0);
  const totalWeight = items.reduce((acc, it) => acc + it.netWeightKg, 0);

  const { totalPaid, advanceApplied, writeOffAmount, remainingCredit, isPaidInFull } =
    getSalePaymentTotals(sale);
  const isAdvanceSettled = Boolean(sale.buyerAdvanceId) || advanceApplied > 0;

  const handleCopyText = () => {
    const text = generateReceiptWhatsAppText(sale, businessName);
    navigator.clipboard.writeText(text);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full text-slate-100 shadow-2xl my-3 sm:my-6 flex flex-col max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] overflow-hidden">
        {/* Sticky Modal Top Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-900/95 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">Wholesale Trade Receipt</h2>
              <p className="text-xs text-slate-400">Download image (.png) or send directly to buyer on WhatsApp</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Receipt Body */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-6 space-y-5">
          {/* Action Toolbar on Top of Receipt */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              onClick={() => downloadReceiptPNG(sale, businessName, locationName)}
              className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-md"
            >
              <Download className="w-4 h-4" />
              <span>Download PNG</span>
            </button>

            <button
              onClick={() => sendReceiptViaWhatsApp(sale, businessName)}
              className="py-2.5 px-3 bg-emerald-700/80 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-md"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Send WhatsApp</span>
            </button>

            <button
              onClick={handlePrint}
              className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4 text-blue-400" />
              <span>Print / PDF</span>
            </button>

            <button
              onClick={handleCopyText}
              className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {copiedText ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-400" />
                  <span>Copy Text</span>
                </>
              )}
            </button>
          </div>

          {/* THE RECEIPT CARD (White Paper Style for maximum contrast & crispness) */}
          <div
            id="printable-receipt"
            className="bg-white text-slate-900 rounded-xl p-6 sm:p-8 shadow-2xl border border-slate-200 font-sans relative overflow-hidden"
          >
            {/* Business Header */}
            <div className="text-center pb-5 border-b border-slate-200">
              <span className="text-xs font-bold tracking-widest text-emerald-700 uppercase block mb-1">
                Official Scale Voucher
              </span>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {businessName.toUpperCase()}
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                {locationName} · Fresh Green Chilli Wholesale
              </p>
            </div>

            {/* Invoice & Buyer Information Grid */}
            <div className="grid grid-cols-2 gap-4 py-4 text-xs border-b border-slate-200">
              <div>
                <span className="text-slate-500 block">Billed To (Buyer):</span>
                <strong className="text-sm font-bold text-slate-900 block mt-0.5">{sale.buyerName}</strong>
                {sale.buyerPhone && (
                  <span className="font-mono text-slate-600 block mt-0.5">{sale.buyerPhone}</span>
                )}
              </div>

              <div className="text-right">
                <span className="text-slate-500 block">Invoice Number:</span>
                <strong className="text-sm font-mono font-bold text-slate-900 block mt-0.5">#{sale.invoiceNo}</strong>
                <span className="font-mono text-slate-600 block mt-0.5">Date: {sale.date}</span>
              </div>
            </div>

            {/* Itemized Table */}
            <div className="py-4">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider">
                    <th className="py-2 text-left">Chilli Variety</th>
                    <th className="py-2 text-center">Bags</th>
                    <th className="py-2 text-center">Net Scale Weight</th>
                    <th className="py-2 text-center">Rate / kg</th>
                    <th className="py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it, idx) => (
                    <tr key={idx} className="text-slate-800">
                      <td className="py-3 font-semibold text-slate-900">
                        {it.varietyName}
                      </td>
                      <td className="py-3 text-center font-mono">
                        {it.bagsCount > 0 ? `${it.bagsCount} bags` : '—'}
                      </td>
                      <td className="py-3 text-center font-mono font-semibold">{formatWeight(it.netWeightKg)}</td>
                      <td className="py-3 text-center font-mono">Rs. {it.ratePerKg.toLocaleString('en-LK')}</td>
                      <td className="py-3 text-right font-mono font-bold text-slate-900">
                        Rs. {it.lineTotal.toLocaleString('en-LK')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals & Payment Summary Card */}
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5 text-xs font-mono">
              <div className="flex justify-between items-center text-slate-600">
                <span className="font-sans">Total Volume Traded:</span>
                <span className="font-bold text-slate-900">
                  {totalBags > 0 ? `${totalBags} bags (${formatWeight(totalWeight)})` : formatWeight(totalWeight)}
                </span>
              </div>

              <div className="flex justify-between items-center text-sm font-bold text-slate-900 border-t border-slate-200 pt-2">
                <span className="font-sans">TOTAL INVOICE AMOUNT:</span>
                <span className="text-base text-slate-950 font-bold">{formatCurrency(sale.totalAmount)}</span>
              </div>

              <div className="flex justify-between items-center text-emerald-700">
                <span className="font-sans font-semibold">Amount Paid on Pickup:</span>
                <span className="font-bold">Rs. {totalPaid.toLocaleString('en-LK')}</span>
              </div>

              {advanceApplied > 0 && (
                <div className="flex justify-between items-center text-cyan-700 bg-cyan-50 px-2 py-1 rounded border border-cyan-200">
                  <span className="font-sans font-semibold">Applied via Buyer Advance:</span>
                  <span className="font-bold">Rs. {advanceApplied.toLocaleString('en-LK')}</span>
                </div>
              )}

              {writeOffAmount > 0 && (
                <div className="flex justify-between items-center text-amber-800 bg-amber-50 px-2 py-1 rounded border border-amber-200">
                  <span className="font-sans font-semibold">Price Adjustment / Write-Off:</span>
                  <span className="font-bold">-Rs. {writeOffAmount.toLocaleString('en-LK')}</span>
                </div>
              )}

              <div className="flex justify-between items-center text-sm border-t border-slate-200 pt-2">
                <span className="font-sans font-bold text-slate-800">Remaining Cash Due:</span>
                <span className={`font-bold ${remainingCredit > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  Rs. {remainingCredit.toLocaleString('en-LK')}
                </span>
              </div>

              {remainingCredit > 0 && (
                <div className="flex justify-between items-center text-[11px] text-amber-800 bg-amber-50 p-2 rounded border border-amber-200 font-sans">
                  <span>Agreed Payment Due Date:</span>
                  <strong className="font-mono">{sale.dueDate}</strong>
                </div>
              )}
            </div>

            {/* Status Stamp & Terms Note */}
            <div className="mt-5 pt-4 border-t border-dashed border-slate-300 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[11px] text-slate-500 text-center sm:text-left leading-relaxed">
                <div>Fresh green chilli weighed and delivered on certified scales.</div>
                <div>Please inspect produce sacks at loading time.</div>
                {sale.notes && <div className="mt-1 italic text-slate-600">Note: {sale.notes}</div>}
              </div>

              {/* Verified Stamp Badge */}
              <div
                className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-bold tracking-wider uppercase shrink-0 ${
                  isAdvanceSettled
                    ? 'border-cyan-600 bg-cyan-50 text-cyan-800'
                    : isPaidInFull
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                    : 'border-amber-600 bg-amber-50 text-amber-700'
                }`}
              >
                {isAdvanceSettled
                  ? 'BUYER ADVANCE · Rs. 0 DUE ✓'
                  : isPaidInFull
                  ? 'PAID IN FULL ✓'
                  : 'CREDIT / UNPAID'}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-900/95 flex items-center justify-between gap-3 sticky bottom-0 z-20 shrink-0">
          <div className="text-xs text-slate-400">
            Invoice: <span className="font-mono text-white font-bold">{sale.invoiceNo}</span> · {sale.buyerName}
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
