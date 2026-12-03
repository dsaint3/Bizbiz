import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useChili } from '../context/ChiliContext';
import { FarmerPurchase } from '../types';
import { formatCurrency, formatWeight, shiftLocalDateString } from '../utils/tradingMath';
import { classifyStockItemKind, collectKnownOtherItemNames } from '../utils/stockDisplay';
import { formatLastPriceHint, getLatestItemPriceHint } from '../utils/priceHistory';
import { getSavedBuyingRateForItem } from '../utils/todayDashboard';
import { computeBuyBillSummary, computeBuyLineTotal } from '../utils/transactionBill';
import { handleFocusCenterScroll, scrollElementIntoCenter } from '../utils/scrollHelpers';
import {
  X,
  Scale,
  AlertCircle,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface FarmerPurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface BuyCartRow {
  rowId: string;
  itemSelection: string; // varietyId OR 'OTHER:<name>' OR '__NEW__'
  customNameInput: string;
  weightInput: string;
  rateInput: string;
  rateManuallyEdited?: boolean;
}

interface BuyReceiptState {
  billVoucherNo: string;
  date: string;
  farmerName: string;
  village: string;
  purchases: FarmerPurchase[];
  totalWeightKg: number;
  subtotalGross: number;
  totalFees: number;
  netTotalPayable: number;
  actualCashPaid: number;
  unpaidPayable: number;
  paymentDueDate?: string;
}

const PRODUCE_QUICK_SUGGESTIONS = ['Mango', 'Lady Fingers', 'Tomatoes', 'Lime', 'Beans'];

export const FarmerPurchaseModal: React.FC<FarmerPurchaseModalProps> = ({ isOpen, onClose }) => {
  const {
    varieties,
    stockLots,
    farmerPurchases,
    buyerSales,
    manualMarketRates,
    drawerCash,
    bankBalance,
    walletBalance,
    addFarmerPurchaseBill,
    todayDate,
  } = useChili();

  const chilliVarieties = useMemo(
    () => varieties.filter((v) => classifyStockItemKind(v.id, v.name) !== 'OTHER'),
    [varieties]
  );

  const knownOtherItems = useMemo(
    () => collectKnownOtherItemNames(varieties, stockLots, farmerPurchases, manualMarketRates),
    [varieties, stockLots, farmerPurchases, manualMarketRates]
  );

  const recentFarmers = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const p of farmerPurchases) {
      const name = (p.farmerName || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(name);
      }
      if (list.length >= 12) break;
    }
    return list;
  }, [farmerPurchases]);

  const defaultFirstSelection = chilliVarieties[0]?.id || varieties[0]?.id || '__NEW__';

  const getTodaySavedRateString = (selection: string, customName = ''): string => {
    let target: { varietyId?: string; itemName: string } | null = null;
    if (selection === '__NEW__') {
      const typed = customName.trim();
      if (!typed) return '';
      const existingVar = varieties.find(
        (v) => v.name.trim().toLowerCase() === typed.toLowerCase()
      );
      target = { varietyId: existingVar?.id, itemName: existingVar?.name || typed };
    } else if (selection.startsWith('OTHER:')) {
      const name = selection.slice(6);
      const existingVar = varieties.find(
        (v) => v.name.trim().toLowerCase() === name.toLowerCase()
      );
      target = { varietyId: existingVar?.id, itemName: existingVar?.name || name };
    } else {
      const v = varieties.find((item) => item.id === selection);
      if (v) target = { varietyId: v.id, itemName: v.name };
    }
    if (!target) return '';
    const saved = getSavedBuyingRateForItem(todayDate, target, manualMarketRates);
    return typeof saved === 'number' && saved > 0 ? String(saved) : '';
  };

  const makeEmptyRow = (selection: string): BuyCartRow => ({
    rowId: `buy-row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemSelection: selection,
    customNameInput: '',
    weightInput: '',
    rateInput: getTodaySavedRateString(selection),
    rateManuallyEdited: false,
  });

  const [farmerName, setFarmerName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [cartRows, setCartRows] = useState<BuyCartRow[]>(() => [makeEmptyRow(defaultFirstSelection)]);

  // Collapsed optional fields
  const [bagsCount, setBagsCount] = useState<number | ''>('');
  const [unloadingLaborFee, setUnloadingLaborFee] = useState<number>(0);
  const [weighScaleFee, setWeighScaleFee] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  // Payment terms
  const [paymentType, setPaymentType] = useState<'FULL_CASH' | 'PAY_LATER' | 'SPLIT'>('FULL_CASH');
  const [advanceCashNow, setAdvanceCashNow] = useState<number | ''>('');
  const [paymentModeForCash, setPaymentModeForCash] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [dueDate, setDueDate] = useState<string>(() => shiftLocalDateString(3));

  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<BuyReceiptState | null>(null);
  const buyRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pendingScrollRowIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (isOpen && !successReceipt) {
      setDueDate(shiftLocalDateString(3));
      setCartRows((prev) =>
        prev.map((row) => {
          const nextSelection = row.itemSelection || defaultFirstSelection;
          if (row.rateManuallyEdited) {
            return nextSelection === row.itemSelection ? row : { ...row, itemSelection: nextSelection };
          }
          const prefilledRate = getTodaySavedRateString(nextSelection, row.customNameInput);
          return {
            ...row,
            itemSelection: nextSelection,
            rateInput: prefilledRate,
          };
        })
      );
    }
  }, [isOpen, successReceipt, defaultFirstSelection, todayDate, manualMarketRates]);

  useEffect(() => {
    const targetId = pendingScrollRowIdRef.current;
    if (!targetId) return;
    const el = buyRowRefs.current[targetId];
    if (!el) return;
    pendingScrollRowIdRef.current = null;
    scrollElementIntoCenter(el, 90);
  }, [cartRows]);

  if (!isOpen) return null;

  const resolveRowItem = (row: BuyCartRow): { varietyId?: string; itemName: string; isChilli: boolean } => {
    if (row.itemSelection === '__NEW__') {
      const typed = row.customNameInput.trim();
      const matchedKnown = knownOtherItems.find((n) => n.toLowerCase() === typed.toLowerCase());
      const resolvedName = matchedKnown || typed;
      const existingVar = varieties.find(
        (v) => v.name.trim().toLowerCase() === resolvedName.toLowerCase()
      );
      return {
        varietyId: existingVar?.id,
        itemName: existingVar?.name || resolvedName,
        isChilli: existingVar ? classifyStockItemKind(existingVar.id, existingVar.name) !== 'OTHER' : false,
      };
    }

    if (row.itemSelection.startsWith('OTHER:')) {
      const name = row.itemSelection.slice(6);
      const existingVar = varieties.find((v) => v.name.trim().toLowerCase() === name.toLowerCase());
      return {
        varietyId: existingVar?.id,
        itemName: existingVar?.name || name,
        isChilli: false,
      };
    }

    const v = varieties.find((item) => item.id === row.itemSelection);
    return {
      varietyId: v?.id,
      itemName: v?.name || '',
      isChilli: v ? classifyStockItemKind(v.id, v.name) !== 'OTHER' : false,
    };
  };

  const billSummary = computeBuyBillSummary(
    cartRows.map((row, idx) => {
      const resolved = resolveRowItem(row);
      const wt = parseFloat(row.weightInput);
      const rate = parseFloat(row.rateInput);
      return {
        rowId: row.rowId,
        itemName: resolved.itemName,
        varietyId: resolved.varietyId,
        weightKg: Number.isFinite(wt) && wt > 0 ? wt : 0,
        ratePerKg: Number.isFinite(rate) && rate >= 0 ? rate : 0,
        bagsCount: idx === 0 && typeof bagsCount === 'number' && bagsCount > 0 ? Math.round(bagsCount) : 0,
      };
    }),
    unloadingLaborFee,
    weighScaleFee,
    paymentType,
    typeof advanceCashNow === 'number' ? advanceCashNow : 0
  );

  const isCashInsufficient =
    billSummary.actualCashPaid > 0 &&
    (paymentModeForCash === 'CASH'
      ? billSummary.actualCashPaid > drawerCash
      : paymentModeForCash === 'BANK_UPI'
      ? billSummary.actualCashPaid > bankBalance
      : billSummary.actualCashPaid > walletBalance);

  const hasChilliInCart = cartRows.some((r) => resolveRowItem(r).isChilli);
  const hasValidCartRow = cartRows.some((row) => {
    const resolved = resolveRowItem(row);
    const wt = parseFloat(row.weightInput);
    const rate = parseFloat(row.rateInput);
    return (
      Boolean(resolved.itemName) &&
      Number.isFinite(wt) &&
      wt > 0 &&
      Number.isFinite(rate) &&
      rate >= 0
    );
  });
  const canSubmit =
    !isCashInsufficient &&
    billSummary.totalWeightKg > 0 &&
    hasValidCartRow;

  const updateRow = (rowId: string, patch: Partial<BuyCartRow>) => {
    setCartRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
    setError(null);
  };

  const handleAddRow = () => {
    // Pick a sensible next default item so adding a 2nd item is super convenient
    const usedSelections = new Set(cartRows.map((r) => r.itemSelection));
    const allOptions = [
      ...chilliVarieties.map((v) => v.id),
      ...knownOtherItems.map((n) => `OTHER:${n}`),
    ];
    const nextSuggested =
      allOptions.find((opt) => !usedSelections.has(opt)) || defaultFirstSelection;
    const newRow = makeEmptyRow(nextSuggested);
    pendingScrollRowIdRef.current = newRow.rowId;
    setCartRows((prev) => [...prev, newRow]);
    setError(null);
  };

  const handleRemoveRow = (rowId: string) => {
    if (cartRows.length <= 1) {
      setCartRows([makeEmptyRow(defaultFirstSelection)]);
      return;
    }
    setCartRows((prev) => prev.filter((r) => r.rowId !== rowId));
    setError(null);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    if (hasChilliInCart && !farmerName.trim()) {
      setError('Farmer name is required');
      return;
    }

    const totalSacks = typeof bagsCount === 'number' && bagsCount > 0 ? Math.round(bagsCount) : 0;
    const payloadItems: Array<{
      varietyId?: string;
      customItemName?: string;
      bagsCount?: number;
      grossWeightKg: number;
      ratePerKg: number;
    }> = [];

    for (let i = 0; i < cartRows.length; i++) {
      const row = cartRows[i];
      const resolved = resolveRowItem(row);
      const wt = parseFloat(row.weightInput);
      const rate = parseFloat(row.rateInput);
      const hasAnyValue =
        (Number.isFinite(wt) && wt > 0) ||
        (Boolean(row.rateManuallyEdited) && Number.isFinite(rate) && rate >= 0) ||
        row.itemSelection === '__NEW__';

      if (cartRows.length > 1 && !hasAnyValue) {
        continue;
      }

      if (!resolved.itemName) {
        setError(`Item #${i + 1}: Select or enter an item name`);
        return;
      }
      if (!Number.isFinite(wt) || wt <= 0) {
        setError(`${resolved.itemName}: Enter weight (kg) greater than zero`);
        return;
      }
      if (!Number.isFinite(rate) || rate < 0) {
        setError(`${resolved.itemName}: Enter unit price (Rs./kg) of 0 or greater`);
        return;
      }

      payloadItems.push({
        varietyId: resolved.varietyId,
        customItemName: resolved.varietyId ? undefined : resolved.itemName,
        bagsCount: payloadItems.length === 0 ? totalSacks : 0,
        grossWeightKg: wt,
        ratePerKg: rate,
      });
    }

    if (payloadItems.length === 0) {
      setError('Add at least one item with weight and price');
      return;
    }

    if (isCashInsufficient) {
      setError(
        `Insufficient balance for Rs. ${billSummary.actualCashPaid.toLocaleString('en-LK')}. Switch to 'Pay Later' or change money location.`
      );
      return;
    }

    if (billSummary.unpaidPayable > 0 && !dueDate) {
      setError('Please select a payment due date');
      return;
    }

    const res = addFarmerPurchaseBill({
      farmerName: farmerName.trim() || 'Market Supplier',
      phone,
      village,
      items: payloadItems,
      unloadingLaborFee,
      weighScaleFee,
      paymentType,
      cashPaidNow: billSummary.actualCashPaid,
      paymentDueDate: billSummary.unpaidPayable > 0 ? dueDate : todayDate,
      paymentModeForCash,
      notes,
    });

    if (!res.success || !res.purchases) {
      setError(res.message);
      return;
    }

    setSuccessReceipt({
      billVoucherNo: res.billVoucherNo || res.purchases[0]?.invoiceNo || '',
      date: res.purchases[0]?.date || todayDate,
      farmerName: res.purchases[0]?.farmerName || farmerName.trim() || 'Market Supplier',
      village: village.trim(),
      purchases: res.purchases,
      totalWeightKg: billSummary.totalWeightKg,
      subtotalGross: billSummary.subtotalGross,
      totalFees: billSummary.totalFees,
      netTotalPayable: billSummary.netTotalPayable,
      actualCashPaid: billSummary.actualCashPaid,
      unpaidPayable: billSummary.unpaidPayable,
      paymentDueDate: billSummary.unpaidPayable > 0 ? dueDate : undefined,
    });
  };

  const handleResetAndClose = () => {
    setFarmerName('');
    setPhone('');
    setVillage('');
    setCartRows([makeEmptyRow(defaultFirstSelection)]);
    setBagsCount('');
    setUnloadingLaborFee(0);
    setWeighScaleFee(0);
    setShowMoreDetails(false);
    setPaymentType('FULL_CASH');
    setAdvanceCashNow('');
    setPaymentModeForCash('CASH');
    setDueDate(shiftLocalDateString(3));
    setNotes('');
    setError(null);
    setSuccessReceipt(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-2.5 sm:p-5 flex justify-center items-start sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="buy-stock-modal-title"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full text-slate-100 shadow-2xl my-2 sm:my-4 flex flex-col max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/95 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-red-600/20 text-red-500 rounded-lg">
              <Scale className="w-4 h-4" />
            </div>
            <h2 id="buy-stock-modal-title" className="text-base font-bold text-white">
              Buy Stock
            </h2>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close Buy Stock modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div
          onFocusCapture={handleFocusCenterScroll}
          className="overflow-y-auto flex-1 p-3 sm:p-4 space-y-2.5"
        >
          {successReceipt ? (
            <div className="py-2 space-y-4">
              <div className="flex items-center justify-center text-emerald-400 gap-2">
                <CheckCircle2 className="w-6 h-6" />
                <span className="text-base sm:text-lg font-bold">Purchase Recorded &amp; Stock Added</span>
              </div>

              <div className="bg-slate-800/80 rounded-xl p-4 space-y-3 text-sm font-mono border border-slate-700">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Voucher #{successReceipt.billVoucherNo}</span>
                  <span>{successReceipt.date}</span>
                </div>
                <div className="border-t border-slate-700 pt-2 flex justify-between text-sm">
                  <span className="text-slate-400 font-sans">Farmer / Supplier:</span>
                  <span className="font-bold text-white font-sans">
                    {successReceipt.farmerName}
                    {successReceipt.village ? ` (${successReceipt.village})` : ''}
                  </span>
                </div>

                <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 space-y-2">
                  {successReceipt.purchases.map((p) => {
                    const isOther = classifyStockItemKind(p.varietyId, p.varietyName) === 'OTHER';
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 text-xs sm:text-sm border-b border-slate-800/70 pb-1.5 last:border-none last:pb-0"
                      >
                        <div className="min-w-0">
                          <span className="font-bold font-sans text-amber-300">
                            {p.varietyName}
                          </span>
                          <span className="text-slate-400 ml-2 tabular-nums">
                            {formatWeight(p.netWeightKg)} × Rs. {p.ratePerKg.toLocaleString('en-LK')}/kg
                          </span>
                        </div>
                        <span className="font-bold text-white tabular-nums shrink-0">
                          = {formatCurrency(p.totalGrossAmount)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {successReceipt.totalFees > 0 && (
                  <div className="flex justify-between text-xs text-slate-400">
                    <span className="font-sans">Fees Deducted:</span>
                    <span className="tabular-nums">− {formatCurrency(successReceipt.totalFees)}</span>
                  </div>
                )}

                <div className="border-t border-slate-700 pt-2 flex justify-between items-baseline font-bold">
                  <span className="text-slate-300 font-sans text-sm">Grand Total:</span>
                  <span className="text-xl text-white tabular-nums">
                    {formatCurrency(successReceipt.netTotalPayable)}
                  </span>
                </div>
                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-emerald-400 font-semibold font-sans">Paid Now:</span>
                  <span className="text-emerald-400 font-bold tabular-nums">
                    {formatCurrency(successReceipt.actualCashPaid)}
                  </span>
                </div>
                {successReceipt.unpaidPayable > 0 && (
                  <div className="flex justify-between text-xs sm:text-sm text-amber-300 bg-amber-950/40 p-2 rounded border border-amber-900/60">
                    <span className="font-sans">Pay Later:</span>
                    <span className="font-bold tabular-nums">
                      {formatCurrency(successReceipt.unpaidPayable)} · Due {successReceipt.paymentDueDate}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleResetAndClose}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm font-semibold transition-colors cursor-pointer"
              >
                Done &amp; Close
              </button>
            </div>
          ) : (
            <form id="farmer-purchase-form" onSubmit={handleSubmit} className="space-y-2.5">
              {error && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded-lg text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Compact Farmer Name Input */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <label htmlFor="buy-farmer-name" className="text-[11px] font-semibold text-slate-300">
                    Farmer Name {hasChilliInCart ? '*' : ''}
                  </label>
                  <button
                    type="button"
                    onClick={() => setFarmerName('Market Supplier')}
                    className="text-[11px] font-semibold text-slate-400 hover:text-white cursor-pointer"
                  >
                    Use Market Supplier
                  </button>
                </div>
                <input
                  id="buy-farmer-name"
                  data-testid="buy-farmer-name"
                  type="text"
                  list="recent-farmers-list"
                  placeholder="e.g. K. Bandara"
                  value={farmerName}
                  onChange={(e) => {
                    setFarmerName(e.target.value);
                    setError(null);
                  }}
                  className="w-full px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-red-500"
                />
                <datalist id="recent-farmers-list">
                  {recentFarmers.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              {/* Multi-Item Calculator Bill Rows */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">
                    Items ({cartRows.length})
                  </span>
                </div>

                {cartRows.map((row, idx) => {
                  const resolved = resolveRowItem(row);
                  const wt = parseFloat(row.weightInput);
                  const rate = parseFloat(row.rateInput);
                  const lineTotal = computeBuyLineTotal(
                    Number.isFinite(wt) ? wt : 0,
                    Number.isFinite(rate) ? rate : 0
                  );
                  const priceHint = formatLastPriceHint(
                    getLatestItemPriceHint(
                      resolved.varietyId
                        ? { varietyId: resolved.varietyId, itemName: resolved.itemName }
                        : { itemName: resolved.itemName },
                      farmerPurchases,
                      buyerSales,
                      manualMarketRates
                    )
                  );

                  return (
                    <div
                      key={row.rowId}
                      ref={(el) => {
                        buyRowRefs.current[row.rowId] = el;
                      }}
                      data-testid={`buy-cart-row-${idx}`}
                      className="bg-slate-950/90 border border-slate-700/80 rounded-xl p-3 space-y-2.5"
                    >
                      {/* Row Top: Item Picker + Remove */}
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <select
                            aria-label={`Item ${idx + 1}`}
                            data-testid={`buy-row-item-${idx}`}
                            value={row.itemSelection}
                            onChange={(e) => {
                              const nextSel = e.target.value;
                              if (nextSel === '__NEW__') {
                                pendingScrollRowIdRef.current = row.rowId;
                              }
                              updateRow(row.rowId, {
                                itemSelection: nextSel,
                                customNameInput: '',
                                rateInput: getTodaySavedRateString(nextSel),
                                rateManuallyEdited: false,
                              });
                            }}
                            className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-sm font-bold text-white cursor-pointer focus:outline-none focus:border-red-500"
                          >
                            {chilliVarieties.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({formatWeight(v.netKgInStock)} in stock)
                              </option>
                            ))}
                            {knownOtherItems.map((name) => (
                              <option key={name} value={`OTHER:${name}`}>
                                {name}
                              </option>
                            ))}
                            <option value="__NEW__">+ Add New Item...</option>
                          </select>
                        </div>

                        {cartRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.rowId)}
                            aria-label={`Remove item ${idx + 1}`}
                            data-testid={`buy-remove-row-${idx}`}
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-rose-950/70 border border-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* New Item Name Inline Input + Quick Produce Chips */}
                      {row.itemSelection === '__NEW__' && (
                        <div className="space-y-2 bg-slate-900/70 p-2.5 rounded-lg border border-slate-800">
                          <input
                            type="text"
                            data-testid={`buy-row-new-name-${idx}`}
                            placeholder="Type item name (e.g. Mango, Lady Fingers, Tomatoes, Lime)"
                            value={row.customNameInput}
                            onChange={(e) => {
                              const nextTyped = e.target.value;
                              updateRow(row.rowId, {
                                customNameInput: nextTyped,
                                ...(row.rateManuallyEdited
                                  ? {}
                                  : { rateInput: getTodaySavedRateString('__NEW__', nextTyped) }),
                              });
                            }}
                            className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-sm font-semibold text-white placeholder:text-slate-500 focus:outline-none focus:border-red-500"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {PRODUCE_QUICK_SUGGESTIONS.map((preset) => {
                              const existingMatch = knownOtherItems.find(
                                (k) => k.toLowerCase() === preset.toLowerCase()
                              );
                              return (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => {
                                    if (existingMatch) {
                                      const nextSel = `OTHER:${existingMatch}`;
                                      updateRow(row.rowId, {
                                        itemSelection: nextSel,
                                        customNameInput: '',
                                        rateInput: getTodaySavedRateString(nextSel),
                                        rateManuallyEdited: false,
                                      });
                                    } else {
                                      updateRow(row.rowId, {
                                        customNameInput: preset,
                                        rateInput: getTodaySavedRateString('__NEW__', preset),
                                        rateManuallyEdited: false,
                                      });
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                                >
                                  {existingMatch || preset}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Calculator Row: Weight (kg) × Unit Price (Rs./kg) = Rs. Line Total */}
                      <div className="grid grid-cols-12 gap-2.5 items-end">
                        <div className="col-span-6 sm:col-span-4">
                          <label
                            htmlFor={`buy-weight-${row.rowId}`}
                            className="block text-[11px] font-semibold text-slate-300 mb-1"
                          >
                            Weight (kg)
                          </label>
                          <input
                            id={`buy-weight-${row.rowId}`}
                            data-testid={`buy-row-weight-${idx}`}
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            min="0.01"
                            placeholder="0"
                            value={row.weightInput}
                            onChange={(e) =>
                              updateRow(row.rowId, { weightInput: e.target.value })
                            }
                            className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-lg font-mono font-bold text-white tabular-nums focus:outline-none focus:border-red-400"
                          />
                        </div>

                        <div className="col-span-6 sm:col-span-4">
                          <label
                            htmlFor={`buy-rate-${row.rowId}`}
                            className="block text-[11px] font-semibold text-slate-300 mb-1"
                          >
                            Price (Rs./kg)
                          </label>
                          <input
                            id={`buy-rate-${row.rowId}`}
                            data-testid={`buy-row-rate-${idx}`}
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            placeholder="0"
                            value={row.rateInput}
                            onChange={(e) =>
                              updateRow(row.rowId, {
                                rateInput: e.target.value,
                                rateManuallyEdited: true,
                              })
                            }
                            className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-lg font-mono font-bold text-white tabular-nums focus:outline-none focus:border-red-400"
                          />
                        </div>

                        <div className="col-span-12 sm:col-span-4 bg-slate-900/90 border border-slate-700/80 rounded-lg px-3 py-2 flex sm:flex-col items-center sm:items-end justify-between">
                          <span className="text-[11px] font-medium text-slate-400">Line Total</span>
                          <span
                            data-testid={`buy-row-total-${idx}`}
                            className="text-xl font-mono font-extrabold text-white tabular-nums"
                          >
                            = {formatCurrency(lineTotal)}
                          </span>
                        </div>
                      </div>

                      {priceHint && (
                        <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                          {priceHint}
                        </p>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  data-testid="buy-add-item-btn"
                  onClick={handleAddRow}
                  className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-600 hover:border-red-500/70 bg-slate-950/60 hover:bg-slate-800/70 text-sm font-bold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-red-400" />
                  <span>Add Item</span>
                </button>
              </div>

              {/* High-Contrast Grand Total Calculator Display */}
              <div className="bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold text-slate-300 block">
                    Grand Total
                  </span>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {formatWeight(billSummary.totalWeightKg)}
                    {billSummary.totalFees > 0
                      ? ` · Fees −${formatCurrency(billSummary.totalFees)}`
                      : ''}
                  </span>
                </div>
                <span
                  data-testid="buy-grand-total"
                  className="text-2xl sm:text-3xl font-mono font-extrabold text-white tabular-nums"
                >
                  {formatCurrency(billSummary.netTotalPayable)}
                </span>
              </div>

              {/* Compact Payment Terms & Money Location Pills */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5">
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-300">Payment Terms</span>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      data-testid="buy-payment-paid-now"
                      onClick={() => setPaymentType('FULL_CASH')}
                      className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        paymentType === 'FULL_CASH'
                          ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      Paid Now
                    </button>
                    <button
                      type="button"
                      data-testid="buy-payment-pay-later"
                      onClick={() => setPaymentType('PAY_LATER')}
                      className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        paymentType === 'PAY_LATER'
                          ? 'bg-amber-950/80 border-amber-500 text-amber-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      Pay Later
                    </button>
                    <button
                      type="button"
                      data-testid="buy-payment-split"
                      onClick={() => setPaymentType('SPLIT')}
                      className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        paymentType === 'SPLIT'
                          ? 'bg-blue-950/80 border-blue-500 text-blue-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      Split
                    </button>
                  </div>
                </div>

                {paymentType === 'SPLIT' && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label htmlFor="buy-advance-cash" className="block text-[11px] text-slate-300 mb-1">
                        Paid Now (Rs.) *
                      </label>
                      <input
                        id="buy-advance-cash"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={billSummary.netTotalPayable}
                        placeholder={`Max: ${billSummary.netTotalPayable}`}
                        value={advanceCashNow}
                        onChange={(e) =>
                          setAdvanceCashNow(e.target.value === '' ? '' : parseFloat(e.target.value))
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white font-mono font-bold focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400 mb-1">Pay Later</span>
                      <div className="px-2.5 py-1.5 bg-slate-900/60 border border-slate-800 rounded-lg text-sm font-mono text-amber-400 font-bold tabular-nums">
                        {formatCurrency(billSummary.unpaidPayable)}
                      </div>
                    </div>
                  </div>
                )}

                {paymentType !== 'PAY_LATER' && (
                  <div className="space-y-1.5 pt-0.5">
                    <span className="block text-xs font-semibold text-slate-300">Money Location</span>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        data-testid="buy-location-drawer"
                        onClick={() => setPaymentModeForCash('CASH')}
                        className={`py-2 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                          paymentModeForCash === 'CASH'
                            ? 'bg-emerald-600 border-emerald-500 text-white font-bold'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs leading-tight">Drawer</div>
                        <div
                          className={`text-[10px] font-mono tabular-nums mt-0.5 truncate ${
                            paymentModeForCash === 'CASH' ? 'text-emerald-100' : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(drawerCash)}
                        </div>
                      </button>
                      <button
                        type="button"
                        data-testid="buy-location-bank"
                        onClick={() => setPaymentModeForCash('BANK_UPI')}
                        className={`py-2 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                          paymentModeForCash === 'BANK_UPI'
                            ? 'bg-blue-600 border-blue-500 text-white font-bold'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs leading-tight">Bank</div>
                        <div
                          className={`text-[10px] font-mono tabular-nums mt-0.5 truncate ${
                            paymentModeForCash === 'BANK_UPI' ? 'text-blue-100' : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(bankBalance)}
                        </div>
                      </button>
                      <button
                        type="button"
                        data-testid="buy-location-wallet"
                        onClick={() => setPaymentModeForCash('WALLET')}
                        className={`py-2 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                          paymentModeForCash === 'WALLET'
                            ? 'bg-violet-600 border-violet-500 text-white font-bold'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs leading-tight">Wallet</div>
                        <div
                          className={`text-[10px] font-mono tabular-nums mt-0.5 truncate ${
                            paymentModeForCash === 'WALLET' ? 'text-violet-100' : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(walletBalance)}
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {billSummary.unpaidPayable > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <label
                      htmlFor="buy-due-date"
                      className="block text-xs font-semibold text-amber-300 flex items-center gap-1.5"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Due Date ({formatCurrency(billSummary.unpaidPayable)})</span>
                    </label>
                    <div className="flex flex-wrap gap-1.5 items-center">
                      {[
                        { label: 'Tomorrow', days: 1 },
                        { label: '2 Days', days: 2 },
                        { label: '3 Days', days: 3 },
                        { label: '7 Days', days: 7 },
                      ].map((preset) => {
                        const targetDate = shiftLocalDateString(preset.days);
                        const isSelected = dueDate === targetDate;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setDueDate(targetDate)}
                            className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-amber-900/60 border-amber-500 text-amber-200 font-bold'
                                : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                      <input
                        id="buy-due-date"
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-[11px] text-white font-mono focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {isCashInsufficient && (
                <div className="p-2.5 bg-amber-950/60 border border-amber-700 rounded-lg text-amber-200 text-xs">
                  Insufficient balance in{' '}
                  {paymentModeForCash === 'CASH'
                    ? 'Drawer'
                    : paymentModeForCash === 'BANK_UPI'
                    ? 'Bank'
                    : 'Wallet'}{' '}
                  for Rs. {billSummary.actualCashPaid.toLocaleString('en-LK')}.
                </div>
              )}

              {/* Collapsible Optional Details */}
              <div className="border border-slate-800 rounded-xl bg-slate-950/50 overflow-hidden">
                <button
                  type="button"
                  data-testid="buy-more-details-toggle"
                  aria-expanded={showMoreDetails}
                  onClick={() => setShowMoreDetails((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-900/60 transition-colors cursor-pointer"
                >
                  <span>+ More Details (Optional)</span>
                  {showMoreDetails ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {showMoreDetails && (
                  <div className="p-3.5 pt-1 border-t border-slate-800/80 space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="buy-farmer-phone" className="block text-[11px] text-slate-400 mb-1">
                          Phone
                        </label>
                        <input
                          id="buy-farmer-phone"
                          type="tel"
                          placeholder="077-412-8921"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-red-500"
                        />
                      </div>
                      <div>
                        <label htmlFor="buy-farmer-village" className="block text-[11px] text-slate-400 mb-1">
                          Village / Area
                        </label>
                        <input
                          id="buy-farmer-village"
                          type="text"
                          placeholder="e.g. Galenbindunuwewa"
                          value={village}
                          onChange={(e) => setVillage(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-red-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label htmlFor="buy-sacks-count" className="block text-[11px] text-slate-400 mb-1">
                          Number of Sacks
                        </label>
                        <input
                          id="buy-sacks-count"
                          type="number"
                          inputMode="numeric"
                          min="0"
                          placeholder="0"
                          value={bagsCount}
                          onChange={(e) =>
                            setBagsCount(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                          }
                          className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="buy-unloading-fee" className="block text-[11px] text-slate-400 mb-1">
                          Labor Fee (Rs.)
                        </label>
                        <input
                          id="buy-unloading-fee"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          value={unloadingLaborFee || ''}
                          placeholder="0"
                          onChange={(e) => setUnloadingLaborFee(parseInt(e.target.value, 10) || 0)}
                          className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                        />
                      </div>
                      <div>
                        <label htmlFor="buy-scale-fee" className="block text-[11px] text-slate-400 mb-1">
                          Scale Fee (Rs.)
                        </label>
                        <input
                          id="buy-scale-fee"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          value={weighScaleFee || ''}
                          placeholder="0"
                          onChange={(e) => setWeighScaleFee(parseInt(e.target.value, 10) || 0)}
                          className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="buy-notes" className="block text-[11px] text-slate-400 mb-1">
                        Notes
                      </label>
                      <input
                        id="buy-notes"
                        type="text"
                        placeholder="Quality or harvest notes"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </form>
          )}
        </div>

        {/* Sticky Action Footer */}
        {!successReceipt && (
          <div className="px-4 py-3 border-t border-slate-800 bg-slate-900/95 flex items-center justify-between gap-3 sticky bottom-0 z-20 shrink-0">
            <div className="min-w-0">
              <span className="text-[11px] text-slate-400 block leading-tight">Grand Total</span>
              <span className="font-extrabold text-white font-mono text-lg sm:text-xl tabular-nums">
                {formatCurrency(billSummary.netTotalPayable)}
              </span>
            </div>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="buy-confirm-submit"
                onClick={() => handleSubmit()}
                disabled={!canSubmit}
                className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                  !canSubmit
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-red-600 hover:bg-red-500 text-white shadow-md'
                }`}
              >
                <span>Confirm Purchase</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
