import React, { useState, useEffect, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight, shiftLocalDateString } from '../utils/tradingMath';
import { classifyStockItemKind, collectKnownOtherItemNames } from '../utils/stockDisplay';
import { formatLastPriceHint, getLatestItemPriceHint } from '../utils/priceHistory';
import { X, Scale, AlertCircle, CheckCircle2, Clock, Plus, ChevronDown, ChevronUp } from 'lucide-react';

interface FarmerPurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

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
    addFarmerPurchase,
    todayDate,
  } = useChili();

  const chilliVarieties = useMemo(
    () => varieties.filter((v) => classifyStockItemKind(v.id, v.name) !== 'OTHER'),
    [varieties]
  );

  const knownOtherItems = useMemo(
    () => collectKnownOtherItemNames(varieties, stockLots, farmerPurchases),
    [varieties, stockLots, farmerPurchases]
  );

  const [buyMode, setBuyMode] = useState<'CHILLI' | 'OTHER'>('CHILLI');
  const [farmerName, setFarmerName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [varietyId, setVarietyId] = useState(chilliVarieties[0]?.id || varieties[0]?.id || '');
  const [selectedOtherItem, setSelectedOtherItem] = useState<string>('__ADD_NEW__');
  const [newOtherItemName, setNewOtherItemName] = useState('');
  const [bagsCount, setBagsCount] = useState<number | ''>('');
  const [grossWeightKg, setGrossWeightKg] = useState<number | ''>('');
  const [ratePerKg, setRatePerKg] = useState<number | ''>('');
  const [unloadingLaborFee, setUnloadingLaborFee] = useState<number>(0);
  const [weighScaleFee, setWeighScaleFee] = useState<number>(0);
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  // Payment terms
  const [paymentType, setPaymentType] = useState<'FULL_CASH' | 'PAY_LATER' | 'SPLIT'>('FULL_CASH');
  const [advanceCashNow, setAdvanceCashNow] = useState<number | ''>('');
  const [paymentModeForCash, setPaymentModeForCash] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');
  const [dueDate, setDueDate] = useState<string>(() => shiftLocalDateString(3));

  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<any | null>(null);

  useEffect(() => {
    if (chilliVarieties.length > 0 && (!varietyId || !chilliVarieties.some((v) => v.id === varietyId))) {
      setVarietyId(chilliVarieties[0].id);
    }
  }, [chilliVarieties, varietyId]);

  useEffect(() => {
    if (isOpen && !successReceipt) {
      setDueDate(shiftLocalDateString(3));
      if (knownOtherItems.length > 0 && selectedOtherItem === '__ADD_NEW__' && !newOtherItemName) {
        setSelectedOtherItem(knownOtherItems[0]);
      }
    }
  }, [isOpen, successReceipt, knownOtherItems]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  const isCustomItem = buyMode === 'OTHER';
  const typedNewName = newOtherItemName.trim();
  const matchedExistingOther = typedNewName
    ? knownOtherItems.find((item) => item.toLowerCase() === typedNewName.toLowerCase())
    : undefined;
  const resolvedCustomItemName = isCustomItem
    ? selectedOtherItem === '__ADD_NEW__'
      ? matchedExistingOther || typedNewName
      : selectedOtherItem
    : undefined;

  const activeVarietyObj = varieties.find((v) => v.id === varietyId);
  const buyLastPriceHint = formatLastPriceHint(
    getLatestItemPriceHint(
      isCustomItem
        ? { itemName: resolvedCustomItemName }
        : { varietyId, itemName: activeVarietyObj?.name },
      farmerPurchases,
      buyerSales,
      manualMarketRates
    )
  );

  const numBags = typeof bagsCount === 'number' && bagsCount > 0 ? Math.round(bagsCount) : 0;
  const numGross = typeof grossWeightKg === 'number' ? grossWeightKg : 0;
  const numRate = typeof ratePerKg === 'number' ? ratePerKg : 0;

  const netWeightKg = Math.round(Math.max(0, numGross) * 1000) / 1000;
  const totalGrossAmount = Math.round(netWeightKg * numRate);
  const netTotalPayable = Math.max(0, totalGrossAmount - unloadingLaborFee - weighScaleFee);

  let actualCashPaid = 0;
  let unpaidPayable = 0;

  if (paymentType === 'FULL_CASH') {
    actualCashPaid = netTotalPayable;
    unpaidPayable = 0;
  } else if (paymentType === 'PAY_LATER') {
    actualCashPaid = 0;
    unpaidPayable = netTotalPayable;
  } else {
    actualCashPaid = typeof advanceCashNow === 'number' ? Math.min(netTotalPayable, advanceCashNow) : 0;
    unpaidPayable = Math.max(0, netTotalPayable - actualCashPaid);
  }

  const isCashInsufficient =
    actualCashPaid > 0 &&
    (paymentModeForCash === 'CASH'
      ? actualCashPaid > drawerCash
      : paymentModeForCash === 'BANK_UPI'
      ? actualCashPaid > bankBalance
      : actualCashPaid > walletBalance);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    if (!isCustomItem && !farmerName.trim()) {
      setError('Farmer name is required');
      return;
    }
    if (isCustomItem && !resolvedCustomItemName?.trim()) {
      setError('Please select or enter the item name');
      return;
    }
    if (numGross <= 0) {
      setError('Please enter weight (kg)');
      return;
    }
    if (numRate <= 0) {
      setError('Please enter price rate per kg');
      return;
    }
    if (isCashInsufficient) {
      setError(
        `Insufficient balance for Rs. ${actualCashPaid.toLocaleString('en-LK')}. Switch to 'Pay Later' or change money location.`
      );
      return;
    }
    if (unpaidPayable > 0 && !dueDate) {
      setError('Please select a payment due date');
      return;
    }

    const res = addFarmerPurchase({
      farmerName: farmerName.trim() || (isCustomItem ? 'Market Supplier' : ''),
      phone,
      village,
      varietyId,
      customItemName: isCustomItem ? resolvedCustomItemName?.trim() : undefined,
      bagsCount: numBags,
      grossWeightKg: numGross,
      tarePerBagKg: 0,
      ratePerKg: numRate,
      unloadingLaborFee,
      weighScaleFee,
      paymentType,
      cashPaidNow: actualCashPaid,
      paymentDueDate: unpaidPayable > 0 ? dueDate : todayDate,
      paymentModeForCash,
      notes,
    });

    if (!res.success) {
      setError(res.message);
    } else {
      setSuccessReceipt(res.purchase);
    }
  };

  const handleResetAndClose = () => {
    setBuyMode('CHILLI');
    setFarmerName('');
    setPhone('');
    setVillage('');
    setSelectedOtherItem(knownOtherItems[0] || '__ADD_NEW__');
    setNewOtherItemName('');
    setBagsCount('');
    setGrossWeightKg('');
    setRatePerKg('');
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
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-xl w-full text-slate-100 shadow-2xl my-2 sm:my-4 flex flex-col max-h-[calc(100vh-1rem)] sm:max-h-[calc(100vh-2rem)] overflow-hidden">
        {/* Compact Header */}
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
        <div className="overflow-y-auto flex-1 p-4 space-y-3.5">
          {successReceipt ? (
            <div className="py-2 space-y-4">
              <div className="flex items-center justify-center text-emerald-400 gap-2">
                <CheckCircle2 className="w-6 h-6" />
                <span className="text-base font-bold">Purchase Recorded &amp; Stock Added</span>
              </div>

              <div className="bg-slate-800/80 rounded-lg p-3.5 space-y-2 text-sm font-mono border border-slate-700">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Voucher #{successReceipt.invoiceNo}</span>
                  <span>{successReceipt.date}</span>
                </div>
                <div className="border-t border-slate-700 pt-2 flex justify-between text-xs sm:text-sm">
                  <span className="text-slate-400">Supplier:</span>
                  <span className="font-bold text-white">
                    {successReceipt.farmerName}
                    {successReceipt.village ? ` (${successReceipt.village})` : ''}
                  </span>
                </div>
                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-slate-400">Item:</span>
                  <span className="text-amber-400 font-semibold">
                    {classifyStockItemKind(successReceipt.varietyId, successReceipt.varietyName) === 'OTHER'
                      ? successReceipt.varietyName
                      : `${successReceipt.varietyName} Green Chilli`}
                  </span>
                </div>
                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-slate-400">Weight:</span>
                  <span>
                    {formatWeight(successReceipt.netWeightKg)}
                    {successReceipt.bagsCount > 0 ? ` · ${successReceipt.bagsCount} sacks` : ''}
                  </span>
                </div>
                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-slate-400">Rate:</span>
                  <span>Rs. {successReceipt.ratePerKg.toLocaleString('en-LK')}/kg</span>
                </div>
                <div className="border-t border-slate-700 pt-2 flex justify-between font-bold text-sm">
                  <span className="text-slate-300">Total Amount:</span>
                  <span className="text-white">
                    {formatCurrency(successReceipt.netCashPaidToFarmer + (successReceipt.unpaidPayableToFarmer || 0))}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-emerald-400 font-semibold">Paid Now:</span>
                  <span className="text-emerald-400 font-bold">
                    {formatCurrency(successReceipt.netCashPaidToFarmer)}
                  </span>
                </div>
                {successReceipt.unpaidPayableToFarmer > 0 && (
                  <div className="flex justify-between text-xs text-amber-300 bg-amber-950/40 p-1.5 rounded border border-amber-900/60">
                    <span>Pay Later:</span>
                    <span className="font-bold">
                      {formatCurrency(successReceipt.unpaidPayableToFarmer)} · Due {successReceipt.paymentDueDate}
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
            <form id="farmer-purchase-form" onSubmit={handleSubmit} className="space-y-3.5">
              {/* Top Toggle: Chilli | Other Item */}
              <div
                role="tablist"
                aria-label="Purchase item category"
                className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={buyMode === 'CHILLI'}
                  data-testid="buy-mode-chilli"
                  onClick={() => {
                    setBuyMode('CHILLI');
                    setError(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    buyMode === 'CHILLI'
                      ? 'bg-red-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Chilli
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={buyMode === 'OTHER'}
                  data-testid="buy-mode-other"
                  onClick={() => {
                    setBuyMode('OTHER');
                    if (knownOtherItems.length > 0 && selectedOtherItem === '__ADD_NEW__' && !newOtherItemName) {
                      setSelectedOtherItem(knownOtherItems[0]);
                    }
                    setError(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    buyMode === 'OTHER'
                      ? 'bg-red-600 text-white shadow'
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

              {buyMode === 'CHILLI' ? (
                <>
                  {/* Farmer Name */}
                  <div>
                    <label htmlFor="buy-farmer-name" className="block text-xs font-medium text-slate-300 mb-1">
                      Farmer Name *
                    </label>
                    <input
                      id="buy-farmer-name"
                      type="text"
                      required
                      placeholder="e.g. K. Bandara"
                      value={farmerName}
                      onChange={(e) => setFarmerName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-red-500"
                    />
                  </div>

                  {/* Chilli Variety Selection (Wanni & MICH) */}
                  <div>
                    <span className="block text-xs font-medium text-slate-300 mb-1">
                      Chilli Variety *
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {chilliVarieties.map((v) => {
                        const isSelected = varietyId === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setVarietyId(v.id)}
                            className={`px-3 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-red-950/40 border-red-500 text-white ring-1 ring-red-500'
                                : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <div className="font-bold text-xs sm:text-sm text-white truncate">
                              {v.name} Green Chilli
                            </div>
                            <div className="text-[11px] font-mono text-emerald-400 mt-0.5 tabular-nums">
                              {formatWeight(v.netKgInStock)} in stock
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-2.5 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="other-item-select" className="text-xs font-semibold text-slate-200">
                      Item Name *
                    </label>
                    {selectedOtherItem !== '__ADD_NEW__' && (
                      <button
                        type="button"
                        data-testid="add-new-item-toggle"
                        onClick={() => {
                          setSelectedOtherItem('__ADD_NEW__');
                          setNewOtherItemName('');
                          setError(null);
                        }}
                        className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-emerald-400 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add New Item</span>
                      </button>
                    )}
                  </div>

                  {knownOtherItems.length > 0 && (
                    <select
                      id="other-item-select"
                      value={selectedOtherItem}
                      onChange={(e) => {
                        setSelectedOtherItem(e.target.value);
                        setError(null);
                      }}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-red-500"
                    >
                      {knownOtherItems.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                      <option value="__ADD_NEW__">+ Add New Item</option>
                    </select>
                  )}

                  {(knownOtherItems.length === 0 || selectedOtherItem === '__ADD_NEW__') && (
                    <div className="space-y-2">
                      <input
                        id="new-other-item-input"
                        type="text"
                        list="known-other-items-list"
                        placeholder="e.g. Mango, Beans, Tomato, Lime"
                        value={newOtherItemName}
                        onChange={(e) => {
                          setNewOtherItemName(e.target.value);
                          setError(null);
                        }}
                        className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-red-500"
                      />
                      <datalist id="known-other-items-list">
                        {knownOtherItems.map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                      {matchedExistingOther && (
                        <p className="text-[11px] text-emerald-400">
                          Matches existing <strong>{matchedExistingOther}</strong>
                        </p>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {['Mango', 'Beans', 'Tomato', 'Lime'].map((preset) => {
                          const existingMatch = knownOtherItems.find(
                            (n) => n.toLowerCase() === preset.toLowerCase()
                          );
                          const displayLabel = existingMatch || preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                if (existingMatch) {
                                  setSelectedOtherItem(existingMatch);
                                  setNewOtherItemName('');
                                } else {
                                  setNewOtherItemName(preset);
                                }
                              }}
                              className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-slate-300 cursor-pointer"
                            >
                              {displayLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Weight & Rate */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="buy-weight-kg" className="block text-xs font-medium text-slate-300 mb-1">
                    Weight (kg) *
                  </label>
                  <input
                    id="buy-weight-kg"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder={isCustomItem ? 'e.g. 25' : 'e.g. 1000'}
                    value={grossWeightKg}
                    onChange={(e) => setGrossWeightKg(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <label htmlFor="buy-rate-kg" className="block text-xs font-medium text-slate-300 mb-1">
                    Rate / kg (Rs.) *
                  </label>
                  <input
                    id="buy-rate-kg"
                    type="number"
                    min="1"
                    required
                    placeholder="e.g. 480"
                    value={ratePerKg}
                    onChange={(e) => setRatePerKg(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-red-500"
                  />
                  {buyLastPriceHint && (
                    <p
                      data-testid="buy-last-price-hint"
                      className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums"
                    >
                      {buyLastPriceHint}
                    </p>
                  )}
                </div>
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
                        min="0"
                        max={netTotalPayable}
                        placeholder={`Max: ${netTotalPayable}`}
                        value={advanceCashNow}
                        onChange={(e) => setAdvanceCashNow(e.target.value === '' ? '' : parseFloat(e.target.value))}
                        className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-400 mb-1">Pay Later</span>
                      <div className="px-2.5 py-1.5 bg-slate-900/60 border border-slate-800 rounded-lg text-xs font-mono text-amber-400 font-bold tabular-nums">
                        {formatCurrency(unpaidPayable)}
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

                {unpaidPayable > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <label htmlFor="buy-due-date" className="block text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Due Date ({formatCurrency(unpaidPayable)})</span>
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
                  for Rs. {actualCashPaid.toLocaleString('en-LK')}.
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
                    {buyMode === 'CHILLI' ? (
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
                    ) : (
                      <div>
                        <label htmlFor="other-supplier-name" className="block text-[11px] text-slate-400 mb-1">
                          Supplier / Farmer Name
                        </label>
                        <input
                          id="other-supplier-name"
                          type="text"
                          placeholder="Defaults to Market Supplier"
                          value={farmerName}
                          onChange={(e) => setFarmerName(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-red-500"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label htmlFor="buy-sacks-count" className="block text-[11px] text-slate-400 mb-1">
                          Number of Sacks
                        </label>
                        <input
                          id="buy-sacks-count"
                          type="number"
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
            <div className="text-xs">
              <span className="text-slate-400">Total: </span>
              <span className="font-bold text-white font-mono text-sm sm:text-base tabular-nums">
                {formatCurrency(netTotalPayable)}
              </span>
              {netWeightKg > 0 && (
                <span className="text-slate-400 ml-1.5 font-mono text-[11px]">
                  ({formatWeight(netWeightKg)})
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
                data-testid="buy-confirm-submit"
                onClick={() => handleSubmit()}
                disabled={isCashInsufficient || netWeightKg <= 0}
                className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                  isCashInsufficient || netWeightKg <= 0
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
