import React, { useState, useEffect } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { X, Scale, AlertCircle, CheckCircle2, Banknote, Clock } from 'lucide-react';

interface FarmerPurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FarmerPurchaseModal: React.FC<FarmerPurchaseModalProps> = ({ isOpen, onClose }) => {
  const { varieties, drawerCash, bankBalance, walletBalance, addFarmerPurchase, todayDate } = useChili();

  const [farmerName, setFarmerName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [varietyId, setVarietyId] = useState(varieties[0]?.id || '');
  const [bagsCount, setBagsCount] = useState<number | ''>('');
  const [grossWeightKg, setGrossWeightKg] = useState<number | ''>('');
  const [ratePerKg, setRatePerKg] = useState<number | ''>('');
  const [unloadingLaborFee, setUnloadingLaborFee] = useState<number>(0);
  const [weighScaleFee, setWeighScaleFee] = useState<number>(0);

  // Pay Later / Payment terms state
  const [paymentType, setPaymentType] = useState<'FULL_CASH' | 'PAY_LATER' | 'SPLIT'>('FULL_CASH');
  const [advanceCashNow, setAdvanceCashNow] = useState<number | ''>('');
  const [paymentModeForCash, setPaymentModeForCash] = useState<'CASH' | 'BANK_UPI' | 'WALLET'>('CASH');

  // Default payment due date: 3 days later
  const defaultDueDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const [dueDate, setDueDate] = useState<string>(defaultDueDate);

  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successReceipt, setSuccessReceipt] = useState<any | null>(null);

  useEffect(() => {
    if (varieties.length > 0 && !varietyId) {
      setVarietyId(varieties[0].id);
    }
  }, [varieties, varietyId]);

  if (!isOpen) return null;

  const numBags = typeof bagsCount === 'number' && bagsCount > 0 ? Math.round(bagsCount) : 0;
  const numGross = typeof grossWeightKg === 'number' ? grossWeightKg : 0;
  const numRate = typeof ratePerKg === 'number' ? ratePerKg : 0;

  const netWeightKg = Math.round(Math.max(0, numGross) * 100) / 100;
  const totalGrossAmount = Math.round(netWeightKg * numRate);
  const netTotalPayable = Math.max(0, totalGrossAmount - unloadingLaborFee - weighScaleFee);

  // Compute cash paid now vs pay later balance
  let actualCashPaid = 0;
  let unpaidPayable = 0;

  if (paymentType === 'FULL_CASH') {
    actualCashPaid = netTotalPayable;
    unpaidPayable = 0;
  } else if (paymentType === 'PAY_LATER') {
    actualCashPaid = 0;
    unpaidPayable = netTotalPayable;
  } else {
    // SPLIT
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

    if (!farmerName.trim()) {
      setError('Farmer name is required');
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
        `Cannot complete cash payout: Selected account has insufficient balance for Rs. ${actualCashPaid.toLocaleString('en-LK')}. Switch to 'Pay Later' or reduce upfront cash.`
      );
      return;
    }
    if (unpaidPayable > 0 && !dueDate) {
      setError('Please select an agreed payment due date for the farmer');
      return;
    }

    const res = addFarmerPurchase({
      farmerName,
      phone,
      village,
      varietyId,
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
    setFarmerName('');
    setPhone('');
    setVillage('');
    setBagsCount('');
    setGrossWeightKg('');
    setRatePerKg('');
    setUnloadingLaborFee(0);
    setWeighScaleFee(0);
    setPaymentType('FULL_CASH');
    setAdvanceCashNow('');
    setPaymentModeForCash('CASH');
    setDueDate(defaultDueDate);
    setNotes('');
    setError(null);
    setSuccessReceipt(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-xl w-full text-slate-100 shadow-2xl my-3 sm:my-6 flex flex-col max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] overflow-hidden">
        {/* Sticky Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-900/95 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-red-600/20 text-red-500 rounded-lg">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">Buy from Farmer (Inward Stock)</h2>
              <p className="text-xs text-slate-400">Scale weigh-in receipt · Cash on spot or Pay Later option</p>
            </div>
          </div>
          <button
            onClick={handleResetAndClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-6">
          {successReceipt ? (
            <div className="py-4 space-y-4">
              <div className="flex items-center justify-center text-emerald-400 gap-2">
                <CheckCircle2 className="w-7 h-7" />
                <span className="text-base sm:text-lg font-bold">Purchase Voucher Created & Stock Added</span>
              </div>

              <div className="bg-slate-800/80 rounded-lg p-4 space-y-2 text-sm font-mono border border-slate-700">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Voucher #{successReceipt.invoiceNo}</span>
                  <span>{successReceipt.date}</span>
                </div>
                <div className="border-t border-slate-700 pt-2 flex justify-between">
                  <span className="text-slate-400">Farmer:</span>
                  <span className="font-bold text-white">
                    {successReceipt.farmerName} ({successReceipt.village || 'Local'})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Chilli Variety:</span>
                  <span className="text-amber-400 font-semibold">{successReceipt.varietyName} Green Chilli</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Weight &amp; Sacks:</span>
                  <span>
                    {formatWeight(successReceipt.netWeightKg)}
                    {successReceipt.bagsCount > 0 ? ` · ${successReceipt.bagsCount} sacks` : ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Rate:</span>
                  <span>Rs. {successReceipt.ratePerKg.toLocaleString('en-LK')}/kg</span>
                </div>
                <div className="flex justify-between text-slate-400 text-xs">
                  <span>Deductions (Labor + Scale):</span>
                  <span>- Rs. {(successReceipt.unloadingLaborFee + successReceipt.weighScaleFee).toLocaleString('en-LK')}</span>
                </div>
                <div className="border-t border-slate-700 pt-2 flex justify-between font-bold">
                  <span className="text-slate-300">Total Net Amount:</span>
                  <span className="text-white">
                    {formatCurrency(successReceipt.netCashPaidToFarmer + (successReceipt.unpaidPayableToFarmer || 0))}
                  </span>
                </div>

                {/* Payment Breakdown on Voucher */}
                <div className="pt-2 border-t border-slate-700/60 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-emerald-400 font-semibold">Cash Handed Over Now:</span>
                    <span className="text-emerald-400 font-bold font-mono">
                      {formatCurrency(successReceipt.netCashPaidToFarmer)}
                    </span>
                  </div>
                  {successReceipt.unpaidPayableToFarmer > 0 ? (
                    <div className="flex justify-between text-xs text-amber-300 bg-amber-950/40 p-1.5 rounded border border-amber-900/60">
                      <span>Owed to Farmer (Pay Later):</span>
                      <span className="font-bold font-mono">
                        {formatCurrency(successReceipt.unpaidPayableToFarmer)} · Due: {successReceipt.paymentDueDate}
                      </span>
                    </div>
                  ) : (
                    <div className="text-xs text-emerald-400 text-right font-medium">
                      ✓ 100% Paid in Full on Spot
                    </div>
                  )}
                </div>
              </div>

              <div className="text-xs text-slate-400 text-center">
                Inventory updated.{' '}
                {successReceipt.netCashPaidToFarmer > 0
                  ? paymentModeForCash === 'CASH'
                    ? 'Paid from Drawer.'
                    : paymentModeForCash === 'BANK_UPI'
                    ? 'Paid from Bank Account.'
                    : 'Paid from Wallet.'
                  : 'No cash was deducted now.'}
              </div>

              <button
                onClick={handleResetAndClose}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm font-semibold transition-colors cursor-pointer"
              >
                Done & Close
              </button>
            </div>
          ) : (
            <form id="farmer-purchase-form" onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 bg-rose-950/60 border border-rose-800 rounded-lg text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              {/* Farmer Info */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Farmer Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. K. Bandara"
                    value={farmerName}
                    onChange={(e) => setFarmerName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    placeholder="e.g. 077-412-8921"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-red-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Village / Farm Area
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Galenbindunuwewa"
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>

              {/* Chilli Variety Selection */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Fresh Green Chilli Variety *
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {varieties.map((v) => {
                    const isSelected = varietyId === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setVarietyId(v.id)}
                        className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-red-950/40 border-red-500 text-white ring-1 ring-red-500'
                            : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="font-bold text-sm text-white flex items-center justify-between">
                          <span>{v.name} Green Chilli</span>
                          {isSelected && <span className="text-[10px] bg-red-600 text-white px-1.5 py-0.5 rounded">Selected</span>}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">{v.grade}</div>
                        <div className="text-xs font-mono text-emerald-400 mt-1">
                          Current Stock: {v.netKgInStock} kg ({v.bagsInStock} bags)
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scale Weights & Rates (No Tare, Sacks Optional) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Weight (kg) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    required
                    placeholder="e.g. 1000"
                    value={grossWeightKg}
                    onChange={(e) => setGrossWeightKg(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Agreed Rate / kg (Rs.) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    placeholder="e.g. 480"
                    value={ratePerKg}
                    onChange={(e) => setRatePerKg(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Number of Sacks (Optional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Optional"
                    value={bagsCount}
                    onChange={(e) => setBagsCount(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>

              {/* Scale Weight Callout */}
              <div className="bg-slate-800/40 p-3 rounded-lg flex items-center justify-between text-xs font-mono border border-slate-700/60">
                <span className="text-slate-400">Scale Weight &amp; Gross Value:</span>
                <span className="text-sm font-bold text-amber-400">
                  {formatWeight(netWeightKg)} · {formatCurrency(totalGrossAmount)}
                </span>
              </div>

              {/* Deductions: Unloading & Scale fee */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Unloading Labor Fee (Rs.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={unloadingLaborFee || ''}
                    placeholder="0"
                    onChange={(e) => setUnloadingLaborFee(parseInt(e.target.value) || 0)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Weigh-Scale Fee (Rs.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={weighScaleFee || ''}
                    placeholder="0"
                    onChange={(e) => setWeighScaleFee(parseInt(e.target.value) || 0)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
              </div>

              {/* PAYMENT TERMS: Cash on Spot vs Pay Later */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Banknote className="w-4 h-4 text-emerald-400" />
                    <span>Farmer Payment Terms: Pay Now or Pay Later?</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentType('FULL_CASH')}
                      className={`p-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                        paymentType === 'FULL_CASH'
                          ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300 ring-1 ring-emerald-500'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="font-bold">Paid Full Cash Now</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">Drawer, Bank, or Wallet</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPaymentType('PAY_LATER')}
                      className={`p-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                        paymentType === 'PAY_LATER'
                          ? 'bg-amber-950/80 border-amber-500 text-amber-300 ring-1 ring-amber-500'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="font-bold">Pay Farmer Later</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">0 cash now · Farmer debt</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPaymentType('SPLIT')}
                      className={`p-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                        paymentType === 'SPLIT'
                          ? 'bg-blue-950/80 border-blue-500 text-blue-300 ring-1 ring-blue-500'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="font-bold">Advance + Pay Later</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">Part now, rest later</div>
                    </button>
                  </div>
                </div>

                {/* Split Advance Input */}
                {paymentType === 'SPLIT' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Advance Cash Handed Over Now (Rs.) *
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={netTotalPayable}
                        placeholder={`Max: ${netTotalPayable}`}
                        value={advanceCashNow}
                        onChange={(e) => setAdvanceCashNow(e.target.value === '' ? '' : parseFloat(e.target.value))}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Remaining Payable to Farmer:
                      </label>
                      <div className="px-3 py-2 bg-slate-900/60 border border-slate-800 rounded-lg text-sm font-mono text-amber-400 font-bold">
                        {formatCurrency(unpaidPayable)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Account selector whenever paying now (Full Cash or Split Advance) */}
                {paymentType !== 'PAY_LATER' && (
                  <div className="space-y-1.5 pt-1 text-xs">
                    <span className="block text-slate-300 font-semibold">Pay from Money Location:</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentModeForCash('CASH')}
                        className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          paymentModeForCash === 'CASH'
                            ? 'bg-emerald-600 border-emerald-500 text-white font-bold shadow-sm'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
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
                        className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          paymentModeForCash === 'BANK_UPI'
                            ? 'bg-blue-600 border-blue-500 text-white font-bold shadow-sm'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div>Bank Account</div>
                        <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${paymentModeForCash === 'BANK_UPI' ? 'text-blue-100' : 'text-slate-400'}`}>
                          {formatCurrency(bankBalance)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentModeForCash('WALLET')}
                        className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          paymentModeForCash === 'WALLET'
                            ? 'bg-violet-600 border-violet-500 text-white font-bold shadow-sm'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div>Wallet</div>
                        <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${paymentModeForCash === 'WALLET' ? 'text-violet-100' : 'text-slate-400'}`}>
                          {formatCurrency(walletBalance)}
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {/* Expected Payment Due Date when Pay Later is active */}
                {unpaidPayable > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <label className="block text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Agreed Date to Pay Farmer (Rs. {unpaidPayable.toLocaleString('en-LK')})</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: 'Tomorrow', days: 1 },
                        { label: '2 Days', days: 2 },
                        { label: '3 Days', days: 3 },
                        { label: '7 Days', days: 7 },
                      ].map((preset) => {
                        const targetDate = new Date(Date.now() + preset.days * 24 * 60 * 60 * 1000)
                          .toISOString()
                          .split('T')[0];
                        const isSelected = dueDate === targetDate;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setDueDate(targetDate)}
                            className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer ${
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
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="px-2.5 py-1 bg-slate-900 border border-slate-700 rounded text-xs text-white font-mono focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Total Summary Card */}
              <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl space-y-2 font-mono">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Gross Purchase Value:</span>
                  <span>{formatCurrency(totalGrossAmount)}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Total Net Payable:</span>
                  <span className="text-white font-bold">{formatCurrency(netTotalPayable)}</span>
                </div>
                <div className="border-t border-slate-800 pt-2 flex justify-between text-sm">
                  <span className="text-emerald-400">Cash Handed Over Now:</span>
                  <span className="font-bold text-emerald-400">{formatCurrency(actualCashPaid)}</span>
                </div>
                {unpaidPayable > 0 && (
                  <div className="flex justify-between text-sm text-amber-400 font-bold">
                    <span>Pay Later (Farmer Debt):</span>
                    <span>{formatCurrency(unpaidPayable)}</span>
                  </div>
                )}
              </div>

              {isCashInsufficient && (
                <div className="p-3 bg-amber-950/60 border border-amber-700 rounded-lg text-amber-200 text-xs">
                  ⚠️ Insufficient balance in{' '}
                  {paymentModeForCash === 'CASH'
                    ? 'Drawer'
                    : paymentModeForCash === 'BANK_UPI'
                    ? 'Bank Account'
                    : 'Wallet'}{' '}
                  for Rs. {actualCashPaid.toLocaleString('en-LK')}. Choose another money location, switch to &apos;Pay Farmer Later&apos;, or reduce advance cash.
                </div>
              )}

              {/* Quality / Freshness Notes */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Quality / Farm Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Fresh green harvest from Wanni, firm morning-plucked pods"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              {/* Form internal submit for mobile */}
              <div className="pt-2 sm:hidden flex gap-3">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCashInsufficient || netWeightKg <= 0}
                  className={`w-2/3 py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
                    isCashInsufficient || netWeightKg <= 0
                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      : 'bg-red-600 hover:bg-red-500 text-white shadow-lg'
                  }`}
                >
                  <span>Confirm Purchase</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Sticky Action Footer */}
        {!successReceipt && (
          <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-900/95 flex items-center justify-between gap-3 sticky bottom-0 z-20 shrink-0">
            <div className="text-xs">
              <span className="text-slate-400">Total: </span>
              <span className="font-bold text-white font-mono text-sm sm:text-base">
                {formatCurrency(netTotalPayable)}
              </span>
              {netWeightKg > 0 && (
                <span className="text-slate-400 ml-1.5 font-mono text-[11px]">({formatWeight(netWeightKg)})</span>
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
                onClick={() => handleSubmit()}
                disabled={isCashInsufficient || netWeightKg <= 0}
                className={`px-4 sm:px-5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer ${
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
