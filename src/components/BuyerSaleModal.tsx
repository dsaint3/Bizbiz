import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale } from '../types';
import {
  formatCurrency,
  formatWeight,
  getSalePaymentTotals,
  shiftLocalDateString,
} from '../utils/tradingMath';
import { classifyStockItemKind } from '../utils/stockDisplay';
import { formatLastPriceHint, getLatestItemPriceHint } from '../utils/priceHistory';
import { getDefaultSellingRateForItem } from '../utils/todayDashboard';
import { handleFocusCenterScroll, scrollElementIntoCenter } from '../utils/scrollHelpers';
import {
  buildSellCatalog,
  buildSellPriceBatchGroups,
  groupResolvedSellLinesForSaleSubmission,
  LineFieldLastEdited,
  LineTotalSolveTarget,
  recalculateRowOnRateChange,
  recalculateRowOnTotalChange,
  recalculateRowOnWeightChange,
  resolveSellCartSummary,
  roundWeightKg,
  SellBatchSelectionMode,
} from '../utils/transactionBill';
import { roundMoney } from '../utils/treasuryMath';
import { downloadReceiptPNG, sendReceiptViaWhatsApp } from '../utils/receiptGenerator';
import {
  X,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Download,
  MessageSquare,
  FileText,
  ChevronDown,
  ChevronUp,
  Package,
  Plus,
  Trash2,
  Eye,
  EyeOff,
} from 'lucide-react';

interface BuyerSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialBuyerName?: string;
  initialBuyerPhone?: string;
  onViewFullReceipt?: (sale: BuyerSale) => void;
}

interface SellCartRow {
  rowId: string;
  varietyId: string;
  selectionMode: SellBatchSelectionMode;
  selectedBuyRate?: number;
  selectedLotId?: string;
  weightInput: string;
  sellRateInput: string;
  lineTotalInput: string;
  lastEdited: LineFieldLastEdited;
  totalSolveTarget?: LineTotalSolveTarget;
}

const RETAIL_WEIGHT_CHIPS: Array<{ label: string; kg: number; valueStr: string }> = [
  { label: '100g', kg: 0.1, valueStr: '0.1' },
  { label: '250g', kg: 0.25, valueStr: '0.25' },
  { label: '500g', kg: 0.5, valueStr: '0.5' },
  { label: '1kg', kg: 1, valueStr: '1' },
];

export const BuyerSaleModal: React.FC<BuyerSaleModalProps> = ({
  isOpen,
  onClose,
  initialBuyerName = '',
  initialBuyerPhone = '',
  onViewFullReceipt,
}) => {
  const {
    varieties,
    stockLots,
    farmerPurchases,
    buyerSales,
    manualMarketRates,
    buyersDirectory,
    buyerAdvances,
    drawerCash,
    bankBalance,
    walletBalance,
    todayDate,
    addBuyerSale,
  } = useChili();

  const [showEmptyBatches, setShowEmptyBatches] = useState(false);
  const [buyerName, setBuyerName] = useState(initialBuyerName || 'Walk-in Cash');
  const [buyerPhone, setBuyerPhone] = useState(initialBuyerPhone);
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  const [sellRows, setSellRows] = useState<SellCartRow[]>([]);

  // Payment terms
  const [paymentType, setPaymentType] = useState<'FULL_CASH' | 'SPLIT' | 'FULL_CREDIT'>('FULL_CASH');
  const [cashReceivedNow, setCashReceivedNow] = useState<string>('');
  const [paymentModeForCash, setPaymentModeForCash] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [dueDate, setDueDate] = useState<string>(() => shiftLocalDateString(2));
  const [applyBuyerAdvance, setApplyBuyerAdvance] = useState(false);
  const [selectedBuyerAdvanceId, setSelectedBuyerAdvanceId] = useState('');
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<BuyerSale | null>(null);
  const sellRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const weightInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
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

  const catalog = useMemo(
    () => buildSellCatalog(varieties, stockLots, showEmptyBatches),
    [varieties, stockLots, showEmptyBatches]
  );

  const activeCatalogItems = useMemo(
    () => catalog.items.filter((i) => !i.isEmpty),
    [catalog]
  );

  const primaryChilliCatalogItems = useMemo(
    () =>
      catalog.items.filter((i) => classifyStockItemKind(i.variety.id, i.displayName) !== 'OTHER'),
    [catalog]
  );

  const otherProduceCatalogItems = useMemo(
    () =>
      catalog.items.filter((i) => classifyStockItemKind(i.variety.id, i.displayName) === 'OTHER'),
    [catalog]
  );

  const getSuggestedSellRate = (varietyId: string, itemName: string, benchmarkRate: number): string => {
    const resolved = getDefaultSellingRateForItem(
      todayDate,
      { varietyId, itemName },
      manualMarketRates,
      buyerSales,
      benchmarkRate
    );
    return resolved === '' ? '' : String(resolved);
  };

  const makeRowForItem = (
    varietyId: string,
    preferredBuyRate?: number,
    preferredLotId?: string
  ): SellCartRow => {
    const entry =
      catalog.items.find((i) => i.variety.id === varietyId) ||
      activeCatalogItems[0] ||
      catalog.items[0];
    if (!entry) {
      return {
        rowId: `sell-row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        varietyId: '',
        selectionMode: 'ALL_FIFO',
        weightInput: '',
        sellRateInput: '',
        lineTotalInput: '',
        lastEdited: 'weight',
        totalSolveTarget: undefined,
      };
    }

    const priceGroups = buildSellPriceBatchGroups(entry.activeLots);
    const chosenLot = preferredLotId
      ? entry.activeLots.find((l) => l.id === preferredLotId)
      : undefined;

    let selectionMode: SellBatchSelectionMode = 'ALL_FIFO';
    let selectedBuyRate: number | undefined;
    let selectedLotId: string | undefined;

    if (chosenLot) {
      selectionMode = 'LOT';
      selectedBuyRate = Math.round(chosenLot.ratePerKg * 100) / 100;
      selectedLotId = chosenLot.id;
    } else if (preferredBuyRate !== undefined) {
      selectionMode = 'PRICE_GROUP';
      selectedBuyRate = Math.round(preferredBuyRate * 100) / 100;
    } else if (priceGroups.length === 1) {
      selectionMode = 'PRICE_GROUP';
      selectedBuyRate = priceGroups[0].ratePerKg;
    } else {
      selectionMode = 'ALL_FIFO';
    }

    return {
      rowId: `sell-row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      varietyId: entry.variety.id,
      selectionMode,
      selectedBuyRate,
      selectedLotId,
      weightInput: '',
      sellRateInput: getSuggestedSellRate(
        entry.variety.id,
        entry.displayName,
        entry.variety.benchmarkMarketRate || 0
      ),
      lineTotalInput: '',
      lastEdited: 'weight',
      totalSolveTarget: undefined,
    };
  };

  // Initialize defaults when opening modal
  useEffect(() => {
    if (!isOpen) return;
    setBuyerName(initialBuyerName || 'Walk-in Cash');
    if (initialBuyerPhone) setBuyerPhone(initialBuyerPhone);
    if (!successReceipt) setDueDate(shiftLocalDateString(2));

    setSellRows((prev) => {
      if (prev.length > 0) return prev;
      if (activeCatalogItems.length === 0) return [];
      return [makeRowForItem(activeCatalogItems[0].variety.id)];
    });
  }, [isOpen, initialBuyerName, initialBuyerPhone, successReceipt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep rows pointing to valid active varieties/lots if stock changed
  useEffect(() => {
    if (!isOpen || activeCatalogItems.length === 0) return;
    setSellRows((prev) => {
      if (prev.length === 0) {
        return [makeRowForItem(activeCatalogItems[0].variety.id)];
      }
      return prev;
    });
  }, [isOpen, activeCatalogItems.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const targetId = pendingScrollRowIdRef.current;
    if (!targetId) return;
    const el = sellRowRefs.current[targetId];
    if (!el) return;
    pendingScrollRowIdRef.current = null;
    scrollElementIntoCenter(el, 90);
  }, [sellRows]);

  const availableBuyerAdvances = useMemo(() => {
    const cleanTarget = buyerName.trim().toLowerCase();
    return buyerAdvances
      .filter((a) => a.status !== 'SETTLED' && a.remainingDeliveryBalance > 0.005)
      .sort((a, b) => {
        const aMatch =
          cleanTarget && cleanTarget !== 'walk-in cash' && a.buyerName.toLowerCase().includes(cleanTarget)
            ? 1
            : 0;
        const bMatch =
          cleanTarget && cleanTarget !== 'walk-in cash' && b.buyerName.toLowerCase().includes(cleanTarget)
            ? 1
            : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return b.remainingDeliveryBalance - a.remainingDeliveryBalance;
      });
  }, [buyerAdvances, buyerName]);

  if (!isOpen) return null;

  const billSummary = resolveSellCartSummary(
    sellRows.map((row) => {
      const catItem = catalog.items.find((i) => i.variety.id === row.varietyId);
      const wt = parseFloat(row.weightInput);
      const cleanWt = Number.isFinite(wt) && wt > 0 ? roundWeightKg(wt) : 0;
      const rate = parseFloat(row.sellRateInput);
      const cleanRate = Number.isFinite(rate) && rate > 0 ? rate : 0;

      return {
        rowId: row.rowId,
        varietyId: catItem?.variety.id || row.varietyId,
        selectionMode: row.selectionMode,
        selectedBuyRate: row.selectedBuyRate,
        selectedLotId: row.selectedLotId,
        weightKg: cleanWt,
        sellRatePerKg: cleanRate,
      };
    }),
    catalog.items,
    paymentType,
    roundMoney(Math.max(0, parseFloat(cashReceivedNow) || 0))
  );

  const marginPercent =
    billSummary.totalCost > 0
      ? ((billSummary.totalProfit / billSummary.totalCost) * 100).toFixed(1)
      : '0';

  const activeBuyerAdvance = applyBuyerAdvance
    ? availableBuyerAdvances.find((a) => a.id === selectedBuyerAdvanceId) || null
    : null;

  const advanceShortfall =
    applyBuyerAdvance &&
    activeBuyerAdvance &&
    billSummary.totalAmount > activeBuyerAdvance.remainingDeliveryBalance + 0.005;

  const canSubmit =
    !billSummary.hasOverflow &&
    !billSummary.hasMissingRate &&
    billSummary.totalWeightKg > 0 &&
    billSummary.totalAmount > 0 &&
    (!applyBuyerAdvance || (Boolean(activeBuyerAdvance) && !advanceShortfall));

  const updateRow = (rowId: string, patch: Partial<SellCartRow>) => {
    setSellRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
    setError(null);
  };

  const handleChangeRowVariety = (rowId: string, nextVarietyId: string) => {
    if (!nextVarietyId || nextVarietyId === '__OTHER_PLACEHOLDER__' || nextVarietyId === '__NONE__') {
      return;
    }
    const entry = catalog.items.find((i) => i.variety.id === nextVarietyId);
    if (!entry || entry.isEmpty) return;
    const priceGroups = buildSellPriceBatchGroups(entry.activeLots);
    const suggestedRate = getSuggestedSellRate(
      entry.variety.id,
      entry.displayName,
      entry.variety.benchmarkMarketRate || 0
    );
    updateRow(rowId, {
      varietyId: entry.variety.id,
      selectionMode: priceGroups.length === 1 ? 'PRICE_GROUP' : 'ALL_FIFO',
      selectedBuyRate: priceGroups.length === 1 ? priceGroups[0].ratePerKg : undefined,
      selectedLotId: undefined,
      weightInput: '',
      sellRateInput: suggestedRate,
      lineTotalInput: '',
      lastEdited: 'weight',
      totalSolveTarget: undefined,
    });
    focusWeightInput(rowId);
  };

  const handleAddRow = () => {
    if (activeCatalogItems.length === 0) return;

    let targetVarietyId = activeCatalogItems[0].variety.id;
    let targetBuyRate: number | undefined;

    // Check remaining crop/group availability after existing rows
    const usedByCrop = new Map<string, number>();
    for (const r of sellRows) {
      const wt = parseFloat(r.weightInput);
      if (Number.isFinite(wt) && wt > 0) {
        usedByCrop.set(r.varietyId, roundWeightKg((usedByCrop.get(r.varietyId) || 0) + wt));
      }
    }

    const unusedItem = activeCatalogItems.find(
      (item) =>
        !sellRows.some((r) => r.varietyId === item.variety.id) &&
        item.totalAvailableKg - (usedByCrop.get(item.variety.id) || 0) > 0.0005
    );
    if (unusedItem) {
      targetVarietyId = unusedItem.variety.id;
    } else {
      // Simulate availability for a hypothetical next row so depleted batches aren't picked
      const probeRows = [
        ...sellRows.map((row) => {
          const wt = parseFloat(row.weightInput);
          const rate = parseFloat(row.sellRateInput);
          return {
            rowId: row.rowId,
            varietyId: row.varietyId,
            selectionMode: row.selectionMode,
            selectedBuyRate: row.selectedBuyRate,
            selectedLotId: row.selectedLotId,
            weightKg: Number.isFinite(wt) && wt > 0 ? roundWeightKg(wt) : 0,
            sellRatePerKg: Number.isFinite(rate) && rate > 0 ? rate : 0,
          };
        }),
      ];

      let foundNonDepleted = false;
      for (const item of activeCatalogItems) {
        const remCropKg = roundWeightKg(
          item.totalAvailableKg - (usedByCrop.get(item.variety.id) || 0)
        );
        if (remCropKg <= 0.0005) continue;

        const probeSummary = resolveSellCartSummary(
          [
            ...probeRows,
            {
              rowId: '__probe__',
              varietyId: item.variety.id,
              selectionMode: 'ALL_FIFO',
              weightKg: 0,
              sellRatePerKg: 0,
            },
          ],
          catalog.items
        );
        const probeLine = probeSummary.lines[probeSummary.lines.length - 1];
        const availableGroup = probeLine?.priceGroupsForLine.find(
          (g) =>
            g.totalWeightKg > 0.0005 &&
            !sellRows.some(
              (r) =>
                r.varietyId === item.variety.id &&
                r.selectedBuyRate === g.ratePerKg
            )
        );
        if (availableGroup) {
          targetVarietyId = item.variety.id;
          targetBuyRate = availableGroup.ratePerKg;
          foundNonDepleted = true;
          break;
        }
        if (!foundNonDepleted) {
          targetVarietyId = item.variety.id;
          targetBuyRate = undefined;
          foundNonDepleted = true;
        }
      }
    }

    const newRow = makeRowForItem(targetVarietyId, targetBuyRate);
    pendingScrollRowIdRef.current = newRow.rowId;
    setSellRows((prev) => [...prev, newRow]);
    setError(null);
    focusWeightInput(newRow.rowId);
  };

  const handleRemoveRow = (rowId: string) => {
    if (sellRows.length <= 1) {
      if (activeCatalogItems.length > 0) {
        setSellRows([makeRowForItem(activeCatalogItems[0].variety.id)]);
      } else {
        setSellRows([]);
      }
      return;
    }
    setSellRows((prev) => prev.filter((r) => r.rowId !== rowId));
    setError(null);
  };

  const handleSelectExistingBuyer = (buyerId: string) => {
    const found = buyersDirectory.find((b) => b.id === buyerId);
    if (found) {
      setBuyerName(found.name);
      setBuyerPhone(found.phone);
      setError(null);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    if (applyBuyerAdvance) {
      if (!activeBuyerAdvance) {
        setError('Please select a Buyer Advance fund to apply against this bill.');
        return;
      }
      if (billSummary.totalAmount > activeBuyerAdvance.remainingDeliveryBalance + 0.005) {
        setError(
          `Bill total (${formatCurrency(billSummary.totalAmount)}) exceeds ${activeBuyerAdvance.buyerName}'s remaining Buyer Advance balance (${formatCurrency(activeBuyerAdvance.remainingDeliveryBalance)}).`
        );
        return;
      }
    }

    const trimmedBuyer = buyerName.trim();
    const resolvedBuyerName =
      applyBuyerAdvance && activeBuyerAdvance && (!trimmedBuyer || trimmedBuyer.toLowerCase() === 'walk-in cash')
        ? activeBuyerAdvance.buyerName
        : trimmedBuyer || 'Walk-in Cash';

    if (
      !applyBuyerAdvance &&
      billSummary.creditAmount > 0 &&
      (!trimmedBuyer || trimmedBuyer.toLowerCase() === 'walk-in cash')
    ) {
      setError('Enter a buyer name for Pay Later or Split credit sales');
      return;
    }

    if (billSummary.hasMissingRate) {
      setError('Please enter a valid selling price (Rs./kg)');
      return;
    }

    if (billSummary.totalWeightKg <= 0) {
      setError('Please enter weight (kg) for at least one item');
      return;
    }

    if (billSummary.hasOverflow) {
      setError('Entered weight exceeds available stock');
      return;
    }

    const saleItems = groupResolvedSellLinesForSaleSubmission(billSummary.lines);
    if (saleItems.length === 0) {
      setError('Please enter weight and selling price');
      return;
    }

    if (!applyBuyerAdvance && billSummary.creditAmount > 0 && !dueDate) {
      setError('Please select a payment due date');
      return;
    }

    const res = addBuyerSale({
      buyerName: resolvedBuyerName,
      buyerPhone:
        resolvedBuyerName.toLowerCase() !== 'walk-in cash'
          ? buyerPhone || activeBuyerAdvance?.buyerPhone || ''
          : '',
      items: saleItems,
      cashReceivedNow: applyBuyerAdvance ? 0 : billSummary.actualCashReceived,
      dueDate: !applyBuyerAdvance && billSummary.creditAmount > 0 ? dueDate : todayDate,
      paymentModeForCash: applyBuyerAdvance ? undefined : paymentModeForCash,
      applyBuyerAdvanceId: applyBuyerAdvance && activeBuyerAdvance ? activeBuyerAdvance.id : undefined,
      notes,
    });

    if (!res.success) {
      setError(res.message);
    } else if (res.sale) {
      setSuccessReceipt(res.sale);
    }
  };

  const handleResetAndClose = () => {
    setShowEmptyBatches(false);
    setBuyerName('Walk-in Cash');
    setBuyerPhone('');
    setShowMoreDetails(false);
    setSellRows([]);
    setPaymentType('FULL_CASH');
    setCashReceivedNow('');
    setPaymentModeForCash('CASH');
    setApplyBuyerAdvance(false);
    setSelectedBuyerAdvanceId('');
    setNotes('');
    setError(null);
    setSuccessReceipt(null);
    onClose();
  };

  const receiptTotals = successReceipt ? getSalePaymentTotals(successReceipt) : null;
  const receiptRemainingCredit = receiptTotals ? receiptTotals.remainingCredit : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-2.5 sm:p-5 flex justify-center items-start sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sell-stock-modal-title"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full text-slate-100 shadow-2xl my-2 sm:my-4 flex flex-col max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/95 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <TrendingUp className="w-4 h-4" />
            </div>
            <h2 id="sell-stock-modal-title" className="text-base font-bold text-white">
              {successReceipt ? 'Sale Receipt' : 'Sell Stock'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close Sell Stock modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          onFocusCapture={handleFocusCenterScroll}
          className="overflow-y-auto flex-1 p-3 sm:p-4 space-y-2.5"
        >
          {successReceipt && receiptTotals ? (
            <div className="py-2 space-y-4">
              <div className="flex items-center justify-center text-emerald-400 gap-2">
                <CheckCircle2 className="w-6 h-6" />
                <span className="text-base sm:text-lg font-bold">Sale Recorded &amp; Receipt Ready</span>
              </div>

              <div className="bg-slate-800/80 rounded-xl p-4 space-y-2.5 text-sm font-mono border border-slate-700">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Invoice #{successReceipt.invoiceNo}</span>
                  <span>{successReceipt.date}</span>
                </div>
                <div className="border-t border-slate-700 pt-2 flex justify-between gap-2 text-xs sm:text-sm">
                  <span className="text-slate-400 font-sans">Buyer:</span>
                  <span className="font-bold text-white font-sans text-right">
                    {successReceipt.buyerName}
                    {successReceipt.buyerPhone ? ` (${successReceipt.buyerPhone})` : ''}
                  </span>
                </div>

                <div className="bg-slate-900/70 p-3 rounded-lg border border-slate-800 space-y-1.5 text-xs sm:text-sm">
                  {successReceipt.items?.map((item, idx) => {
                    const isOther = classifyStockItemKind(item.varietyId, item.varietyName) === 'OTHER';
                    return (
                      <div
                        key={idx}
                        className="flex justify-between items-center text-white border-b border-slate-800/60 pb-1.5 last:border-none last:pb-0"
                      >
                        <div>
                          <span className="font-bold font-sans text-emerald-400">
                            {item.varietyName}
                          </span>
                          <span className="text-slate-400 ml-2 tabular-nums">
                            {formatWeight(item.netWeightKg)} × Rs. {item.ratePerKg.toLocaleString('en-LK')}/kg
                          </span>
                        </div>
                        <span className="font-bold tabular-nums">= {formatCurrency(item.lineTotal)}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-between items-baseline text-base font-bold text-white pt-1 border-t border-slate-700">
                  <span className="font-sans text-sm">Grand Total:</span>
                  <span className="text-xl tabular-nums">{formatCurrency(successReceipt.totalAmount)}</span>
                </div>

                {receiptTotals.advanceApplied > 0 ? (
                  <>
                    <div className="flex justify-between text-xs sm:text-sm">
                      <span className="text-slate-400 font-sans">Applied via Buyer Advance:</span>
                      <span className="text-cyan-300 font-bold tabular-nums">
                        {formatCurrency(receiptTotals.advanceApplied)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs sm:text-sm font-bold text-emerald-400">
                      <span className="font-sans">Cash Due:</span>
                      <span className="tabular-nums">{formatCurrency(receiptRemainingCredit)}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between text-xs sm:text-sm">
                      <span className="text-slate-400 font-sans">Paid Now:</span>
                      <span className="text-emerald-400 font-bold tabular-nums">
                        {formatCurrency(receiptTotals.totalPaid)}
                      </span>
                    </div>

                    {receiptRemainingCredit > 0 && (
                      <div className="flex justify-between text-xs sm:text-sm font-bold text-amber-400">
                        <span className="font-sans">Credit Due ({successReceipt.dueDate}):</span>
                        <span className="tabular-nums">{formatCurrency(receiptRemainingCredit)}</span>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => downloadReceiptPNG(successReceipt)}
                  className="py-2.5 px-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => sendReceiptViaWhatsApp(successReceipt)}
                  className="py-2.5 px-3 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>WhatsApp</span>
                </button>
                {onViewFullReceipt && (
                  <button
                    type="button"
                    onClick={() => {
                      const saleToShow = successReceipt;
                      handleResetAndClose();
                      onViewFullReceipt(saleToShow);
                    }}
                    className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-blue-400" />
                    <span>Full Receipt</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleResetAndClose}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-semibold transition-colors cursor-pointer"
              >
                Done &amp; Close
              </button>
            </div>
          ) : (
            <form id="buyer-sale-form" onSubmit={handleSubmit} className="space-y-2.5">
              {error && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded-lg text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Compact Single-Row Buyer Name + Quick Saved Buyer */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <label htmlFor="sell-buyer-name" className="text-[11px] font-semibold text-slate-300">
                    Buyer Name {billSummary.creditAmount > 0 ? '*' : ''}
                  </label>
                  {buyerName.trim().toLowerCase() !== 'walk-in cash' && (
                    <button
                      type="button"
                      onClick={() => {
                        setBuyerName('Walk-in Cash');
                        setBuyerPhone('');
                      }}
                      className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      Walk-in Cash
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="sell-buyer-name"
                    data-testid="sell-buyer-name"
                    type="text"
                    placeholder="Walk-in Cash"
                    value={buyerName}
                    onChange={(e) => {
                      setBuyerName(e.target.value);
                      setError(null);
                    }}
                    className="flex-1 min-w-0 px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-sm font-medium text-white focus:outline-none focus:border-emerald-500"
                  />
                  {buyersDirectory.length > 0 && (
                    <select
                      id="sell-saved-buyer"
                      data-testid="sell-saved-buyer"
                      aria-label="Quick-fill saved buyer"
                      onChange={(e) => handleSelectExistingBuyer(e.target.value)}
                      value=""
                      className="w-[132px] sm:w-[190px] shrink-0 px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white cursor-pointer focus:outline-none focus:border-emerald-500"
                    >
                      <option value="" disabled>
                        Saved Buyer...
                      </option>
                      {buyersDirectory.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} {b.phone && b.phone !== 'Not provided' ? `(${b.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Empty (0 kg) Batches Visibility Header & Toggle */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-xs font-semibold text-slate-300">
                  Items &amp; Batches ({sellRows.length})
                </span>
                {(catalog.emptyItemCount > 0 || catalog.emptyBatchCount > 0) && (
                  <button
                    type="button"
                    data-testid="sell-toggle-empty-batches"
                    onClick={() => setShowEmptyBatches((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer transition-colors"
                  >
                    {showEmptyBatches ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                        <span>Hide Empty (0 kg)</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-slate-400" />
                        <span>Show Empty (0 kg)</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* No Active Stock State */}
              {activeCatalogItems.length === 0 && !showEmptyBatches ? (
                <div className="p-5 rounded-xl bg-slate-950/70 border border-slate-800 text-center space-y-1.5">
                  <Package className="w-6 h-6 text-slate-500 mx-auto" />
                  <div className="text-sm font-semibold text-slate-200">No active stock remaining</div>
                  <p className="text-xs text-slate-400">Record a purchase in Buy Stock first.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {sellRows.map((row, idx) => {
                    const catItem =
                      catalog.items.find((i) => i.variety.id === row.varietyId) ||
                      activeCatalogItems[0];
                    const activeLots = catItem?.activeLots || [];
                    const emptyLots = showEmptyBatches ? catItem?.emptyLots || [] : [];

                    const computedLine = billSummary.lines[idx];
                    const priceGroups =
                      computedLine?.priceGroupsForLine || buildSellPriceBatchGroups(activeLots);
                    const availableCropKg =
                      computedLine?.availableCropKgOnLine ??
                      (catItem ? Math.max(0, catItem.totalAvailableKg) : 0);
                    const availableSelectedKg =
                      computedLine?.availableSelectedKgOnLine ?? availableCropKg;

                    const totalUsedInOrderForCrop = catItem
                      ? sellRows.reduce((sum, r) => {
                          if (r.varietyId !== catItem.variety.id) return sum;
                          const rw = parseFloat(r.weightInput);
                          return Number.isFinite(rw) && rw > 0
                            ? roundWeightKg(sum + roundWeightKg(rw))
                            : sum;
                        }, 0)
                      : 0;
                    const liveRemainingInStockKg = catItem
                      ? Math.max(0, roundWeightKg(catItem.totalAvailableKg - totalUsedInOrderForCrop))
                      : 0;

                    const selectedGroup =
                      row.selectionMode !== 'ALL_FIFO' && row.selectedBuyRate !== undefined
                        ? priceGroups.find(
                            (g) => Math.abs(g.ratePerKg - row.selectedBuyRate!) < 0.01
                          )
                        : undefined;

                    const weightedCropAvgBuyRate =
                      computedLine?.fifoAvgBuyRateForLine ??
                      (catItem && catItem.totalAvailableKg > 0 && activeLots.length > 0
                        ? Math.round(
                            (activeLots.reduce(
                              (sum, l) => sum + l.remainingWeightKg * l.ratePerKg,
                              0
                            ) /
                              activeLots.reduce((sum, l) => sum + l.remainingWeightKg, 0)) *
                              100
                          ) / 100
                        : catItem?.variety.avgCostPerKg || 0);

                    const priceHint = catItem
                      ? formatLastPriceHint(
                          getLatestItemPriceHint(
                            { varietyId: catItem.variety.id, itemName: catItem.displayName },
                            farmerPurchases,
                            buyerSales,
                            manualMarketRates
                          )
                        )
                      : null;

                    const isOtherProduceSelected = Boolean(
                      catItem &&
                        classifyStockItemKind(catItem.variety.id, catItem.displayName) === 'OTHER'
                    );
                    const produceDropdownValue =
                      isOtherProduceSelected && catItem ? catItem.variety.id : '__OTHER_PLACEHOLDER__';

                    return (
                      <React.Fragment key={row.rowId}>
                        {idx > 0 && (
                          <hr className="border-0 border-t-2 border-solid border-slate-500 my-4" />
                        )}
                        <div
                          ref={(el) => {
                            sellRowRefs.current[row.rowId] = el;
                          }}
                          data-testid={`sell-cart-row-${idx}`}
                          className={`${
                            idx % 2 === 0 ? 'bg-slate-900/95' : 'bg-slate-950/90'
                          } border rounded-xl p-3 sm:p-3.5 space-y-3 ${
                            computedLine?.isOverAllocated
                              ? 'border-rose-500/80'
                              : 'border-slate-800'
                          }`}
                        >
                          {/* Foreground Header: Item # Badge + Large Bold Active Crop Name + Stock + Remove */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 shrink-0">
                                Item #{idx + 1}
                              </span>
                              <span
                                data-testid={`sell-row-active-crop-${idx}`}
                                className="text-lg sm:text-xl font-extrabold text-white tracking-tight truncate"
                              >
                                {catItem?.displayName || 'Select Crop'}
                              </span>
                              {catItem && (
                                <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                                  ({formatWeight(catItem.totalAvailableKg)})
                                </span>
                              )}
                            </div>

                            {sellRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveRow(row.rowId)}
                                aria-label={`Remove item ${idx + 1}`}
                                data-testid={`sell-remove-row-${idx}`}
                                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-slate-800/80 hover:bg-rose-950/70 border border-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer transition-colors shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          {/* Quick-Tap Wanni / MICH Pills + Active Produce Selector */}
                          <div className="flex flex-wrap items-center gap-2">
                            {primaryChilliCatalogItems.map((item) => {
                              const isSelected = catItem?.variety.id === item.variety.id;
                              return (
                                <button
                                  key={item.variety.id}
                                  type="button"
                                  disabled={item.isEmpty}
                                  data-testid={`sell-row-pill-${idx}-${item.displayName.toLowerCase()}`}
                                  onClick={() => handleChangeRowVariety(row.rowId, item.variety.id)}
                                  className={`min-h-[42px] px-3.5 py-2 rounded-lg border text-sm font-extrabold transition-colors flex items-center gap-1.5 ${
                                    item.isEmpty
                                      ? 'bg-slate-900/50 border-slate-800 text-slate-600 cursor-not-allowed'
                                      : isSelected
                                      ? 'bg-white text-slate-950 border-white shadow-sm cursor-pointer'
                                      : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-500 cursor-pointer'
                                  }`}
                                >
                                  <span>{item.displayName}</span>
                                  <span
                                    className={`text-[11px] font-mono tabular-nums ${
                                      item.isEmpty
                                        ? 'text-slate-600'
                                        : isSelected
                                        ? 'text-slate-700'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {formatWeight(item.totalAvailableKg)}
                                  </span>
                                </button>
                              );
                            })}

                            <div className="flex-1 min-w-[140px]">
                              <select
                                aria-label={`Sell item ${idx + 1}`}
                                data-testid={`sell-row-item-${idx}`}
                                value={produceDropdownValue}
                                onChange={(e) => handleChangeRowVariety(row.rowId, e.target.value)}
                                className={`w-full min-h-[42px] px-3 py-2 rounded-lg border text-xs sm:text-sm font-bold cursor-pointer focus:outline-none focus:border-white ${
                                  isOtherProduceSelected
                                    ? 'bg-slate-800 border-emerald-400/70 text-white'
                                    : 'bg-slate-900 border-slate-700 text-slate-300'
                                }`}
                              >
                                <option value="__OTHER_PLACEHOLDER__" disabled>
                                  Other Produce...
                                </option>
                                {otherProduceCatalogItems.length === 0 ? (
                                  <option value="__NONE__" disabled>
                                    No other produce in stock
                                  </option>
                                ) : (
                                  otherProduceCatalogItems.map((item) => (
                                    <option
                                      key={item.variety.id}
                                      value={item.variety.id}
                                      disabled={item.isEmpty}
                                    >
                                      {item.displayName} — {formatWeight(item.totalAvailableKg)}
                                      {item.totalAvailableBags > 0 ? ` (${item.totalAvailableBags} bags)` : ''}
                                      {item.isEmpty ? ' [Empty]' : ''}
                                    </option>
                                  ))
                                )}
                              </select>
                            </div>
                          </div>

                          {/* Compact Live Remaining Stock Badge Below Crop Selection */}
                          <div
                            data-testid={`sell-row-stock-badge-${idx}`}
                            className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400 tabular-nums"
                          >
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-950/80 border border-slate-800 text-slate-300">
                              <span>In Stock:</span>
                              <strong className="text-slate-100 font-semibold">
                                {formatWeight(liveRemainingInStockKg)}
                              </strong>
                            </span>
                            {totalUsedInOrderForCrop > 0.0005 && (
                              <span className="text-[11px] text-amber-400/90">
                                ({formatWeight(totalUsedInOrderForCrop)} in order)
                              </span>
                            )}
                          </div>

                          {/* Calculator Row: Weight (kg) × Price (Rs./kg) = Editable Line Total (Visual Foreground) */}
                          <div className="grid grid-cols-12 gap-2.5 items-end">
                            <div className="col-span-6 sm:col-span-4">
                              <label
                                htmlFor={`sell-weight-${row.rowId}`}
                                className="block text-xs font-bold text-white mb-1"
                              >
                                Weight (kg)
                              </label>
                              <input
                                ref={(el) => {
                                  weightInputRefs.current[row.rowId] = el;
                                }}
                                id={`sell-weight-${row.rowId}`}
                                data-testid={`sell-row-weight-${idx}`}
                                type="number"
                                inputMode="decimal"
                                step="any"
                                min="0"
                                placeholder="0"
                                value={row.weightInput}
                                onChange={(e) => {
                                  const calc = recalculateRowOnWeightChange(
                                    e.target.value,
                                    row.sellRateInput
                                  );
                                  updateRow(row.rowId, {
                                    weightInput: calc.weightInput,
                                    lineTotalInput: calc.lineTotalInput,
                                    lastEdited: calc.lastEdited,
                                    totalSolveTarget: undefined,
                                  });
                                }}
                                className={`w-full px-3 py-2.5 bg-slate-900 border-2 rounded-lg text-xl font-mono font-extrabold text-white tabular-nums focus:outline-none ${
                                  computedLine?.isOverAllocated
                                    ? 'border-rose-500 focus:border-rose-400'
                                    : 'border-slate-600 focus:border-white'
                                }`}
                              />
                            </div>

                            <div className="col-span-6 sm:col-span-4">
                              <label
                                htmlFor={`sell-rate-${row.rowId}`}
                                className="block text-xs font-bold text-white mb-1"
                              >
                                Price (Rs./kg)
                              </label>
                              <input
                                id={`sell-rate-${row.rowId}`}
                                data-testid={`sell-row-rate-${idx}`}
                                type="number"
                                inputMode="decimal"
                                step="any"
                                min="0"
                                placeholder="0"
                                value={row.sellRateInput}
                                onChange={(e) => {
                                  const calc = recalculateRowOnRateChange(
                                    row.weightInput,
                                    e.target.value
                                  );
                                  updateRow(row.rowId, {
                                    sellRateInput: calc.rateInput,
                                    lineTotalInput: calc.lineTotalInput,
                                    lastEdited: calc.lastEdited,
                                    totalSolveTarget: undefined,
                                  });
                                }}
                                className={`w-full px-3 py-2.5 bg-slate-900 border-2 rounded-lg text-xl font-mono font-extrabold text-white tabular-nums focus:outline-none ${
                                  computedLine?.isMissingRate
                                    ? 'border-amber-500 focus:border-amber-400'
                                    : 'border-slate-600 focus:border-white'
                                }`}
                              />
                            </div>

                            <div className="col-span-12 sm:col-span-4">
                              <label
                                htmlFor={`sell-total-${row.rowId}`}
                                className="block text-xs font-bold text-white mb-1"
                              >
                                Line Total (Rs.)
                              </label>
                              <input
                                id={`sell-total-${row.rowId}`}
                                data-testid={`sell-row-total-${idx}`}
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
                                    row.sellRateInput,
                                    row.lastEdited,
                                    row.totalSolveTarget
                                  );
                                  updateRow(row.rowId, {
                                    weightInput: calc.weightInput,
                                    sellRateInput: calc.rateInput,
                                    lineTotalInput: calc.lineTotalInput,
                                    lastEdited: calc.lastEdited,
                                    totalSolveTarget: calc.totalSolveTarget,
                                  });
                                }}
                                className="w-full px-3 py-2.5 bg-slate-900 border-2 border-slate-600 rounded-lg text-xl font-mono font-extrabold text-white tabular-nums focus:outline-none focus:border-white"
                              />
                            </div>
                          </div>

                          {/* Quick Retail Weight Chips + Batch / "Sell All" Button */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {RETAIL_WEIGHT_CHIPS.map((chip) => {
                              const exceeds = chip.kg > availableCropKg + 0.0005;
                              const isActive =
                                computedLine && Math.abs(computedLine.weightKg - chip.kg) < 0.0005;
                              return (
                                <button
                                  key={chip.label}
                                  type="button"
                                  disabled={exceeds}
                                  data-testid={`sell-row-chip-${idx}-${chip.label}`}
                                  onClick={() => {
                                    const calc = recalculateRowOnWeightChange(
                                      chip.valueStr,
                                      row.sellRateInput
                                    );
                                    updateRow(row.rowId, {
                                      weightInput: calc.weightInput,
                                      lineTotalInput: calc.lineTotalInput,
                                      lastEdited: calc.lastEdited,
                                      totalSolveTarget: undefined,
                                    });
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition-colors ${
                                    exceeds
                                      ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                                      : isActive
                                      ? 'bg-slate-800 border-slate-300 text-white cursor-pointer'
                                      : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800 cursor-pointer'
                                  }`}
                                >
                                  {chip.label}
                                </button>
                              );
                            })}

                            <div className="ml-auto flex items-center gap-1.5">
                              {row.selectionMode !== 'ALL_FIFO' &&
                                availableSelectedKg > 0 &&
                                availableSelectedKg < availableCropKg - 0.005 && (
                                  <button
                                    type="button"
                                    data-testid={`sell-row-batch-${idx}`}
                                    onClick={() => {
                                      const calc = recalculateRowOnWeightChange(
                                        String(availableSelectedKg),
                                        row.sellRateInput
                                      );
                                      updateRow(row.rowId, {
                                        weightInput: calc.weightInput,
                                        lineTotalInput: calc.lineTotalInput,
                                        lastEdited: calc.lastEdited,
                                        totalSolveTarget: undefined,
                                      });
                                    }}
                                    className="px-2.5 py-1 rounded-lg text-xs font-mono font-semibold border bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300 cursor-pointer transition-colors"
                                  >
                                    Batch ({formatWeight(availableSelectedKg)})
                                  </button>
                                )}

                              <button
                                type="button"
                                disabled={availableCropKg <= 0}
                                data-testid={`sell-row-all-${idx}`}
                                onClick={() => {
                                  const needsFifo =
                                    row.selectionMode !== 'ALL_FIFO' &&
                                    availableCropKg > availableSelectedKg + 0.0005;
                                  const calc = recalculateRowOnWeightChange(
                                    String(availableCropKg),
                                    row.sellRateInput
                                  );
                                  updateRow(row.rowId, {
                                    weightInput: calc.weightInput,
                                    lineTotalInput: calc.lineTotalInput,
                                    lastEdited: calc.lastEdited,
                                    totalSolveTarget: undefined,
                                    ...(needsFifo
                                      ? {
                                          selectionMode: 'ALL_FIFO',
                                          selectedBuyRate: undefined,
                                          selectedLotId: undefined,
                                        }
                                      : {}),
                                  });
                                }}
                                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                                  availableCropKg <= 0
                                    ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                                    : 'bg-slate-800/90 hover:bg-slate-800 border-slate-600 text-slate-200 cursor-pointer'
                                }`}
                              >
                                Sell All ({formatWeight(availableCropKg)})
                              </button>
                            </div>
                          </div>

                          {/* Toned-Down Grouped Buy-Price Batch Cards + Optional Individual Voucher Selector */}
                          {(priceGroups.length > 0 || emptyLots.length > 0) && (
                            <div className="space-y-1.5 pt-1 border-t border-slate-800/70">
                              <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                                <span>Purchase Batch</span>
                                {catItem && priceGroups.length > 1 && (
                                  <span className="font-mono text-slate-400 tabular-nums">
                                    Available: {formatWeight(availableCropKg)}
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {priceGroups.length > 1 && catItem && (() => {
                                  const activeGroupCount = priceGroups.filter(
                                    (g) => g.totalWeightKg > 0.0005
                                  ).length;
                                  const isFifoDepleted = availableCropKg <= 0.0005;
                                  return (
                                    <button
                                      type="button"
                                      disabled={isFifoDepleted}
                                      data-testid={`sell-batch-all-fifo-${idx}`}
                                      onClick={() =>
                                        updateRow(row.rowId, {
                                          selectionMode: 'ALL_FIFO',
                                          selectedBuyRate: undefined,
                                          selectedLotId: undefined,
                                        })
                                      }
                                      className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg border text-left transition-all flex items-center justify-between gap-2 ${
                                        isFifoDepleted
                                          ? 'bg-slate-900/30 border-slate-800/70 text-slate-500 opacity-40 pointer-events-none cursor-not-allowed'
                                          : row.selectionMode === 'ALL_FIFO'
                                          ? 'bg-slate-800 border-slate-400 text-white cursor-pointer'
                                          : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700 cursor-pointer'
                                      }`}
                                    >
                                      <div>
                                        <div className="text-xs font-semibold">
                                          All Batches (FIFO)
                                        </div>
                                        <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                                          {isFifoDepleted
                                            ? 'All batches allocated in order above'
                                            : `Avg @ Rs. ${weightedCropAvgBuyRate.toLocaleString('en-LK')}/kg · ${activeGroupCount} buy ${activeGroupCount === 1 ? 'price' : 'prices'}`}
                                        </div>
                                      </div>
                                      <div className="text-right shrink-0 text-xs font-mono font-semibold text-slate-300 tabular-nums">
                                        {isFifoDepleted
                                          ? '0 kg left · Used above'
                                          : formatWeight(availableCropKg)}
                                      </div>
                                    </button>
                                  );
                                })()}

                                {priceGroups.map((group) => {
                                  const isGroupDepleted = group.totalWeightKg <= 0.0005;
                                  const isGroupSelected =
                                    !isGroupDepleted &&
                                    (row.selectionMode === 'PRICE_GROUP' || row.selectionMode === 'LOT') &&
                                    row.selectedBuyRate !== undefined &&
                                    Math.abs(row.selectedBuyRate - group.ratePerKg) < 0.01;
                                  const singleLot = group.lots.length === 1 ? group.lots[0] : null;
                                  const isToday = singleLot?.date === todayDate;

                                  return (
                                    <button
                                      key={`pg-${group.ratePerKg}`}
                                      type="button"
                                      disabled={isGroupDepleted}
                                      data-testid={`sell-batch-group-${idx}-${group.ratePerKg}`}
                                      onClick={() =>
                                        updateRow(row.rowId, {
                                          selectionMode: 'PRICE_GROUP',
                                          selectedBuyRate: group.ratePerKg,
                                          selectedLotId: undefined,
                                        })
                                      }
                                      className={`px-2.5 py-1.5 rounded-lg border text-left transition-all ${
                                        isGroupDepleted
                                          ? 'bg-slate-900/30 border-slate-800/70 text-slate-500 opacity-40 pointer-events-none cursor-not-allowed'
                                          : isGroupSelected
                                          ? 'bg-slate-800 border-slate-400 text-white cursor-pointer'
                                          : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700 cursor-pointer'
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-mono tabular-nums">
                                        <span
                                          className={`whitespace-nowrap ${
                                            isGroupDepleted
                                              ? 'text-slate-500'
                                              : isGroupSelected
                                              ? 'font-bold text-slate-100'
                                              : 'text-slate-300'
                                          }`}
                                        >
                                          Bought @ Rs. {group.ratePerKg.toLocaleString('en-LK')}/kg
                                        </span>
                                        <span
                                          className={`font-semibold shrink-0 whitespace-nowrap ${
                                            isGroupDepleted ? 'text-slate-500' : 'text-slate-200'
                                          }`}
                                        >
                                          {isGroupDepleted
                                            ? '0 kg left · Used above'
                                            : formatWeight(group.totalWeightKg)}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 mt-0.5">
                                        <span className="truncate">
                                          {singleLot
                                            ? `${isToday ? 'Today' : singleLot.date} · ${singleLot.invoiceNo}${
                                                singleLot.farmerName ? ` · ${singleLot.farmerName}` : ''
                                              }`
                                            : `${group.lots.length} batches combined`}
                                        </span>
                                        {group.totalBags > 0 && !isGroupDepleted && (
                                          <span className="shrink-0">
                                            {group.totalBags} bags
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })}

                                {emptyLots.map((lot) => (
                                  <div
                                    key={lot.id}
                                    data-testid={`sell-empty-batch-${lot.id}`}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-800/70 bg-slate-900/30 opacity-50 text-left"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                                      <span className="text-slate-400">
                                        Bought @ Rs. {lot.ratePerKg.toLocaleString('en-LK')}/kg
                                      </span>
                                      <span className="text-slate-500">0 kg</span>
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                                      {lot.date} · {lot.invoiceNo}
                                    </div>
                                  </div>
                                ))}
                              </div>

                              {/* Individual Voucher Sub-Selector when a multi-batch price group is active */}
                              {selectedGroup && selectedGroup.lots.length > 1 && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                  <button
                                    type="button"
                                    disabled={selectedGroup.totalWeightKg <= 0.0005}
                                    data-testid={`sell-group-combined-${idx}`}
                                    onClick={() =>
                                      updateRow(row.rowId, {
                                        selectionMode: 'PRICE_GROUP',
                                        selectedBuyRate: selectedGroup.ratePerKg,
                                        selectedLotId: undefined,
                                      })
                                    }
                                    className={`px-2 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                                      selectedGroup.totalWeightKg <= 0.0005
                                        ? 'bg-slate-900/30 border-slate-800 text-slate-500 opacity-40 pointer-events-none cursor-not-allowed'
                                        : row.selectionMode === 'PRICE_GROUP'
                                        ? 'bg-slate-800 border-slate-400 text-white font-semibold cursor-pointer'
                                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700 cursor-pointer'
                                    }`}
                                  >
                                    Combined ({formatWeight(selectedGroup.totalWeightKg)})
                                  </button>
                                  {selectedGroup.lots.map((lot) => {
                                    const isLotDepleted = lot.remainingWeightKg <= 0.0005;
                                    const isLotSelected =
                                      !isLotDepleted &&
                                      row.selectionMode === 'LOT' &&
                                      row.selectedLotId === lot.id;
                                    return (
                                      <button
                                        key={lot.id}
                                        type="button"
                                        disabled={isLotDepleted}
                                        data-testid={`sell-batch-card-${lot.id}`}
                                        onClick={() =>
                                          updateRow(row.rowId, {
                                            selectionMode: 'LOT',
                                            selectedBuyRate: selectedGroup.ratePerKg,
                                            selectedLotId: lot.id,
                                          })
                                        }
                                        className={`px-2 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                                          isLotDepleted
                                            ? 'bg-slate-900/30 border-slate-800 text-slate-500 opacity-40 pointer-events-none cursor-not-allowed'
                                            : isLotSelected
                                            ? 'bg-slate-800 border-slate-400 text-white font-semibold cursor-pointer'
                                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700 cursor-pointer'
                                        }`}
                                      >
                                        {isLotDepleted
                                          ? `${lot.invoiceNo} (0 kg left · Used above)`
                                          : `${lot.invoiceNo} (${formatWeight(lot.remainingWeightKg)})`}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Line Status / Margin / Validation */}
                          {computedLine?.isOverAllocated ? (
                            <div className="text-xs text-rose-400 flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Exceeds total available stock ({formatWeight(availableCropKg)} available).
                              </span>
                            </div>
                          ) : computedLine && computedLine.weightKg > 0 && computedLine.sellRatePerKg > 0 ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono pt-1 border-t border-slate-800/60">
                              <span className="text-slate-400 tabular-nums">
                                {computedLine.usedMultiBatchSpillover || computedLine.lotAllocations.length > 1
                                  ? `FIFO Avg Buy @ Rs. ${computedLine.buyRatePerKg.toLocaleString('en-LK')}/kg (${computedLine.lotAllocations.length} batches)`
                                  : `Buy @ Rs. ${computedLine.buyRatePerKg.toLocaleString('en-LK')}/kg`}
                              </span>
                              <span
                                className={`font-bold tabular-nums ${
                                  computedLine.lineProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                Profit: {computedLine.lineProfit >= 0 ? '+' : ''}
                                {formatCurrency(computedLine.lineProfit)}
                              </span>
                            </div>
                          ) : (
                            priceHint && (
                              <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                                {priceHint}
                              </p>
                            )
                          )}
                        </div>
                      </React.Fragment>
                    );
                  })}

                  <hr className="border-0 border-t-2 border-solid border-slate-500 my-4" />

                  <button
                    type="button"
                    data-testid="sell-add-item-btn"
                    onClick={handleAddRow}
                    className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-700 hover:border-slate-500 bg-slate-950/60 hover:bg-slate-800/70 text-sm font-bold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-slate-300" />
                    <span>Add Item</span>
                  </button>
                </div>
              )}

              {/* Grand Total & Profit Calculator Display */}
              <div className="bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-slate-300 block">
                    Grand Total
                  </span>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {formatWeight(billSummary.totalWeightKg)}
                    {billSummary.totalAmount > 0 && (
                      <span
                        data-testid="sell-live-profit"
                        className={`ml-2 font-bold ${
                          billSummary.totalProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        · {billSummary.totalProfit >= 0 ? '+' : ''}
                        {formatCurrency(billSummary.totalProfit)} ({marginPercent}%)
                      </span>
                    )}
                  </span>
                </div>
                <span
                  data-testid="sell-live-total"
                  className="text-xl sm:text-3xl font-mono font-extrabold text-white tabular-nums whitespace-nowrap shrink-0"
                >
                  {formatCurrency(billSummary.totalAmount)}
                </span>
              </div>

              {/* Apply against Buyer Advance (Rs. 0 Cash Due) */}
              {availableBuyerAdvances.length > 0 && (
                <div className="bg-cyan-950/25 border border-cyan-700/60 rounded-xl p-3 space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      data-testid="sell-apply-buyer-advance-checkbox"
                      checked={applyBuyerAdvance}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setApplyBuyerAdvance(checked);
                        setError(null);
                        if (checked) {
                          const firstAdv = availableBuyerAdvances[0];
                          if (!selectedBuyerAdvanceId && firstAdv) {
                            setSelectedBuyerAdvanceId(firstAdv.id);
                            if (!buyerName.trim() || buyerName.trim().toLowerCase() === 'walk-in cash') {
                              setBuyerName(firstAdv.buyerName);
                              if (firstAdv.buyerPhone) setBuyerPhone(firstAdv.buyerPhone);
                            }
                          }
                        }
                      }}
                      className="mt-0.5 accent-cyan-400"
                    />
                    <div className="min-w-0">
                      <span className="font-bold text-cyan-200 block">
                        Apply against Buyer Advance (Rs. 0 Cash Due)
                      </span>
                      <span className="text-[11px] text-cyan-300/80 block">
                        Deducts delivery from prepaid Buyer Advance fund. Generates a Rs. 0 Due bill without touching Cash, Bank, or Wallet.
                      </span>
                    </div>
                  </label>

                  {applyBuyerAdvance && (
                    <div className="space-y-1.5 pt-1 border-t border-cyan-800/50">
                      {availableBuyerAdvances.map((adv) => {
                        const isChosen = selectedBuyerAdvanceId === adv.id;
                        const enoughForBill =
                          adv.remainingDeliveryBalance + 0.005 >= billSummary.totalAmount;
                        const afterBill = Math.max(
                          0,
                          roundMoney(adv.remainingDeliveryBalance - billSummary.totalAmount)
                        );
                        return (
                          <button
                            key={adv.id}
                            type="button"
                            data-testid={`sell-buyer-advance-option-${adv.id}`}
                            onClick={() => {
                              setSelectedBuyerAdvanceId(adv.id);
                              if (
                                !buyerName.trim() ||
                                buyerName.trim().toLowerCase() === 'walk-in cash'
                              ) {
                                setBuyerName(adv.buyerName);
                                if (adv.buyerPhone) setBuyerPhone(adv.buyerPhone);
                              }
                              setError(null);
                            }}
                            className={`w-full px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                              isChosen
                                ? 'bg-cyan-900/50 border-cyan-400 text-white'
                                : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-cyan-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{adv.buyerName}</div>
                              <div className="text-[10px] font-mono text-cyan-200">
                                Rem. Delivery Bal: {formatCurrency(adv.remainingDeliveryBalance)}
                                {isChosen && billSummary.totalAmount > 0 && (
                                  <span
                                    className={`ml-1.5 ${
                                      enoughForBill ? 'text-emerald-300' : 'text-rose-300'
                                    }`}
                                  >
                                    · {enoughForBill
                                      ? `After bill: ${formatCurrency(afterBill)}`
                                      : 'Exceeds balance'}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                                isChosen
                                  ? 'bg-cyan-400 text-slate-950'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              {isChosen ? 'Selected' : 'Select'}
                            </span>
                          </button>
                        );
                      })}
                      {advanceShortfall && activeBuyerAdvance && (
                        <p className="text-[11px] text-rose-300 font-medium">
                          Bill total ({formatCurrency(billSummary.totalAmount)}) exceeds{' '}
                          {activeBuyerAdvance.buyerName}&apos;s remaining Buyer Advance balance (
                          {formatCurrency(activeBuyerAdvance.remainingDeliveryBalance)}).
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Toned-Down Secondary Payment Terms & Money Location Controls */}
              {applyBuyerAdvance ? (
                <div
                  data-testid="sell-advance-settled-banner"
                  className="bg-cyan-950/35 border border-cyan-600/60 rounded-xl p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-cyan-200">
                      Settled via Buyer Advance — Rs. 0 Cash Due
                    </div>
                    <div className="text-[11px] text-cyan-300/80">
                      {activeBuyerAdvance
                        ? `${activeBuyerAdvance.buyerName}'s delivery balance covers ${formatCurrency(billSummary.totalAmount)}.`
                        : 'Select an active Buyer Advance above.'}
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded bg-cyan-500/20 border border-cyan-500/40 text-[11px] font-mono font-bold text-cyan-200 shrink-0">
                    Rs. 0 DUE
                  </span>
                </div>
              ) : (
                <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3 space-y-2.5">
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold text-slate-400">Payment Terms</span>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        data-testid="sell-payment-paid-now"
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
                        data-testid="sell-payment-pay-later"
                        onClick={() => setPaymentType('FULL_CREDIT')}
                        className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          paymentType === 'FULL_CREDIT'
                            ? 'bg-slate-800 border-amber-500/70 text-amber-200'
                            : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Pay Later
                      </button>
                      <button
                        type="button"
                        data-testid="sell-payment-split"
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
                        <label htmlFor="sell-split-cash" className="block text-[11px] text-slate-300 mb-1">
                          Paid Now (Rs.) *
                        </label>
                        <input
                          id="sell-split-cash"
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          max={billSummary.totalAmount}
                          placeholder="0"
                          value={cashReceivedNow}
                          onChange={(e) => setCashReceivedNow(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white font-mono font-bold focus:outline-none focus:border-slate-400"
                        />
                      </div>
                      <div>
                        <span className="block text-[11px] text-slate-400 mb-1">Credit Due</span>
                        <div className="px-2.5 py-1.5 bg-slate-900/60 border border-slate-800 rounded-lg text-sm font-mono text-blue-400 font-bold tabular-nums">
                          {formatCurrency(billSummary.creditAmount)}
                        </div>
                      </div>
                    </div>
                  )}

                  {paymentType !== 'FULL_CREDIT' && (
                    <div className="space-y-1.5 pt-0.5">
                      <span className="block text-[11px] font-semibold text-slate-400">Money Location</span>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          data-testid="sell-location-drawer"
                          onClick={() => setPaymentModeForCash('CASH')}
                          className={`py-1.5 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                            paymentModeForCash === 'CASH'
                              ? 'bg-slate-800 border-slate-400 text-white font-semibold'
                              : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="text-xs leading-tight">Drawer</div>
                          <div className="text-[10px] font-mono tabular-nums mt-0.5 truncate text-slate-400">
                            {formatCurrency(drawerCash)}
                          </div>
                        </button>
                        <button
                          type="button"
                          data-testid="sell-location-bank"
                          onClick={() => setPaymentModeForCash('BANK_UPI')}
                          className={`py-1.5 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                            paymentModeForCash === 'BANK_UPI'
                              ? 'bg-slate-800 border-slate-400 text-white font-semibold'
                              : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="text-xs leading-tight">Bank</div>
                          <div className="text-[10px] font-mono tabular-nums mt-0.5 truncate text-slate-400">
                            {formatCurrency(bankBalance)}
                          </div>
                        </button>
                        <button
                          type="button"
                          data-testid="sell-location-wallet"
                          onClick={() => setPaymentModeForCash('WALLET')}
                          className={`py-1.5 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                            paymentModeForCash === 'WALLET'
                              ? 'bg-slate-800 border-slate-400 text-white font-semibold'
                              : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                          }`}
                        >
                          <div className="text-xs leading-tight">Wallet</div>
                          <div className="text-[10px] font-mono tabular-nums mt-0.5 truncate text-slate-400">
                            {formatCurrency(walletBalance)}
                          </div>
                        </button>
                      </div>
                    </div>
                  )}

                  {billSummary.creditAmount > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-800">
                      <label htmlFor="sell-due-date" className="block text-xs font-semibold text-amber-300">
                        Due Date ({formatCurrency(billSummary.creditAmount)}) *
                      </label>
                      <div className="flex flex-wrap gap-1.5 items-center">
                        {[
                          { label: 'Tomorrow', days: 1 },
                          { label: '2 Days', days: 2 },
                          { label: '3 Days', days: 3 },
                        ].map((opt) => {
                          const targetDate = shiftLocalDateString(opt.days);
                          const isSelected = dueDate === targetDate;
                          return (
                            <button
                              key={opt.days}
                              type="button"
                              onClick={() => setDueDate(targetDate)}
                              className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-900/60 border-amber-500 text-amber-200 font-bold'
                                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                        <input
                          id="sell-due-date"
                          type="date"
                          required
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-[11px] text-white font-mono"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Collapsible Optional Details */}
              <div className="border border-slate-800 rounded-xl bg-slate-950/50 overflow-hidden">
                <button
                  type="button"
                  data-testid="sell-more-details-toggle"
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
                  <div className="p-3.5 pt-1 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="sell-buyer-phone" className="block text-[11px] text-slate-400 mb-1">
                        Phone
                      </label>
                      <input
                        id="sell-buyer-phone"
                        type="tel"
                        placeholder="07X-XXXXXXX"
                        value={buyerPhone}
                        onChange={(e) => setBuyerPhone(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="sell-notes" className="block text-[11px] text-slate-400 mb-1">
                        Notes
                      </label>
                      <input
                        id="sell-notes"
                        type="text"
                        placeholder="Lorry or trade note"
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
                {formatCurrency(billSummary.totalAmount)}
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
                data-testid="sell-confirm-submit"
                onClick={() => handleSubmit()}
                disabled={!canSubmit}
                className={`px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                  !canSubmit
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md'
                }`}
              >
                <span>Confirm Sale</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
