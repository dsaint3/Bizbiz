import React, { useState } from 'react';
import { BuyerSale } from '../types';
import { formatCurrency, getSalePaymentTotals } from '../utils/tradingMath';
import { X, Copy, Check, MessageSquare, ExternalLink } from 'lucide-react';

interface WhatsAppReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: BuyerSale | null;
}

export const WhatsAppReminderModal: React.FC<WhatsAppReminderModalProps> = ({
  isOpen,
  onClose,
  sale,
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen || !sale) return null;

  const { totalPaid, writeOffAmount, remainingCredit: remaining } = getSalePaymentTotals(sale);

  const reminderMessage = `Dear ${sale.buyerName},

Greetings from Chilli Trade Ledger.

This is a polite reminder regarding Invoice #${sale.invoiceNo} dated ${sale.date} for ${sale.bagsCount} bags (${sale.netWeightKg} kg) of ${sale.varietyName} chilli.

Total Invoice Value: ${formatCurrency(sale.totalAmount)}
Total Paid to Date: ${formatCurrency(totalPaid)}${
    writeOffAmount > 0 ? `\nPrice Adjustment / Discount: -${formatCurrency(writeOffAmount)}` : ''
  }
Outstanding Balance: ${formatCurrency(remaining)}
Due Date: ${sale.dueDate}

Kindly arrange the settlement of this pending balance at your earliest convenience. You may settle in cash at the store or via bank transfer.

Thank you for your valued partnership!`;

  const handleCopy = () => {
    navigator.clipboard.writeText(reminderMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Clean phone number for WhatsApp URL
  const cleanPhone = sale.buyerPhone.replace(/[^0-9]/g, '');
  const waUrl = cleanPhone
    ? `https://wa.me/${cleanPhone.startsWith('0') ? '94' + cleanPhone.slice(1) : cleanPhone}?text=${encodeURIComponent(
        reminderMessage
      )}`
    : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-600/20 text-emerald-400 rounded-lg">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Payment Reminder Notice</h2>
              <p className="text-xs text-slate-400">Pre-drafted payment follow-up for {sale.buyerName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Outstanding Balance:</span>
            <span className="font-bold text-rose-400 font-mono text-sm">{formatCurrency(remaining)}</span>
          </div>

          <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 text-xs text-slate-300 font-mono whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
            {reminderMessage}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <button
              onClick={handleCopy}
              className="flex-1 py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Copied to Clipboard!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-400" />
                  <span>Copy Message Text</span>
                </>
              )}
            </button>

            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Open in WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
