import React, { useState, useEffect, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale } from '../types';
import {
  allocateFromSpecificLotIds,
  formatCurrency,
  formatWeight,
  calculateMultiPriceLotSale,
  getSalePaymentTotals,
  MultiPriceLotEntry,
  shiftLocalDateString,
} from '../utils/tradingMath';
import { classifyStockItemKind, getLastSellingPriceForItem } from '../utils/stockDisplay';
import { formatLastPriceHint, getLatestItemPriceHint } from '../utils/priceHistory';
import { downloadReceiptPNG, sendReceiptViaWhatsApp } from '../utils/receiptGenerator';
import { StockLotSelector, LotPickRow } from './StockLotSelector';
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
} from 'lucide-react';

interface BuyerSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialBuyerName?: string;
  initialBuyerPhone?: string;
  onViewFullReceipt?: (sale: BuyerSale) => void;
}

type WeightUnit = 'g' | 'kg';

const QUICK_WEIGHTS: Array<{ label: string; value: string; unit: WeightUnit; kg: number }> = [
  { label: '100g', value: '100', unit: 'g', kg: 0.1 },
  { label: '250g', value: '250', unit: 'g', kg: 0.25 },
  { label: '500g', value: '500', unit: 'g', kg: 0.5 },
  { label: '1kg', value: '1', unit: 'kg', kg: 1 },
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

  const [sellMode, setSellMode] = useState<'CHILLI' | 'OTHER'>('CHILLI');
  const [buyerName, setBuyerName] = useState(initialBuyerName);
  const [buyerPhone, setBuyerPhone] = useState(initialBuyerPhone);
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  // Chilli mode state
  const [varietyMode, setVarietyMode] = useState<'BOTH' | 'WANNI_ONLY' | 'MICH_ONLY'>('BOTH');
  const [wanniRate, setWanniRate] = useState<number | ''>('');
  const [michRate, setMichRate] = useState<number | ''>('');
  const [lotPicks, setLotPicks] = useState<Record<string, LotPickRow[]>>({});

  // Other Item mode state
  const [selectedOtherVarietyId, setSelectedOtherVarietyId] = useState<string>('');
  const [selectedOtherLotId, setSelectedOtherLotId] = useState<string>('');
  const [otherWeightInput, setOtherWeightInput] = useState<string>('1');
  const [otherWeightUnit, setOtherWeightUnit] = useState<WeightUnit>('kg');
  const [otherSellRateInput, setOtherSellRateInput] = useState<string>('');

  // Shared payment terms
  const [paymentType, setPaymentType] = useState<'FULL_CASH' | 'SPLIT' | 'FULL_CREDIT'>('FULL_CASH');
  const [cashReceivedNow, setCashReceivedNow] = useState<number | ''>('');
  const [paymentModeForCash, setPaymentModeForCash] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [dueDate, setDueDate] = useState<string>(() => shiftLocalDateString(2));
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<BuyerSale | null>(null);

  const wanniVariety =
    varieties.find((v) => classifyStockItemKind(v.id, v.name) === 'WANNI') || varieties[0];
  const michVariety =
    varieties.find((v) => classifyStockItemKind(v.id, v.name) === 'MICH') || varieties[1];

  const otherInStockVarieties = useMemo(
    () =>
      varieties
        .filter((v) => classifyStockItemKind(v.id, v.name) === 'OTHER')
        .map((v) => ({
          variety: v,
          lots: stockLots
            .filter((l) => l.varietyId === v.id && l.remainingWeightKg > 0)
            .sort((a, b) => a.date.localeCompare(b.date)),
        }))
        .filter((entry) => entry.lots.length > 0),
    [varieties, stockLots]
  );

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

  // Active Other Item entry & batch
  const activeOtherEntry = useMemo(
    () =>
      otherInStockVarieties.find((entry) => entry.variety.id === selectedOtherVarietyId) ||
      otherInStockVarieties[0] ||
      null,
    [otherInStockVarieties, selectedOtherVarietyId]
  );

  const activeOtherLot = useMemo(() => {
    if (!activeOtherEntry) return null;
    return (
      activeOtherEntry.lots.find((l) => l.id === selectedOtherLotId) ||
      activeOtherEntry.lots[0] ||
      null
    );
  }, [activeOtherEntry, selectedOtherLotId]);

  useEffect(() => {
    if (!isOpen) return;
    if (initialBuyerName) setBuyerName(initialBuyerName);
    if (initialBuyerPhone) setBuyerPhone(initialBuyerPhone);
    if (wanniVariety && wanniRate === '') setWanniRate(wanniVariety.benchmarkMarketRate);
    if (michVariety && michRate === '') setMichRate(michVariety.benchmarkMarketRate);
    if (!successReceipt) setDueDate(shiftLocalDateString(2));
  }, [isOpen, initialBuyerName, initialBuyerPhone, wanniVariety, michVariety, successReceipt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep Other Item defaults synced when switching item or opening Other Item tab
  useEffect(() => {
    if (!isOpen || !activeOtherEntry) return;
    if (selectedOtherVarietyId !== activeOtherEntry.variety.id) {
      setSelectedOtherVarietyId(activeOtherEntry.variety.id);
    }
    const nextLot =
      activeOtherEntry.lots.find((l) => l.id === selectedOtherLotId) || activeOtherEntry.lots[0];
    if (nextLot && selectedOtherLotId !== nextLot.id) {
      setSelectedOtherLotId(nextLot.id);
    }
  }, [isOpen, activeOtherEntry, selectedOtherVarietyId, selectedOtherLotId]);

  const applyOtherItemDefaults = (varietyIdToLoad: string) => {
    const entry = otherInStockVarieties.find((e) => e.variety.id === varietyIdToLoad);
    if (!entry) return;
    const firstLot = entry.lots[0];
    setSelectedOtherVarietyId(entry.variety.id);
    if (firstLot) {
      setSelectedOtherLotId(firstLot.id);
      if (firstLot.remainingWeightKg >= 1) {
        setOtherWeightUnit('kg');
        setOtherWeightInput('1');
      } else {
        setOtherWeightUnit('g');
        setOtherWeightInput(String(Math.round(firstLot.remainingWeightKg * 1000)));
      }
    }
    const lastPrice = getLastSellingPriceForItem(
      buyerSales,
      entry.variety.id,
      entry.variety.name,
      entry.variety.benchmarkMarketRate || 0
    );
    setOtherSellRateInput(lastPrice === '' ? '' : String(lastPrice));
  };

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

  // Other Item weight/price/profit math
  const parseWeightToKg = (raw: string, unit: WeightUnit): number => {
    const val = parseFloat(raw);
    if (!Number.isFinite(val) || val <= 0) return 0;
    const kg = unit === 'g' ? val / 1000 : val;
    return Math.round(kg * 1000) / 1000;
  };

  const handleToggleOtherWeightUnit = (nextUnit: WeightUnit) => {
    if (otherWeightUnit === nextUnit) return;
    const num = parseFloat(otherWeightInput);
    if (Number.isFinite(num) && num > 0) {
      if (otherWeightUnit === 'g' && nextUnit === 'kg') {
        setOtherWeightInput(String(Math.round((num / 1000) * 1000) / 1000));
      } else if (otherWeightUnit === 'kg' && nextUnit === 'g') {
        setOtherWeightInput(String(Math.round(num * 1000)));
      }
    }
    setOtherWeightUnit(nextUnit);
    setError(null);
  };

  const otherWeightKg = parseWeightToKg(otherWeightInput, otherWeightUnit);
  const parsedOtherRate = parseFloat(otherSellRateInput);
  const validOtherSellRate =
    Number.isFinite(parsedOtherRate) && parsedOtherRate > 0 ? parsedOtherRate : 0;
  const otherHasOverflow = Boolean(
    activeOtherLot && otherWeightKg > activeOtherLot.remainingWeightKg + 0.0005
  );
  const otherTotalRevenue = Math.round(otherWeightKg * validOtherSellRate);
  const otherTotalCost = activeOtherLot ? Math.round(otherWeightKg * activeOtherLot.ratePerKg) : 0;
  const otherGrossProfit = otherTotalRevenue - otherTotalCost;
  const otherLastPriceHint = activeOtherEntry
    ? formatLastPriceHint(
        getLatestItemPriceHint(
          { varietyId: activeOtherEntry.variety.id, itemName: activeOtherEntry.variety.name },
          farmerPurchases,
          buyerSales,
          manualMarketRates
        )
      )
    : null;

  // Unified totals based on active tab
  const totalBags = sellMode === 'CHILLI' ? wanniSummary.totalBags + michSummary.totalBags : 0;
  const totalWeight =
    sellMode === 'CHILLI'
      ? Math.round((wanniSummary.totalWeightKg + michSummary.totalWeightKg) * 100) / 100
      : otherWeightKg;
  const totalInvoiceAmount =
    sellMode === 'CHILLI'
      ? wanniSummary.totalRevenue + michSummary.totalRevenue
      : otherTotalRevenue;
  const totalExactCost =
    sellMode === 'CHILLI' ? wanniSummary.totalCost + michSummary.totalCost : otherTotalCost;
  const totalGrossProfit =
    sellMode === 'CHILLI' ? wanniSummary.grossProfit + michSummary.grossProfit : otherGrossProfit;
  const marginPercent =
    totalExactCost > 0 ? ((totalGrossProfit / totalExactCost) * 100).toFixed(1) : '0';

  const hasBatchOverflow =
    sellMode === 'CHILLI' ? wanniCollected.hasOverflow || michCollected.hasOverflow : otherHasOverflow;
  const hasMissingSellRate =
    sellMode === 'CHILLI'
      ? wanniCollected.hasMissingRate || michCollected.hasMissingRate
      : otherWeightKg > 0 && validOtherSellRate <= 0;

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

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    const resolvedBuyerName =
      sellMode === 'OTHER' ? buyerName.trim() || 'Walk-in Cash' : buyerName.trim();

    if (sellMode === 'CHILLI' && !resolvedBuyerName) {
      setError('Buyer name is required');
      return;
    }

    if (sellMode === 'OTHER' && creditAmount > 0 && !buyerName.trim()) {
      setError('Enter a buyer name for Pay Later or Split credit sales');
      return;
    }

    if (hasMissingSellRate) {
      setError('Please enter a valid selling price (Rs./kg)');
      return;
    }

    if (totalWeight <= 0) {
      setError(
        sellMode === 'CHILLI'
          ? 'Please enter weight (kg) from at least one stock batch'
          : 'Please enter a weight greater than zero'
      );
      return;
    }

    if (hasBatchOverflow) {
      setError('Entered weight exceeds available remaining batch weight');
      return;
    }

    const saleItems: Array<{
      varietyId: string;
      bagsCount: number;
      netWeightKg: number;
      ratePerKg: number;
      lotAllocations: Array<{ lotId: string; weightKg: number; bagsCount: number }>;
    }> = [];

    if (sellMode === 'CHILLI') {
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
    } else {
      if (!activeOtherEntry || !activeOtherLot) {
        setError('No active non-Chilli batch available in stock');
        return;
      }
      const clampedWeightKg = Math.min(otherWeightKg, activeOtherLot.remainingWeightKg);
      const allocs = allocateFromSpecificLotIds(
        stockLots,
        [activeOtherLot.id],
        clampedWeightKg,
        0
      );
      if (allocs.length === 0) {
        setError('Selected batch has no remaining stock available');
        return;
      }
      saleItems.push({
        varietyId: activeOtherEntry.variety.id,
        bagsCount: 0,
        netWeightKg: clampedWeightKg,
        ratePerKg: validOtherSellRate,
        lotAllocations: allocs.map((a) => ({
          lotId: a.lotId,
          weightKg: a.weightKg,
          bagsCount: a.bagsCount,
        })),
      });
    }

    if (saleItems.length === 0) {
      setError('Please pick quantities and selling prices');
      return;
    }

    if (creditAmount > 0 && !dueDate) {
      setError('Please select a payment due date');
      return;
    }

    const res = addBuyerSale({
      buyerName: resolvedBuyerName,
      buyerPhone: buyerName.trim() ? buyerPhone : '',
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
    setSellMode('CHILLI');
    setBuyerName('');
    setBuyerPhone('');
    setShowMoreDetails(false);
    setVarietyMode('BOTH');
    setLotPicks({});
    setOtherWeightInput('1');
    setOtherWeightUnit('kg');
    setOtherSellRateInput('');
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
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-2.5 sm:p-5 flex justify-center items-start sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sell-stock-modal-title"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full text-slate-100 shadow-2xl my-2 sm:my-4 flex flex-col max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden">
        {/* Compact Header */}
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
        <div className="overflow-y-auto flex-1 p-4 space-y-3.5">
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

                <div className="bg-slate-900/70 p-3 rounded-lg border border-slate-800 space-y-1.5 text-xs">
                  {successReceipt.items?.map((item, idx) => {
                    const isOther = classifyStockItemKind(item.varietyId, item.varietyName) === 'OTHER';
                    return (
                      <div
                        key={idx}
                        className="flex justify-between items-center text-white border-b border-slate-800/60 pb-1.5 last:border-none last:pb-0"
                      >
                        <div>
                          <span className="font-bold font-sans text-emerald-400">
                            {isOther ? item.varietyName : `${item.varietyName} Green Chilli`}
                          </span>
                          <span className="text-slate-400 ml-2">
                            ({item.bagsCount > 0 ? `${item.bagsCount} bags · ` : ''}
                            {formatWeight(item.netWeightKg)} @ Rs. {item.ratePerKg}/kg)
                          </span>
                        </div>
                        <span className="font-bold">{formatCurrency(item.lineTotal)}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-between text-base font-bold text-white pt-1 border-t border-slate-700">
                  <span className="font-sans">Total:</span>
                  <span>{formatCurrency(successReceipt.totalAmount)}</span>
                </div>

                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-slate-400 font-sans">Paid Now:</span>
                  <span className="text-emerald-400 font-bold">{formatCurrency(receiptTotals.totalPaid)}</span>
                </div>

                {receiptTotals.remainingCredit > 0 && (
                  <div className="flex justify-between text-xs sm:text-sm font-bold text-amber-400">
                    <span className="font-sans">Credit Due ({successReceipt.dueDate}):</span>
                    <span>{formatCurrency(receiptTotals.remainingCredit)}</span>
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
            <form id="buyer-sale-form" onSubmit={handleSubmit} className="space-y-3.5">
              {/* Top Toggle: Chilli | Other Item */}
              <div
                role="tablist"
                aria-label="Sell item category"
                className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={sellMode === 'CHILLI'}
                  data-testid="sell-mode-chilli"
                  onClick={() => {
                    setSellMode('CHILLI');
                    setError(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    sellMode === 'CHILLI'
                      ? 'bg-emerald-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Chilli
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sellMode === 'OTHER'}
                  data-testid="sell-mode-other"
                  onClick={() => {
                    setSellMode('OTHER');
                    setError(null);
                    if (activeOtherEntry) {
                      applyOtherItemDefaults(activeOtherEntry.variety.id);
                    }
                  }}
                  className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    sellMode === 'OTHER'
                      ? 'bg-emerald-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Other Item
                </button>
              </div>

              {error && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded-lg text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Buyer Name + Optional Quick-fill Saved Buyer */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="sell-buyer-name" className="block text-xs font-medium text-slate-300 mb-1">
                    {sellMode === 'OTHER' && creditAmount === 0
                      ? 'Buyer Name (Optional)'
                      : 'Buyer Name *'}
                  </label>
                  <input
                    id="sell-buyer-name"
                    type="text"
                    required={sellMode === 'CHILLI' || creditAmount > 0}
                    placeholder={
                      sellMode === 'OTHER' && creditAmount === 0
                        ? 'Walk-in Cash'
                        : 'e.g. Lanka Fresh Wholesalers'
                    }
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {buyersDirectory.length > 0 && (
                  <div>
                    <label htmlFor="sell-saved-buyer" className="block text-xs font-medium text-slate-300 mb-1">
                      Saved Buyer
                    </label>
                    <select
                      id="sell-saved-buyer"
                      aria-label="Quick-fill saved buyer"
                      onChange={(e) => handleSelectExistingBuyer(e.target.value)}
                      defaultValue=""
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white cursor-pointer focus:outline-none focus:border-emerald-500"
                    >
                      <option value="" disabled>
                        Select saved buyer...
                      </option>
                      {buyersDirectory.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} {b.phone && b.phone !== 'Not provided' ? `(${b.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {sellMode === 'CHILLI' ? (
                <>
                  {/* Chilli Variety Mode */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setVarietyMode('BOTH')}
                      className={`py-2 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        varietyMode === 'BOTH'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      Both Chilli
                    </button>
                    <button
                      type="button"
                      onClick={() => setVarietyMode('WANNI_ONLY')}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        varietyMode === 'WANNI_ONLY'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      Wanni Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setVarietyMode('MICH_ONLY')}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        varietyMode === 'MICH_ONLY'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      MICH Only
                    </button>
                  </div>

                  {includeWanni && wanniVariety && (
                    <StockLotSelector
                      title="1. Wanni Green Chilli"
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
                      lastPriceHint={formatLastPriceHint(
                        getLatestItemPriceHint(
                          { varietyId: wanniVariety.id, itemName: wanniVariety.name },
                          farmerPurchases,
                          buyerSales,
                          manualMarketRates
                        )
                      )}
                    />
                  )}

                  {includeMich && michVariety && (
                    <StockLotSelector
                      title="2. MICH Green Chilli"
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
                      lastPriceHint={formatLastPriceHint(
                        getLatestItemPriceHint(
                          { varietyId: michVariety.id, itemName: michVariety.name },
                          farmerPurchases,
                          buyerSales,
                          manualMarketRates
                        )
                      )}
                    />
                  )}
                </>
              ) : otherInStockVarieties.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
                  <Package className="w-6 h-6 text-slate-500 mx-auto" />
                  <div className="text-sm font-semibold text-slate-200">No non-Chilli items in stock</div>
                  <p className="text-xs text-slate-400">Use Buy Stock → Other Item first.</p>
                </div>
              ) : (
                <div className="space-y-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                  {/* Active Other Item Selector */}
                  <div>
                    <label htmlFor="sell-other-item-select" className="block text-xs font-medium text-slate-300 mb-1">
                      Item in Stock *
                    </label>
                    <select
                      id="sell-other-item-select"
                      data-testid="sell-other-item-select"
                      value={activeOtherEntry?.variety.id || ''}
                      onChange={(e) => {
                        applyOtherItemDefaults(e.target.value);
                        setError(null);
                      }}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                    >
                      {otherInStockVarieties.map(({ variety }) => (
                        <option key={variety.id} value={variety.id}>
                          {variety.name} ({formatWeight(variety.netKgInStock)} available)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Purchase-Price Batch Picker */}
                  {activeOtherEntry && (
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-slate-300">
                        Purchase Batch *
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {activeOtherEntry.lots.map((lot) => {
                          const isSelected = activeOtherLot?.id === lot.id;
                          return (
                            <button
                              key={lot.id}
                              type="button"
                              data-testid={`sell-other-batch-${lot.id}`}
                              onClick={() => {
                                setSelectedOtherLotId(lot.id);
                                setError(null);
                              }}
                              className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-950/50 border-emerald-500 text-white'
                                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-xs font-mono">
                                <span className="font-bold text-emerald-400">
                                  Buy Rs. {lot.ratePerKg.toLocaleString('en-LK')}/kg
                                </span>
                                <span className="text-white font-semibold tabular-nums">
                                  {formatWeight(lot.remainingWeightKg)}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                                {lot.date} · {lot.farmerName}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quick-tap Weight Presets */}
                  <div className="grid grid-cols-4 gap-2">
                    {QUICK_WEIGHTS.map((preset) => {
                      const exceedsBatch = Boolean(
                        activeOtherLot && preset.kg > activeOtherLot.remainingWeightKg + 0.0005
                      );
                      const isActive = Math.abs(otherWeightKg - preset.kg) < 0.0005;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={exceedsBatch}
                          onClick={() => {
                            setOtherWeightUnit(preset.unit);
                            setOtherWeightInput(preset.value);
                            setError(null);
                          }}
                          className={`py-2 px-2 rounded-lg text-xs font-mono font-bold border transition-colors ${
                            exceedsBatch
                              ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                              : isActive
                              ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300 cursor-pointer'
                              : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700 cursor-pointer'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Weight + g/kg Toggle & Editable Selling Rate */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="sell-other-weight" className="block text-xs font-medium text-slate-300 mb-1">
                        Weight *
                      </label>
                      <div className="flex items-stretch gap-1.5">
                        <input
                          id="sell-other-weight"
                          data-testid="sell-other-weight"
                          type="number"
                          step={otherWeightUnit === 'g' ? '1' : '0.001'}
                          min={otherWeightUnit === 'g' ? '1' : '0.001'}
                          required
                          value={otherWeightInput}
                          onChange={(e) => {
                            setOtherWeightInput(e.target.value);
                            setError(null);
                          }}
                          className={`w-full min-w-0 px-3 py-2 bg-slate-800 border rounded-lg text-sm text-white font-mono focus:outline-none ${
                            otherHasOverflow
                              ? 'border-rose-500 focus:border-rose-400'
                              : 'border-slate-700 focus:border-emerald-500'
                          }`}
                        />
                        <div className="flex rounded-lg bg-slate-800 border border-slate-700 p-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleOtherWeightUnit('g')}
                            className={`px-2.5 py-1 rounded text-xs font-mono font-bold cursor-pointer ${
                              otherWeightUnit === 'g'
                                ? 'bg-emerald-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            g
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleOtherWeightUnit('kg')}
                            className={`px-2.5 py-1 rounded text-xs font-mono font-bold cursor-pointer ${
                              otherWeightUnit === 'kg'
                                ? 'bg-emerald-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            kg
                          </button>
                        </div>
                      </div>
                      {otherHasOverflow && activeOtherLot && (
                        <p className="text-[11px] text-rose-400 mt-1">
                          Max available in batch: {formatWeight(activeOtherLot.remainingWeightKg)}
                        </p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="sell-other-rate" className="block text-xs font-medium text-slate-300 mb-1">
                        Selling Rate (Rs./kg) *
                      </label>
                      <input
                        id="sell-other-rate"
                        data-testid="sell-other-rate"
                        type="number"
                        min="1"
                        step="1"
                        required
                        placeholder="e.g. 350"
                        value={otherSellRateInput}
                        onChange={(e) => {
                          setOtherSellRateInput(e.target.value);
                          setError(null);
                        }}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                      />
                      {otherLastPriceHint && (
                        <p
                          data-testid="sell-other-last-price-hint"
                          className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums"
                        >
                          {otherLastPriceHint}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Live Total & Profit Callout */}
              {totalWeight > 0 && totalInvoiceAmount > 0 && (
                <div className="bg-slate-950 border border-slate-800 px-3.5 py-2.5 rounded-xl grid grid-cols-2 gap-3 font-mono">
                  <div>
                    <span className="text-[11px] text-slate-400 font-sans block">Total</span>
                    <span data-testid="sell-live-total" className="text-base font-bold text-white tabular-nums">
                      {formatCurrency(totalInvoiceAmount)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-slate-400 font-sans block">Profit</span>
                    <span
                      data-testid="sell-live-profit"
                      className={`text-base font-bold tabular-nums ${
                        totalGrossProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {totalGrossProfit >= 0 ? '+' : ''}
                      {formatCurrency(totalGrossProfit)} ({marginPercent}%)
                    </span>
                  </div>
                </div>
              )}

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
                        min="0"
                        max={totalInvoiceAmount}
                        placeholder="0"
                        value={cashReceivedNow}
                        onChange={(e) =>
                          setCashReceivedNow(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400 mb-1">Credit Due</span>
                      <div className="px-2.5 py-1.5 bg-slate-900/60 border border-slate-800 rounded-lg text-xs font-mono text-blue-400 font-bold tabular-nums">
                        {formatCurrency(creditAmount)}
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

                {creditAmount > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <label htmlFor="sell-due-date" className="block text-xs font-semibold text-amber-300">
                      Due Date ({formatCurrency(creditAmount)}) *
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
            <div className="text-xs">
              <span className="text-slate-400">Total: </span>
              <span className="font-bold text-white font-mono text-sm sm:text-base tabular-nums">
                {formatCurrency(totalInvoiceAmount)}
              </span>
              {totalWeight > 0 && (
                <span className="text-slate-400 ml-1.5 font-mono text-[11px]">
                  ({formatWeight(totalWeight)})
                </span>
              )}
            </div>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="sell-confirm-submit"
                onClick={() => handleSubmit()}
                disabled={hasBatchOverflow || hasMissingSellRate || totalWeight <= 0}
                className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                  hasBatchOverflow || hasMissingSellRate || totalWeight <= 0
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
