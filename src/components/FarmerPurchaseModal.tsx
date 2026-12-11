import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useChili } from '../context/ChiliContext';
import { FarmerPurchase } from '../types';
import { formatCurrency, formatWeight, shiftLocalDateString } from '../utils/tradingMath';
import { classifyStockItemKind, collectKnownOtherItemNames } from '../utils/stockDisplay';
import { formatLastPriceHint, getLatestItemPriceHint } from '../utils/priceHistory';
import { getSavedBuyingRateForItem } from '../utils/todayDashboard';
import {
  computeBuyBillSummary,
  getExistingWarehouseStockKg,
  LineFieldLastEdited,
  LineTotalSolveTarget,
  recalculateRowOnRateChange,
  recalculateRowOnTotalChange,
  recalculateRowOnWeightChange,
  roundWeightKg,
} from '../utils/transactionBill';
import { channelToLocation, getOwnCashAtLocation, MONEY_LOCATION_LABELS, roundMoney } from '../utils/treasuryMath';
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
  Briefcase,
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
  lineTotalInput: string;
  lastEdited: LineFieldLastEdited;
  totalSolveTarget?: LineTotalSolveTarget;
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
    loanCashByLocation,
    buyerAdvances,
    buyerAdvanceCashByLocation,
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
    lineTotalInput: '',
    lastEdited: 'weight',
    totalSolveTarget: undefined,
    rateManuallyEdited: false,
  });

  const [farmerName, setFarmerName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [cartRows, setCartRows] = useState<BuyCartRow[]>(() => [makeEmptyRow(defaultFirstSelection)]);

  // Collapsed optional fields
  const [bagsCount, setBagsCount] = useState<number | ''>('');
  const [unloadingLaborFeeInput, setUnloadingLaborFeeInput] = useState<string>('');
  const [weighScaleFeeInput, setWeighScaleFeeInput] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  // Payment terms
  const [paymentType, setPaymentType] = useState<'FULL_CASH' | 'PAY_LATER' | 'SPLIT'>('FULL_CASH');
  const [advanceCashNow, setAdvanceCashNow] = useState<string>('');
  const [paymentModeForCash, setPaymentModeForCash] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [coverShortfallFromLoan, setCoverShortfallFromLoan] = useState(false);
  const [payFullyFromLoan, setPayFullyFromLoan] = useState(false);
  const [useBuyerAdvanceFund, setUseBuyerAdvanceFund] = useState(false);
  const [selectedBuyerAdvanceId, setSelectedBuyerAdvanceId] = useState('');
  const [dueDate, setDueDate] = useState<string>(() => shiftLocalDateString(3));

  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<BuyReceiptState | null>(null);
  const buyRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const weightInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const customNameInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const pendingScrollRowIdRef = useRef<string | null>(null);

  const focusWeightInput = (rowId: string) => {
    const existing = weightInputRefs.current[rowId];
    if (existing) {
      existing.focus();
      existing.select?.();
      return;
    }
    window.requestAnimationFrame(() => {
      const input = weightInputRefs.current[rowId];
      if (input) {
        input.focus();
        input.select?.();
      }
    });
  };

  useEffect(() => {
    if (isOpen && !successReceipt) {
      setDueDate(shiftLocalDateString(3));
      setCartRows((prev) =>
        prev.map((row) => {
          const nextSelection = row.itemSelection || defaultFirstSelection;
          if (row.rateManuallyEdited || row.lastEdited === 'total') {
            return nextSelection === row.itemSelection ? row : { ...row, itemSelection: nextSelection };
          }
          const prefilledRate = getTodaySavedRateString(nextSelection, row.customNameInput);
          const calc = recalculateRowOnRateChange(row.weightInput, prefilledRate);
          return {
            ...row,
            itemSelection: nextSelection,
            rateInput: prefilledRate,
            lineTotalInput: calc.lineTotalInput,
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

  const activeBuyerAdvances = useMemo(
    () =>
      (buyerAdvances || []).filter(
        (adv) =>
          adv.status !== 'SETTLED' &&
          roundMoney((adv.originalAmount || 0) - (adv.cashSpentOnPurchases || 0)) > 0.005
      ),
    [buyerAdvances]
  );

  const selectedBuyerAdvance = useMemo(
    () => activeBuyerAdvances.find((a) => a.id === selectedBuyerAdvanceId) || null,
    [activeBuyerAdvances, selectedBuyerAdvanceId]
  );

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

  const unloadingLaborFee = roundMoney(Math.max(0, parseFloat(unloadingLaborFeeInput) || 0));
  const weighScaleFee = roundMoney(Math.max(0, parseFloat(weighScaleFeeInput) || 0));
  const parsedAdvanceCashNow = roundMoney(Math.max(0, parseFloat(advanceCashNow) || 0));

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
    parsedAdvanceCashNow
  );

  const selectedAdvanceRemainingCash = selectedBuyerAdvance
    ? roundMoney(
        Math.max(
          0,
          selectedBuyerAdvance.originalAmount - (selectedBuyerAdvance.cashSpentOnPurchases || 0)
        )
      )
    : 0;

  const selectedLoc = channelToLocation(
    paymentModeForCash === 'CASH' ? 'CASH_DRAWER' : paymentModeForCash
  );
  const selectedTotalBalance =
    paymentModeForCash === 'CASH'
      ? drawerCash
      : paymentModeForCash === 'BANK_UPI'
      ? bankBalance
      : walletBalance;
  const selectedAdvanceCashAtLoc = roundMoney(buyerAdvanceCashByLocation[selectedLoc] || 0);
  const selectedSpendableTotal = roundMoney(
    Math.max(0, selectedTotalBalance - selectedAdvanceCashAtLoc)
  );
  const selectedLoanCash = Math.min(
    selectedSpendableTotal,
    roundMoney(loanCashByLocation[selectedLoc] || 0)
  );
  const selectedOwnCash = getOwnCashAtLocation(
    selectedTotalBalance,
    selectedLoanCash,
    selectedAdvanceCashAtLoc
  );
  const cashPaidTarget = billSummary.actualCashPaid;
  const isBuyerAdvanceSelected = useBuyerAdvanceFund && paymentType !== 'PAY_LATER' && cashPaidTarget > 0;
  const isBuyerAdvanceMissingSelection =
    isBuyerAdvanceSelected && !selectedBuyerAdvance;
  const isBuyerAdvanceInsufficient =
    isBuyerAdvanceSelected &&
    Boolean(selectedBuyerAdvance) &&
    cashPaidTarget > selectedAdvanceRemainingCash + 0.005;

  const isTotalFundsInsufficient =
    !isBuyerAdvanceSelected &&
    paymentType !== 'PAY_LATER' &&
    cashPaidTarget > 0 &&
    cashPaidTarget > selectedSpendableTotal + 0.005;
  const needsLoanCover =
    !isBuyerAdvanceSelected &&
    paymentType !== 'PAY_LATER' &&
    cashPaidTarget > 0 &&
    !isTotalFundsInsufficient &&
    cashPaidTarget > selectedOwnCash + 0.005;
  const shortfallAmount = needsLoanCover ? roundMoney(cashPaidTarget - selectedOwnCash) : 0;
  const canPayFullyFromLoan =
    !isBuyerAdvanceSelected &&
    paymentType !== 'PAY_LATER' &&
    cashPaidTarget > 0 &&
    selectedLoanCash + 0.005 >= cashPaidTarget;
  const missingLoanCoverConfirmation =
    needsLoanCover && !coverShortfallFromLoan && !(canPayFullyFromLoan && payFullyFromLoan);
  const isCashInsufficient =
    isTotalFundsInsufficient ||
    missingLoanCoverConfirmation ||
    isBuyerAdvanceMissingSelection ||
    isBuyerAdvanceInsufficient;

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

  const getRowCropKey = (resolved: { varietyId?: string; itemName: string }): string =>
    resolved.varietyId
      ? `id:${resolved.varietyId}`
      : `name:${resolved.itemName.trim().toLowerCase()}`;

  const orderAddedByCrop = new Map<string, number>();
  for (const r of cartRows) {
    const resItem = resolveRowItem(r);
    if (!resItem.itemName) continue;
    const wt = parseFloat(r.weightInput);
    if (!Number.isFinite(wt) || wt <= 0) continue;
    const key = getRowCropKey(resItem);
    orderAddedByCrop.set(key, roundWeightKg((orderAddedByCrop.get(key) || 0) + wt));
  }

  const handleSelectCrop = (rowId: string, nextSel: string) => {
    if (!nextSel || nextSel === '__OTHER_PLACEHOLDER__') return;
    if (nextSel === '__NEW__') {
      pendingScrollRowIdRef.current = rowId;
    }
    const nextRate = getTodaySavedRateString(nextSel);
    setCartRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        const calc = recalculateRowOnRateChange(r.weightInput, nextRate);
        return {
          ...r,
          itemSelection: nextSel,
          customNameInput: '',
          rateInput: nextRate,
          lineTotalInput: calc.lineTotalInput,
          lastEdited: r.weightInput.trim() ? 'price' : 'weight',
          totalSolveTarget: undefined,
          rateManuallyEdited: false,
        };
      })
    );
    setError(null);
    if (nextSel === '__NEW__') {
      window.setTimeout(() => {
        customNameInputRefs.current[rowId]?.focus();
      }, 40);
    } else {
      focusWeightInput(rowId);
    }
  };

  const handleAddRow = () => {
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
    focusWeightInput(newRow.rowId);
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

    if (isBuyerAdvanceSelected) {
      if (!selectedBuyerAdvance) {
        setError('Please select which Buyer Advance Fund is paying this purchase.');
        return;
      }
      if (isBuyerAdvanceInsufficient) {
        setError(
          `${selectedBuyerAdvance.buyerName} advance only has ${formatCurrency(selectedAdvanceRemainingCash)} remaining for stock purchases.`
        );
        return;
      }
    } else if (isTotalFundsInsufficient) {
      setError(
        `Insufficient spendable funds in ${
          paymentModeForCash === 'CASH'
            ? 'Drawer'
            : paymentModeForCash === 'BANK_UPI'
            ? 'Bank Account'
            : 'Wallet'
        } for ${formatCurrency(billSummary.actualCashPaid)} (Own Cash: ${formatCurrency(selectedOwnCash)}, Loan Money: ${formatCurrency(selectedLoanCash)}).`
      );
      return;
    }

    if (missingLoanCoverConfirmation) {
      setError(
        `Own Cash (${formatCurrency(selectedOwnCash)}) is short by ${formatCurrency(shortfallAmount)}. Tick "Cover remaining shortfall from Loan Money" or switch location.`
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
      paymentModeForCash: isBuyerAdvanceSelected
        ? selectedBuyerAdvance!.location === 'DRAWER'
          ? 'CASH'
          : selectedBuyerAdvance!.location === 'BANK'
          ? 'BANK_UPI'
          : 'WALLET'
        : paymentModeForCash,
      coverShortfallFromLoan: isBuyerAdvanceSelected ? false : coverShortfallFromLoan,
      payFullyFromLoan: isBuyerAdvanceSelected ? false : payFullyFromLoan,
      buyerAdvanceId: isBuyerAdvanceSelected ? selectedBuyerAdvance!.id : undefined,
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
    setUnloadingLaborFeeInput('');
    setWeighScaleFeeInput('');
    setShowMoreDetails(false);
    setPaymentType('FULL_CASH');
    setAdvanceCashNow('');
    setPaymentModeForCash('CASH');
    setCoverShortfallFromLoan(false);
    setPayFullyFromLoan(false);
    setUseBuyerAdvanceFund(false);
    setSelectedBuyerAdvanceId('');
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

              {/* Multi-Item Calculator Bill Rows (Core Fields in Foreground) */}
              <div className="space-y-2.5">
                {cartRows.map((row, idx) => {
                  const resolved = resolveRowItem(row);
                  const baseWarehouseKg = resolved.itemName
                    ? getExistingWarehouseStockKg(
                        { varietyId: resolved.varietyId, itemName: resolved.itemName },
                        varieties,
                        stockLots
                      )
                    : 0;
                  const orderAddedForCropKg = resolved.itemName
                    ? orderAddedByCrop.get(getRowCropKey(resolved)) || 0
                    : 0;
                  const liveInStockKg = roundWeightKg(baseWarehouseKg + orderAddedForCropKg);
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
                  const activeTitle =
                    resolved.itemName || (row.itemSelection === '__NEW__' ? 'New Item' : 'Select Crop');

                  const isProduceSelected =
                    row.itemSelection.startsWith('OTHER:') || row.itemSelection === '__NEW__';
                  const produceDropdownValue = isProduceSelected
                    ? row.itemSelection
                    : '__OTHER_PLACEHOLDER__';

                  return (
                    <React.Fragment key={row.rowId}>
                      {idx > 0 && (
                        <hr className="border-0 border-t-2 border-solid border-slate-500 my-4" />
                      )}
                      <div
                        ref={(el) => {
                          buyRowRefs.current[row.rowId] = el;
                        }}
                        data-testid={`buy-cart-row-${idx}`}
                        className={`${
                          idx % 2 === 0 ? 'bg-slate-900/95' : 'bg-slate-950/90'
                        } border border-slate-800 rounded-xl p-3 sm:p-3.5 space-y-3`}
                      >
                        {/* Foreground Header: Item # Badge + Large Bold Active Crop Name + Remove */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 shrink-0">
                              Item #{idx + 1}
                            </span>
                            <span
                              data-testid={`buy-row-active-crop-${idx}`}
                              className="text-lg sm:text-xl font-extrabold text-white tracking-tight truncate"
                            >
                              {activeTitle}
                            </span>
                          </div>
                          {cartRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.rowId)}
                              aria-label={`Remove item ${idx + 1}`}
                              data-testid={`buy-remove-row-${idx}`}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-slate-800/80 hover:bg-rose-950/70 border border-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer transition-colors shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {/* Quick-Tap Wanni / MICH Pills + Other Produce Selector */}
                        <div className="flex flex-wrap items-center gap-2">
                          {chilliVarieties.map((v) => {
                            const isSelected = row.itemSelection === v.id;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                data-testid={`buy-row-pill-${idx}-${v.name.toLowerCase()}`}
                                onClick={() => handleSelectCrop(row.rowId, v.id)}
                                className={`min-h-[42px] px-3.5 py-2 rounded-lg border text-sm font-extrabold transition-colors cursor-pointer flex items-center gap-1.5 ${
                                  isSelected
                                    ? 'bg-white text-slate-950 border-white shadow-sm'
                                    : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-500'
                                }`}
                              >
                                <span>{v.name}</span>
                              </button>
                            );
                          })}

                          <div className="flex-1 min-w-[140px]">
                            <select
                              aria-label={`Item ${idx + 1}`}
                              data-testid={`buy-row-item-${idx}`}
                              value={produceDropdownValue}
                              onChange={(e) => handleSelectCrop(row.rowId, e.target.value)}
                              className={`w-full min-h-[42px] px-3 py-2 rounded-lg border text-xs sm:text-sm font-bold cursor-pointer focus:outline-none focus:border-white ${
                                isProduceSelected
                                  ? 'bg-slate-800 border-amber-400/80 text-white'
                                  : 'bg-slate-900 border-slate-700 text-slate-300'
                              }`}
                            >
                              <option value="__OTHER_PLACEHOLDER__" disabled>
                                Other Produce...
                              </option>
                              {knownOtherItems.map((name) => (
                                <option key={name} value={`OTHER:${name}`}>
                                  {name}
                                </option>
                              ))}
                              <option value="__NEW__">+ Add New Item...</option>
                            </select>
                          </div>
                        </div>

                        {/* Compact Live Stock Helper Badge Below Crop Selection */}
                        <div
                          data-testid={`buy-row-stock-badge-${idx}`}
                          className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400 tabular-nums"
                        >
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-950/80 border border-slate-800 text-slate-300">
                            <span>In Stock:</span>
                            <strong className="text-slate-100 font-semibold">
                              {formatWeight(liveInStockKg)}
                            </strong>
                          </span>
                          {orderAddedForCropKg > 0.0005 && (
                            <span className="text-[11px] text-emerald-400/90">
                              (+{formatWeight(orderAddedForCropKg)} this order)
                            </span>
                          )}
                        </div>

                        {/* New Item Name Inline Input + Quick Produce Chips */}
                        {row.itemSelection === '__NEW__' && (
                          <div className="space-y-2 bg-slate-900/70 p-2.5 rounded-lg border border-slate-800">
                            <input
                              ref={(el) => {
                                customNameInputRefs.current[row.rowId] = el;
                              }}
                              type="text"
                              data-testid={`buy-row-new-name-${idx}`}
                              placeholder="Type item name (e.g. Mango, Lady Fingers, Tomatoes, Lime)"
                              value={row.customNameInput}
                              onChange={(e) => {
                                const nextTyped = e.target.value;
                                const nextPrefill = getTodaySavedRateString('__NEW__', nextTyped);
                                updateRow(row.rowId, {
                                  customNameInput: nextTyped,
                                  ...(row.rateManuallyEdited || row.lastEdited === 'total'
                                    ? {}
                                    : recalculateRowOnRateChange(row.weightInput, nextPrefill)),
                                });
                              }}
                              className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-sm font-semibold text-white placeholder:text-slate-500 focus:outline-none focus:border-white"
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
                                        const nextRate = getTodaySavedRateString(nextSel);
                                        const calc = recalculateRowOnRateChange(row.weightInput, nextRate);
                                        updateRow(row.rowId, {
                                          itemSelection: nextSel,
                                          customNameInput: '',
                                          rateInput: nextRate,
                                          lineTotalInput: calc.lineTotalInput,
                                          lastEdited: row.weightInput.trim() ? 'price' : 'weight',
                                          totalSolveTarget: undefined,
                                          rateManuallyEdited: false,
                                        });
                                      } else {
                                        const nextRate = getTodaySavedRateString('__NEW__', preset);
                                        const calc = recalculateRowOnRateChange(row.weightInput, nextRate);
                                        updateRow(row.rowId, {
                                          customNameInput: preset,
                                          rateInput: nextRate,
                                          lineTotalInput: calc.lineTotalInput,
                                          lastEdited: row.weightInput.trim() ? 'price' : 'weight',
                                          totalSolveTarget: undefined,
                                          rateManuallyEdited: false,
                                        });
                                      }
                                      focusWeightInput(row.rowId);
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

                        {/* Calculator Row: Weight (kg) × Price (Rs./kg) = Editable Line Total (Visual Foreground) */}
                        <div className="grid grid-cols-12 gap-2.5 items-end">
                          <div className="col-span-6 sm:col-span-4">
                            <label
                              htmlFor={`buy-weight-${row.rowId}`}
                              className="block text-xs font-bold text-white mb-1"
                            >
                              Weight (kg)
                            </label>
                            <input
                              ref={(el) => {
                                weightInputRefs.current[row.rowId] = el;
                              }}
                              id={`buy-weight-${row.rowId}`}
                              data-testid={`buy-row-weight-${idx}`}
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min="0"
                              placeholder="0"
                              value={row.weightInput}
                              onChange={(e) => {
                                const calc = recalculateRowOnWeightChange(
                                  e.target.value,
                                  row.rateInput
                                );
                                updateRow(row.rowId, {
                                  weightInput: calc.weightInput,
                                  lineTotalInput: calc.lineTotalInput,
                                  lastEdited: calc.lastEdited,
                                  totalSolveTarget: undefined,
                                });
                              }}
                              className="w-full px-3 py-2.5 bg-slate-900 border-2 border-slate-600 rounded-lg text-xl font-mono font-extrabold text-white tabular-nums focus:outline-none focus:border-white"
                            />
                          </div>

                          <div className="col-span-6 sm:col-span-4">
                            <label
                              htmlFor={`buy-rate-${row.rowId}`}
                              className="block text-xs font-bold text-white mb-1"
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
                              onChange={(e) => {
                                const calc = recalculateRowOnRateChange(
                                  row.weightInput,
                                  e.target.value
                                );
                                updateRow(row.rowId, {
                                  rateInput: calc.rateInput,
                                  lineTotalInput: calc.lineTotalInput,
                                  lastEdited: calc.lastEdited,
                                  totalSolveTarget: undefined,
                                  rateManuallyEdited: true,
                                });
                              }}
                              className="w-full px-3 py-2.5 bg-slate-900 border-2 border-slate-600 rounded-lg text-xl font-mono font-extrabold text-white tabular-nums focus:outline-none focus:border-white"
                            />
                          </div>

                          <div className="col-span-12 sm:col-span-4">
                            <label
                              htmlFor={`buy-total-${row.rowId}`}
                              className="block text-xs font-bold text-white mb-1"
                            >
                              Line Total (Rs.)
                            </label>
                            <input
                              id={`buy-total-${row.rowId}`}
                              data-testid={`buy-row-total-${idx}`}
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min="0"
                              placeholder="0"
                              value={row.lineTotalInput}
                              onChange={(e) => {
                                const calc = recalculateRowOnTotalChange(
                                  e.target.value,
                                  row.weightInput,
                                  row.rateInput,
                                  row.lastEdited,
                                  row.totalSolveTarget
                                );
                                updateRow(row.rowId, {
                                  weightInput: calc.weightInput,
                                  rateInput: calc.rateInput,
                                  lineTotalInput: calc.lineTotalInput,
                                  lastEdited: calc.lastEdited,
                                  totalSolveTarget: calc.totalSolveTarget,
                                  ...(calc.rateDerivedFromTotal ? { rateManuallyEdited: true } : {}),
                                });
                              }}
                              className="w-full px-3 py-2.5 bg-slate-900 border-2 border-slate-600 rounded-lg text-xl font-mono font-extrabold text-white tabular-nums focus:outline-none focus:border-white"
                            />
                          </div>
                        </div>

                        {priceHint && (
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {priceHint}
                          </p>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })}

                <hr className="border-0 border-t-2 border-solid border-slate-500 my-4" />

                <button
                  type="button"
                  data-testid="buy-add-item-btn"
                  onClick={handleAddRow}
                  className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-700 hover:border-slate-500 bg-slate-950/60 hover:bg-slate-800/70 text-sm font-bold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-slate-300" />
                  <span>Add Item</span>
                </button>
              </div>

              {/* Optional Farmer Name Placed Below Items (Defaults to Market Supplier) */}
              <div className="pt-0.5">
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <label htmlFor="buy-farmer-name" className="text-[11px] font-medium text-slate-400">
                    Farmer Name (Optional)
                  </label>
                  {farmerName.trim() !== '' && (
                    <button
                      type="button"
                      onClick={() => setFarmerName('')}
                      className="text-[11px] font-medium text-slate-400 hover:text-white cursor-pointer"
                    >
                      Clear (Market Supplier)
                    </button>
                  )}
                </div>
                <input
                  id="buy-farmer-name"
                  data-testid="buy-farmer-name"
                  type="text"
                  list="recent-farmers-list"
                  placeholder="Market Supplier"
                  value={farmerName}
                  onChange={(e) => {
                    setFarmerName(e.target.value);
                    setError(null);
                  }}
                  className="w-full px-3 py-1.5 bg-slate-900/80 border border-slate-800 rounded-lg text-sm font-medium text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-slate-500"
                />
                <datalist id="recent-farmers-list">
                  {recentFarmers.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              {/* Toned-Down Secondary Payment Terms & Money Location Controls */}
              <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3 space-y-2.5">
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-semibold text-slate-400">Payment Terms</span>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      data-testid="buy-payment-paid-now"
                      onClick={() => setPaymentType('FULL_CASH')}
                      className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        paymentType === 'FULL_CASH'
                          ? 'bg-slate-800 border-slate-400 text-white'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Paid Now
                    </button>
                    <button
                      type="button"
                      data-testid="buy-payment-pay-later"
                      onClick={() => setPaymentType('PAY_LATER')}
                      className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        paymentType === 'PAY_LATER'
                          ? 'bg-slate-800 border-amber-500/70 text-amber-200'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Pay Later
                    </button>
                    <button
                      type="button"
                      data-testid="buy-payment-split"
                      onClick={() => setPaymentType('SPLIT')}
                      className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        paymentType === 'SPLIT'
                          ? 'bg-slate-800 border-slate-400 text-white'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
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
                        step="any"
                        min="0"
                        max={billSummary.netTotalPayable}
                        placeholder={`Max: ${billSummary.netTotalPayable}`}
                        value={advanceCashNow}
                        onChange={(e) => setAdvanceCashNow(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white font-mono font-bold focus:outline-none focus:border-slate-400"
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
                  <div className="space-y-2 pt-0.5">
                    {activeBuyerAdvances.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-cyan-950/30 border border-cyan-700/50 space-y-2">
                        <label className="flex items-center justify-between gap-2 cursor-pointer text-xs">
                          <span className="flex items-center gap-1.5 font-semibold text-cyan-200">
                            <Briefcase className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            <span>Pay from Buyer Advance Fund</span>
                          </span>
                          <input
                            type="checkbox"
                            data-testid="buy-use-buyer-advance-toggle"
                            checked={useBuyerAdvanceFund}
                            onChange={(e) => {
                              const next = e.target.checked;
                              setUseBuyerAdvanceFund(next);
                              setCoverShortfallFromLoan(false);
                              setPayFullyFromLoan(false);
                              if (!next) {
                                setSelectedBuyerAdvanceId('');
                              } else if (activeBuyerAdvances.length === 1) {
                                setSelectedBuyerAdvanceId(activeBuyerAdvances[0].id);
                              }
                            }}
                            className="accent-cyan-400 w-4 h-4"
                          />
                        </label>

                        {useBuyerAdvanceFund && (
                          <div className="space-y-1.5 pt-1 border-t border-cyan-800/40">
                            <span className="block text-[11px] text-cyan-300">
                              Select Buyer Advance Fund * (leaves Own Cash &amp; Loan Money untouched)
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {activeBuyerAdvances.map((adv) => {
                                const remCash = roundMoney(
                                  Math.max(0, adv.originalAmount - (adv.cashSpentOnPurchases || 0))
                                );
                                const isSel = selectedBuyerAdvanceId === adv.id;
                                return (
                                  <button
                                    key={adv.id}
                                    type="button"
                                    data-testid={`buy-advance-option-${adv.id}`}
                                    onClick={() => setSelectedBuyerAdvanceId(adv.id)}
                                    className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                                      isSel
                                        ? 'bg-cyan-900/60 border-cyan-400 text-white'
                                        : 'bg-slate-900/70 border-slate-700 text-slate-300 hover:border-cyan-600/60'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                                      <span className="truncate">{adv.buyerName}</span>
                                      <span className="font-mono text-cyan-300 shrink-0">
                                        {formatCurrency(remCash)}
                                      </span>
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                                      Held in {MONEY_LOCATION_LABELS[adv.location]}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                            {isBuyerAdvanceInsufficient && selectedBuyerAdvance && (
                              <p className="text-[11px] text-rose-300">
                                Purchase cash ({formatCurrency(cashPaidTarget)}) exceeds {selectedBuyerAdvance.buyerName} remaining advance cash ({formatCurrency(selectedAdvanceRemainingCash)}).
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {!useBuyerAdvanceFund && (
                      <>
                        <span className="block text-[11px] font-semibold text-slate-400">Money Location</span>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { key: 'CASH' as const, loc: 'DRAWER' as const, label: 'Drawer', total: drawerCash, testId: 'buy-location-drawer' },
                              { key: 'BANK_UPI' as const, loc: 'BANK' as const, label: 'Bank', total: bankBalance, testId: 'buy-location-bank' },
                              { key: 'WALLET' as const, loc: 'WALLET' as const, label: 'Wallet', total: walletBalance, testId: 'buy-location-wallet' },
                            ]
                          ).map((bucket) => {
                            const bucketAdv = roundMoney(buyerAdvanceCashByLocation[bucket.loc] || 0);
                            const bucketSpendable = roundMoney(Math.max(0, bucket.total - bucketAdv));
                            const bucketLoan = Math.min(bucketSpendable, roundMoney(loanCashByLocation[bucket.loc] || 0));
                            const bucketOwn = getOwnCashAtLocation(bucket.total, bucketLoan, bucketAdv);
                            const isSelected = paymentModeForCash === bucket.key;
                            return (
                              <button
                                key={bucket.key}
                                type="button"
                                data-testid={bucket.testId}
                                onClick={() => {
                                  setPaymentModeForCash(bucket.key);
                                  setCoverShortfallFromLoan(false);
                                  setPayFullyFromLoan(false);
                                }}
                                className={`py-1.5 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-slate-800 border-slate-400 text-white font-semibold'
                                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                                }`}
                              >
                                <div className="text-xs leading-tight">{bucket.label}</div>
                                <div className="text-[10px] font-mono tabular-nums mt-0.5 truncate text-slate-300">
                                  {formatCurrency(bucket.total)}
                                </div>
                                {(bucketLoan > 0 || bucketAdv > 0) && (
                                  <div className="text-[9px] font-mono tabular-nums mt-0.5 leading-tight space-y-0.5">
                                    <div className="text-emerald-400/90 truncate">Own: {formatCurrency(bucketOwn)}</div>
                                    {bucketLoan > 0 && (
                                      <div className="text-amber-300 truncate">Loan: {formatCurrency(bucketLoan)}</div>
                                    )}
                                    {bucketAdv > 0 && (
                                      <div className="text-cyan-300 truncate">Adv: {formatCurrency(bucketAdv)}</div>
                                    )}
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {(needsLoanCover || (canPayFullyFromLoan && selectedLoanCash > 0)) && (
                          <div
                            data-testid="buy-loan-cover-box"
                            className="mt-2 p-2.5 rounded-lg bg-amber-950/35 border border-amber-700/60 space-y-1.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                              <span className="text-emerald-300">
                                Own Cash: {formatCurrency(selectedOwnCash)}
                              </span>
                              <span className="text-amber-300">
                                Loan Money (Unused / Available): {formatCurrency(selectedLoanCash)}
                              </span>
                            </div>
                            {needsLoanCover && (
                              <label className="flex items-start gap-2 cursor-pointer text-amber-100">
                                <input
                                  type="checkbox"
                                  data-testid="buy-cover-from-loan-checkbox"
                                  checked={coverShortfallFromLoan}
                                  onChange={(e) => {
                                    setCoverShortfallFromLoan(e.target.checked);
                                    if (e.target.checked) setPayFullyFromLoan(false);
                                  }}
                                  className="mt-0.5 accent-amber-500"
                                />
                                <span>
                                  Cover remaining <strong className="font-mono text-amber-300">{formatCurrency(shortfallAmount)}</strong> shortfall from Loan Money
                                </span>
                              </label>
                            )}
                            {canPayFullyFromLoan && (
                              <label className="flex items-start gap-2 cursor-pointer text-slate-200">
                                <input
                                  type="checkbox"
                                  data-testid="buy-pay-fully-loan-checkbox"
                                  checked={payFullyFromLoan}
                                  onChange={(e) => {
                                    setPayFullyFromLoan(e.target.checked);
                                    if (e.target.checked) setCoverShortfallFromLoan(false);
                                  }}
                                  className="mt-0.5 accent-amber-500"
                                />
                                <span>
                                  Pay full <strong className="font-mono text-amber-300">{formatCurrency(cashPaidTarget)}</strong> from Loan Money
                                </span>
                              </label>
                            )}
                          </div>
                        )}
                      </>
                    )}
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

              {isTotalFundsInsufficient && (
                <div className="p-2.5 bg-amber-950/60 border border-amber-700 rounded-lg text-amber-200 text-xs">
                  Insufficient balance in{' '}
                  {paymentModeForCash === 'CASH'
                    ? 'Drawer'
                    : paymentModeForCash === 'BANK_UPI'
                    ? 'Bank'
                    : 'Wallet'}{' '}
                  for {formatCurrency(billSummary.actualCashPaid)} (Own Cash: {formatCurrency(selectedOwnCash)}, Loan Money: {formatCurrency(selectedLoanCash)}).
                </div>
              )}
              {!isTotalFundsInsufficient && missingLoanCoverConfirmation && (
                <div className="p-2.5 bg-amber-950/60 border border-amber-700 rounded-lg text-amber-200 text-xs">
                  Own Cash ({formatCurrency(selectedOwnCash)}) covers only part of {formatCurrency(billSummary.actualCashPaid)}. Tick &quot;Cover remaining shortfall from Loan Money&quot; above to use Loan Money ({formatCurrency(selectedLoanCash)}).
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
                          step="any"
                          min="0"
                          value={unloadingLaborFeeInput}
                          placeholder="0"
                          onChange={(e) => setUnloadingLaborFeeInput(e.target.value)}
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
                          step="any"
                          min="0"
                          value={weighScaleFeeInput}
                          placeholder="0"
                          onChange={(e) => setWeighScaleFeeInput(e.target.value)}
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
