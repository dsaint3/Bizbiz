import React, { useState, useMemo, useRef } from 'react';
import { useChili } from '../context/ChiliContext';
import { FarmerPurchase, ShrinkageLog } from '../types';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { buildCropStockCards, classifyStockItemKind, CropStockCardGroup, StockTileItem } from '../utils/stockDisplay';
import { exportWarehouseStockCSV, exportFarmerPurchasesCSV } from '../utils/exportData';
import { StockTileActionModal } from './StockTileActionModal';
import { EditEntryModal, EditableLedgerEntry } from './EditEntryModal';
import { handleFocusCenterScroll, scrollElementIntoCenter } from '../utils/scrollHelpers';
import {
  channelToLocation,
  computeLoanCoveredPaymentSplit,
  getOwnCashAtLocation,
  roundMoney,
} from '../utils/treasuryMath';
import { Plus, Trash2 } from 'lucide-react';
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
  Pencil,
} from 'lucide-react';

export const WarehouseStockView: React.FC = () => {
  const {
    varieties,
    stockLots,
    shrinkageLogs,
    farmerPurchases,
    totalFarmerPayables,
    recordMultiShrinkage,
    settleFarmerPayment,
    inventoryValue,
    totalBagsInStock,
    totalKgInStock,
    drawerCash,
    bankBalance,
    walletBalance,
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    todayDate,
  } = useChili();

  const [shrinkageVarietyFilter, setShrinkageVarietyFilter] = useState<string>('ALL');
  const [shrinkageSearch, setShrinkageSearch] = useState<string>('');
  const [selectedStockTile, setSelectedStockTile] = useState<StockTileItem | null>(null);
  const [expandedCrops, setExpandedCrops] = useState<Record<string, boolean>>({});

  // Multi-crop Shrinkage modal state
  interface ShrinkageDraftRow {
    rowId: string;
    varietyId: string;
    lostKgInput: string;
    reason: 'DRYING_MOISTURE_LOSS' | 'STORAGE_INSPECTION' | 'HANDLING_DAMAGE';
    notes: string;
  }
  const [isShrinkageModalOpen, setIsShrinkageModalOpen] = useState(false);
  const [shrinkageRows, setShrinkageRows] = useState<ShrinkageDraftRow[]>([]);
  const [shrinkageDate, setShrinkageDate] = useState(todayDate);
  const [shrinkageError, setShrinkageError] = useState<string | null>(null);
  const shrinkRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const shrinkWeightRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Farmer purchase filter & settlement modal
  const [purchaseFilter, setPurchaseFilter] = useState<'ALL' | 'UNPAID' | 'PAID'>('ALL');
  const [purchaseSearch, setPurchaseSearch] = useState<string>('');
  const [settlingPurchase, setSettlingPurchase] = useState<FarmerPurchase | null>(null);
  const [settleAmount, setSettleAmount] = useState<string>('');
  const [settleMode, setSettleMode] = useState<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | ''>('');
  const [settleCoverFromLoan, setSettleCoverFromLoan] = useState(false);
  const [settlePayFullyFromLoan, setSettlePayFullyFromLoan] = useState(false);
  const [settleNotes, setSettleNotes] = useState('');
  const [settleError, setSettleError] = useState<string | null>(null);
  const [settleSuccess, setSettleSuccess] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<EditableLedgerEntry | null>(null);
  const [editFeedback, setEditFeedback] = useState<string | null>(null);

  const primaryChilliVarieties = useMemo(() => {
    const list = varieties.filter((v) => classifyStockItemKind(v.id, v.name) !== 'OTHER');
    return list.sort((a, b) => {
      const ka = classifyStockItemKind(a.id, a.name);
      const kb = classifyStockItemKind(b.id, b.name);
      if (ka === 'WANNI' && kb !== 'WANNI') return -1;
      if (kb === 'WANNI' && ka !== 'WANNI') return 1;
      return a.name.localeCompare(b.name);
    });
  }, [varieties]);

  const otherProduceVarieties = useMemo(
    () => varieties.filter((v) => classifyStockItemKind(v.id, v.name) === 'OTHER'),
    [varieties]
  );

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

  const createShrinkRow = (varietyId: string): ShrinkageDraftRow => ({
    rowId: `shr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    varietyId,
    lostKgInput: '',
    reason: 'DRYING_MOISTURE_LOSS',
    notes: '',
  });

  const openMultiShrinkageModal = () => {
    const firstWithStock =
      varieties.find((v) => v.netKgInStock > 0)?.id || varieties[0]?.id || '';
    setShrinkageRows([createShrinkRow(firstWithStock)]);
    setShrinkageDate(todayDate);
    setShrinkageError(null);
    setIsShrinkageModalOpen(true);
  };

  const updateShrinkRow = (rowId: string, patch: Partial<ShrinkageDraftRow>) => {
    setShrinkageError(null);
    setShrinkageRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  const handleSelectShrinkVariety = (rowId: string, varietyId: string) => {
    updateShrinkRow(rowId, { varietyId });
    window.setTimeout(() => {
      const input = shrinkWeightRefs.current[rowId];
      if (input) {
        input.focus();
        scrollElementIntoCenter(input, 40);
      }
    }, 30);
  };

  const handleAddShrinkRow = () => {
    const usedIds = new Set(shrinkageRows.map((r) => r.varietyId));
    const nextVar =
      varieties.find((v) => v.netKgInStock > 0 && !usedIds.has(v.id)) ||
      varieties.find((v) => v.netKgInStock > 0) ||
      varieties[0];
    if (!nextVar) return;
    const nextRow = createShrinkRow(nextVar.id);
    setShrinkageRows((prev) => [...prev, nextRow]);
    window.setTimeout(() => {
      const rowEl = shrinkRowRefs.current[nextRow.rowId];
      if (rowEl) {
        scrollElementIntoCenter(rowEl, 40);
      }
      shrinkWeightRefs.current[nextRow.rowId]?.focus();
    }, 60);
  };

  const handleRemoveShrinkRow = (rowId: string) => {
    setShrinkageRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.rowId !== rowId)));
  };

  const handleShrinkageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShrinkageError(null);

    if (shrinkageRows.length === 0) {
      setShrinkageError('Add at least one crop item to log moisture loss.');
      return;
    }

    const parsedItems: Array<{
      varietyId: string;
      lostKg: number;
      reason: ShrinkageLog['reason'];
      notes?: string;
    }> = [];

    const requestedByVar = new Map<string, number>();

    for (let i = 0; i < shrinkageRows.length; i += 1) {
      const row = shrinkageRows[i];
      const kg = Math.round((parseFloat(row.lostKgInput) || 0) * 1000) / 1000;
      if (!Number.isFinite(kg) || kg <= 0) {
        setShrinkageError(`Item #${i + 1}: Please enter weight lost (kg) greater than zero.`);
        return;
      }
      requestedByVar.set(row.varietyId, (requestedByVar.get(row.varietyId) || 0) + kg);
      parsedItems.push({
        varietyId: row.varietyId,
        lostKg: kg,
        reason: row.reason,
        notes: row.notes.trim() || undefined,
      });
    }

    for (const [vid, totalReq] of requestedByVar.entries()) {
      const v = varieties.find((item) => item.id === vid);
      if (!v) {
        setShrinkageError('Selected variety not found.');
        return;
      }
      if (totalReq > v.netKgInStock + 0.0005) {
        setShrinkageError(
          `Cannot deduct ${formatWeight(totalReq)} of ${v.name}; only ${formatWeight(v.netKgInStock)} available in stock.`
        );
        return;
      }
    }

    const res = recordMultiShrinkage({
      items: parsedItems,
      date: shrinkageDate || todayDate,
    });

    if (!res.success) {
      setShrinkageError(res.message);
    } else {
      setIsShrinkageModalOpen(false);
      setShrinkageRows([]);
      setEditFeedback(res.message);
    }
  };

  const handleOpenSettleModal = (purchase: FarmerPurchase) => {
    setSettlingPurchase(purchase);
    setSettleAmount(String(purchase.unpaidPayableToFarmer || 0));
    setSettleMode('');
    setSettleCoverFromLoan(false);
    setSettlePayFullyFromLoan(false);
    setSettleNotes('');
    setSettleError(null);
    setSettleSuccess(null);
  };

  const handleSettleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingPurchase) return;
    setSettleError(null);

    const amt = roundMoney(parseFloat(settleAmount) || 0);
    if (amt <= 0) {
      setSettleError('Please enter a valid payment amount');
      return;
    }

    if (!settleMode) {
      setSettleError('Please select a money location (Drawer, Bank Account, or Wallet) first.');
      return;
    }

    const res = settleFarmerPayment(settlingPurchase.id, amt, settleMode, settleNotes, {
      coverShortfallFromLoan: settleCoverFromLoan,
      payFullyFromLoan: settlePayFullyFromLoan,
    });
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
                            {(batch.purchaseDate || (batch.batchCount && batch.batchCount > 1)) && (
                              <div className="text-[11px] font-mono text-slate-400">
                                {batch.batchCount && batch.batchCount > 1
                                  ? `${batch.batchCount} purchases combined${
                                      batch.purchaseDate ? ` · Oldest ${batch.purchaseDate}` : ''
                                    }`
                                  : batch.purchaseDate}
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
          data-testid="open-shrinkage-modal-btn"
          onClick={openMultiShrinkageModal}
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

        {editFeedback && (
          <div
            role="status"
            className="bg-emerald-950/60 border border-emerald-700/70 rounded-xl px-3.5 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{editFeedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setEditFeedback(null)}
              aria-label="Dismiss update notification"
              className="text-emerald-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {filteredPurchases.length === 0 ? (
          <div className="p-6 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-lg">
            No farmer purchases found matching your search.
          </div>
        ) : (
          <div data-testid="stock-purchases-card-list" className="space-y-2.5">
            {filteredPurchases.map((p) => {
              const isOpening = Boolean(p.isOpeningBaseline);
              const unpaid = p.unpaidPayableToFarmer || 0;
              const paid = p.netCashPaidToFarmer || 0;
              const hasPayable = unpaid > 0;
              const statusLabel = !hasPayable ? 'Paid' : paid > 0 ? 'Partial' : 'Pay Later';
              const statusBadgeClass = !hasPayable
                ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70'
                : 'bg-amber-950/70 text-amber-300 border-amber-700/70';

              return (
                <div
                  key={p.id}
                  data-testid="stock-purchase-card"
                  className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 sm:p-3.5 space-y-2"
                >
                  {/* Top row: Bold Farmer Name + Item/Variety & Weight on left; Bold Total + Status badge on right */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-white leading-snug break-words">
                          {p.farmerName}
                        </span>
                        {isOpening && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[10px] font-bold text-amber-300 whitespace-nowrap">
                            Opening Payable
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-amber-300 mt-0.5">
                        {isOpening ? (
                          <span>
                            Opening Supplier Payable
                            {p.notes ? (
                              <span className="text-slate-400 font-normal"> · {p.notes}</span>
                            ) : null}
                          </span>
                        ) : (
                          <>
                            {p.varietyName} · {formatWeight(p.netWeightKg)}
                            {p.bagsCount > 0 ? (
                              <span className="text-slate-400 font-normal"> · {p.bagsCount} sacks</span>
                            ) : null}
                          </>
                        )}
                      </div>
                      {(p.village || p.phone) && (
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                          {p.village || 'Local'}
                          {p.phone ? ` · ${p.phone}` : ''}
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0 space-y-1">
                      <div className="text-sm sm:text-base font-bold font-mono text-white tabular-nums whitespace-nowrap">
                        {formatCurrency(p.totalGrossAmount)}
                      </div>
                      <span
                        className={`inline-block text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded border whitespace-nowrap ${statusBadgeClass}`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                  </div>

                  {hasPayable && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono bg-amber-950/30 border border-amber-900/50 rounded-lg px-2.5 py-1.5">
                      <span className="text-amber-300 font-semibold">
                        Due: {formatCurrency(unpaid)}
                      </span>
                      <span className="text-slate-400">
                        {paid > 0 ? `Paid ${formatCurrency(paid)} · ` : ''}Due {p.paymentDueDate}
                      </span>
                    </div>
                  )}

                  {/* Bottom row: Voucher/Date + Rate/kg on left; Settle Pay Later & Edit on right */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70">
                    <div className="text-[11px] font-mono text-slate-400">
                      {isOpening
                        ? `${p.invoiceNo} · ${p.date}`
                        : `${p.invoiceNo} · ${p.date} · Rs. ${p.ratePerKg.toLocaleString('en-LK')}/kg`}
                    </div>

                    <div className="flex items-center gap-1.5 ml-auto">
                      {hasPayable && (
                        <button
                          type="button"
                          onClick={() => handleOpenSettleModal(p)}
                          className="min-h-[34px] px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-sm"
                        >
                          Settle Pay Later
                        </button>
                      )}
                      {!isOpening && (
                        <button
                          type="button"
                          onClick={() => setEditingEntry({ kind: 'PURCHASE', purchase: p })}
                          aria-label={`Edit purchase ${p.invoiceNo}`}
                          className="min-h-[34px] px-2.5 py-1 bg-slate-800 hover:bg-emerald-600/20 text-emerald-300 border border-emerald-700/60 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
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
          <div data-testid="shrinkage-card-list" className="space-y-2.5">
            {filteredShrinkageLogs.map((log) => (
              <div
                key={log.id}
                data-testid="shrinkage-log-card"
                className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 sm:p-3.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white">{log.varietyName}</div>
                    <div className="text-xs text-slate-400">
                      {log.reason === 'DRYING_MOISTURE_LOSS' && 'Fresh Transpiration Moisture Loss'}
                      {log.reason === 'STORAGE_INSPECTION' && 'Storage Scale Recalibration'}
                      {log.reason === 'HANDLING_DAMAGE' && 'Handling & Packaging Drop'}
                      {log.reason === 'SPOILAGE_LOSS' && 'Spoilage Loss (Batch Write-Off)'}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <div className="text-sm font-bold text-amber-400 tabular-nums whitespace-nowrap">
                      -{formatWeight(log.lostKg)}
                    </div>
                    <div className="text-xs text-rose-400 tabular-nums whitespace-nowrap">
                      -{formatCurrency(log.estimatedCostLoss)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70 text-[11px]">
                  <span className="font-mono text-slate-400">{log.date}</span>
                  <span className="text-slate-400 italic break-words">{log.notes || '—'}</span>
                </div>
              </div>
            ))}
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

            <form
              onSubmit={handleSettleSubmit}
              onFocusCapture={handleFocusCenterScroll}
              className="mt-4 space-y-4"
            >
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
                  min="0"
                  step="any"
                  max={settlingPurchase.unpaidPayableToFarmer}
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Pay from Money Location *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  {([
                    {
                      mode: 'CASH_DRAWER' as const,
                      loc: 'DRAWER' as const,
                      label: 'Drawer',
                      total: drawerCash,
                      activeCls: 'bg-emerald-600 border-emerald-500 text-white font-bold shadow-sm',
                      subCls: 'text-emerald-100',
                    },
                    {
                      mode: 'BANK_UPI' as const,
                      loc: 'BANK' as const,
                      label: 'Bank Account',
                      total: bankBalance,
                      activeCls: 'bg-blue-600 border-blue-500 text-white font-bold shadow-sm',
                      subCls: 'text-blue-100',
                    },
                    {
                      mode: 'WALLET' as const,
                      loc: 'WALLET' as const,
                      label: 'Wallet',
                      total: walletBalance,
                      activeCls: 'bg-violet-600 border-violet-500 text-white font-bold shadow-sm',
                      subCls: 'text-violet-100',
                    },
                  ]).map((item) => {
                    const selected = settleMode === item.mode;
                    const loanBal = loanCashByLocation[item.loc] || 0;
                    const advBal = buyerAdvanceCashByLocation[item.loc] || 0;
                    const ownBal = getOwnCashAtLocation(item.total, loanBal, advBal);
                    return (
                      <button
                        key={item.mode}
                        type="button"
                        data-testid={`settle-location-${item.loc}`}
                        onClick={() => {
                          setSettleMode(item.mode);
                          setSettleCoverFromLoan(false);
                          setSettlePayFullyFromLoan(false);
                          setSettleError(null);
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          selected
                            ? item.activeCls
                            : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div>{item.label}</div>
                        <div className={`text-[10px] font-mono tabular-nums mt-0.5 ${selected ? item.subCls : 'text-slate-400'}`}>
                          {formatCurrency(item.total)}
                        </div>
                        {loanBal > 0 && (
                          <div className="text-[9px] font-mono tabular-nums mt-0.5 text-amber-200">
                            Own {formatCurrency(ownBal)} · Loan (Unused) {formatCurrency(loanBal)}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {!settleMode && (
                  <p className="text-[11px] text-amber-300 mt-1.5">
                    Select Drawer, Bank Account, or Wallet explicitly before confirming payout.
                  </p>
                )}

                {settleMode && (() => {
                  const parsedSettleAmt = roundMoney(parseFloat(settleAmount) || 0);
                  const loc = channelToLocation(settleMode);
                  const totalBal =
                    loc === 'DRAWER' ? drawerCash : loc === 'BANK' ? bankBalance : walletBalance;
                  const loanBal = loanCashByLocation[loc] || 0;
                  const advBal = buyerAdvanceCashByLocation[loc] || 0;
                  const ownBal = getOwnCashAtLocation(totalBal, loanBal, advBal);
                  const split = computeLoanCoveredPaymentSplit({
                    locationLabel: loc === 'DRAWER' ? 'Drawer' : loc === 'BANK' ? 'Bank Account' : 'Wallet',
                    amount: parsedSettleAmt,
                    ownCash: ownBal,
                    loanCash: loanBal,
                    coverShortfallFromLoan: settleCoverFromLoan,
                    payFullyFromLoan: settlePayFullyFromLoan,
                  });
                  const isTotalInsufficient = !split.ok && !split.needsLoanCoverPrompt;

                  if (parsedSettleAmt <= 0) return null;

                  if (isTotalInsufficient) {
                    return (
                      <p className="text-[11px] text-rose-300 mt-1.5 font-medium">
                        Insufficient funds in {loc === 'DRAWER' ? 'Drawer' : loc === 'BANK' ? 'Bank Account' : 'Wallet'} (Own Cash: {formatCurrency(ownBal)}, Loan Money: {formatCurrency(loanBal)}, Total: {formatCurrency(totalBal)}).
                      </p>
                    );
                  }

                  const hasSettleShortfall =
                    loanBal > 0 && !isTotalInsufficient && parsedSettleAmt > ownBal + 0.005;
                  const settleShortfallAmt = roundMoney(Math.max(0, parsedSettleAmt - ownBal));

                  if (loanBal > 0 && (hasSettleShortfall || loanBal + 0.005 >= parsedSettleAmt)) {
                    return (
                      <div
                        data-testid="settle-loan-cover-box"
                        className="mt-2 p-2.5 rounded-lg bg-amber-950/35 border border-amber-700/50 space-y-1.5 text-[11px]"
                      >
                        <div className="text-amber-200 font-mono">
                          Own Cash: {formatCurrency(ownBal)} · Loan Money (Unused / Available): {formatCurrency(loanBal)}
                        </div>
                        {hasSettleShortfall && (
                          <label className="flex items-start gap-2 cursor-pointer text-amber-100">
                            <input
                              type="checkbox"
                              data-testid="settle-cover-from-loan-checkbox"
                              checked={settleCoverFromLoan}
                              onChange={(e) => {
                                setSettleCoverFromLoan(e.target.checked);
                                if (e.target.checked) setSettlePayFullyFromLoan(false);
                              }}
                              className="mt-0.5 accent-amber-500"
                            />
                            <span>
                              Cover remaining <strong className="font-mono">{formatCurrency(settleShortfallAmt)}</strong> shortfall from Loan Money
                            </span>
                          </label>
                        )}
                        {loanBal + 0.005 >= parsedSettleAmt && (
                          <label className="flex items-start gap-2 cursor-pointer text-amber-200">
                            <input
                              type="checkbox"
                              data-testid="settle-pay-fully-loan-checkbox"
                              checked={settlePayFullyFromLoan}
                              onChange={(e) => {
                                setSettlePayFullyFromLoan(e.target.checked);
                                if (e.target.checked) setSettleCoverFromLoan(false);
                              }}
                              className="mt-0.5 accent-amber-500"
                            />
                            <span>
                              Pay full <strong className="font-mono">{formatCurrency(parsedSettleAmt)}</strong> from Loan Money
                            </span>
                          </label>
                        )}
                      </div>
                    );
                  }

                  return null;
                })()}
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

              {(() => {
                const parsedSettleAmt = roundMoney(parseFloat(settleAmount) || 0);
                const loc = settleMode ? channelToLocation(settleMode) : null;
                const totalBal =
                  loc === 'DRAWER'
                    ? drawerCash
                    : loc === 'BANK'
                    ? bankBalance
                    : loc === 'WALLET'
                    ? walletBalance
                    : 0;
                const loanBal = loc ? loanCashByLocation[loc] || 0 : 0;
                const advBal = loc ? buyerAdvanceCashByLocation[loc] || 0 : 0;
                const ownBal = loc ? getOwnCashAtLocation(totalBal, loanBal, advBal) : 0;
                const split = loc
                  ? computeLoanCoveredPaymentSplit({
                      locationLabel: loc === 'DRAWER' ? 'Drawer' : loc === 'BANK' ? 'Bank Account' : 'Wallet',
                      amount: parsedSettleAmt,
                      ownCash: ownBal,
                      loanCash: loanBal,
                      coverShortfallFromLoan: settleCoverFromLoan,
                      payFullyFromLoan: settlePayFullyFromLoan,
                    })
                  : null;
                const submitDisabled =
                  !settleMode ||
                  parsedSettleAmt <= 0 ||
                  Boolean(split && !split.ok && !split.needsLoanCoverPrompt) ||
                  Boolean(split?.needsLoanCoverPrompt && !settleCoverFromLoan && !settlePayFullyFromLoan);

                return (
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
                      disabled={submitDisabled}
                      className={`w-2/3 py-2 rounded-lg text-xs font-bold transition-colors ${
                        submitDisabled
                          ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                      }`}
                    >
                      Confirm Payout
                    </button>
                  </div>
                );
              })()}
            </form>
          </div>
        </div>
      )}

      {/* Multi-Crop Shrinkage / Moisture Loss Modal */}
      {isShrinkageModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start"
          role="dialog"
          aria-modal="true"
          aria-label="Log Moisture Shrinkage"
          data-testid="multi-shrinkage-modal"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full text-slate-100 shadow-2xl my-3 sm:my-6 flex flex-col max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-900/95 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400">
                  <Droplets className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base sm:text-lg">
                    Log Moisture Shrinkage
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Deducts weight &amp; cost loss from stock and Net Profit (never reduces Drawer Cash or Base Capital).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsShrinkageModalOpen(false)}
                aria-label="Close moisture shrinkage modal"
                className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              id="multi-shrinkage-form"
              onSubmit={handleShrinkageSubmit}
              onFocusCapture={handleFocusCenterScroll}
              className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-3"
            >
              {shrinkageError && (
                <div
                  role="alert"
                  className="p-2.5 bg-rose-950/60 border border-rose-800 rounded-lg text-rose-200 text-xs"
                >
                  {shrinkageError}
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Crops to Adjust ({shrinkageRows.length})
                </span>
                <div className="flex items-center gap-2">
                  <label htmlFor="shrinkage-date" className="text-xs text-slate-400">
                    Date
                  </label>
                  <input
                    id="shrinkage-date"
                    type="date"
                    required
                    value={shrinkageDate}
                    onChange={(e) => setShrinkageDate(e.target.value)}
                    className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div className="space-y-3">
                {shrinkageRows.map((row, idx) => {
                  const activeVar =
                    varieties.find((v) => v.id === row.varietyId) || varieties[0];
                  const isOtherSelected = Boolean(
                    activeVar && classifyStockItemKind(activeVar.id, activeVar.name) === 'OTHER'
                  );
                  const dropdownValue =
                    isOtherSelected && activeVar ? activeVar.id : '__OTHER_PLACEHOLDER__';
                  const priorRequested = shrinkageRows
                    .slice(0, idx)
                    .filter((r) => r.varietyId === row.varietyId)
                    .reduce((acc, r) => acc + (parseFloat(r.lostKgInput) || 0), 0);
                  const remainingAvail = Math.max(
                    0,
                    (activeVar?.netKgInStock || 0) - priorRequested
                  );
                  const enteredKg = parseFloat(row.lostKgInput) || 0;
                  const isOverStock = enteredKg > remainingAvail + 0.0005;

                  return (
                    <React.Fragment key={row.rowId}>
                      {idx > 0 && (
                        <hr className="border-0 border-t-2 border-solid border-slate-500 my-4" />
                      )}
                      <div
                        ref={(el) => {
                          shrinkRowRefs.current[row.rowId] = el;
                        }}
                        data-testid={`shrinkage-cart-row-${idx}`}
                        className={`${
                          idx % 2 === 0 ? 'bg-slate-900/95' : 'bg-slate-950/90'
                        } border rounded-xl p-3 sm:p-3.5 space-y-3 ${
                          isOverStock ? 'border-rose-500/80' : 'border-slate-800'
                        }`}
                      >
                        {/* Foreground Header */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 shrink-0">
                              Item #{idx + 1}
                            </span>
                            <span
                              data-testid={`shrink-row-active-crop-${idx}`}
                              className="text-lg font-extrabold text-white tracking-tight truncate"
                            >
                              {activeVar?.name || 'Select Crop'}
                            </span>
                            {activeVar && (
                              <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                                ({formatWeight(remainingAvail)} left)
                              </span>
                            )}
                          </div>

                          {shrinkageRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveShrinkRow(row.rowId)}
                              aria-label={`Remove moisture row ${idx + 1}`}
                              data-testid={`shrink-remove-row-${idx}`}
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-slate-800/80 hover:bg-rose-950/70 border border-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {/* Quick-Tap Wanni / MICH Pills + Other Produce Dropdown */}
                        <div className="flex flex-wrap items-center gap-2">
                          {primaryChilliVarieties.map((v) => {
                            const isSelected = activeVar?.id === v.id;
                            const hasStock = v.netKgInStock > 0;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                disabled={!hasStock}
                                data-testid={`shrink-row-pill-${idx}-${v.name.toLowerCase()}`}
                                onClick={() => handleSelectShrinkVariety(row.rowId, v.id)}
                                className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-sm font-extrabold transition-colors flex items-center gap-1.5 ${
                                  !hasStock
                                    ? 'bg-slate-900/50 border-slate-800 text-slate-600 cursor-not-allowed'
                                    : isSelected
                                    ? 'bg-white text-slate-950 border-white shadow-sm cursor-pointer'
                                    : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-500 cursor-pointer'
                                }`}
                              >
                                <span>{v.name}</span>
                                <span
                                  className={`text-[11px] font-mono tabular-nums ${
                                    !hasStock
                                      ? 'text-slate-600'
                                      : isSelected
                                      ? 'text-slate-700'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {formatWeight(v.netKgInStock)}
                                </span>
                              </button>
                            );
                          })}

                          <div className="flex-1 min-w-[140px]">
                            <select
                              aria-label={`Shrinkage item ${idx + 1} other produce`}
                              data-testid={`shrink-row-other-${idx}`}
                              value={dropdownValue}
                              onChange={(e) => handleSelectShrinkVariety(row.rowId, e.target.value)}
                              className={`w-full min-h-[40px] px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-bold cursor-pointer focus:outline-none focus:border-white ${
                                isOtherSelected
                                  ? 'bg-slate-800 border-amber-400/80 text-white'
                                  : 'bg-slate-900 border-slate-700 text-slate-300'
                              }`}
                            >
                              <option value="__OTHER_PLACEHOLDER__" disabled>
                                Other Produce...
                              </option>
                              {otherProduceVarieties.length === 0 ? (
                                <option value="__NONE__" disabled>
                                  No other produce in stock
                                </option>
                              ) : (
                                otherProduceVarieties.map((v) => (
                                  <option
                                    key={v.id}
                                    value={v.id}
                                    disabled={v.netKgInStock <= 0}
                                  >
                                    {v.name} — {formatWeight(v.netKgInStock)}
                                  </option>
                                ))
                              )}
                            </select>
                          </div>
                        </div>

                        {/* Lost Weight + Reason */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                          <div>
                            <label
                              htmlFor={`shrink-weight-${row.rowId}`}
                              className="block text-xs font-bold text-white mb-1"
                            >
                              Weight Lost (kg) *
                            </label>
                            <input
                              ref={(el) => {
                                shrinkWeightRefs.current[row.rowId] = el;
                              }}
                              id={`shrink-weight-${row.rowId}`}
                              data-testid={`shrink-row-weight-${idx}`}
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min="0"
                              required
                              placeholder="0"
                              value={row.lostKgInput}
                              onChange={(e) =>
                                updateShrinkRow(row.rowId, { lostKgInput: e.target.value })
                              }
                              className={`w-full px-3 py-2 bg-slate-900 border-2 rounded-lg text-xl font-mono font-extrabold text-white tabular-nums focus:outline-none ${
                                isOverStock
                                  ? 'border-rose-500 focus:border-rose-400'
                                  : 'border-slate-600 focus:border-white'
                              }`}
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-slate-300 mb-1">
                              Reason
                            </label>
                            <select
                              aria-label={`Shrinkage item ${idx + 1} reason`}
                              value={row.reason}
                              onChange={(e) =>
                                updateShrinkRow(row.rowId, {
                                  reason: e.target.value as
                                    | 'DRYING_MOISTURE_LOSS'
                                    | 'STORAGE_INSPECTION'
                                    | 'HANDLING_DAMAGE',
                                })
                              }
                              className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                            >
                              <option value="DRYING_MOISTURE_LOSS">
                                Fresh Green Transpiration &amp; Weight Drop
                              </option>
                              <option value="STORAGE_INSPECTION">
                                Storage Scale Recalibration
                              </option>
                              <option value="HANDLING_DAMAGE">Handling &amp; Packing Drop</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <input
                            type="text"
                            placeholder="Audit note (optional)"
                            value={row.notes}
                            onChange={(e) => updateShrinkRow(row.rowId, { notes: e.target.value })}
                            className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-slate-600"
                          />
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}

                <hr className="border-0 border-t-2 border-solid border-slate-500 my-4" />

                <button
                  type="button"
                  data-testid="shrink-add-item-btn"
                  onClick={handleAddShrinkRow}
                  className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-700 hover:border-slate-500 bg-slate-950/60 hover:bg-slate-800/70 text-sm font-bold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-slate-300" />
                  <span>Add Item</span>
                </button>
              </div>
            </form>

            {/* Sticky Footer */}
            <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-900/95 flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setIsShrinkageModalOpen(false)}
                className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="multi-shrinkage-form"
                data-testid="shrink-submit-btn"
                className="w-2/3 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer shadow"
              >
                Adjust Physical Stock ({shrinkageRows.length}{' '}
                {shrinkageRows.length === 1 ? 'Item' : 'Items'})
              </button>
            </div>
          </div>
        </div>
      )}

      <StockTileActionModal
        tile={selectedStockTile}
        onClose={() => setSelectedStockTile(null)}
      />

      <EditEntryModal
        isOpen={Boolean(editingEntry)}
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSaved={(msg) => setEditFeedback(msg)}
      />
    </div>
  );
};
