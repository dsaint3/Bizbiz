import React, { useState, useEffect, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale } from '../types';
import {
  formatCurrency,
  formatWeight,
  calculateMultiPriceLotSale,
  getSalePaymentTotals,
  MultiPriceLotEntry,
} from '../utils/tradingMath';
import { downloadReceiptPNG, sendReceiptViaWhatsApp } from '../utils/receiptGenerator';
import { StockLotSelector, LotPickRow } from './StockLotSelector';
import {
  X,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Layers,
  Download,
  MessageSquare,
  FileText,
  EyeOff,
} from 'lucide-react';

interface BuyerSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialBuyerName?: string;
  initialBuyerPhone?: string;
  onViewFullReceipt?: (sale: BuyerSale) => void;
}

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
    buyersDirectory,
    drawerCash,
    bankBalance,
    walletBalance,
    todayDate,
    addBuyerSale,
  } = useChili();

  const [buyerName, setBuyerName] = useState(initialBuyerName);
  const [buyerPhone, setBuyerPhone] = useState(initialBuyerPhone);

  // Varieties inclusion mode: 'BOTH' | 'WANNI_ONLY' | 'MICH_ONLY'
  const [varietyMode, setVarietyMode] = useState<'BOTH' | 'WANNI_ONLY' | 'MICH_ONLY'>('BOTH');

  // Default selling rates per variety (can be overridden individually per stock batch)
  const [wanniRate, setWanniRate] = useState<number | ''>('');
  const [michRate, setMichRate] = useState<number | ''>('');

  // Exact purchase-lot selections & per-row selling prices keyed by StockLot.id
  const [lotPicks, setLotPicks] = useState<Record<string, LotPickRow[]>>({});

  // Payment terms
  const [paymentType, setPaymentType] = useState<'FULL_CASH' | 'SPLIT' | 'FULL_CREDIT'>('FULL_CASH');
  const [cashReceivedNow, setCashReceivedNow] = useState<number | ''>('');
  const [paymentModeForCash, setPaymentModeForCash] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');

  // Due Date (default: 2 days after sale)
  const defaultDueDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const [dueDate, setDueDate] = useState<string>(defaultDueDate);
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<BuyerSale | null>(null);

  const wanniVariety = varieties.find((v) => v.name === 'Wanni' || v.id === 'var-wanni') || varieties[0];
  const michVariety = varieties.find((v) => v.name === 'MICH' || v.id === 'var-mich') || varieties[1];

  const wanniLots = useMemo(
    () =>
      stockLots
        .filter((l) => l.varietyId === wanniVariety?.id && l.remainingWeightKg > 0)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [stockLots, wanniVariety]
  );

  const michLots = useMemo(
    () =>
      stockLots
        .filter((l) => l.varietyId === michVariety?.id && l.remainingWeightKg > 0)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [stockLots, michVariety]
  );

  // Initialize rates and buyer info when modal opens
  useEffect(() => {
    if (!isOpen) return;
    if (initialBuyerName) setBuyerName(initialBuyerName);
    if (initialBuyerPhone) setBuyerPhone(initialBuyerPhone);
    if (wanniVariety && wanniRate === '') setWanniRate(wanniVariety.benchmarkMarketRate);
    if (michVariety && michRate === '') setMichRate(michVariety.benchmarkMarketRate);
  }, [isOpen, initialBuyerName, initialBuyerPhone, wanniVariety, michVariety]);

  if (!isOpen) return null;

  const includeWanni = varietyMode === 'BOTH' || varietyMode === 'WANNI_ONLY';
  const includeMich = varietyMode === 'BOTH' || varietyMode === 'MICH_ONLY';

  const handleLotRowsChange = (lotId: string, rows: LotPickRow[]) => {
    setLotPicks((prev) => ({ ...prev, [lotId]: rows }));
  };

  const applyDefaultRateToVarietyLots = (lotsToUpdate: typeof wanniLots, rate: number | '') => {
    setLotPicks((prev) => {
      const next = { ...prev };
      for (const lot of lotsToUpdate) {
        const existing = next[lot.id];
        if (existing && existing.length > 0) {
          next[lot.id] = existing.map((row) => ({ ...row, sellRatePerKg: rate }));
        } else {
          next[lot.id] = [
            {
              rowId: `${lot.id}-0`,
              weightKg: '',
              bagsCount: '',
              sellRatePerKg: rate,
            },
          ];
        }
      }
      return next;
    });
  };

  const numWanniDefaultRate = typeof wanniRate === 'number' ? wanniRate : 0;
  const numMichDefaultRate = typeof michRate === 'number' ? michRate : 0;

  // Build per-lot entries & check for lot over-allocation or missing selling price
  const collectVarietyEntries = (lotsList: typeof wanniLots, fallbackRate: number) => {
    const entries: MultiPriceLotEntry[] = [];
    let hasOverflow = false;
    let hasMissingRate = false;

    for (const lot of lotsList) {
      const rows = lotPicks[lot.id] || [];
      const lotTotalKg = rows.reduce(
        (acc, r) => acc + (typeof r.weightKg === 'number' ? r.weightKg : 0),
        0
      );
      if (lotTotalKg > lot.remainingWeightKg + 0.01) {
        hasOverflow = true;
      }

      for (const r of rows) {
        const weightKg = typeof r.weightKg === 'number' ? r.weightKg : 0;
        const bagsCount = typeof r.bagsCount === 'number' ? r.bagsCount : 0;
        if (weightKg <= 0) continue;

        const sellRate =
          typeof r.sellRatePerKg === 'number'
            ? r.sellRatePerKg
            : r.sellRatePerKg === ''
            ? fallbackRate
            : 0;

        if (sellRate <= 0) {
          hasMissingRate = true;
          continue;
        }

        entries.push({
          lotId: lot.id,
          lotLabel: `${lot.invoiceNo} · ${lot.farmerName}`,
          purchaseRatePerKg: lot.ratePerKg,
          sellRatePerKg: sellRate,
          weightKg,
          bagsCount,
        });
      }
    }

    return { entries, hasOverflow, hasMissingRate };
  };

  const wanniCollected = includeWanni
    ? collectVarietyEntries(wanniLots, numWanniDefaultRate)
    : { entries: [], hasOverflow: false, hasMissingRate: false };

  const michCollected = includeMich
    ? collectVarietyEntries(michLots, numMichDefaultRate)
    : { entries: [], hasOverflow: false, hasMissingRate: false };

  const wanniSummary = calculateMultiPriceLotSale(wanniCollected.entries);
  const michSummary = calculateMultiPriceLotSale(michCollected.entries);

  const totalBags = wanniSummary.totalBags + michSummary.totalBags;
  const totalWeight = Math.round((wanniSummary.totalWeightKg + michSummary.totalWeightKg) * 100) / 100;
  const totalInvoiceAmount = wanniSummary.totalRevenue + michSummary.totalRevenue;
  const totalExactCost = wanniSummary.totalCost + michSummary.totalCost;
  const totalGrossProfit = wanniSummary.grossProfit + michSummary.grossProfit;
  const marginPercent = totalExactCost > 0 ? ((totalGrossProfit / totalExactCost) * 100).toFixed(1) : '0';

  const hasBatchOverflow = wanniCollected.hasOverflow || michCollected.hasOverflow;
  const hasMissingSellRate = wanniCollected.hasMissingRate || michCollected.hasMissingRate;

  // Cash / credit split
  let actualCash = 0;
  let creditAmount = 0;

  if (paymentType === 'FULL_CASH') {
    actualCash = totalInvoiceAmount;
    creditAmount = 0;
  } else if (paymentType === 'FULL_CREDIT') {
    actualCash = 0;
    creditAmount = totalInvoiceAmount;
  } else {
    actualCash =
      typeof cashReceivedNow === 'number'
        ? Math.min(totalInvoiceAmount, Math.max(0, cashReceivedNow))
        : 0;
    creditAmount = totalInvoiceAmount - actualCash;
  }

  const handleSelectExistingBuyer = (buyerId: string) => {
    const found = buyersDirectory.find((b) => b.id === buyerId);
    if (found) {
      setBuyerName(found.name);
      setBuyerPhone(found.phone);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!buyerName.trim()) {
      setError('Buyer name is required');
      return;
    }

    if (hasMissingSellRate) {
      setError('Please enter a selling price (Rs./kg) for every selected stock batch.');
      return;
    }

    if (totalWeight <= 0) {
      setError('Please enter weight (kg) from at least one purchase stock batch');
      return;
    }

    if (hasBatchOverflow) {
      setError('One or more selected stock batches exceed their available remaining weight.');
      return;
    }

    const saleItems: Array<{
      varietyId: string;
      bagsCount: number;
      netWeightKg: number;
      ratePerKg: number;
      lotAllocations: Array<{ lotId: string; weightKg: number; bagsCount: number }>;
    }> = [];

    if (includeWanni && wanniVariety) {
      for (const line of wanniSummary.lines) {
        saleItems.push({
          varietyId: wanniVariety.id,
          bagsCount: line.totalBags,
          netWeightKg: line.totalWeightKg,
          ratePerKg: line.sellRatePerKg,
          lotAllocations: line.lotAllocations.map((a) => ({
            lotId: a.lotId,
            weightKg: a.weightKg,
            bagsCount: a.bagsCount,
          })),
        });
      }
    }

    if (includeMich && michVariety) {
      for (const line of michSummary.lines) {
        saleItems.push({
          varietyId: michVariety.id,
          bagsCount: line.totalBags,
          netWeightKg: line.totalWeightKg,
          ratePerKg: line.sellRatePerKg,
          lotAllocations: line.lotAllocations.map((a) => ({
            lotId: a.lotId,
            weightKg: a.weightKg,
            bagsCount: a.bagsCount,
          })),
        });
      }
    }

    if (saleItems.length === 0) {
      setError('Please pick quantities and selling prices from Wanni and/or MICH stock batches');
      return;
    }

    if (creditAmount > 0 && !dueDate) {
      setError('Please select an expected payment due date');
      return;
    }

    const res = addBuyerSale({
      buyerName,
      buyerPhone,
      items: saleItems,
      cashReceivedNow: actualCash,
      dueDate: creditAmount > 0 ? dueDate : todayDate,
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
    setBuyerName('');
    setBuyerPhone('');
    setVarietyMode('BOTH');
    setLotPicks({});
    setPaymentType('FULL_CASH');
    setCashReceivedNow('');
    setPaymentModeForCash('CASH');
    setNotes('');
    setError(null);
    setSuccessReceipt(null);
    onClose();
  };

  const receiptTotals = successReceipt ? getSalePaymentTotals(successReceipt) : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full text-slate-100 shadow-2xl my-3 sm:my-6 flex flex-col max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] overflow-hidden">
        {/* Sticky Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-900/95 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                {successReceipt ? 'Buyer Sale Receipt' : 'Sell to Buyer (Outward Stock)'}
              </h2>
              <p className="text-xs text-slate-400">
                {successReceipt
                  ? 'Download receipt image (.png) or send directly to the buyer via WhatsApp'
                  : 'Pick exact purchase stock batches and set the selling price (Rs./kg) for each'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close sell modal"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form / Content Body */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-6">
          {/* Post-Sale Buyer Receipt Confirmation (Strictly NO Profit or Purchase Cost shown) */}
          {successReceipt && receiptTotals ? (
            <div className="py-2 space-y-5">
              <div className="flex items-center justify-center text-emerald-400 gap-2">
                <CheckCircle2 className="w-7 h-7" />
                <span className="text-lg font-bold">Sale Recorded & Buyer Receipt Ready</span>
              </div>

              {/* Clean Buyer Receipt Summary (Profit & Purchase Cost completely omitted) */}
              <div className="bg-slate-800/80 rounded-xl p-4 sm:p-5 space-y-3 text-sm font-mono border border-slate-700">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Invoice #{successReceipt.invoiceNo}</span>
                  <span>{successReceipt.date}</span>
                </div>
                <div className="border-t border-slate-700 pt-2.5 flex justify-between gap-2">
                  <span className="text-slate-400 font-sans">Buyer:</span>
                  <span className="font-bold text-white font-sans text-right">
                    {successReceipt.buyerName} {successReceipt.buyerPhone ? `(${successReceipt.buyerPhone})` : ''}
                  </span>
                </div>

                {/* Items Breakdown */}
                <div className="bg-slate-900/70 p-3 rounded-lg border border-slate-800 space-y-2 text-xs">
                  <span className="text-[11px] text-slate-400 uppercase font-sans font-semibold">
                    Chilli Line Items:
                  </span>
                  {successReceipt.items?.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between items-center text-white border-b border-slate-800/60 pb-1.5 last:border-none last:pb-0"
                    >
                      <div>
                        <span className="font-bold font-sans text-emerald-400">
                          {item.varietyName} Green Chilli
                        </span>
                        <span className="text-slate-400 ml-2">
                          ({item.bagsCount} bags · {formatWeight(item.netWeightKg)} @ Rs. {item.ratePerKg}/kg)
                        </span>
                      </div>
                      <span className="font-bold">{formatCurrency(item.lineTotal)}</span>
                    </div>
                  ))}
                </div>

                <div className="flex justify-between text-xs">
                  <span className="text-slate-400 font-sans">Total Quantity Sold:</span>
                  <span>
                    {successReceipt.bagsCount} bags · {formatWeight(successReceipt.netWeightKg)}
                  </span>
                </div>

                <div className="flex justify-between text-base font-bold text-white pt-1 border-t border-slate-700">
                  <span className="font-sans">Total Invoice Amount:</span>
                  <span>{formatCurrency(successReceipt.totalAmount)}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-400 font-sans">Paid Right Then:</span>
                  <span className="text-emerald-400 font-bold">{formatCurrency(receiptTotals.totalPaid)}</span>
                </div>

                {receiptTotals.remainingCredit > 0 ? (
                  <>
                    <div className="flex justify-between text-base font-bold text-amber-400">
                      <span className="font-sans">Credit Balance Due:</span>
                      <span>{formatCurrency(receiptTotals.remainingCredit)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-slate-400">
                      <span className="font-sans">Payment Promise Date:</span>
                      <span className="text-amber-400 font-semibold">{successReceipt.dueDate}</span>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-emerald-400 font-sans font-semibold text-right">
                    100% Fully Paid on Pickup ✓
                  </div>
                )}
              </div>

              {/* Online Receipt Share & Download Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => downloadReceiptPNG(successReceipt)}
                  className="py-2.5 px-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-md"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Receipt (PNG)</span>
                </button>

                <button
                  type="button"
                  onClick={() => sendReceiptViaWhatsApp(successReceipt)}
                  className="py-2.5 px-3 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-md"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Send via WhatsApp</span>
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
                    <span>View / Print Full Receipt</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleResetAndClose}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-semibold transition-colors cursor-pointer"
              >
                Done & Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 bg-rose-950/60 border border-rose-800 rounded-lg text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Quick Select from Registered Buyers */}
              {buyersDirectory.length > 0 && (
                <div className="bg-slate-800/40 p-2.5 sm:p-3 rounded-xl border border-slate-700/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-300 font-medium">Quick-fill Registered Buyer:</span>
                  <select
                    aria-label="Quick-fill registered buyer"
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

              {/* Buyer Info */}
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
                    Phone (for Calls & WhatsApp)
                  </label>
                  <input
                    type="tel"
                    placeholder="07X-XXXXXXX"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
              </div>

              {/* Variety Selector Mode: Single or Both */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-emerald-400" />
                    <span>Chilli Varieties to Include in this Sale:</span>
                  </label>
                  <span className="text-[11px] text-slate-400">Add both in one go</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setVarietyMode('BOTH')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      varietyMode === 'BOTH'
                        ? 'bg-emerald-600 border-emerald-500 text-white shadow'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    Both Wanni & MICH
                  </button>
                  <button
                    type="button"
                    onClick={() => setVarietyMode('WANNI_ONLY')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      varietyMode === 'WANNI_ONLY'
                        ? 'bg-emerald-600 border-emerald-500 text-white shadow'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    Wanni Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setVarietyMode('MICH_ONLY')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      varietyMode === 'MICH_ONLY'
                        ? 'bg-emerald-600 border-emerald-500 text-white shadow'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    MICH Only
                  </button>
                </div>
              </div>

              {/* Wanni Stock Batches Selector */}
              {includeWanni && wanniVariety && (
                <StockLotSelector
                  title="1. Wanni Fresh Green Chilli"
                  accentColor="emerald"
                  lots={wanniLots}
                  todayDate={todayDate}
                  picks={lotPicks}
                  onChangeLotRows={handleLotRowsChange}
                  defaultSellRate={wanniRate}
                  onChangeDefaultSellRate={setWanniRate}
                  onApplyDefaultRateToAll={() => applyDefaultRateToVarietyLots(wanniLots, wanniRate)}
                  totalStockKg={wanniVariety.netKgInStock}
                  totalStockBags={wanniVariety.bagsInStock}
                />
              )}

              {/* MICH Stock Batches Selector */}
              {includeMich && michVariety && (
                <StockLotSelector
                  title="2. MICH Hybrid Green Chilli"
                  accentColor="amber"
                  lots={michLots}
                  todayDate={todayDate}
                  picks={lotPicks}
                  onChangeLotRows={handleLotRowsChange}
                  defaultSellRate={michRate}
                  onChangeDefaultSellRate={setMichRate}
                  onApplyDefaultRateToAll={() => applyDefaultRateToVarietyLots(michLots, michRate)}
                  totalStockKg={michVariety.netKgInStock}
                  totalStockBags={michVariety.bagsInStock}
                />
              )}

              {/* Combined Invoice & Internal Exact Profit Summary Card */}
              {totalWeight > 0 && totalInvoiceAmount > 0 && (
                <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl space-y-2 shadow-inner">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-slate-400">
                        Total Buyer Invoice ({totalBags} bags · {formatWeight(totalWeight)}):
                      </span>
                      <div className="text-xl font-bold text-white font-mono mt-0.5">
                        {formatCurrency(totalInvoiceAmount)}
                      </div>
                    </div>
                    <div className="sm:text-right">
                      <span className="text-slate-400 flex sm:justify-end items-center gap-1">
                        <EyeOff className="w-3 h-3 text-slate-500" />
                        <span>Exact Seller Profit (Internal Only · Hidden on Receipt):</span>
                      </span>
                      <div
                        className={`text-xl font-bold font-mono ${
                          totalGrossProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {totalGrossProfit >= 0 ? '+' : ''}
                        {formatCurrency(totalGrossProfit)} ({marginPercent}%)
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        Exact Purchase Cost: {formatCurrency(totalExactCost)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Payment Terms Selector */}
              <div className="space-y-3 pt-2 border-t border-slate-800">
                <div>
                  <label className="block text-xs font-bold text-white mb-0.5">
                    Did the buyer pay right there and then? *
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Select whether cash was handed over immediately or if this chilli is sold on credit.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentType('FULL_CASH')}
                    className={`p-3 text-left rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      paymentType === 'FULL_CASH'
                        ? 'bg-emerald-950/60 border-emerald-500 text-white ring-1 ring-emerald-500 shadow-md'
                        : 'bg-slate-800/70 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-xs flex items-center gap-1.5 text-emerald-400">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            paymentType === 'FULL_CASH' ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        ></span>
                        Paid Right There & Then
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 leading-snug">
                      Paid full cash / transfer on pickup. Zero credit.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentType('FULL_CREDIT')}
                    className={`p-3 text-left rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      paymentType === 'FULL_CREDIT'
                        ? 'bg-amber-950/60 border-amber-500 text-white ring-1 ring-amber-500 shadow-md'
                        : 'bg-slate-800/70 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-xs flex items-center gap-1.5 text-amber-400">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            paymentType === 'FULL_CREDIT' ? 'bg-amber-400' : 'bg-slate-500'
                          }`}
                        ></span>
                        Sold on Credit (Pay Later)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 leading-snug">
                      Buyer will pay in a few days. Track as credit receivable.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentType('SPLIT')}
                    className={`p-3 text-left rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      paymentType === 'SPLIT'
                        ? 'bg-blue-950/60 border-blue-500 text-white ring-1 ring-blue-500 shadow-md'
                        : 'bg-slate-800/70 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-xs flex items-center gap-1.5 text-blue-400">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            paymentType === 'SPLIT' ? 'bg-blue-400' : 'bg-slate-500'
                          }`}
                        ></span>
                        Deposit + Credit Split
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 leading-snug">
                      Paid some advance on spot, remaining on credit.
                    </div>
                  </button>
                </div>
              </div>

              {/* Payment Condition 1: FULL_CASH */}
              {paymentType === 'FULL_CASH' && (
                <div className="bg-emerald-950/30 border border-emerald-800/60 p-3.5 rounded-lg space-y-2.5">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-semibold text-emerald-300">Immediate Cash / Transfer Received:</span>
                    <span className="text-base font-bold text-emerald-400 font-mono">
                      {formatCurrency(totalInvoiceAmount)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentModeForCash('CASH')}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer text-left ${
                        paymentModeForCash === 'CASH'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      <div>Drawer</div>
                      <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${paymentModeForCash === 'CASH' ? 'text-emerald-100' : 'text-slate-400'}`}>
                        {formatCurrency(drawerCash)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentModeForCash('BANK_UPI')}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer text-left ${
                        paymentModeForCash === 'BANK_UPI'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      <div>Bank Account</div>
                      <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${paymentModeForCash === 'BANK_UPI' ? 'text-emerald-100' : 'text-slate-400'}`}>
                        {formatCurrency(bankBalance)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentModeForCash('WALLET')}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer text-left ${
                        paymentModeForCash === 'WALLET'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      <div>Wallet</div>
                      <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${paymentModeForCash === 'WALLET' ? 'text-emerald-100' : 'text-slate-400'}`}>
                        {formatCurrency(walletBalance)}
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* Payment Condition 2: FULL_CREDIT */}
              {paymentType === 'FULL_CREDIT' && (
                <div className="bg-amber-950/30 border border-amber-800/60 p-3.5 rounded-lg space-y-3">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-semibold text-amber-300">Credit Balance to Collect:</span>
                    <span className="text-base font-bold text-amber-400 font-mono">
                      {formatCurrency(totalInvoiceAmount)}
                    </span>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Payment Promise Due Date *
                    </label>
                    <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
                      <input
                        type="date"
                        required
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                      />
                      <div className="flex gap-1.5">
                        {[
                          { label: 'Tomorrow', days: 1 },
                          { label: 'In 2 Days', days: 2 },
                          { label: 'In 3 Days', days: 3 },
                        ].map((opt) => (
                          <button
                            key={opt.days}
                            type="button"
                            onClick={() => {
                              const d = new Date(Date.now() + opt.days * 24 * 60 * 60 * 1000)
                                .toISOString()
                                .split('T')[0];
                              setDueDate(d);
                            }}
                            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 rounded text-xs text-slate-300 cursor-pointer"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Payment Condition 3: SPLIT */}
              {paymentType === 'SPLIT' && (
                <div className="space-y-3 bg-blue-950/20 border border-blue-800/60 p-3.5 rounded-lg">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Advance Paid Right Then (Rs.) *
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="e.g. 200000"
                        value={cashReceivedNow}
                        onChange={(e) =>
                          setCashReceivedNow(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)
                        }
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Advance Payment Channel
                      </label>
                      <select
                        aria-label="Advance Payment Channel"
                        value={paymentModeForCash}
                        onChange={(e) => setPaymentModeForCash(e.target.value as 'CASH' | 'BANK_UPI' | 'WALLET')}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                      >
                        <option value="CASH">Drawer ({formatCurrency(drawerCash)})</option>
                        <option value="BANK_UPI">Bank Account ({formatCurrency(bankBalance)})</option>
                        <option value="WALLET">Wallet ({formatCurrency(walletBalance)})</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-blue-900/40">
                    <span className="text-slate-300">Remaining Credit Balance:</span>
                    <span className="text-base font-bold text-blue-400 font-mono">
                      {formatCurrency(creditAmount)}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Promise Due Date for Remaining {formatCurrency(creditAmount)} *
                    </label>
                    <input
                      type="date"
                      required
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                    />
                  </div>
                </div>
              )}

              {/* Notes */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Lorry / Trade Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Loaded onto Colombo wholesale lorry, driver verified bags"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>
            </form>
          )}
        </div>

        {/* Sticky Action Footer */}
        {!successReceipt && (
          <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-900/95 flex items-center justify-between gap-3 sticky bottom-0 z-20 shrink-0">
            <div className="text-xs">
              <span className="text-slate-400">Buyer Total: </span>
              <span className="font-bold text-white font-mono text-sm sm:text-base">
                {formatCurrency(totalInvoiceAmount)}
              </span>
              {totalWeight > 0 && (
                <span className="text-slate-400 ml-1.5 font-mono text-[11px]">
                  ({formatWeight(totalWeight)})
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-3 sm:px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={hasBatchOverflow || hasMissingSellRate || totalWeight <= 0}
                className={`px-4 sm:px-5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  hasBatchOverflow || hasMissingSellRate || totalWeight <= 0
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md'
                }`}
              >
                <span>Confirm Sale & Issue Receipt</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
