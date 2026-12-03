import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale } from '../types';
import {
  formatCurrency,
  formatWeight,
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
  resolveSellCartSummary,
  roundWeightKg,
  SellBatchSelectionMode,
} from '../utils/transactionBill';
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
  const [cashReceivedNow, setCashReceivedNow] = useState<number | ''>('');
  const [paymentModeForCash, setPaymentModeForCash] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [dueDate, setDueDate] = useState<string>(() => shiftLocalDateString(2));
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<BuyerSale | null>(null);
  const sellRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const pendingScrollRowIdRef = useRef<string | null>(null);

  const catalog = useMemo(
    () => buildSellCatalog(varieties, stockLots, showEmptyBatches),
    [varieties, stockLots, showEmptyBatches]
  );

  const activeCatalogItems = useMemo(
    () => catalog.items.filter((i) => !i.isEmpty),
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
    typeof cashReceivedNow === 'number' ? cashReceivedNow : 0
  );

  const marginPercent =
    billSummary.totalCost > 0
      ? ((billSummary.totalProfit / billSummary.totalCost) * 100).toFixed(1)
      : '0';

  const canSubmit =
    !billSummary.hasOverflow &&
    !billSummary.hasMissingRate &&
    billSummary.totalWeightKg > 0 &&
    billSummary.totalAmount > 0;

  const updateRow = (rowId: string, patch: Partial<SellCartRow>) => {
    setSellRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
    setError(null);
  };

  const handleChangeRowVariety = (rowId: string, nextVarietyId: string) => {
    const entry = catalog.items.find((i) => i.variety.id === nextVarietyId);
    if (!entry) return;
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
    });
  };

  const handleAddRow = () => {
    if (activeCatalogItems.length === 0) return;

    let targetVarietyId = activeCatalogItems[0].variety.id;
    let targetBuyRate: number | undefined;

    const unusedItem = activeCatalogItems.find(
      (item) => !sellRows.some((r) => r.varietyId === item.variety.id)
    );
    if (unusedItem) {
      targetVarietyId = unusedItem.variety.id;
    } else {
      for (const item of activeCatalogItems) {
        const groups = buildSellPriceBatchGroups(item.activeLots);
        const unusedGroup = groups.find(
          (g) =>
            !sellRows.some(
              (r) =>
                r.varietyId === item.variety.id &&
                r.selectedBuyRate === g.ratePerKg
            )
        );
        if (unusedGroup) {
          targetVarietyId = item.variety.id;
          targetBuyRate = unusedGroup.ratePerKg;
          break;
        }
      }
    }

    const newRow = makeRowForItem(targetVarietyId, targetBuyRate);
    pendingScrollRowIdRef.current = newRow.rowId;
    setSellRows((prev) => [...prev, newRow]);
    setError(null);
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

    const trimmedBuyer = buyerName.trim();
    const resolvedBuyerName = trimmedBuyer || 'Walk-in Cash';

    if (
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

    if (billSummary.creditAmount > 0 && !dueDate) {
      setError('Please select a payment due date');
      return;
    }

    const res = addBuyerSale({
      buyerName: resolvedBuyerName,
      buyerPhone:
        resolvedBuyerName.toLowerCase() !== 'walk-in cash' ? buyerPhone : '',
      items: saleItems,
      cashReceivedNow: billSummary.actualCashReceived,
      dueDate: billSummary.creditAmount > 0 ? dueDate : todayDate,
      paymentModeForCash,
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
    setNotes('');
    setError(null);
    setSuccessReceipt(null);
    onClose();
  };

  const receiptTotals = successReceipt
    ? {
        totalPaid:
          successReceipt.paymentHistory && successReceipt.paymentHistory.length > 0
            ? successReceipt.paymentHistory.reduce((a, p) => a + p.amount, 0)
            : successReceipt.cashReceivedNow || 0,
      }
    : null;
  const receiptRemainingCredit =
    successReceipt && receiptTotals
      ? Math.max(0, successReceipt.totalAmount - receiptTotals.totalPaid)
      : 0;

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
                    const priceGroups = buildSellPriceBatchGroups(activeLots);

                    const computedLine = billSummary.lines[idx];
                    const availableCropKg =
                      computedLine?.availableCropKgOnLine ??
                      (catItem ? Math.max(0, catItem.totalAvailableKg) : 0);
                    const availableSelectedKg =
                      computedLine?.availableSelectedKgOnLine ?? availableCropKg;

                    const selectedGroup =
                      row.selectionMode !== 'ALL_FIFO' && row.selectedBuyRate !== undefined
                        ? priceGroups.find(
                            (g) => Math.abs(g.ratePerKg - row.selectedBuyRate!) < 0.01
                          )
                        : undefined;

                    const weightedCropAvgBuyRate =
                      catItem && catItem.totalAvailableKg > 0 && activeLots.length > 0
                        ? Math.round(
                            (activeLots.reduce(
                              (sum, l) => sum + l.remainingWeightKg * l.ratePerKg,
                              0
                            ) /
                              activeLots.reduce((sum, l) => sum + l.remainingWeightKg, 0)) *
                              100
                          ) / 100
                        : catItem?.variety.avgCostPerKg || 0;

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

                    return (
                      <div
                        key={row.rowId}
                        ref={(el) => {
                          sellRowRefs.current[row.rowId] = el;
                        }}
                        data-testid={`sell-cart-row-${idx}`}
                        className={`bg-slate-950/90 border rounded-xl p-3 space-y-3 ${
                          computedLine?.isOverAllocated
                            ? 'border-rose-500/80'
                            : 'border-slate-700/80'
                        }`}
                      >
                        {/* Row Item Picker + Remove */}
                        <div className="flex items-center gap-2">
                          <div className="flex-1 min-w-0">
                            <select
                              aria-label={`Sell item ${idx + 1}`}
                              data-testid={`sell-row-item-${idx}`}
                              value={catItem?.variety.id || ''}
                              onChange={(e) => handleChangeRowVariety(row.rowId, e.target.value)}
                              className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-sm font-bold text-white cursor-pointer focus:outline-none focus:border-emerald-500"
                            >
                              {catalog.items.map((item) => (
                                <option
                                  key={item.variety.id}
                                  value={item.variety.id}
                                  disabled={item.isEmpty}
                                >
                                  {item.displayName} — {formatWeight(item.totalAvailableKg)}
                                  {item.totalAvailableBags > 0 ? ` (${item.totalAvailableBags} bags)` : ''}
                                  {item.isEmpty ? ' [Empty]' : ''}
                                </option>
                              ))}
                            </select>
                          </div>

                          {sellRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.rowId)}
                              aria-label={`Remove item ${idx + 1}`}
                              data-testid={`sell-remove-row-${idx}`}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-rose-950/70 border border-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {/* Grouped Buy-Price Batch Cards + Optional Individual Voucher Selector */}
                        {(priceGroups.length > 0 || emptyLots.length > 0) && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                              <span>Purchase Batch</span>
                              {catItem && priceGroups.length > 1 && (
                                <span className="font-mono text-slate-300 tabular-nums">
                                  Total: {formatWeight(catItem.totalAvailableKg)}
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {priceGroups.length > 1 && catItem && (
                                <button
                                  type="button"
                                  data-testid={`sell-batch-all-fifo-${idx}`}
                                  onClick={() =>
                                    updateRow(row.rowId, {
                                      selectionMode: 'ALL_FIFO',
                                      selectedBuyRate: undefined,
                                      selectedLotId: undefined,
                                    })
                                  }
                                  className={`sm:col-span-2 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                                    row.selectionMode === 'ALL_FIFO'
                                      ? 'bg-emerald-950/60 border-emerald-400 ring-1 ring-emerald-400/40'
                                      : 'bg-slate-900 border-slate-700 hover:border-slate-500'
                                  }`}
                                >
                                  <div>
                                    <div
                                      className={`text-xs sm:text-sm font-bold ${
                                        row.selectionMode === 'ALL_FIFO'
                                          ? 'text-emerald-300'
                                          : 'text-slate-200'
                                      }`}
                                    >
                                      All Batches (FIFO)
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                                      Avg @ Rs. {weightedCropAvgBuyRate.toLocaleString('en-LK')}/kg · {priceGroups.length} buy prices
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className="text-sm font-mono font-bold text-white tabular-nums">
                                      {formatWeight(catItem.totalAvailableKg)}
                                    </div>
                                    {catItem.totalAvailableBags > 0 && (
                                      <div className="text-[11px] font-mono text-slate-300 tabular-nums">
                                        {catItem.totalAvailableBags} bags
                                      </div>
                                    )}
                                  </div>
                                </button>
                              )}

                              {priceGroups.map((group) => {
                                const isGroupSelected =
                                  (row.selectionMode === 'PRICE_GROUP' || row.selectionMode === 'LOT') &&
                                  row.selectedBuyRate !== undefined &&
                                  Math.abs(row.selectedBuyRate - group.ratePerKg) < 0.01;
                                const singleLot = group.lots.length === 1 ? group.lots[0] : null;
                                const isToday = singleLot?.date === todayDate;

                                return (
                                  <button
                                    key={`pg-${group.ratePerKg}`}
                                    type="button"
                                    data-testid={`sell-batch-group-${idx}-${group.ratePerKg}`}
                                    onClick={() =>
                                      updateRow(row.rowId, {
                                        selectionMode: 'PRICE_GROUP',
                                        selectedBuyRate: group.ratePerKg,
                                        selectedLotId: undefined,
                                      })
                                    }
                                    className={`px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                      isGroupSelected
                                        ? 'bg-emerald-950/60 border-emerald-400 ring-1 ring-emerald-400/40'
                                        : 'bg-slate-900 border-slate-700 hover:border-slate-500'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span
                                        className={`text-sm font-mono font-extrabold tabular-nums ${
                                          isGroupSelected ? 'text-emerald-300' : 'text-amber-300'
                                        }`}
                                      >
                                        Bought @ Rs. {group.ratePerKg.toLocaleString('en-LK')}/kg
                                      </span>
                                      <span className="text-sm font-mono font-bold text-white tabular-nums shrink-0">
                                        {formatWeight(group.totalWeightKg)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400 mt-1">
                                      <span className="truncate">
                                        {singleLot
                                          ? `${isToday ? 'Today' : singleLot.date} · ${singleLot.invoiceNo}${
                                              singleLot.farmerName ? ` · ${singleLot.farmerName}` : ''
                                            }`
                                          : `${group.lots.length} batches combined`}
                                      </span>
                                      {group.totalBags > 0 && (
                                        <span className="shrink-0 text-slate-300">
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
                                  className="px-3 py-2 rounded-xl border border-slate-800 bg-slate-900/40 opacity-55 text-left"
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                                    <span className="font-bold text-slate-400">
                                      Bought @ Rs. {lot.ratePerKg.toLocaleString('en-LK')}/kg
                                    </span>
                                    <span className="text-slate-500 font-bold">0 kg</span>
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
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
                                  data-testid={`sell-group-combined-${idx}`}
                                  onClick={() =>
                                    updateRow(row.rowId, {
                                      selectionMode: 'PRICE_GROUP',
                                      selectedBuyRate: selectedGroup.ratePerKg,
                                      selectedLotId: undefined,
                                    })
                                  }
                                  className={`px-2 py-1 rounded-md text-[11px] font-mono border cursor-pointer transition-colors ${
                                    row.selectionMode === 'PRICE_GROUP'
                                      ? 'bg-emerald-900/70 border-emerald-500 text-emerald-200 font-bold'
                                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                                  }`}
                                >
                                  Combined ({formatWeight(selectedGroup.totalWeightKg)})
                                </button>
                                {selectedGroup.lots.map((lot) => {
                                  const isLotSelected =
                                    row.selectionMode === 'LOT' && row.selectedLotId === lot.id;
                                  return (
                                    <button
                                      key={lot.id}
                                      type="button"
                                      data-testid={`sell-batch-card-${lot.id}`}
                                      onClick={() =>
                                        updateRow(row.rowId, {
                                          selectionMode: 'LOT',
                                          selectedBuyRate: selectedGroup.ratePerKg,
                                          selectedLotId: lot.id,
                                        })
                                      }
                                      className={`px-2 py-1 rounded-md text-[11px] font-mono border cursor-pointer transition-colors ${
                                        isLotSelected
                                          ? 'bg-emerald-900/70 border-emerald-500 text-emerald-200 font-bold'
                                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                                      }`}
                                    >
                                      {lot.invoiceNo} ({formatWeight(lot.remainingWeightKg)})
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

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
                                onClick={() =>
                                  updateRow(row.rowId, { weightInput: chip.valueStr })
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors ${
                                  exceeds
                                    ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                                    : isActive
                                    ? 'bg-emerald-600 border-emerald-500 text-white cursor-pointer'
                                    : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700 cursor-pointer'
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
                                  onClick={() =>
                                    updateRow(row.rowId, {
                                      weightInput: String(availableSelectedKg),
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold border bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200 cursor-pointer transition-colors"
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
                                updateRow(row.rowId, {
                                  weightInput: String(availableCropKg),
                                  ...(needsFifo
                                    ? {
                                        selectionMode: 'ALL_FIFO',
                                        selectedBuyRate: undefined,
                                        selectedLotId: undefined,
                                      }
                                    : {}),
                                });
                              }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors ${
                                availableCropKg <= 0
                                  ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                                  : 'bg-emerald-950/80 hover:bg-emerald-900 border-emerald-500/70 text-emerald-300 cursor-pointer'
                              }`}
                            >
                              Sell All ({formatWeight(availableCropKg)})
                            </button>
                          </div>
                        </div>

                        {/* Calculator Row: Weight (kg) × Unit Price (Rs./kg) = Rs. Line Total */}
                        <div className="grid grid-cols-12 gap-2.5 items-end">
                          <div className="col-span-6 sm:col-span-4">
                            <label
                              htmlFor={`sell-weight-${row.rowId}`}
                              className="block text-[11px] font-semibold text-slate-300 mb-1"
                            >
                              Weight (kg)
                            </label>
                            <input
                              id={`sell-weight-${row.rowId}`}
                              data-testid={`sell-row-weight-${idx}`}
                              type="number"
                              inputMode="decimal"
                              step="0.001"
                              min="0"
                              placeholder="0"
                              value={row.weightInput}
                              onChange={(e) =>
                                updateRow(row.rowId, { weightInput: e.target.value })
                              }
                              className={`w-full px-3 py-2 bg-slate-900 border rounded-lg text-lg font-mono font-bold text-white tabular-nums focus:outline-none ${
                                computedLine?.isOverAllocated
                                  ? 'border-rose-500 focus:border-rose-400'
                                  : 'border-slate-600 focus:border-emerald-400'
                              }`}
                            />
                          </div>

                          <div className="col-span-6 sm:col-span-4">
                            <label
                              htmlFor={`sell-rate-${row.rowId}`}
                              className="block text-[11px] font-semibold text-emerald-300 mb-1"
                            >
                              Price (Rs./kg)
                            </label>
                            <input
                              id={`sell-rate-${row.rowId}`}
                              data-testid={`sell-row-rate-${idx}`}
                              type="number"
                              inputMode="decimal"
                              step="1"
                              min="1"
                              placeholder="0"
                              value={row.sellRateInput}
                              onChange={(e) =>
                                updateRow(row.rowId, { sellRateInput: e.target.value })
                              }
                              className={`w-full px-3 py-2 bg-slate-900 border rounded-lg text-lg font-mono font-bold text-white tabular-nums focus:outline-none ${
                                computedLine?.isMissingRate
                                  ? 'border-amber-500 focus:border-amber-400'
                                  : 'border-slate-600 focus:border-emerald-400'
                              }`}
                            />
                          </div>

                          <div className="col-span-12 sm:col-span-4 bg-slate-900/90 border border-slate-700/80 rounded-lg px-3 py-2 flex sm:flex-col items-center sm:items-end justify-between">
                            <span className="text-[11px] font-medium text-slate-400">Line Total</span>
                            <span
                              data-testid={`sell-row-total-${idx}`}
                              className="text-xl font-mono font-extrabold text-white tabular-nums"
                            >
                              = {formatCurrency(computedLine?.lineTotal || 0)}
                            </span>
                          </div>
                        </div>

                        {/* Line Status / Margin / Validation */}
                        {computedLine?.isOverAllocated ? (
                          <div className="text-xs text-rose-400 flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Exceeds total available stock ({formatWeight(availableCropKg)} available).
                            </span>
                          </div>
                        ) : computedLine && computedLine.weightKg > 0 && computedLine.sellRatePerKg > 0 ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono pt-1 border-t border-slate-800/70">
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
                            <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                              {priceHint}
                            </p>
                          )
                        )}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    data-testid="sell-add-item-btn"
                    onClick={handleAddRow}
                    className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-600 hover:border-emerald-500/70 bg-slate-950/60 hover:bg-slate-800/70 text-sm font-bold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-emerald-400" />
                    <span>Add Item</span>
                  </button>
                </div>
              )}

              {/* High-Contrast Grand Total & Profit Calculator Display */}
              <div className="bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                <div>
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
                  className="text-2xl sm:text-3xl font-mono font-extrabold text-white tabular-nums"
                >
                  {formatCurrency(billSummary.totalAmount)}
                </span>
              </div>

              {/* Compact Payment Terms & Money Location Pills */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5">
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-300">Payment Terms</span>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      data-testid="sell-payment-paid-now"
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
                      data-testid="sell-payment-pay-later"
                      onClick={() => setPaymentType('FULL_CREDIT')}
                      className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        paymentType === 'FULL_CREDIT'
                          ? 'bg-amber-950/80 border-amber-500 text-amber-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      Pay Later
                    </button>
                    <button
                      type="button"
                      data-testid="sell-payment-split"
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
                      <label htmlFor="sell-split-cash" className="block text-[11px] text-slate-300 mb-1">
                        Paid Now (Rs.) *
                      </label>
                      <input
                        id="sell-split-cash"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={billSummary.totalAmount}
                        placeholder="0"
                        value={cashReceivedNow}
                        onChange={(e) =>
                          setCashReceivedNow(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white font-mono font-bold focus:outline-none focus:border-blue-500"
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
                    <span className="block text-xs font-semibold text-slate-300">Money Location</span>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        data-testid="sell-location-drawer"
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
                        data-testid="sell-location-bank"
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
                        data-testid="sell-location-wallet"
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
