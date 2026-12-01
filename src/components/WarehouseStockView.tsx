import React, { useState, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { FarmerPurchase } from '../types';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { buildCropStockCards, CropStockCardGroup, StockTileItem } from '../utils/stockDisplay';
import { exportWarehouseStockCSV, exportFarmerPurchasesCSV } from '../utils/exportData';
import { StockTileActionModal } from './StockTileActionModal';
import {
  Droplets,
  X,
  CheckCircle2,
  Download,
  Scale,
  Banknote,
  Search,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export const WarehouseStockView: React.FC = () => {
  const {
    varieties,
    stockLots,
    shrinkageLogs,
    farmerPurchases,
    cashTransactions,
    totalFarmerPayables,
    recordShrinkage,
    settleFarmerPayment,
    inventoryValue,
    totalBagsInStock,
    totalKgInStock,
    drawerCash,
    bankBalance,
    walletBalance,
    todayDate,
  } = useChili();

  const [shrinkageVarietyFilter, setShrinkageVarietyFilter] = useState<string>('ALL');
  const [shrinkageSearch, setShrinkageSearch] = useState<string>('');
  const [selectedStockTile, setSelectedStockTile] = useState<StockTileItem | null>(null);
  const [expandedCrops, setExpandedCrops] = useState<Record<string, boolean>>({});

  // Shrinkage modal
  const [isShrinkageModalOpen, setIsShrinkageModalOpen] = useState(false);
  const [selectedVarietyId, setSelectedVarietyId] = useState(varieties[0]?.id || '');
  const [lostKg, setLostKg] = useState<number | ''>('');
  const [reason, setReason] = useState<'DRYING_MOISTURE_LOSS' | 'STORAGE_INSPECTION' | 'HANDLING_DAMAGE'>('DRYING_MOISTURE_LOSS');
  const [shrinkageNotes, setShrinkageNotes] = useState('');
  const [shrinkageError, setShrinkageError] = useState<string | null>(null);

  // Farmer purchase filter & settlement modal
  const [purchaseFilter, setPurchaseFilter] = useState<'ALL' | 'UNPAID' | 'PAID'>('ALL');
  const [purchaseSearch, setPurchaseSearch] = useState<string>('');
  const [settlingPurchase, setSettlingPurchase] = useState<FarmerPurchase | null>(null);
  const [settleAmount, setSettleAmount] = useState<number | ''>('');
  const [settleMode, setSettleMode] = useState<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET'>('CASH_DRAWER');
  const [settleNotes, setSettleNotes] = useState('');
  const [settleError, setSettleError] = useState<string | null>(null);
  const [settleSuccess, setSettleSuccess] = useState<string | null>(null);

  const selectedVariety = varieties.find((v) => v.id === selectedVarietyId);

  const cropCards: CropStockCardGroup[] = useMemo(
    () => buildCropStockCards(varieties, stockLots, todayDate),
    [varieties, stockLots, todayDate]
  );

  const toggleCropBatches = (cropKey: string) => {
    setExpandedCrops((prev) => ({ ...prev, [cropKey]: !prev[cropKey] }));
  };

  const filteredShrinkageLogs = useMemo(() => {
    return shrinkageLogs.filter((log) => {
      if (shrinkageVarietyFilter !== 'ALL' && log.varietyName !== shrinkageVarietyFilter) {
        return false;
      }
      if (shrinkageSearch.trim()) {
        const q = shrinkageSearch.toLowerCase();
        const notesMatch = log.notes ? log.notes.toLowerCase().includes(q) : false;
        const varietyMatch = log.varietyName.toLowerCase().includes(q);
        const reasonMatch = log.reason.toLowerCase().includes(q);
        return notesMatch || varietyMatch || reasonMatch;
      }
      return true;
    });
  }, [shrinkageLogs, shrinkageVarietyFilter, shrinkageSearch]);

  const filteredPurchases = useMemo(() => {
    return farmerPurchases.filter((p) => {
      const hasPayable = (p.unpaidPayableToFarmer || 0) > 0;
      if (purchaseFilter === 'UNPAID' && !hasPayable) return false;
      if (purchaseFilter === 'PAID' && hasPayable) return false;

      if (purchaseSearch.trim()) {
        const q = purchaseSearch.toLowerCase();
        const nameMatch = p.farmerName.toLowerCase().includes(q);
        const phoneMatch = p.phone?.toLowerCase().includes(q);
        const villageMatch = p.village?.toLowerCase().includes(q);
        const invoiceMatch = p.invoiceNo.toLowerCase().includes(q);
        return nameMatch || phoneMatch || villageMatch || invoiceMatch;
      }
      return true;
    });
  }, [farmerPurchases, purchaseFilter, purchaseSearch]);

  const handleShrinkageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShrinkageError(null);

    const kg = typeof lostKg === 'number' ? lostKg : 0;
    if (kg <= 0) {
      setShrinkageError('Please enter weight lost in kilograms');
      return;
    }

    const res = recordShrinkage(selectedVarietyId, kg, reason, shrinkageNotes);
    if (!res.success) {
      setShrinkageError(res.message);
    } else {
      setIsShrinkageModalOpen(false);
      setLostKg('');
      setShrinkageNotes('');
    }
  };

  const handleOpenSettleModal = (purchase: FarmerPurchase) => {
    setSettlingPurchase(purchase);
    setSettleAmount(purchase.unpaidPayableToFarmer || 0);
    setSettleMode('CASH_DRAWER');
    setSettleNotes('');
    setSettleError(null);
    setSettleSuccess(null);
  };

  const handleSettleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingPurchase) return;
    setSettleError(null);

    const amt = typeof settleAmount === 'number' ? settleAmount : 0;
    if (amt <= 0) {
      setSettleError('Please enter a valid payment amount');
      return;
    }

    const res = settleFarmerPayment(settlingPurchase.id, amt, settleMode, settleNotes);
    if (!res.success) {
      setSettleError(res.message);
    } else {
      setSettleSuccess(res.message);
      setTimeout(() => {
        setSettlingPurchase(null);
        setSettleSuccess(null);
      }, 1500);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Section: One Card Per Crop (Wanni, MICH, and active produce items) */}
      <div
        data-testid="crop-stock-grid"
        className="grid grid-cols-1 md:grid-cols-2 gap-3"
      >
        {cropCards.map((card) => {
          const isExpanded = Boolean(expandedCrops[card.cropKey]);
          const batchCount = card.activeBatches.length;

          return (
            <div
              key={card.cropKey}
              data-testid="crop-stock-card"
              data-crop-key={card.cropKey}
              className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 flex flex-col gap-3 min-w-0"
            >
              {/* Card Header: Crop Name (Left) + Bold Total Stock Weight in kg (Right) */}
              <div className="flex items-center justify-between gap-3 min-w-0">
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-white leading-tight truncate">
                    {card.itemName}
                  </h2>
                  {card.totalBags > 0 && (
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {card.totalBags} {card.totalBags === 1 ? 'bag' : 'bags'} · {formatCurrency(card.totalValue)}
                    </span>
                  )}
                  {card.totalBags === 0 && card.totalWeightKg > 0 && (
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {formatCurrency(card.totalValue)}
                    </span>
                  )}
                </div>

                <span
                  data-testid="crop-total-weight"
                  className="text-lg sm:text-xl font-extrabold font-mono text-white tabular-nums whitespace-nowrap shrink-0"
                >
                  {formatWeight(card.totalWeightKg)}
                </span>
              </div>

              {/* Tap-to-Expand Price Batches Toggle */}
              <button
                type="button"
                data-testid="crop-batches-toggle"
                aria-expanded={isExpanded}
                onClick={() => toggleCropBatches(card.cropKey)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 flex items-center justify-between gap-2 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span>Price Batches</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono text-emerald-300 tabular-nums">
                    {batchCount}
                  </span>
                </span>
                {isExpanded ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {/* Expandable Active Price Batches List */}
              {isExpanded && (
                <div
                  data-testid="crop-batches-panel"
                  className="space-y-2 pt-1 border-t border-slate-800/80"
                >
                  {batchCount === 0 ? (
                    <div className="py-2.5 px-3 rounded-lg bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400 text-center">
                      No active batches in stock
                    </div>
                  ) : (
                    card.activeBatches.map((batch) => {
                      const badgeClasses =
                        batch.ageSeverity === 'red'
                          ? 'bg-rose-950/70 text-rose-300 border-rose-700/70'
                          : batch.ageSeverity === 'amber'
                          ? 'bg-amber-950/70 text-amber-300 border-amber-700/70'
                          : 'bg-slate-800 text-slate-300 border-slate-700';

                      return (
                        <button
                          key={batch.key}
                          type="button"
                          data-testid="crop-batch-row"
                          onClick={() => setSelectedStockTile(batch)}
                          aria-label={`Manage ${batch.itemName} batch bought at Rs. ${batch.ratePerKg} per kg (${formatWeight(batch.remainingWeightKg)} left)`}
                          className="w-full min-h-[44px] px-3 py-2.5 rounded-lg bg-slate-950/70 hover:bg-slate-800/90 border border-slate-800 hover:border-emerald-500/60 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs sm:text-sm font-bold font-mono text-emerald-400 tabular-nums whitespace-nowrap">
                                Rs. {batch.ratePerKg.toLocaleString('en-LK')}/kg
                              </span>
                              <span
                                data-testid="stock-age-badge"
                                className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${badgeClasses}`}
                              >
                                {batch.ageDays} {batch.ageDays === 1 ? 'day' : 'days'}
                              </span>
                            </div>
                            {batch.purchaseDate && (
                              <div className="text-[11px] font-mono text-slate-400">
                                {batch.purchaseDate}
                              </div>
                            )}
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-sm font-bold font-mono text-white tabular-nums whitespace-nowrap">
                              {formatWeight(batch.remainingWeightKg)}
                            </div>
                            {batch.remainingBags > 0 && (
                              <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                                {batch.remainingBags} {batch.remainingBags === 1 ? 'bag' : 'bags'}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Compact 2x2 Summary Grid */}
      <div data-testid="stock-summary-grid" className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-3.5 min-w-0">
          <span className="text-[11px] sm:text-xs text-slate-400 block truncate">Warehouse Value</span>
          <div className="text-lg sm:text-2xl font-bold text-amber-400 font-mono mt-0.5 tabular-nums truncate">
            {formatCurrency(inventoryValue)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-3.5 min-w-0">
          <span className="text-[11px] sm:text-xs text-slate-400 block truncate">Total Weight</span>
          <div className="text-lg sm:text-2xl font-bold text-white font-mono mt-0.5 tabular-nums truncate">
            {formatWeight(totalKgInStock)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-3.5 min-w-0">
          <span className="text-[11px] sm:text-xs text-slate-400 block truncate">Total Bags</span>
          <div className="text-lg sm:text-2xl font-bold text-white font-mono mt-0.5 tabular-nums truncate">
            {totalBagsInStock} Bags
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-3.5 min-w-0">
          <span className="text-[11px] sm:text-xs text-slate-400 block truncate">Farmer Owed</span>
          <div
            className={`text-lg sm:text-2xl font-bold font-mono mt-0.5 tabular-nums truncate ${
              totalFarmerPayables > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {formatCurrency(totalFarmerPayables)}
          </div>
        </div>
      </div>

      {/* Single-Row Action Bar */}
      <div data-testid="stock-actions-row" className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setIsShrinkageModalOpen(true)}
          className="min-h-[44px] px-2 sm:px-3 py-2 bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/40 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight min-w-0"
        >
          <Droplets className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Log Moisture Loss</span>
        </button>

        <button
          type="button"
          onClick={() => exportWarehouseStockCSV(varieties, shrinkageLogs)}
          className="min-h-[44px] px-2 sm:px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight min-w-0"
          title="Download Stock & Shrinkage CSV"
        >
          <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Export Stock</span>
        </button>

        <button
          type="button"
          onClick={() => exportFarmerPurchasesCSV(farmerPurchases)}
          className="min-h-[44px] px-2 sm:px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center leading-tight min-w-0"
          title="Download Farmer Purchases & Payables CSV"
        >
          <Download className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Export Purchases</span>
        </button>
      </div>

      {/* SECTION: Farmer Inward Purchases & Pay-Later Settlements */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 shadow space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Scale className="w-5 h-5 text-red-500 shrink-0" />
            <span>Farmer Purchases & Pay-Later Ledger</span>
          </h2>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            {/* Filter buttons */}
            <div className="bg-slate-800 p-1 rounded-lg flex flex-wrap gap-1 text-xs">
              <button
                onClick={() => setPurchaseFilter('ALL')}
                className={`min-h-[34px] px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  purchaseFilter === 'ALL' ? 'bg-slate-700 text-white font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                All Purchases
              </button>
              <button
                onClick={() => setPurchaseFilter('UNPAID')}
                className={`min-h-[34px] px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  purchaseFilter === 'UNPAID' ? 'bg-amber-900/60 text-amber-300 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Pay Later Due
              </button>
              <button
                onClick={() => setPurchaseFilter('PAID')}
                className={`min-h-[34px] px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  purchaseFilter === 'PAID' ? 'bg-emerald-950/60 text-emerald-300 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Fully Settled
              </button>
            </div>

            {/* Search */}
            <div className="relative w-full sm:w-48">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-3" />
              <input
                type="text"
                placeholder="Search farmer, phone, village..."
                value={purchaseSearch}
                onChange={(e) => setPurchaseSearch(e.target.value)}
                className="w-full min-h-[38px] pl-8 pr-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-slate-500"
              />
            </div>
          </div>
        </div>

        {filteredPurchases.length === 0 ? (
          <div className="p-6 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-lg">
            No farmer purchases found matching your search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Voucher & Date</th>
                  <th className="px-4 py-2.5">Farmer & Village</th>
                  <th className="px-4 py-2.5">Variety</th>
                  <th className="px-4 py-2.5">Sacks & Net Kg</th>
                  <th className="px-4 py-2.5">Rate / kg</th>
                  <th className="px-4 py-2.5">Total Value</th>
                  <th className="px-4 py-2.5">Cash Paid</th>
                  <th className="px-4 py-2.5">Pay Later Balance</th>
                  <th className="px-4 py-2.5 text-right">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredPurchases.map((p) => {
                  const hasPayable = (p.unpaidPayableToFarmer || 0) > 0;
                  return (
                    <tr key={p.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-mono">
                        <div className="font-bold text-white">{p.invoiceNo}</div>
                        <div className="text-[11px] text-slate-500">{p.date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-white">{p.farmerName}</div>
                        <div className="text-[11px] text-slate-400">{p.village || 'Local'} {p.phone ? `· ${p.phone}` : ''}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-amber-400">{p.varietyName}</span>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        <div>{formatWeight(p.netWeightKg)}</div>
                        <div className="text-[11px] text-slate-400">
                          {p.bagsCount > 0 ? `${p.bagsCount} sacks` : 'Sacks not specified'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        Rs. {p.ratePerKg.toLocaleString('en-LK')}/kg
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-white">
                        {formatCurrency(p.totalGrossAmount)}
                      </td>
                      <td className="px-4 py-3 font-mono text-emerald-400">
                        <div>{formatCurrency(p.netCashPaidToFarmer)}</div>
                        {p.netCashPaidToFarmer > 0 && (() => {
                          const linkedPayouts = cashTransactions.filter(
                            (tx) => tx.type === 'FARMER_PAYOUT' && tx.relatedEntityId === p.id
                          );
                          const channels = Array.from(
                            new Set(
                              linkedPayouts.map((tx) =>
                                tx.paymentMode === 'WALLET'
                                  ? 'Wallet'
                                  : tx.paymentMode === 'BANK_UPI'
                                  ? 'Bank'
                                  : 'Drawer'
                              )
                            )
                          );
                          const channelLabel = channels.length > 0 ? channels.join(' · ') : 'Drawer';
                          return (
                            <div className="text-[10px] text-slate-400 font-sans font-normal">
                              via {channelLabel}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {hasPayable ? (
                          <div className="text-amber-400 font-bold">
                            {formatCurrency(p.unpaidPayableToFarmer)}
                            <div className="text-[10px] text-amber-300 font-sans font-normal">
                              Due: {p.paymentDueDate}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">Rs. 0</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {hasPayable ? (
                          <button
                            onClick={() => handleOpenSettleModal(p)}
                            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded text-xs font-semibold transition-colors cursor-pointer shadow-sm"
                          >
                            Settle Pay Later
                          </button>
                        ) : (
                          <span className="text-emerald-400 font-semibold text-xs flex items-center justify-end gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Paid in Full</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Shrinkage Loss History & Moisture Guard */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 shadow space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Droplets className="w-5 h-5 text-amber-400 shrink-0" />
            <span>Transpiration & Shrinkage History</span>
          </h2>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <select
              value={shrinkageVarietyFilter}
              onChange={(e) => setShrinkageVarietyFilter(e.target.value)}
              className="min-h-[38px] bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-1.5 focus:outline-none"
            >
              <option value="ALL">All Items</option>
              {Array.from(
                new Set([
                  ...varieties.map((v) => v.name),
                  ...shrinkageLogs.map((l) => l.varietyName),
                ])
              ).map((name) => (
                <option key={name} value={name}>
                  {name} Only
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Search notes or reason..."
              value={shrinkageSearch}
              onChange={(e) => setShrinkageSearch(e.target.value)}
              className="min-h-[38px] bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-1.5 focus:outline-none w-full sm:w-44"
            />
          </div>
        </div>

        {filteredShrinkageLogs.length === 0 ? (
          <div className="p-6 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-lg">
            No shrinkage adjustments found matching this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Chilli Variety</th>
                  <th className="px-4 py-2.5">Weight Drop</th>
                  <th className="px-4 py-2.5">Reason</th>
                  <th className="px-4 py-2.5 text-right">Estimated Cost Impact</th>
                  <th className="px-4 py-2.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredShrinkageLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-mono text-slate-400">{log.date}</td>
                    <td className="px-4 py-3 font-semibold text-white">{log.varietyName}</td>
                    <td className="px-4 py-3 font-mono text-amber-400 font-bold">-{formatWeight(log.lostKg)}</td>
                    <td className="px-4 py-3 text-slate-400">
                      {log.reason === 'DRYING_MOISTURE_LOSS' && 'Fresh Transpiration Moisture Loss'}
                      {log.reason === 'STORAGE_INSPECTION' && 'Storage Scale Recalibration'}
                      {log.reason === 'HANDLING_DAMAGE' && 'Handling & Packaging Drop'}
                      {log.reason === 'SPOILAGE_LOSS' && 'Spoilage Loss (Batch Write-Off)'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-rose-400">
                      -{formatCurrency(log.estimatedCostLoss)}
                    </td>
                    <td className="px-4 py-3 text-slate-400 italic">{log.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Settle Farmer Payment Modal */}
      {settlingPurchase && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 text-slate-100 shadow-2xl my-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Banknote className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-white text-base">Settle Farmer Pay-Later Debt</h3>
              </div>
              <button
                onClick={() => setSettlingPurchase(null)}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSettleSubmit} className="mt-4 space-y-4">
              {settleError && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded text-rose-300 text-xs">
                  {settleError}
                </div>
              )}

              {settleSuccess && (
                <div className="p-2.5 bg-emerald-950/60 border border-emerald-800 rounded text-emerald-300 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{settleSuccess}</span>
                </div>
              )}

              {/* Farmer and voucher summary */}
              <div className="p-3 bg-slate-800/60 rounded-lg text-xs space-y-1.5 border border-slate-700/60 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-400">Farmer:</span>
                  <span className="font-bold text-white">{settlingPurchase.farmerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Voucher No:</span>
                  <span className="text-slate-200">{settlingPurchase.invoiceNo}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Remaining Balance Owed:</span>
                  <span className="text-amber-400 font-bold">{formatCurrency(settlingPurchase.unpaidPayableToFarmer)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Payment Amount to Settle (Rs.) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  max={settlingPurchase.unpaidPayableToFarmer}
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Pay from Money Location *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSettleMode('CASH_DRAWER');
                      setSettleError(null);
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      settleMode === 'CASH_DRAWER'
                        ? 'bg-emerald-600 border-emerald-500 text-white font-bold shadow-sm'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div>Drawer</div>
                    <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${settleMode === 'CASH_DRAWER' ? 'text-emerald-100' : 'text-slate-400'}`}>
                      {formatCurrency(drawerCash)}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSettleMode('BANK_UPI');
                      setSettleError(null);
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      settleMode === 'BANK_UPI'
                        ? 'bg-blue-600 border-blue-500 text-white font-bold shadow-sm'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div>Bank Account</div>
                    <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${settleMode === 'BANK_UPI' ? 'text-blue-100' : 'text-slate-400'}`}>
                      {formatCurrency(bankBalance)}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSettleMode('WALLET');
                      setSettleError(null);
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                      settleMode === 'WALLET'
                        ? 'bg-violet-600 border-violet-500 text-white font-bold shadow-sm'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div>Wallet</div>
                    <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${settleMode === 'WALLET' ? 'text-violet-100' : 'text-slate-400'}`}>
                      {formatCurrency(walletBalance)}
                    </div>
                  </button>
                </div>
                {typeof settleAmount === 'number' &&
                  settleAmount > 0 &&
                  settleAmount >
                    (settleMode === 'CASH_DRAWER'
                      ? drawerCash
                      : settleMode === 'BANK_UPI'
                      ? bankBalance
                      : walletBalance) && (
                    <p className="text-[11px] text-amber-300 mt-1.5">
                      Insufficient balance in{' '}
                      {settleMode === 'CASH_DRAWER'
                        ? 'Drawer'
                        : settleMode === 'BANK_UPI'
                        ? 'Bank Account'
                        : 'Wallet'}{' '}
                      for {formatCurrency(settleAmount)}. Choose another money location or reduce the amount.
                    </p>
                  )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Settlement Notes / Memo (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Paid in cash at shop morning session"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setSettlingPurchase(null)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  Confirm Payout
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shrinkage Modal */}
      {isShrinkageModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Droplets className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-white text-base">Log Moisture Shrinkage</h3>
              </div>
              <button
                onClick={() => setIsShrinkageModalOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleShrinkageSubmit} className="mt-4 space-y-4">
              {shrinkageError && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded text-rose-300 text-xs">
                  {shrinkageError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Chilli Variety *
                </label>
                <select
                  value={selectedVarietyId}
                  onChange={(e) => setSelectedVarietyId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  {varieties.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} (Current: {v.netKgInStock} kg)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Weight Lost (kg) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0.5"
                  required
                  placeholder="e.g. 25"
                  value={lostKg}
                  onChange={(e) => setLostKg(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Reason for Weight Drop
                </label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  <option value="DRYING_MOISTURE_LOSS">Fresh Green Transpiration & Weight Drop</option>
                  <option value="STORAGE_INSPECTION">Storage Scale Recalibration</option>
                  <option value="HANDLING_DAMAGE">Handling & Packing Drop</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Audit Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Weighed green sack stack after 2 days storage in warehouse"
                  value={shrinkageNotes}
                  onChange={(e) => setShrinkageNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsShrinkageModalOpen(false)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  Adjust Physical Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <StockTileActionModal
        tile={selectedStockTile}
        onClose={() => setSelectedStockTile(null)}
      />
    </div>
  );
};
