import React, { useState, useEffect } from 'react';
import { FarmerPurchase, BuyerSale } from '../types';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight, getSalePaymentTotals } from '../utils/tradingMath';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
import { X, AlertCircle, Pencil, Save, Banknote, Plus, Trash2 } from 'lucide-react';

export type EditableLedgerEntry =
  | { kind: 'PURCHASE'; purchase: FarmerPurchase }
  | { kind: 'SALE'; sale: BuyerSale };

interface EditEntryModalProps {
  isOpen: boolean;
  entry: EditableLedgerEntry | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

interface EditableSaleLine {
  key: string;
  varietyId: string;
  netWeightKg: number | '';
  bagsCount: number | '';
  ratePerKg: number | '';
}

export const EditEntryModal: React.FC<EditEntryModalProps> = ({
  isOpen,
  entry,
  onClose,
  onSaved,
}) => {
  const { varieties, cashTransactions, updateFarmerPurchase, updateBuyerSale } = useChili();

  // Shared fields
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Purchase state
  const [farmerName, setFarmerName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [purchaseVarietyId, setPurchaseVarietyId] = useState('');
  const [purchaseWeightKg, setPurchaseWeightKg] = useState<number | ''>('');
  const [purchaseBags, setPurchaseBags] = useState<number | ''>('');
  const [purchaseRate, setPurchaseRate] = useState<number | ''>('');
  const [laborFee, setLaborFee] = useState<number | ''>(0);
  const [scaleFee, setScaleFee] = useState<number | ''>(0);
  const [purchasePayType, setPurchasePayType] = useState<'FULL_CASH' | 'PAY_LATER' | 'SPLIT'>('FULL_CASH');
  const [purchaseCashPaid, setPurchaseCashPaid] = useState<number | ''>('');
  const [purchasePayMode, setPurchasePayMode] = useState<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET'>('CASH_DRAWER');
  const [purchaseDueDate, setPurchaseDueDate] = useState('');

  // Sale state
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [saleLines, setSaleLines] = useState<EditableSaleLine[]>([]);
  const [salePayType, setSalePayType] = useState<'FULL_CASH' | 'FULL_CREDIT' | 'SPLIT'>('FULL_CASH');
  const [saleCashPaid, setSaleCashPaid] = useState<number | ''>('');
  const [salePayMode, setSalePayMode] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [saleDueDate, setSaleDueDate] = useState('');

  useEffect(() => {
    if (!isOpen || !entry) return;
    setError(null);

    if (entry.kind === 'PURCHASE') {
      const p = entry.purchase;
      setDate(p.date);
      setFarmerName(p.farmerName);
      setPhone(p.phone || '');
      setVillage(p.village || '');
      setPurchaseVarietyId(p.varietyId);
      setPurchaseWeightKg(p.netWeightKg);
      setPurchaseBags(p.bagsCount > 0 ? p.bagsCount : '');
      setPurchaseRate(p.ratePerKg);
      setLaborFee(p.unloadingLaborFee || 0);
      setScaleFee(p.weighScaleFee || 0);

      const unpaid = p.unpaidPayableToFarmer || 0;
      const paid = p.netCashPaidToFarmer || 0;
      if (unpaid <= 0) {
        setPurchasePayType('FULL_CASH');
      } else if (paid <= 0) {
        setPurchasePayType('PAY_LATER');
      } else {
        setPurchasePayType('SPLIT');
      }
      setPurchaseCashPaid(paid);
      const linkedTx = cashTransactions.find(
        (tx) => tx.type === 'FARMER_PAYOUT' && tx.relatedEntityId === p.id
      );
      setPurchasePayMode(
        linkedTx?.paymentMode === 'WALLET'
          ? 'WALLET'
          : linkedTx?.paymentMode === 'BANK_UPI'
          ? 'BANK_UPI'
          : 'CASH_DRAWER'
      );
      setPurchaseDueDate(p.paymentDueDate || p.date);
      setNotes(p.notes || '');
    } else {
      const s = entry.sale;
      setDate(s.date);
      setBuyerName(s.buyerName);
      setBuyerPhone(s.buyerPhone || '');

      const sourceItems =
        s.items && s.items.length > 0
          ? s.items
          : [
              {
                varietyId: s.varietyId,
                varietyName: s.varietyName,
                bagsCount: s.bagsCount,
                netWeightKg: s.netWeightKg,
                ratePerKg: s.ratePerKg,
                costBasisPerKg: s.costBasisPerKg,
                lineTotal: s.totalAmount,
                lineGrossProfit: s.grossProfit,
              },
            ];

      setSaleLines(
        sourceItems.map((it, idx) => ({
          key: `${s.id}-line-${idx}`,
          varietyId: it.varietyId,
          netWeightKg: it.netWeightKg,
          bagsCount: it.bagsCount > 0 ? it.bagsCount : '',
          ratePerKg: it.ratePerKg,
        }))
      );

      const { totalPaid, remainingCredit } = getSalePaymentTotals(s);
      if (remainingCredit <= 0) {
        setSalePayType('FULL_CASH');
      } else if (totalPaid <= 0) {
        setSalePayType('FULL_CREDIT');
      } else {
        setSalePayType('SPLIT');
      }
      setSaleCashPaid(totalPaid);
      const linkedSaleTx = cashTransactions.find(
        (tx) => tx.type === 'BUYER_CASH_SALE' && tx.relatedEntityId === s.id
      );
      const firstMode =
        s.paymentHistory && s.paymentHistory.length > 0
          ? s.paymentHistory[0].paymentMode
          : linkedSaleTx?.paymentMode === 'WALLET'
          ? 'WALLET'
          : linkedSaleTx?.paymentMode === 'BANK_UPI'
          ? 'BANK_UPI'
          : 'CASH';
      setSalePayMode(
        firstMode === 'WALLET' ? 'WALLET' : firstMode === 'BANK_UPI' ? 'BANK_UPI' : 'CASH'
      );
      setSaleDueDate(s.dueDate || s.date);
      setNotes(s.notes || '');
    }
  }, [isOpen, entry, cashTransactions]);

  if (!isOpen || !entry) return null;

  // Derived Purchase calculations
  const pWeight = typeof purchaseWeightKg === 'number' ? purchaseWeightKg : 0;
  const pBags = typeof purchaseBags === 'number' && purchaseBags > 0 ? Math.round(purchaseBags) : 0;
  const pRate = typeof purchaseRate === 'number' ? purchaseRate : 0;
  const pLabor = typeof laborFee === 'number' ? Math.max(0, Math.round(laborFee)) : 0;
  const pScale = typeof scaleFee === 'number' ? Math.max(0, Math.round(scaleFee)) : 0;
  const pGross = Math.round(pWeight * pRate);
  const pNetPayable = Math.max(0, pGross - pLabor - pScale);

  const pActualPaid =
    purchasePayType === 'FULL_CASH'
      ? pNetPayable
      : purchasePayType === 'PAY_LATER'
      ? 0
      : Math.min(pNetPayable, Math.max(0, typeof purchaseCashPaid === 'number' ? Math.round(purchaseCashPaid) : 0));
  const pUnpaid = Math.max(0, pNetPayable - pActualPaid);

  // Derived Sale calculations
  const saleTotalWeight = Math.round(
    saleLines.reduce((acc, l) => acc + (typeof l.netWeightKg === 'number' ? Math.max(0, l.netWeightKg) : 0), 0) * 100
  ) / 100;
  const saleInvoiceTotal = saleLines.reduce((acc, l) => {
    const wt = typeof l.netWeightKg === 'number' ? Math.max(0, l.netWeightKg) : 0;
    const rt = typeof l.ratePerKg === 'number' ? Math.max(0, l.ratePerKg) : 0;
    return acc + Math.round(wt * rt);
  }, 0);
  const sActualPaid =
    salePayType === 'FULL_CASH'
      ? saleInvoiceTotal
      : salePayType === 'FULL_CREDIT'
      ? 0
      : Math.min(saleInvoiceTotal, Math.max(0, typeof saleCashPaid === 'number' ? Math.round(saleCashPaid) : 0));
  const sRemainingCredit = Math.max(0, saleInvoiceTotal - sActualPaid);

  const handleAddSaleLine = () => {
    const defaultVar = varieties[0]?.id || '';
    setSaleLines((prev) => [
      ...prev,
      {
        key: `new-line-${Date.now()}-${prev.length}`,
        varietyId: defaultVar,
        netWeightKg: '',
        bagsCount: '',
        ratePerKg: '',
      },
    ]);
  };

  const handleRemoveSaleLine = (key: string) => {
    if (saleLines.length <= 1) return;
    setSaleLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (entry.kind === 'PURCHASE') {
      if (!farmerName.trim()) {
        setError('Farmer name is required.');
        return;
      }
      if (!date.trim()) {
        setError('Purchase date is required.');
        return;
      }
      if (pWeight <= 0) {
        setError('Weight (kg) must be greater than zero.');
        return;
      }
      if (purchaseRate === '' || !Number.isFinite(pRate) || pRate < 0) {
        setError('Rate per kg must be 0 or greater.');
        return;
      }

      const res = updateFarmerPurchase({
        id: entry.purchase.id,
        date,
        farmerName: farmerName.trim(),
        phone: phone.trim(),
        village: village.trim(),
        varietyId: purchaseVarietyId,
        bagsCount: pBags,
        netWeightKg: pWeight,
        ratePerKg: pRate,
        unloadingLaborFee: pLabor,
        weighScaleFee: pScale,
        cashPaidTotal: pActualPaid,
        paymentMode: purchasePayMode,
        paymentDueDate: pUnpaid > 0 ? purchaseDueDate || date : date,
        notes: notes.trim(),
      });

      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
    } else {
      if (!buyerName.trim()) {
        setError('Buyer name is required.');
        return;
      }
      if (!date.trim()) {
        setError('Sale date is required.');
        return;
      }

      const cleanedItems = saleLines.map((l) => ({
        varietyId: l.varietyId,
        bagsCount: typeof l.bagsCount === 'number' && l.bagsCount > 0 ? Math.round(l.bagsCount) : 0,
        netWeightKg: typeof l.netWeightKg === 'number' ? Math.max(0, l.netWeightKg) : 0,
        ratePerKg: typeof l.ratePerKg === 'number' ? Math.max(0, l.ratePerKg) : 0,
      }));

      if (cleanedItems.some((it) => it.netWeightKg <= 0 || it.ratePerKg <= 0)) {
        setError('Every sale item requires weight (kg) and rate per kg greater than zero.');
        return;
      }

      const res = updateBuyerSale({
        id: entry.sale.id,
        date,
        buyerName: buyerName.trim(),
        buyerPhone: buyerPhone.trim(),
        items: cleanedItems,
        cashPaidTotal: sActualPaid,
        paymentMode: salePayMode,
        dueDate: saleDueDate || date,
        notes: notes.trim(),
      });

      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
    }
  };

  const titleLabel =
    entry.kind === 'PURCHASE'
      ? `Edit Purchase #${entry.purchase.invoiceNo}`
      : `Edit Sale #${entry.sale.invoiceNo}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start"
      role="dialog"
      aria-modal="true"
      aria-label={titleLabel}
    >
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full text-slate-100 shadow-2xl my-3 sm:my-6 flex flex-col max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-900/95 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-lg ${
                entry.kind === 'PURCHASE'
                  ? 'bg-red-600/20 text-red-400'
                  : 'bg-emerald-500/20 text-emerald-400'
              }`}
            >
              <Pencil className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">{titleLabel}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          id="edit-entry-form"
          onSubmit={handleSubmit}
          onFocusCapture={handleFocusCenterScroll}
          className="overflow-y-auto flex-1 p-4 sm:p-6 space-y-4"
        >
          {error && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 rounded-lg text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {entry.kind === 'PURCHASE' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Purchase Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Farmer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={farmerName}
                    onChange={(e) => setFarmerName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Village / Farm Area
                  </label>
                  <input
                    type="text"
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Chilli Variety *
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {varieties.map((v) => {
                    const selected = purchaseVarietyId === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setPurchaseVarietyId(v.id)}
                        className={`p-2.5 rounded-lg border text-left text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'bg-red-950/40 border-red-500 text-white ring-1 ring-red-500'
                            : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="font-bold">{v.name}</div>
                        <div className="text-[11px] text-slate-400">{v.grade}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Weight, Price, Sacks (Optional) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Weight (kg) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min="0.5"
                    required
                    value={purchaseWeightKg}
                    onChange={(e) =>
                      setPurchaseWeightKg(e.target.value === '' ? '' : parseFloat(e.target.value))
                    }
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Rate / kg (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={purchaseRate}
                    onChange={(e) =>
                      setPurchaseRate(e.target.value === '' ? '' : parseFloat(e.target.value))
                    }
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Number of Sacks (Optional)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    placeholder="Optional"
                    value={purchaseBags}
                    onChange={(e) =>
                      setPurchaseBags(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                    }
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Labor & Weigh Fees */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Unloading Labor Fee (Rs.)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={laborFee}
                    onChange={(e) =>
                      setLaborFee(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                    }
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Weigh-Scale Fee (Rs.)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={scaleFee}
                    onChange={(e) =>
                      setScaleFee(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                    }
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
              </div>

              {/* Payment Terms */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Banknote className="w-4 h-4 text-emerald-400" />
                  <span>Farmer Payment Settlement</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPurchasePayType('FULL_CASH')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      purchasePayType === 'FULL_CASH'
                        ? 'bg-emerald-950/70 border-emerald-500 text-emerald-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Paid in Full
                  </button>
                  <button
                    type="button"
                    onClick={() => setPurchasePayType('PAY_LATER')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      purchasePayType === 'PAY_LATER'
                        ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Pay Later (Rs. 0)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPurchasePayType('SPLIT')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      purchasePayType === 'SPLIT'
                        ? 'bg-blue-950/70 border-blue-500 text-blue-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Custom Paid Amount
                  </button>
                </div>

                {purchasePayType === 'SPLIT' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Total Amount Paid (Rs.)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={pNetPayable}
                        value={purchaseCashPaid}
                        onChange={(e) =>
                          setPurchaseCashPaid(e.target.value === '' ? '' : parseFloat(e.target.value))
                        }
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Remaining Payable to Farmer
                      </label>
                      <div className="px-3 py-2 bg-slate-900/60 border border-slate-800 rounded-lg text-sm font-mono font-bold text-amber-400">
                        {formatCurrency(pUnpaid)}
                      </div>
                    </div>
                  </div>
                )}

                {purchasePayType !== 'PAY_LATER' && (
                  <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                    <span className="text-slate-400">Paid from:</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={purchasePayMode === 'CASH_DRAWER'}
                        onChange={() => setPurchasePayMode('CASH_DRAWER')}
                      />
                      <span>Drawer</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={purchasePayMode === 'BANK_UPI'}
                        onChange={() => setPurchasePayMode('BANK_UPI')}
                      />
                      <span>Bank Account</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={purchasePayMode === 'WALLET'}
                        onChange={() => setPurchasePayMode('WALLET')}
                      />
                      <span>Wallet</span>
                    </label>
                  </div>
                )}

                {pUnpaid > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-amber-300 mb-1">
                      Agreed Due Date
                    </label>
                    <input
                      type="date"
                      value={purchaseDueDate}
                      onChange={(e) => setPurchaseDueDate(e.target.value)}
                      className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                    />
                  </div>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Quality, moisture, transport notes..."
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Recalculated Summary */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs font-mono space-y-1.5">
                <div className="flex justify-between text-slate-400">
                  <span>Gross Value ({formatWeight(pWeight)} × Rs. {pRate}):</span>
                  <span className="text-white">{formatCurrency(pGross)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm">
                  <span className="text-slate-300">Net Payable to Farmer:</span>
                  <span className="text-white">{formatCurrency(pNetPayable)}</span>
                </div>
                <div className="flex justify-between text-emerald-400">
                  <span>Paid Now:</span>
                  <span className="font-bold">{formatCurrency(pActualPaid)}</span>
                </div>
                {pUnpaid > 0 && (
                  <div className="flex justify-between text-amber-400 font-bold">
                    <span>Pay Later Balance:</span>
                    <span>{formatCurrency(pUnpaid)}</span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Sale Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Buyer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Buyer Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Editable Line Items */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Sale Line Items
                  </span>
                  <button
                    type="button"
                    onClick={handleAddSaleLine}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>

                {saleLines.map((line, index) => {
                  const lineWt = typeof line.netWeightKg === 'number' ? line.netWeightKg : 0;
                  const lineRt = typeof line.ratePerKg === 'number' ? line.ratePerKg : 0;
                  const lineTotal = Math.round(lineWt * lineRt);
                  return (
                    <div
                      key={line.key}
                      className="p-3 bg-slate-800/50 border border-slate-700/70 rounded-xl space-y-2"
                    >
                      <div className="grid grid-cols-12 gap-2 items-end">
                        <div className="col-span-12 sm:col-span-4">
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Chilli Variety
                          </label>
                          <select
                            aria-label={`Line ${index + 1} variety`}
                            value={line.varietyId}
                            onChange={(e) =>
                              setSaleLines((prev) =>
                                prev.map((item) =>
                                  item.key === line.key
                                    ? { ...item, varietyId: e.target.value }
                                    : item
                                )
                              )
                            }
                            className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                          >
                            {varieties.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({v.grade})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-4 sm:col-span-3">
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Weight (kg) *
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.5"
                            min="0.5"
                            required
                            aria-label={`Line ${index + 1} weight kg`}
                            value={line.netWeightKg}
                            onChange={(e) =>
                              setSaleLines((prev) =>
                                prev.map((item) =>
                                  item.key === line.key
                                    ? {
                                        ...item,
                                        netWeightKg:
                                          e.target.value === '' ? '' : parseFloat(e.target.value),
                                      }
                                    : item
                                )
                              )
                            }
                            className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-3">
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Rate / kg (Rs.) *
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="1"
                            required
                            aria-label={`Line ${index + 1} rate per kg`}
                            value={line.ratePerKg}
                            onChange={(e) =>
                              setSaleLines((prev) =>
                                prev.map((item) =>
                                  item.key === line.key
                                    ? {
                                        ...item,
                                        ratePerKg:
                                          e.target.value === '' ? '' : parseFloat(e.target.value),
                                      }
                                    : item
                                )
                              )
                            }
                            className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-2 flex items-end gap-1">
                          <div className="flex-1">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Sacks (Opt.)
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              placeholder="Opt."
                              aria-label={`Line ${index + 1} sacks optional`}
                              value={line.bagsCount}
                              onChange={(e) =>
                                setSaleLines((prev) =>
                                  prev.map((item) =>
                                    item.key === line.key
                                      ? {
                                          ...item,
                                          bagsCount:
                                            e.target.value === ''
                                              ? ''
                                              : parseInt(e.target.value, 10),
                                        }
                                      : item
                                  )
                                )
                              }
                              className="w-full px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                            />
                          </div>
                          {saleLines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSaleLine(line.key)}
                              aria-label={`Remove line ${index + 1}`}
                              className="p-2 bg-slate-900 hover:bg-rose-950 text-slate-400 hover:text-rose-400 border border-slate-700 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="text-right text-[11px] font-mono text-slate-400">
                        Line Total:{' '}
                        <strong className="text-emerald-400">{formatCurrency(lineTotal)}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Payment Breakdown */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Banknote className="w-4 h-4 text-emerald-400" />
                  <span>Buyer Payment Collected</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSalePayType('FULL_CASH')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      salePayType === 'FULL_CASH'
                        ? 'bg-emerald-950/70 border-emerald-500 text-emerald-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Paid in Full
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalePayType('FULL_CREDIT')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      salePayType === 'FULL_CREDIT'
                        ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Full Credit (Rs. 0)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalePayType('SPLIT')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      salePayType === 'SPLIT'
                        ? 'bg-blue-950/70 border-blue-500 text-blue-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Custom Paid Amount
                  </button>
                </div>

                {salePayType === 'SPLIT' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Total Amount Paid (Rs.)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={saleInvoiceTotal}
                        value={saleCashPaid}
                        onChange={(e) =>
                          setSaleCashPaid(e.target.value === '' ? '' : parseFloat(e.target.value))
                        }
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Remaining Buyer Credit
                      </label>
                      <div className="px-3 py-2 bg-slate-900/60 border border-slate-800 rounded-lg text-sm font-mono font-bold text-amber-400">
                        {formatCurrency(sRemainingCredit)}
                      </div>
                    </div>
                  </div>
                )}

                {salePayType !== 'FULL_CREDIT' && (
                  <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                    <span className="text-slate-400">Deposited to:</span>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={salePayMode === 'CASH'}
                        onChange={() => setSalePayMode('CASH')}
                      />
                      <span>Drawer</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={salePayMode === 'BANK_UPI'}
                        onChange={() => setSalePayMode('BANK_UPI')}
                      />
                      <span>Bank Account</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={salePayMode === 'WALLET'}
                        onChange={() => setSalePayMode('WALLET')}
                      />
                      <span>Wallet</span>
                    </label>
                  </div>
                )}

                {sRemainingCredit > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-amber-300 mb-1">
                      Credit Due Date
                    </label>
                    <input
                      type="date"
                      value={saleDueDate}
                      onChange={(e) => setSaleDueDate(e.target.value)}
                      className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                    />
                  </div>
                )}
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery, cheque, or trade notes..."
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Recalculated Summary */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs font-mono space-y-1.5">
                <div className="flex justify-between text-slate-400">
                  <span>Total Weight Sold:</span>
                  <span className="text-white">{formatWeight(saleTotalWeight)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm">
                  <span className="text-slate-300">Total Invoice Amount:</span>
                  <span className="text-white">{formatCurrency(saleInvoiceTotal)}</span>
                </div>
                <div className="flex justify-between text-emerald-400">
                  <span>Collected:</span>
                  <span className="font-bold">{formatCurrency(sActualPaid)}</span>
                </div>
                {sRemainingCredit > 0 && (
                  <div className="flex justify-between text-amber-400 font-bold">
                    <span>Remaining Buyer Credit:</span>
                    <span>{formatCurrency(sRemainingCredit)}</span>
                  </div>
                )}
              </div>
            </>
          )}
        </form>

        {/* Sticky Footer */}
        <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-900/95 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="edit-entry-form"
            className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center gap-1.5 shadow-md cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Save Changes</span>
          </button>
        </div>
      </div>
    </div>
  );
};
