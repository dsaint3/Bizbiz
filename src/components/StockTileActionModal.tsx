import React, { useEffect, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { StockTileItem } from '../utils/stockDisplay';
import { formatLastPriceHint, getLatestItemPriceHint } from '../utils/priceHistory';
import { getDefaultSellingRateForItem } from '../utils/todayDashboard';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
import {
  allocateFromSpecificLotIds,
  formatCurrency,
  formatWeight,
  shiftLocalDateString,
} from '../utils/tradingMath';
import { MoneyLocation } from '../types';
import {
  ALL_MONEY_LOCATIONS,
  MONEY_LOCATION_LABELS,
  getOwnCashAtLocation,
  roundMoney,
} from '../utils/treasuryMath';
import {
  X,
  ShoppingBag,
  AlertTriangle,
  Banknote,
  Landmark,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from 'lucide-react';

interface StockTileActionModalProps {
  tile: StockTileItem | null;
  onClose: () => void;
}

type ModalTab = 'SELL' | 'SPOILED';
type WeightUnit = 'g' | 'kg';
type CustomerMode = 'WALK_IN' | 'SAVED_OR_CREDIT';
type CreditPaymentType = 'FULL_CASH' | 'FULL_CREDIT' | 'SPLIT';

const QUICK_WEIGHTS: Array<{ label: string; value: string; unit: WeightUnit; kg: number }> = [
  { label: '100g', value: '100', unit: 'g', kg: 0.1 },
  { label: '250g', value: '250', unit: 'g', kg: 0.25 },
  { label: '500g', value: '500', unit: 'g', kg: 0.5 },
  { label: '1kg', value: '1', unit: 'kg', kg: 1 },
];

export const StockTileActionModal: React.FC<StockTileActionModalProps> = ({
  tile,
  onClose,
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
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    todayDate,
    addBuyerSale,
    recordBatchSpoilage,
  } = useChili();

  const [activeTab, setActiveTab] = useState<ModalTab>('SELL');

  // Sell tab state
  const [weightInput, setWeightInput] = useState<string>('1');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');
  const [sellPriceInput, setSellPriceInput] = useState<string>('');
  const [customerMode, setCustomerMode] = useState<CustomerMode>('WALK_IN');
  const [selectedBuyerName, setSelectedBuyerName] = useState<string>('');
  const [manualBuyerName, setManualBuyerName] = useState<string>('');
  const [manualBuyerPhone, setManualBuyerPhone] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [creditPaymentType, setCreditPaymentType] = useState<CreditPaymentType>('FULL_CASH');
  const [splitCashInput, setSplitCashInput] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>(() => shiftLocalDateString(3));
  const [saleNotes, setSaleNotes] = useState<string>('');

  // Spoiled tab state
  const [spoiledInput, setSpoiledInput] = useState<string>('');
  const [spoiledUnit, setSpoiledUnit] = useState<WeightUnit>('kg');
  const [disposalFeeInput, setDisposalFeeInput] = useState<string>('');
  const [disposalFeeLocation, setDisposalFeeLocation] = useState<MoneyLocation | ''>('');
  const [spoilageNotes, setSpoilageNotes] = useState<string>('');

  // Submission feedback
  const [error, setError] = useState<string | null>(null);
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!tile) return;
    const matchedVariety = varieties.find((v) => v.id === tile.varietyId);
    const lastPrice = getDefaultSellingRateForItem(
      todayDate,
      { varietyId: tile.varietyId, itemName: tile.itemName },
      manualMarketRates,
      buyerSales,
      matchedVariety?.benchmarkMarketRate || 0
    );

    setActiveTab('SELL');
    if (tile.remainingWeightKg >= 1) {
      setWeightUnit('kg');
      setWeightInput('1');
    } else {
      setWeightUnit('g');
      setWeightInput(String(Math.round(tile.remainingWeightKg * 1000)));
    }
    setSellPriceInput(lastPrice === '' ? '' : String(lastPrice));
    setCustomerMode('WALK_IN');
    setSelectedBuyerName(buyersDirectory[0]?.name || '__CUSTOM__');
    setManualBuyerName('');
    setManualBuyerPhone('');
    setPaymentMode('CASH');
    setCreditPaymentType('FULL_CASH');
    setSplitCashInput('');
    setDueDate(shiftLocalDateString(3));
    setSaleNotes('');

    setSpoiledUnit('kg');
    setSpoiledInput('');
    setDisposalFeeInput('');
    setDisposalFeeLocation('');
    setSpoilageNotes('');
    setError(null);
    setCompletedMessage(null);
  }, [tile?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!tile) return null;

  const parseWeightToKg = (raw: string, unit: WeightUnit): number => {
    const val = parseFloat(raw);
    if (!Number.isFinite(val) || val <= 0) return 0;
    const kg = unit === 'g' ? val / 1000 : val;
    return Math.round(kg * 1000) / 1000;
  };

  const handleToggleWeightUnit = (
    currentRaw: string,
    currentUnit: WeightUnit,
    nextUnit: WeightUnit,
    setRaw: (val: string) => void,
    setUnit: (u: WeightUnit) => void
  ) => {
    if (currentUnit === nextUnit) return;
    const num = parseFloat(currentRaw);
    if (Number.isFinite(num) && num > 0) {
      if (currentUnit === 'g' && nextUnit === 'kg') {
        setRaw(String(Math.round((num / 1000) * 1000) / 1000));
      } else if (currentUnit === 'kg' && nextUnit === 'g') {
        setRaw(String(Math.round(num * 1000)));
      }
    }
    setUnit(nextUnit);
    setError(null);
  };

  const sellWeightKg = parseWeightToKg(weightInput, weightUnit);
  const sellPricePerKg = parseFloat(sellPriceInput);
  const validSellPrice = Number.isFinite(sellPricePerKg) && sellPricePerKg > 0 ? sellPricePerKg : 0;

  const totalToCollect = roundMoney(sellWeightKg * validSellPrice);
  const estimatedBatchCost = roundMoney(sellWeightKg * tile.ratePerKg);
  const estimatedNetProfit = roundMoney(totalToCollect - estimatedBatchCost);
  const sellLastPriceHint = formatLastPriceHint(
    getLatestItemPriceHint(
      { varietyId: tile.varietyId, itemName: tile.itemName },
      farmerPurchases,
      buyerSales,
      manualMarketRates
    )
  );

  const spoiledWeightKg = parseWeightToKg(spoiledInput, spoiledUnit);
  const estimatedSpoilageLoss = roundMoney(spoiledWeightKg * tile.ratePerKg);
  const parsedDisposalFee = roundMoney(Math.max(0, parseFloat(disposalFeeInput) || 0));
  const locationTotals: Record<MoneyLocation, number> = {
    DRAWER: drawerCash,
    BANK: bankBalance,
    WALLET: walletBalance,
  };
  const selectedDisposalSpendable = disposalFeeLocation
    ? roundMoney(
        Math.max(
          0,
          (locationTotals[disposalFeeLocation] || 0) -
            (buyerAdvanceCashByLocation[disposalFeeLocation] || 0)
        )
      )
    : 0;

  const selectedSavedBuyer =
    customerMode === 'SAVED_OR_CREDIT' && selectedBuyerName !== '__CUSTOM__'
      ? buyersDirectory.find((b) => b.name === selectedBuyerName)
      : undefined;

  const resolvedBuyerName =
    customerMode === 'WALK_IN'
      ? 'Walk-in Cash'
      : selectedBuyerName === '__CUSTOM__'
      ? manualBuyerName.trim()
      : selectedSavedBuyer?.name || '';

  const resolvedBuyerPhone =
    customerMode === 'WALK_IN'
      ? ''
      : selectedBuyerName === '__CUSTOM__'
      ? manualBuyerPhone.trim()
      : selectedSavedBuyer?.phone || '';

  const computedCashReceivedNow =
    customerMode === 'WALK_IN'
      ? totalToCollect
      : creditPaymentType === 'FULL_CASH'
      ? totalToCollect
      : creditPaymentType === 'FULL_CREDIT'
      ? 0
      : Math.min(totalToCollect, Math.max(0, roundMoney(parseFloat(splitCashInput) || 0)));

  const remainingCreditOnSale = Math.max(0, totalToCollect - computedCashReceivedNow);

  const badgeClasses =
    tile.ageSeverity === 'red'
      ? 'bg-rose-950/70 text-rose-300 border-rose-700/70'
      : tile.ageSeverity === 'amber'
      ? 'bg-amber-950/70 text-amber-300 border-amber-700/70'
      : 'bg-slate-800 text-slate-300 border-slate-700';

  const handleConfirmSale = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (sellWeightKg <= 0) {
      setError('Please enter a weight greater than zero.');
      return;
    }
    if (sellWeightKg > tile.remainingWeightKg + 0.0005) {
      setError(
        `Entered weight (${formatWeight(sellWeightKg)}) exceeds remaining batch weight (${formatWeight(
          tile.remainingWeightKg
        )}).`
      );
      return;
    }
    if (validSellPrice <= 0) {
      setError('Please enter a valid selling price per kg.');
      return;
    }
    if (!resolvedBuyerName) {
      setError('Please select a saved buyer or enter the buyer name.');
      return;
    }
    if (remainingCreditOnSale > 0 && !dueDate) {
      setError('Please choose a payment due date for the remaining credit balance.');
      return;
    }

    const clampedWeightKg = Math.min(sellWeightKg, tile.remainingWeightKg);

    let lotAllocations: Array<{ lotId: string; weightKg: number; bagsCount: number }> | undefined;
    if (tile.lotIds.length > 0) {
      const allocs = allocateFromSpecificLotIds(
        stockLots,
        tile.lotIds,
        clampedWeightKg,
        0
      );
      if (allocs.length === 0) {
        setError('This batch has no remaining stock available.');
        return;
      }
      lotAllocations = allocs.map((a) => ({
        lotId: a.lotId,
        weightKg: a.weightKg,
        bagsCount: a.bagsCount,
      }));
    }

    const res = addBuyerSale({
      buyerName: resolvedBuyerName,
      buyerPhone: resolvedBuyerPhone,
      items: [
        {
          varietyId: tile.varietyId,
          bagsCount: 0,
          netWeightKg: clampedWeightKg,
          ratePerKg: validSellPrice,
          lotAllocations,
        },
      ],
      cashReceivedNow: computedCashReceivedNow,
      dueDate: remainingCreditOnSale > 0 ? dueDate : todayDate,
      paymentModeForCash: paymentMode,
      notes: saleNotes.trim() || undefined,
    });

    if (!res.success) {
      setError(res.message);
      return;
    }

    setCompletedMessage(
      `Sold ${formatWeight(clampedWeightKg)} of ${tile.itemName} (${formatCurrency(
        totalToCollect
      )}, Net Profit ${estimatedNetProfit >= 0 ? '+' : ''}${formatCurrency(
        estimatedNetProfit
      )}) to ${resolvedBuyerName}.`
    );
  };

  const handleConfirmSpoilage = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (spoiledWeightKg <= 0) {
      setError('Please enter the spoiled weight to write off.');
      return;
    }
    if (spoiledWeightKg > tile.remainingWeightKg + 0.0005) {
      setError(
        `Spoiled weight (${formatWeight(spoiledWeightKg)}) exceeds remaining batch weight (${formatWeight(
          tile.remainingWeightKg
        )}).`
      );
      return;
    }

    if (parsedDisposalFee > 0) {
      if (!disposalFeeLocation) {
        setError('Please select which money location paid the disposal fee (Drawer, Bank Account, or Wallet).');
        return;
      }
      if (parsedDisposalFee > selectedDisposalSpendable + 0.01) {
        setError(
          `Insufficient Own + Loan funds in ${MONEY_LOCATION_LABELS[disposalFeeLocation]} (Rs. ${selectedDisposalSpendable.toLocaleString('en-LK')} spendable).`
        );
        return;
      }
    }

    const res = recordBatchSpoilage({
      varietyId: tile.varietyId,
      itemName: tile.itemName,
      lotIds: tile.lotIds,
      spoiledWeightKg: Math.min(spoiledWeightKg, tile.remainingWeightKg),
      batchRatePerKg: tile.ratePerKg,
      disposalCashFee: parsedDisposalFee > 0 ? parsedDisposalFee : undefined,
      disposalFeeLocation: parsedDisposalFee > 0 && disposalFeeLocation ? disposalFeeLocation : undefined,
      notes: spoilageNotes,
    });

    if (!res.success) {
      setError(res.message);
      return;
    }

    setCompletedMessage(res.message);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-tile-modal-title"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-t-2xl sm:rounded-xl max-w-lg w-full text-slate-100 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-900 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id="stock-tile-modal-title"
                className="text-base sm:text-lg font-bold text-white truncate"
              >
                {tile.itemName}
              </h2>
              <span
                className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${badgeClasses}`}
              >
                {tile.ageDays} {tile.ageDays === 1 ? 'day' : 'days'}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 font-mono">
              <span>
                Batch Left:{' '}
                <strong className="text-white">{formatWeight(tile.remainingWeightKg)}</strong>
              </span>
              <span>
                Cost:{' '}
                <strong className="text-emerald-400">
                  Rs. {tile.ratePerKg.toLocaleString('en-LK')}/kg
                </strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close stock batch modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div
          onFocusCapture={handleFocusCenterScroll}
          className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-4"
        >
          {completedMessage ? (
            <div className="py-4 space-y-4 text-center">
              <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <p
                data-testid="stock-modal-success"
                className="text-sm font-semibold text-white leading-relaxed"
              >
                {completedMessage}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          ) : (
            <>
              {/* Tabs: Sell | Spoiled */}
              <div
                role="tablist"
                aria-label="Batch action mode"
                className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'SELL'}
                  data-testid="stock-modal-tab-sell"
                  onClick={() => {
                    setActiveTab('SELL');
                    setError(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'SELL'
                      ? 'bg-emerald-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Sell</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'SPOILED'}
                  data-testid="stock-modal-tab-spoiled"
                  onClick={() => {
                    setActiveTab('SPOILED');
                    setError(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'SPOILED'
                      ? 'bg-rose-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4" />
                  <span>Spoiled</span>
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {activeTab === 'SELL' ? (
                <form onSubmit={handleConfirmSale} className="space-y-4">
                  {/* Quick-tap small weight buttons */}
                  <div>
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">
                      Quick Weight
                    </span>
                    <div className="grid grid-cols-4 gap-2">
                      {QUICK_WEIGHTS.map((preset) => {
                        const exceedsBatch = preset.kg > tile.remainingWeightKg + 0.0005;
                        const isActive =
                          Math.abs(sellWeightKg - preset.kg) < 0.0005;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={exceedsBatch}
                            onClick={() => {
                              setWeightUnit(preset.unit);
                              setWeightInput(preset.value);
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
                  </div>

                  {/* Custom Weight + g/kg Toggle & Editable Selling Price */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="batch-sell-weight"
                        className="block text-xs font-medium text-slate-300 mb-1"
                      >
                        Weight *
                      </label>
                      <div className="flex items-stretch gap-1.5">
                        <input
                          id="batch-sell-weight"
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          required
                          value={weightInput}
                          onChange={(e) => {
                            setWeightInput(e.target.value);
                            setError(null);
                          }}
                          className="w-full min-w-0 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                        />
                        <div className="flex rounded-lg bg-slate-800 border border-slate-700 p-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleWeightUnit(
                                weightInput,
                                weightUnit,
                                'g',
                                setWeightInput,
                                setWeightUnit
                              )
                            }
                            className={`px-2.5 py-1 rounded text-xs font-mono font-bold cursor-pointer ${
                              weightUnit === 'g'
                                ? 'bg-emerald-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            g
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleWeightUnit(
                                weightInput,
                                weightUnit,
                                'kg',
                                setWeightInput,
                                setWeightUnit
                              )
                            }
                            className={`px-2.5 py-1 rounded text-xs font-mono font-bold cursor-pointer ${
                              weightUnit === 'kg'
                                ? 'bg-emerald-500 text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            kg
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="batch-sell-price"
                        className="block text-xs font-medium text-slate-300 mb-1"
                      >
                        Selling Price (Rs./kg) *
                      </label>
                      <input
                        id="batch-sell-price"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        required
                        placeholder="e.g. 600"
                        value={sellPriceInput}
                        onChange={(e) => {
                          setSellPriceInput(e.target.value);
                          setError(null);
                        }}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                      />
                      {sellLastPriceHint && (
                        <p
                          data-testid="stock-sell-last-price-hint"
                          className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums"
                        >
                          {sellLastPriceHint}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Live Total to Collect & Net Profit */}
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 grid grid-cols-2 gap-3 font-mono">
                    <div>
                      <span className="text-[11px] text-slate-400 block font-sans">
                        Total Amount to Collect
                      </span>
                      <span
                        data-testid="batch-sell-total"
                        className="text-lg font-extrabold text-white tabular-nums"
                      >
                        {formatCurrency(totalToCollect)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] text-slate-400 block font-sans">
                        Net Profit on Sale
                      </span>
                      <span
                        data-testid="batch-sell-profit"
                        className={`text-lg font-extrabold tabular-nums ${
                          estimatedNetProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {estimatedNetProfit >= 0 ? '+' : ''}
                        {formatCurrency(estimatedNetProfit)}
                      </span>
                    </div>
                  </div>

                  {/* Customer Toggle: Walk-in Cash (default) | Saved Buyer / Credit */}
                  <div className="space-y-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-300">Customer</span>
                      <div className="flex rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setCustomerMode('WALK_IN');
                            setError(null);
                          }}
                          className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                            customerMode === 'WALK_IN'
                              ? 'bg-emerald-500 text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Walk-in Cash
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomerMode('SAVED_OR_CREDIT');
                            setError(null);
                          }}
                          className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                            customerMode === 'SAVED_OR_CREDIT'
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Saved Buyer / Credit
                        </button>
                      </div>
                    </div>

                    {customerMode === 'SAVED_OR_CREDIT' && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-800">
                        {buyersDirectory.length > 0 && (
                          <div>
                            <label
                              htmlFor="batch-saved-buyer"
                              className="block text-[11px] text-slate-400 mb-1"
                            >
                              Select Saved Buyer
                            </label>
                            <select
                              id="batch-saved-buyer"
                              value={selectedBuyerName}
                              onChange={(e) => setSelectedBuyerName(e.target.value)}
                              className="w-full px-2.5 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                            >
                              {buyersDirectory.map((b) => (
                                <option key={b.id} value={b.name}>
                                  {b.name} {b.phone && b.phone !== 'Not provided' ? `(${b.phone})` : ''}
                                </option>
                              ))}
                              <option value="__CUSTOM__">+ Enter New Buyer Name</option>
                            </select>
                          </div>
                        )}

                        {(buyersDirectory.length === 0 || selectedBuyerName === '__CUSTOM__') && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="Buyer name *"
                              value={manualBuyerName}
                              onChange={(e) => setManualBuyerName(e.target.value)}
                              className="px-2.5 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                            />
                            <input
                              type="tel"
                              placeholder="Phone (optional)"
                              value={manualBuyerPhone}
                              onChange={(e) => setManualBuyerPhone(e.target.value)}
                              className="px-2.5 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                            />
                          </div>
                        )}

                        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setCreditPaymentType('FULL_CASH')}
                            className={`py-1.5 px-2 rounded-lg border font-semibold cursor-pointer ${
                              creditPaymentType === 'FULL_CASH'
                                ? 'bg-emerald-950/70 border-emerald-500 text-emerald-300'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            Full Cash
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreditPaymentType('FULL_CREDIT')}
                            className={`py-1.5 px-2 rounded-lg border font-semibold cursor-pointer ${
                              creditPaymentType === 'FULL_CREDIT'
                                ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            Credit
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreditPaymentType('SPLIT')}
                            className={`py-1.5 px-2 rounded-lg border font-semibold cursor-pointer ${
                              creditPaymentType === 'SPLIT'
                                ? 'bg-blue-950/70 border-blue-500 text-blue-300'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            Part Cash
                          </button>
                        </div>

                        {creditPaymentType === 'SPLIT' && (
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div>
                              <label className="block text-[11px] text-slate-400 mb-1">
                                Cash Received Now (Rs.)
                              </label>
                              <input
                                type="number"
                                inputMode="decimal"
                                step="any"
                                min="0"
                                max={totalToCollect}
                                value={splitCashInput}
                                onChange={(e) => setSplitCashInput(e.target.value)}
                                className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                              />
                            </div>
                            <div>
                              <span className="block text-[11px] text-slate-400 mb-1">
                                Credit Balance
                              </span>
                              <div className="px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono font-bold text-amber-300">
                                {formatCurrency(remainingCreditOnSale)}
                              </div>
                            </div>
                          </div>
                        )}

                        {remainingCreditOnSale > 0 && (
                          <div>
                            <label
                              htmlFor="batch-credit-due-date"
                              className="block text-[11px] text-amber-300 mb-1"
                            >
                              Credit Due Date *
                            </label>
                            <input
                              id="batch-credit-due-date"
                              type="date"
                              value={dueDate}
                              onChange={(e) => setDueDate(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {computedCashReceivedNow > 0 && (
                      <div className="pt-2 border-t border-slate-800">
                        <span className="block text-[11px] text-slate-400 mb-1.5">
                          Receive Cash Into
                        </span>
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setPaymentMode('CASH')}
                            className={`py-2 px-2 rounded-lg border flex items-center justify-center gap-1.5 font-semibold cursor-pointer ${
                              paymentMode === 'CASH'
                                ? 'bg-emerald-600 border-emerald-500 text-white'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            <Banknote className="w-3.5 h-3.5" />
                            <span>Drawer</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentMode('BANK_UPI')}
                            className={`py-2 px-2 rounded-lg border flex items-center justify-center gap-1.5 font-semibold cursor-pointer ${
                              paymentMode === 'BANK_UPI'
                                ? 'bg-blue-600 border-blue-500 text-white'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            <Landmark className="w-3.5 h-3.5" />
                            <span>Bank</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentMode('WALLET')}
                            className={`py-2 px-2 rounded-lg border flex items-center justify-center gap-1.5 font-semibold cursor-pointer ${
                              paymentMode === 'WALLET'
                                ? 'bg-violet-600 border-violet-500 text-white'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>Wallet</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="batch-sell-notes"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      Notes (Optional)
                    </label>
                    <input
                      id="batch-sell-notes"
                      type="text"
                      placeholder="Optional sale note"
                      value={saleNotes}
                      onChange={(e) => setSaleNotes(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                    />
                  </div>

                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-testid="batch-sell-submit"
                      className="w-2/3 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs sm:text-sm font-bold cursor-pointer shadow"
                    >
                      Confirm Sale ({formatCurrency(totalToCollect)})
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleConfirmSpoilage} className="space-y-4">
                  {/* Zero-Cash Isolation Banner */}
                  <div
                    data-testid="spoilage-zero-cash-banner"
                    className="p-3 rounded-xl bg-amber-950/35 border border-amber-700/60 text-xs text-amber-100 leading-relaxed"
                  >
                    <strong className="text-amber-300">Stock &amp; Profit Only:</strong> Write-off reduces physical stock &amp; profit only — <span className="underline decoration-amber-400/70">NEVER subtracts from Cash, Bank, Wallet, or Base Capital</span> (unless you enter an optional cash disposal fee below).
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="batch-spoiled-weight"
                        className="text-xs font-medium text-slate-300"
                      >
                        Spoiled Weight *
                      </label>
                      <button
                        type="button"
                        data-testid="clear-remaining-stock-btn"
                        onClick={() => {
                          setSpoiledUnit('kg');
                          setSpoiledInput(String(tile.remainingWeightKg));
                          setError(null);
                        }}
                        className="px-2.5 py-1 rounded bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-[11px] font-semibold text-rose-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear Remaining Stock ({formatWeight(tile.remainingWeightKg)})</span>
                      </button>
                    </div>

                    <div className="flex items-stretch gap-1.5">
                      <input
                        id="batch-spoiled-weight"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        required
                        placeholder={spoiledUnit === 'g' ? 'e.g. 500' : 'e.g. 2.5'}
                        value={spoiledInput}
                        onChange={(e) => {
                          setSpoiledInput(e.target.value);
                          setError(null);
                        }}
                        className="w-full min-w-0 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-rose-500"
                      />
                      <div className="flex rounded-lg bg-slate-800 border border-slate-700 p-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleWeightUnit(
                              spoiledInput,
                              spoiledUnit,
                              'g',
                              setSpoiledInput,
                              setSpoiledUnit
                            )
                          }
                          className={`px-2.5 py-1 rounded text-xs font-mono font-bold cursor-pointer ${
                            spoiledUnit === 'g'
                              ? 'bg-rose-600 text-white'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          g
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleWeightUnit(
                              spoiledInput,
                              spoiledUnit,
                              'kg',
                              setSpoiledInput,
                              setSpoiledUnit
                            )
                          }
                          className={`px-2.5 py-1 rounded text-xs font-mono font-bold cursor-pointer ${
                            spoiledUnit === 'kg'
                              ? 'bg-rose-600 text-white'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          kg
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Optional Disposal Cash Fee + Explicit Location Picker */}
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
                    <div>
                      <label
                        htmlFor="batch-disposal-fee"
                        className="block text-xs font-medium text-slate-300 mb-1"
                      >
                        Disposal Cash Fee (Rs., Optional)
                      </label>
                      <input
                        id="batch-disposal-fee"
                        data-testid="spoilage-disposal-fee-input"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        placeholder="0 (leave empty if no cash paid to haul/dispose)"
                        value={disposalFeeInput}
                        onChange={(e) => {
                          setDisposalFeeInput(e.target.value);
                          setError(null);
                        }}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    {parsedDisposalFee > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-slate-800">
                        <span className="block text-[11px] font-semibold text-amber-300">
                          Which location paid this disposal fee? *
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {ALL_MONEY_LOCATIONS.map((loc) => {
                            const totalBal = locationTotals[loc] || 0;
                            const loanBal = loanCashByLocation[loc] || 0;
                            const advBal = buyerAdvanceCashByLocation[loc] || 0;
                            const ownBal = getOwnCashAtLocation(totalBal, loanBal, advBal);
                            const spendable = roundMoney(Math.max(0, totalBal - advBal));
                            const selected = disposalFeeLocation === loc;
                            return (
                              <button
                                key={loc}
                                type="button"
                                data-testid={`spoilage-fee-loc-${loc}`}
                                onClick={() => {
                                  setDisposalFeeLocation(loc);
                                  setError(null);
                                }}
                                className={`p-2 rounded-lg border text-left text-xs transition-all cursor-pointer ${
                                  selected
                                    ? loc === 'DRAWER'
                                      ? 'bg-emerald-600 border-emerald-400 text-white font-bold'
                                      : loc === 'BANK'
                                      ? 'bg-blue-600 border-blue-400 text-white font-bold'
                                      : 'bg-violet-600 border-violet-400 text-white font-bold'
                                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                                }`}
                              >
                                <div className="font-bold">
                                  {loc === 'BANK' ? 'Bank' : MONEY_LOCATION_LABELS[loc]}
                                </div>
                                <div className="text-[10px] font-mono tabular-nums opacity-90">
                                  {formatCurrency(spendable)}
                                </div>
                                {advBal > 0 && (
                                  <div className="text-[9px] font-mono text-cyan-300">
                                    Own {formatCurrency(ownBal)}
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {!disposalFeeLocation && (
                          <p className="text-[11px] text-amber-300">
                            Pick Drawer, Bank, or Wallet explicitly before submitting.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="batch-spoiled-notes"
                      className="block text-xs font-medium text-slate-300 mb-1"
                    >
                      Spoilage Note (Optional)
                    </label>
                    <input
                      id="batch-spoiled-notes"
                      type="text"
                      placeholder="e.g. Overripe / damaged pods discarded"
                      value={spoilageNotes}
                      onChange={(e) => setSpoilageNotes(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white"
                    />
                  </div>

                  {/* Live Spoilage Loss Summary */}
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs font-mono">
                    <div className="flex justify-between text-slate-400">
                      <span className="font-sans">Batch Purchase Rate:</span>
                      <span>Rs. {tile.ratePerKg.toLocaleString('en-LK')}/kg</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span className="font-sans">Weight to Write Off:</span>
                      <span className="text-white font-semibold">{formatWeight(spoiledWeightKg)}</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span className="font-sans">Liquid Cash / Base Capital Deducted:</span>
                      <span className="text-emerald-400 font-semibold">
                        {parsedDisposalFee > 0 && disposalFeeLocation
                          ? `${formatCurrency(parsedDisposalFee)} (${MONEY_LOCATION_LABELS[disposalFeeLocation]})`
                          : 'Rs. 0'}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-slate-800 text-sm">
                      <span className="font-sans font-semibold text-rose-300">
                        Spoilage Loss (Stock &amp; Profit):
                      </span>
                      <span
                        data-testid="batch-spoilage-loss"
                        className="font-bold text-rose-400 tabular-nums"
                      >
                        -{formatCurrency(estimatedSpoilageLoss)}
                      </span>
                    </div>
                  </div>

                  <div className="flex gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-testid="batch-spoilage-submit"
                      disabled={parsedDisposalFee > 0 && !disposalFeeLocation}
                      className={`w-2/3 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow ${
                        parsedDisposalFee > 0 && !disposalFeeLocation
                          ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                          : 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer'
                      }`}
                    >
                      Log Spoilage Loss (-{formatCurrency(estimatedSpoilageLoss)})
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
