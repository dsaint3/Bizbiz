import React, { useMemo, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale, FarmerPurchase } from '../types';
import { formatCurrency, formatWeight, getSalePaymentTotals } from '../utils/tradingMath';
import { classifyStockItemKind } from '../utils/stockDisplay';
import { EditEntryModal, EditableLedgerEntry } from './EditEntryModal';
import {
  ClipboardList,
  Search,
  Pencil,
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  CheckCircle2,
  X,
} from 'lucide-react';

interface AllRecordsViewProps {
  onOpenReceipt?: (sale: BuyerSale) => void;
}

type RecordFilterType = 'ALL' | 'PURCHASES' | 'SALES';

interface UnifiedRecordRow {
  uid: string;
  kind: 'PURCHASE' | 'SALE';
  date: string;
  time?: string;
  invoiceNo: string;
  partyName: string;
  varietySummary: string;
  varietyIds: string[];
  description: string;
  weightKg: number;
  bagsCount: number;
  rateSummary: string;
  totalAmount: number;
  statusLabel: string;
  statusTone: 'paid' | 'partial' | 'unpaid';
  purchase?: FarmerPurchase;
  sale?: BuyerSale;
}

export const AllRecordsView: React.FC<AllRecordsViewProps> = ({ onOpenReceipt }) => {
  const { farmerPurchases, buyerSales, varieties, cashTransactions } = useChili();

  const [filterType, setFilterType] = useState<RecordFilterType>('ALL');
  const [varietyFilter, setVarietyFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [editingEntry, setEditingEntry] = useState<EditableLedgerEntry | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const allRecords = useMemo<UnifiedRecordRow[]>(() => {
    const purchaseRows: UnifiedRecordRow[] = farmerPurchases.map((p) => {
      const unpaid = p.unpaidPayableToFarmer || 0;
      const totalVal = p.netCashPaidToFarmer + unpaid;
      const linkedTx = cashTransactions.find(
        (tx) => tx.type === 'FARMER_PAYOUT' && tx.relatedEntityId === p.id
      );
      const purChannel =
        p.netCashPaidToFarmer > 0
          ? linkedTx?.paymentMode === 'WALLET'
            ? 'Wallet'
            : linkedTx?.paymentMode === 'BANK_UPI'
            ? 'Bank'
            : 'Drawer'
          : null;
      const statusTone: UnifiedRecordRow['statusTone'] =
        unpaid <= 0 ? 'paid' : p.netCashPaidToFarmer > 0 ? 'partial' : 'unpaid';
      const statusLabel =
        unpaid <= 0
          ? `Paid${purChannel ? ` · ${purChannel}` : ''}`
          : p.netCashPaidToFarmer > 0
          ? `Paid ${formatCurrency(p.netCashPaidToFarmer)}${purChannel ? ` (${purChannel})` : ''}`
          : `Pay Later (${formatCurrency(unpaid)})`;

      return {
        uid: `purchase-${p.id}`,
        kind: 'PURCHASE',
        date: p.date,
        invoiceNo: p.invoiceNo,
        partyName: p.farmerName,
        varietySummary:
          classifyStockItemKind(p.varietyId, p.varietyName) === 'OTHER'
            ? p.varietyName
            : `${p.varietyName} Green Chilli`,
        varietyIds: [p.varietyId],
        description:
          p.notes ||
          `${p.village || 'Local'} · Paid ${formatCurrency(p.netCashPaidToFarmer)}${
            unpaid > 0 ? ` · Due ${formatCurrency(unpaid)}` : ''
          }`,
        weightKg: p.netWeightKg,
        bagsCount: p.bagsCount || 0,
        rateSummary: `Rs. ${p.ratePerKg.toLocaleString('en-LK')}/kg`,
        totalAmount: totalVal > 0 ? totalVal : p.totalGrossAmount,
        statusLabel,
        statusTone,
        purchase: p,
      };
    });

    const saleRows: UnifiedRecordRow[] = buyerSales.map((s) => {
      const { totalPaid, remainingCredit, isPaidInFull } = getSalePaymentTotals(s);
      const items =
        s.items && s.items.length > 0
          ? s.items
          : [
              {
                varietyId: s.varietyId,
                varietyName: s.varietyName,
                bagsCount: s.bagsCount,
                netWeightKg: s.netWeightKg,
                ratePerKg: s.ratePerKg,
                costBasisPerKg: s.costBasisPerKg,
                lineTotal: s.totalAmount,
                lineGrossProfit: s.grossProfit,
              },
            ];

      const varietyNames = Array.from(new Set(items.map((it) => it.varietyName))).join(' + ');
      const rateSummary =
        items.length > 1
          ? `${items.length} lines`
          : `Rs. ${(items[0]?.ratePerKg || s.ratePerKg).toLocaleString('en-LK')}/kg`;

      const linkedSaleTx = cashTransactions.find(
        (tx) => tx.type === 'BUYER_CASH_SALE' && tx.relatedEntityId === s.id
      );
      const rawPayMode =
        s.paymentHistory && s.paymentHistory.length > 0
          ? s.paymentHistory[0].paymentMode
          : linkedSaleTx?.paymentMode === 'WALLET'
          ? 'WALLET'
          : linkedSaleTx?.paymentMode === 'BANK_UPI'
          ? 'BANK_UPI'
          : 'CASH';
      const saleChannel =
        totalPaid > 0
          ? rawPayMode === 'WALLET'
            ? 'Wallet'
            : rawPayMode === 'BANK_UPI'
            ? 'Bank'
            : 'Drawer'
          : null;

      const statusTone: UnifiedRecordRow['statusTone'] = isPaidInFull
        ? 'paid'
        : totalPaid > 0
        ? 'partial'
        : 'unpaid';
      const statusLabel = isPaidInFull
        ? `Settled${saleChannel ? ` · ${saleChannel}` : ''}`
        : totalPaid > 0
        ? `Credit ${formatCurrency(remainingCredit)}${saleChannel ? ` (${saleChannel})` : ''}`
        : `Credit ${formatCurrency(remainingCredit)}`;

      return {
        uid: `sale-${s.id}`,
        kind: 'SALE',
        date: s.date,
        invoiceNo: s.invoiceNo,
        partyName: s.buyerName,
        varietySummary: `${varietyNames} Sale`,
        varietyIds: items.map((it) => it.varietyId),
        description:
          s.notes ||
          `${items
            .map((it) => `${it.varietyName} ${formatWeight(it.netWeightKg)} @ Rs.${it.ratePerKg}`)
            .join(', ')}`,
        weightKg: s.netWeightKg,
        bagsCount: s.bagsCount || 0,
        rateSummary,
        totalAmount: s.totalAmount,
        statusLabel,
        statusTone,
        sale: s,
      };
    });

    return [...purchaseRows, ...saleRows].sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.invoiceNo.localeCompare(a.invoiceNo);
    });
  }, [farmerPurchases, buyerSales, cashTransactions]);

  const filteredRecords = useMemo(() => {
    return allRecords.filter((row) => {
      if (filterType === 'PURCHASES' && row.kind !== 'PURCHASE') return false;
      if (filterType === 'SALES' && row.kind !== 'SALE') return false;
      if (varietyFilter !== 'ALL' && !row.varietyIds.includes(varietyFilter)) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const haystack = [
          row.date,
          row.invoiceNo,
          row.partyName,
          row.varietySummary,
          row.description,
          row.kind,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [allRecords, filterType, varietyFilter, searchQuery]);

  const totalPurchaseAmount = useMemo(
    () =>
      allRecords
        .filter((r) => r.kind === 'PURCHASE')
        .reduce((acc, r) => acc + r.totalAmount, 0),
    [allRecords]
  );

  const totalSalesAmount = useMemo(
    () =>
      allRecords
        .filter((r) => r.kind === 'SALE')
        .reduce((acc, r) => acc + r.totalAmount, 0),
    [allRecords]
  );

  const openEditForRow = (row: UnifiedRecordRow) => {
    if (row.kind === 'PURCHASE' && row.purchase) {
      setEditingEntry({ kind: 'PURCHASE', purchase: row.purchase });
    } else if (row.kind === 'SALE' && row.sale) {
      setEditingEntry({ kind: 'SALE', sale: row.sale });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <ClipboardList className="w-6 h-6 text-emerald-400" />
            <span>All Purchase &amp; Sales Records</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Browse every purchase and sale entry on this device. Edit any record to recalculate stock, profit, and balances.
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div
          role="status"
          className="p-3 bg-emerald-950/60 border border-emerald-700/70 rounded-xl text-emerald-200 text-xs flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedbackMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            aria-label="Dismiss edit notification"
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Total Ledger Entries</span>
          <div className="text-2xl font-bold text-white font-mono mt-1 tabular-nums">
            {allRecords.length} Records
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {farmerPurchases.length} Purchases · {buyerSales.length} Sales
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Total Purchases Recorded</span>
          <div className="text-2xl font-bold text-rose-400 font-mono mt-1 tabular-nums">
            {formatCurrency(totalPurchaseAmount)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            Across {farmerPurchases.length} farmer scale vouchers
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Total Sales Recorded</span>
          <div className="text-2xl font-bold text-emerald-400 font-mono mt-1 tabular-nums">
            {formatCurrency(totalSalesAmount)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            Across {buyerSales.length} buyer wholesale invoices
          </span>
        </div>
      </div>

      {/* Filter Toolbar & Scrollable Records Panel */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
        <div className="p-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Type Toggle */}
          <div className="inline-flex bg-slate-950 p-1 rounded-lg border border-slate-800 self-start">
            <button
              type="button"
              onClick={() => setFilterType('ALL')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                filterType === 'ALL'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({allRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('PURCHASES')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                filterType === 'PURCHASES'
                  ? 'bg-red-950/80 text-red-300 border border-red-800/60'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Purchases ({farmerPurchases.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('SALES')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                filterType === 'SALES'
                  ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800/60'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Sales ({buyerSales.length})
            </button>
          </div>

          {/* Search & Variety Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter records by variety"
              value={varietyFilter}
              onChange={(e) => setVarietyFilter(e.target.value)}
              className="bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-2 focus:outline-none"
            >
              <option value="ALL">All Varieties</option>
              {varieties.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} Only
                </option>
              ))}
            </select>

            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search party, date, invoice, notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500 w-full sm:w-64"
              />
            </div>
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            No purchase or sales records match your current filter.
          </div>
        ) : (
          <div className="max-h-[65vh] overflow-y-auto" data-testid="all-records-scroll-container">
            {/* Desktop Table */}
            <table className="hidden md:table w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/95 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0 z-10">
                <tr>
                  <th className="px-4 py-3">Date &amp; Voucher</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Party &amp; Item / Notes</th>
                  <th className="px-4 py-3">Quantity</th>
                  <th className="px-4 py-3">Price / Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredRecords.map((row) => (
                  <tr
                    key={row.uid}
                    data-testid={`record-row-${row.invoiceNo}`}
                    data-record-kind={row.kind}
                    className="hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-4 py-3 font-mono whitespace-nowrap">
                      <div className="font-bold text-white">{row.date}</div>
                      <div className="text-[11px] text-slate-500">#{row.invoiceNo}</div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.kind === 'PURCHASE' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-950/70 text-red-300 border border-red-800/60 text-[11px] font-semibold">
                          <ArrowDownLeft className="w-3 h-3" />
                          <span>Purchase</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-800/60 text-[11px] font-semibold">
                          <ArrowUpRight className="w-3 h-3" />
                          <span>Sale</span>
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3 max-w-xs">
                      <div className="font-semibold text-white">{row.partyName}</div>
                      <div className="text-[11px] text-amber-300 font-medium">
                        {row.varietySummary}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate" title={row.description}>
                        {row.description}
                      </div>
                    </td>

                    <td className="px-4 py-3 font-mono whitespace-nowrap">
                      <div className="text-white font-semibold">{formatWeight(row.weightKg)}</div>
                      {row.bagsCount > 0 && (
                        <div className="text-[11px] text-slate-400">{row.bagsCount} sacks</div>
                      )}
                    </td>

                    <td className="px-4 py-3 font-mono whitespace-nowrap">
                      <div className="font-bold text-white">{formatCurrency(row.totalAmount)}</div>
                      <div className="text-[11px] text-slate-400">{row.rateSummary}</div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold ${
                          row.statusTone === 'paid'
                            ? 'text-emerald-400'
                            : row.statusTone === 'partial'
                            ? 'text-blue-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {row.statusLabel}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {row.kind === 'SALE' && row.sale && onOpenReceipt && (
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(row.sale!)}
                            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Receipt</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditForRow(row)}
                          aria-label={`Edit ${row.kind.toLowerCase()} ${row.invoiceNo}`}
                          className="px-2.5 py-1.5 bg-slate-800 hover:bg-emerald-600/20 text-emerald-300 border border-emerald-700/60 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-800">
              {filteredRecords.map((row) => (
                <div
                  key={row.uid}
                  data-testid={`record-card-${row.invoiceNo}`}
                  data-record-kind={row.kind}
                  className="p-4 space-y-2.5 bg-slate-900/60"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        {row.kind === 'PURCHASE' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-950/70 text-red-300 border border-red-800/60 text-[10px] font-semibold">
                            Purchase
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-800/60 text-[10px] font-semibold">
                            Sale
                          </span>
                        )}
                        <span className="font-mono text-xs text-slate-400">
                          {row.date} · #{row.invoiceNo}
                        </span>
                      </div>
                      <div className="font-bold text-sm text-white mt-1">{row.partyName}</div>
                      <div className="text-xs text-amber-300">{row.varietySummary}</div>
                    </div>

                    <div className="text-right font-mono shrink-0">
                      <div className="font-bold text-sm text-white">
                        {formatCurrency(row.totalAmount)}
                      </div>
                      <div className="text-[11px] text-slate-400">{row.rateSummary}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="font-mono text-slate-200">
                      {formatWeight(row.weightKg)}
                      {row.bagsCount > 0 ? ` · ${row.bagsCount} sacks` : ''}
                    </span>
                    <span
                      className={`font-semibold ${
                        row.statusTone === 'paid'
                          ? 'text-emerald-400'
                          : row.statusTone === 'partial'
                          ? 'text-blue-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {row.statusLabel}
                    </span>
                  </div>

                  {row.description && (
                    <div className="text-[11px] text-slate-400 line-clamp-2">{row.description}</div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {row.kind === 'SALE' && row.sale && onOpenReceipt && (
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(row.sale!)}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Receipt</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditForRow(row)}
                      aria-label={`Edit ${row.kind.toLowerCase()} ${row.invoiceNo}`}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-emerald-600/20 text-emerald-300 border border-emerald-700/60 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Edit Entry Modal */}
      <EditEntryModal
        isOpen={Boolean(editingEntry)}
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSaved={(msg) => setFeedbackMessage(msg)}
      />
    </div>
  );
};
