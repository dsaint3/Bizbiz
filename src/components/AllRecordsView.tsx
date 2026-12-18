import React, { useMemo, useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSale } from '../types';
import { formatCurrency } from '../utils/tradingMath';
import {
  buildUnifiedRecordsFeed,
  filterUnifiedRecords,
  RecordsFilterTab,
  UnifiedRecordEntry,
} from '../utils/recordsFeed';
import { EditEntryModal, EditableLedgerEntry } from './EditEntryModal';
import {
  ClipboardList,
  Search,
  Pencil,
  Trash2,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  FileText,
  CheckCircle2,
  X,
  Receipt,
  Droplets,
  Landmark,
  HandCoins,
  AlertCircle,
} from 'lucide-react';

interface AllRecordsViewProps {
  onOpenReceipt?: (sale: BuyerSale) => void;
}

const FILTER_TABS: Array<{ id: RecordsFilterTab; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'PURCHASES', label: 'Purchases' },
  { id: 'SALES', label: 'Sales' },
  { id: 'EXPENSES', label: 'Expenses' },
  { id: 'MOISTURE_LOSS', label: 'Moisture Loss' },
  { id: 'TRANSFERS', label: 'Transfers' },
  { id: 'CAPITAL', label: 'Capital' },
  { id: 'LOANS', label: 'Loans' },
];

export const AllRecordsView: React.FC<AllRecordsViewProps> = ({ onOpenReceipt }) => {
  const {
    farmerPurchases,
    buyerSales,
    cashTransactions,
    shrinkageLogs,
    moneyTransfers,
    profitPayouts,
    stockLots,
    loans,
    loanMovements,
    lentLoans,
    lentLoanMovements,
    buyerAdvances,
    varieties,
    deleteFarmerPurchase,
    deleteBuyerSale,
    deleteCashExpense,
    deleteShrinkageLog,
    deleteMoneyTransfer,
    deleteCapitalDeposit,
    deleteCapitalWithdrawal,
    deleteBuyerAdvance,
    deleteProfitPayout,
    deleteLoan,
    deleteLoanMovement,
    deleteLentLoan,
  } = useChili();

  const [filterType, setFilterType] = useState<RecordsFilterTab>('ALL');
  const [varietyFilter, setVarietyFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [editingEntry, setEditingEntry] = useState<EditableLedgerEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<UnifiedRecordEntry | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const allRecords = useMemo<UnifiedRecordEntry[]>(() => {
    return buildUnifiedRecordsFeed({
      farmerPurchases,
      buyerSales,
      cashTransactions,
      shrinkageLogs,
      moneyTransfers,
      profitPayouts,
      stockLots,
      loans,
      loanMovements,
      lentLoans,
      lentLoanMovements,
      buyerAdvances,
    });
  }, [
    farmerPurchases,
    buyerSales,
    cashTransactions,
    shrinkageLogs,
    moneyTransfers,
    profitPayouts,
    stockLots,
    loans,
    loanMovements,
    lentLoans,
    lentLoanMovements,
    buyerAdvances,
  ]);

  const tabCounts = useMemo(() => {
    const counts: Record<RecordsFilterTab, number> = {
      ALL: allRecords.length,
      PURCHASES: 0,
      SALES: 0,
      EXPENSES: 0,
      MOISTURE_LOSS: 0,
      TRANSFERS: 0,
      CAPITAL: 0,
      LOANS: 0,
    };
    for (const row of allRecords) {
      if (row.filterGroup !== 'PAYOUT' && row.filterGroup in counts) {
        counts[row.filterGroup as Exclude<RecordsFilterTab, 'ALL'>] += 1;
      }
    }
    return counts;
  }, [allRecords]);

  const filteredRecords = useMemo(() => {
    const base = filterUnifiedRecords(allRecords, filterType, searchQuery);
    if (varietyFilter === 'ALL') return base;
    return base.filter((row) => {
      if (row.kind === 'PURCHASE' && row.purchase) {
        return row.purchase.varietyId === varietyFilter;
      }
      if (row.kind === 'SALE' && row.sale) {
        if (row.sale.items && row.sale.items.length > 0) {
          return row.sale.items.some((it) => it.varietyId === varietyFilter);
        }
        return row.sale.varietyId === varietyFilter;
      }
      if (row.kind === 'MOISTURE_LOSS' && row.shrinkage) {
        return row.shrinkage.varietyId === varietyFilter;
      }
      return false;
    });
  }, [allRecords, filterType, searchQuery, varietyFilter]);

  const totalPurchaseAmount = useMemo(
    () =>
      allRecords
        .filter((r) => r.kind === 'PURCHASE' && !r.purchase?.isOpeningBaseline)
        .reduce((acc, r) => acc + r.amount, 0),
    [allRecords]
  );

  const totalSalesAmount = useMemo(
    () =>
      allRecords
        .filter((r) => r.kind === 'SALE' && !r.sale?.isOpeningBaseline)
        .reduce((acc, r) => acc + r.amount, 0),
    [allRecords]
  );

  const openEditForRow = (row: UnifiedRecordEntry) => {
    setFeedback(null);
    if (row.kind === 'PURCHASE' && row.purchase) {
      setEditingEntry({ kind: 'PURCHASE', purchase: row.purchase });
    } else if (row.kind === 'SALE' && row.sale) {
      setEditingEntry({ kind: 'SALE', sale: row.sale });
    } else if (row.kind === 'OPERATING_EXPENSE' && row.cashTx) {
      setEditingEntry({ kind: 'OPERATING_EXPENSE', expense: row.cashTx });
    } else if (row.kind === 'CAPITAL_IN' && row.cashTx) {
      setEditingEntry({ kind: 'CAPITAL_IN', capitalTx: row.cashTx });
    } else if (row.kind === 'CAPITAL_OUT' && row.cashTx) {
      setEditingEntry({ kind: 'CAPITAL_OUT', capitalOutTx: row.cashTx });
    } else if (row.kind === 'BUYER_ADVANCE_IN') {
      if (row.buyerAdvance) {
        setEditingEntry({ kind: 'BUYER_ADVANCE', buyerAdvance: row.buyerAdvance });
      } else {
        setFeedback({ type: 'error', message: 'Buyer Advance record details could not be found for editing.' });
      }
    } else if (row.kind === 'TRANSFER' && row.transfer) {
      setEditingEntry({ kind: 'TRANSFER', transfer: row.transfer });
    } else if (row.kind === 'MOISTURE_LOSS' && row.shrinkage) {
      setEditingEntry({ kind: 'MOISTURE_LOSS', shrinkage: row.shrinkage });
    } else if (row.kind === 'PROFIT_PAYOUT' && row.payout) {
      setEditingEntry({ kind: 'PROFIT_PAYOUT', payout: row.payout });
    } else if (row.kind === 'LOAN' && row.loan) {
      setEditingEntry({ kind: 'LOAN', loan: row.loan });
    } else if (
      (row.kind === 'LOAN_ALLOCATION' || row.kind === 'LOAN_REPAYMENT') &&
      row.loanMovement
    ) {
      setEditingEntry({ kind: 'LOAN_MOVEMENT', loanMovement: row.loanMovement });
    }
  };

  const handleConfirmDelete = () => {
    if (!deletingEntry) return;
    let res: { success: boolean; message: string } = {
      success: false,
      message: 'Unable to delete record.',
    };

    switch (deletingEntry.kind) {
      case 'PURCHASE':
        res = deleteFarmerPurchase(deletingEntry.entityId);
        break;
      case 'SALE':
        res = deleteBuyerSale(deletingEntry.entityId);
        break;
      case 'OPERATING_EXPENSE':
        res = deleteCashExpense(deletingEntry.entityId);
        break;
      case 'MOISTURE_LOSS':
        res = deleteShrinkageLog(deletingEntry.entityId);
        break;
      case 'TRANSFER':
        res = deleteMoneyTransfer(deletingEntry.entityId);
        break;
      case 'CAPITAL_IN':
        res = deleteCapitalDeposit(deletingEntry.entityId);
        break;
      case 'CAPITAL_OUT':
        res = deleteCapitalWithdrawal(deletingEntry.cashTx?.id || deletingEntry.entityId);
        break;
      case 'BUYER_ADVANCE_IN':
        res = deleteBuyerAdvance(deletingEntry.buyerAdvance?.id || deletingEntry.entityId);
        break;
      case 'PROFIT_PAYOUT':
        res = deleteProfitPayout(deletingEntry.entityId);
        break;
      case 'LOAN':
        res = deleteLoan(deletingEntry.entityId);
        break;
      case 'LOAN_ALLOCATION':
      case 'LOAN_REPAYMENT':
        res = deleteLoanMovement(deletingEntry.entityId);
        break;
      case 'LENT_OUT':
      case 'LENT_REPAYMENT':
      case 'LENT_WRITE_OFF': {
        const lentId =
          deletingEntry.lentLoan?.id ||
          deletingEntry.lentLoanMovement?.lentLoanId ||
          deletingEntry.entityId;
        res = deleteLentLoan(lentId);
        break;
      }
    }

    setDeletingEntry(null);
    setFeedback({
      type: res.success ? 'success' : 'error',
      message: res.message,
    });
  };

  const renderTypeBadge = (row: UnifiedRecordEntry, compact = false) => {
    const baseCls = compact
      ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border'
      : 'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border';

    switch (row.kind) {
      case 'PURCHASE':
        return (
          <span
            className={`${baseCls} ${
              row.purchase?.isOpeningBaseline
                ? 'bg-amber-950/70 text-amber-300 border-amber-800/60'
                : 'bg-red-950/70 text-red-300 border-red-800/60'
            }`}
          >
            <ArrowDownLeft className="w-3 h-3 shrink-0" />
            <span>{row.badgeLabel}</span>
          </span>
        );
      case 'SALE':
        return (
          <span
            className={`${baseCls} ${
              row.sale?.isOpeningBaseline
                ? 'bg-blue-950/70 text-blue-300 border-blue-800/60'
                : 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60'
            }`}
          >
            <ArrowUpRight className="w-3 h-3 shrink-0" />
            <span>{row.badgeLabel}</span>
          </span>
        );
      case 'OPERATING_EXPENSE':
        return (
          <span className={`${baseCls} bg-rose-950/70 text-rose-300 border-rose-800/60`}>
            <Receipt className="w-3 h-3 shrink-0" />
            <span>Expense</span>
          </span>
        );
      case 'MOISTURE_LOSS':
        return (
          <span className={`${baseCls} bg-amber-950/70 text-amber-300 border-amber-800/60`}>
            <Droplets className="w-3 h-3 shrink-0" />
            <span>Moisture Loss</span>
          </span>
        );
      case 'TRANSFER':
        return (
          <span className={`${baseCls} bg-cyan-950/70 text-cyan-300 border-cyan-800/60`}>
            <ArrowLeftRight className="w-3 h-3 shrink-0" />
            <span>Transfer</span>
          </span>
        );
      case 'CAPITAL_IN':
        return (
          <span className={`${baseCls} bg-blue-950/70 text-blue-300 border-blue-800/60`}>
            <Landmark className="w-3 h-3 shrink-0" />
            <span>Capital</span>
          </span>
        );
      case 'CAPITAL_OUT':
        return (
          <span className={`${baseCls} bg-rose-950/70 text-rose-300 border-rose-800/60`}>
            <Landmark className="w-3 h-3 shrink-0" />
            <span>Capital Out</span>
          </span>
        );
      case 'BUYER_ADVANCE_IN':
        return (
          <span className={`${baseCls} bg-cyan-950/70 text-cyan-300 border-cyan-700/60`}>
            <HandCoins className="w-3 h-3 shrink-0" />
            <span>Buyer Advance</span>
          </span>
        );
      case 'PROFIT_PAYOUT':
        return (
          <span className={`${baseCls} bg-amber-950/70 text-amber-300 border-amber-700/60`}>
            <HandCoins className="w-3 h-3 shrink-0" />
            <span>Payout</span>
          </span>
        );
      case 'LOAN':
        return (
          <span className={`${baseCls} bg-amber-950/70 text-amber-300 border-amber-700/60`}>
            <HandCoins className="w-3 h-3 shrink-0" />
            <span>Loan</span>
          </span>
        );
      case 'LOAN_ALLOCATION':
        return (
          <span className={`${baseCls} bg-cyan-950/70 text-cyan-300 border-cyan-700/60`}>
            <ArrowDownLeft className="w-3 h-3 shrink-0" />
            <span>Loan In</span>
          </span>
        );
      case 'LOAN_REPAYMENT':
        return (
          <span className={`${baseCls} bg-rose-950/70 text-rose-300 border-rose-700/60`}>
            <ArrowUpRight className="w-3 h-3 shrink-0" />
            <span>Loan Repay</span>
          </span>
        );
      case 'LENT_OUT':
        return (
          <span className={`${baseCls} bg-amber-950/70 text-amber-300 border-amber-700/60`}>
            <ArrowUpRight className="w-3 h-3 shrink-0" />
            <span>Lent Out</span>
          </span>
        );
      case 'LENT_REPAYMENT':
        return (
          <span className={`${baseCls} bg-emerald-950/70 text-emerald-300 border-emerald-700/60`}>
            <ArrowDownLeft className="w-3 h-3 shrink-0" />
            <span>Lent In</span>
          </span>
        );
      case 'LENT_WRITE_OFF':
        return (
          <span className={`${baseCls} bg-amber-950/70 text-amber-300 border-amber-700/60`}>
            <AlertCircle className="w-3 h-3 shrink-0" />
            <span>Held-Up Write-Off</span>
          </span>
        );
    }
  };

  const formatSignedAmount = (row: UnifiedRecordEntry): { text: string; cls: string } => {
    if (
      row.kind === 'SALE' ||
      row.kind === 'CAPITAL_IN' ||
      row.kind === 'BUYER_ADVANCE_IN' ||
      row.kind === 'LOAN_ALLOCATION' ||
      row.kind === 'LENT_REPAYMENT'
    ) {
      return { text: `+${formatCurrency(row.amount)}`, cls: 'text-emerald-400' };
    }
    if (row.kind === 'TRANSFER' || row.kind === 'LOAN') {
      return { text: formatCurrency(row.amount), cls: row.kind === 'LOAN' ? 'text-amber-300' : 'text-cyan-300' };
    }
    if (row.kind === 'MOISTURE_LOSS' || row.kind === 'LENT_WRITE_OFF') {
      return { text: `-${formatCurrency(row.amount)}`, cls: 'text-amber-400' };
    }
    return { text: `-${formatCurrency(row.amount)}`, cls: 'text-rose-400' };
  };

  const getDeleteExplanation = (entry: UnifiedRecordEntry): string => {
    switch (entry.kind) {
      case 'PURCHASE':
        return `Deleting Purchase #${entry.reference} (${entry.title}) will reverse cash paid, remove its unsold stock batch, and recalculate balances.`;
      case 'SALE':
        return `Deleting Sale #${entry.reference} (${entry.title}) will reverse collected cash, remove buyer credit, and restore sold stock to batches.`;
      case 'OPERATING_EXPENSE':
        return `Deleting expense "${entry.title}" (${formatCurrency(entry.amount)}) will restore the cash balance to ${entry.locationLabel || 'the account'} and update net profit.`;
      case 'MOISTURE_LOSS':
        return `Deleting this moisture loss entry (${entry.title}) will restore the lost kg back into stock and update Stock Value & Net Working Capital (without touching Base Capital).`;
      case 'TRANSFER':
        return `Deleting this transfer (${entry.title}, ${formatCurrency(entry.amount)}) will return funds to the source account and deduct them from the destination account.`;
      case 'CAPITAL_IN':
        return `Deleting this Capital Deposit (${formatCurrency(entry.amount)}) will subtract it from ${entry.locationLabel || 'the account'} and reduce Base Capital.`;
      case 'CAPITAL_OUT':
        return `Deleting this Capital Return / Withdrawal (${formatCurrency(entry.amount)}) will return Own Cash to ${entry.locationLabel || 'the account'} and restore Net Base Capital.`;
      case 'BUYER_ADVANCE_IN':
        return `Deleting this Buyer Advance (${formatCurrency(entry.amount)}) is only allowed if no stock purchases or delivery bills are still linked to it, and will remove its remaining cash from ${entry.locationLabel || 'the account'}.`;
      case 'PROFIT_PAYOUT':
        return `Deleting this Profit Payout (${formatCurrency(entry.amount)}) will return cash to ${entry.locationLabel || 'the account'} and reduce Total Paid Out.`;
      case 'LOAN':
        return `Deleting this loan (${entry.title}) will remove the loan record and reverse all cash allocations and repayments linked to it.`;
      case 'LOAN_ALLOCATION':
        return `Deleting this loan allocation (${formatCurrency(entry.amount)}) will deduct it back from ${entry.locationLabel || 'the location'} and restore Unallocated Loan Balance.`;
      case 'LOAN_REPAYMENT':
        return `Deleting this loan repayment (${formatCurrency(entry.amount)}) will return the cash to ${entry.locationLabel || 'the location'} and restore the Remaining Loan Balance.`;
      case 'LENT_OUT':
      case 'LENT_REPAYMENT':
      case 'LENT_WRITE_OFF':
        return `Deleting this Held Up lent-loan record (${entry.title}) will remove the entire lent-out loan and reverse its cash & Held Up movements.`;
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight flex items-center gap-2">
          <ClipboardList className="w-6 h-6 text-emerald-400" />
          <span>Master Business Records</span>
        </h1>
        <span className="text-xs text-slate-400 font-mono">
          {allRecords.length} total entries · newest first
        </span>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 border ${
            feedback.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
              : 'bg-rose-950/60 border-rose-700/70 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-xs text-slate-400">All Master Records</span>
          <div className="text-2xl font-bold text-white font-mono mt-1 tabular-nums">
            {allRecords.length} Entries
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {tabCounts.PURCHASES} Purchases · {tabCounts.SALES} Sales · {tabCounts.EXPENSES} Expenses
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-xs text-slate-400">Total Purchases Recorded</span>
          <div className="text-2xl font-bold text-rose-400 font-mono mt-1 tabular-nums">
            {formatCurrency(totalPurchaseAmount)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {farmerPurchases.length} vouchers · {tabCounts.MOISTURE_LOSS} moisture logs
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-xs text-slate-400">Total Sales Recorded</span>
          <div className="text-2xl font-bold text-emerald-400 font-mono mt-1 tabular-nums">
            {formatCurrency(totalSalesAmount)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {buyerSales.length} invoices · {tabCounts.TRANSFERS} transfers · {tabCounts.CAPITAL} capital
          </span>
        </div>
      </div>

      {/* Filter Toolbar & Scrollable Records Panel */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
        <div className="p-3 sm:p-4 border-b border-slate-800 space-y-3">
          {/* 7 Horizontally Scrollable Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter master records"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
          >
            {FILTER_TABS.map((tab) => {
              const isActive = filterType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`records-filter-${tab.id}`}
                  onClick={() => setFilterType(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                    isActive
                      ? 'bg-emerald-600/25 border-emerald-500/70 text-white shadow-sm'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                  }`}
                >
                  {tab.label} ({tabCounts[tab.id]})
                </button>
              );
            })}
          </div>

          {/* Search & Optional Variety Filter */}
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

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search party, crop, notes, account..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-emerald-500 w-full"
              />
            </div>
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            No records match your current filter.
          </div>
        ) : (
          <div className="max-h-[68vh] overflow-y-auto" data-testid="all-records-scroll-container">
            {/* Desktop Table */}
            <table className="hidden md:table w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/95 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800 sticky top-0 z-10">
                <tr>
                  <th className="px-4 py-3">Date &amp; Time</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Title &amp; Details</th>
                  <th className="px-4 py-3">Account / Ref</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredRecords.map((row) => {
                  const amt = formatSignedAmount(row);
                  return (
                    <tr
                      key={row.uid}
                      data-testid={`record-row-${row.entityId}`}
                      data-record-kind={row.kind}
                      className="hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono whitespace-nowrap">
                        <div className="font-bold text-white flex items-center gap-1.5">
                          <span>{row.date}</span>
                          {row.timeDisplay && (
                            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                              {row.timeDisplay}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{row.reference}</div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">{renderTypeBadge(row)}</td>

                      <td className="px-4 py-3 max-w-sm">
                        <div className="font-semibold text-white">{row.title}</div>
                        <div className="text-[11px] text-slate-300">{row.subtitle}</div>
                        {row.snapshotLine && (
                          <div
                            data-testid={`record-snapshot-${row.entityId}`}
                            className="mt-1 text-[11px] font-mono text-cyan-200 bg-cyan-950/35 border border-cyan-900/60 rounded px-2 py-0.5 inline-block break-words"
                          >
                            {row.snapshotLine}
                          </div>
                        )}
                        {row.notes && row.notes !== row.subtitle && (
                          <div className="text-[11px] text-slate-500 truncate" title={row.notes}>
                            {row.notes}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        {row.locationLabel ? (
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                            {row.locationLabel}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-500">{row.reference}</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        <div className={`font-bold text-sm tabular-nums ${amt.cls}`}>
                          {amt.text}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {row.kind === 'SALE' && row.sale && !row.sale.isOpeningBaseline && onOpenReceipt && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(row.sale!)}
                              className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Receipt</span>
                            </button>
                          )}
                          {row.kind !== 'LENT_OUT' &&
                            row.kind !== 'LENT_REPAYMENT' &&
                            !row.purchase?.isOpeningBaseline &&
                            !row.sale?.isOpeningBaseline && (
                            <button
                              type="button"
                              onClick={() => openEditForRow(row)}
                              aria-label={`Edit ${row.kind.toLowerCase()} ${row.title}`}
                              className="px-2.5 py-1.5 bg-slate-800 hover:bg-emerald-600/20 text-emerald-300 border border-emerald-700/60 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeletingEntry(row)}
                            aria-label={`Delete ${row.kind.toLowerCase()} ${row.title}`}
                            className="px-2.5 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-800/60 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-800">
              {filteredRecords.map((row) => {
                const amt = formatSignedAmount(row);
                return (
                  <div
                    key={row.uid}
                    data-testid={`record-card-${row.entityId}`}
                    data-record-kind={row.kind}
                    className="p-3.5 space-y-2 bg-slate-900/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5">
                          {renderTypeBadge(row, true)}
                          <span className="font-mono text-[11px] text-slate-300">
                            {row.date}
                            {row.timeDisplay ? ` · ${row.timeDisplay}` : ''}
                          </span>
                        </div>
                        <div className="font-bold text-sm text-white mt-1.5 break-words">
                          {row.title}
                        </div>
                        <div className="text-xs text-slate-300 break-words">{row.subtitle}</div>
                      </div>

                      <div className="text-right font-mono shrink-0">
                        <div className={`font-bold text-sm tabular-nums ${amt.cls}`}>
                          {amt.text}
                        </div>
                        {row.locationLabel && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {row.locationLabel}
                          </div>
                        )}
                      </div>
                    </div>

                    {row.snapshotLine && (
                      <div
                        data-testid={`record-card-snapshot-${row.entityId}`}
                        className="text-[11px] font-mono text-cyan-200 bg-cyan-950/35 border border-cyan-900/60 rounded-lg px-2.5 py-1 break-words"
                      >
                        {row.snapshotLine}
                      </div>
                    )}

                    {row.notes && row.notes !== row.subtitle && (
                      <div className="text-[11px] text-slate-400 break-words">{row.notes}</div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70">
                      <span className="text-[10px] font-mono text-slate-500 truncate">
                        {row.reference}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {row.kind === 'SALE' && row.sale && !row.sale.isOpeningBaseline && onOpenReceipt && (
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(row.sale!)}
                            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Receipt</span>
                          </button>
                        )}
                        {row.kind !== 'LENT_OUT' &&
                          row.kind !== 'LENT_REPAYMENT' &&
                          !row.purchase?.isOpeningBaseline &&
                          !row.sale?.isOpeningBaseline && (
                          <button
                            type="button"
                            onClick={() => openEditForRow(row)}
                            aria-label={`Edit ${row.kind.toLowerCase()} ${row.title}`}
                            className="px-2.5 py-1.5 bg-slate-800 hover:bg-emerald-600/20 text-emerald-300 border border-emerald-700/60 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeletingEntry(row)}
                          aria-label={`Delete ${row.kind.toLowerCase()} ${row.title}`}
                          className="px-2.5 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-800/60 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Edit Entry Modal */}
      <EditEntryModal
        isOpen={Boolean(editingEntry)}
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSaved={(msg) => setFeedback({ type: 'success', message: msg })}
      />

      {/* Delete Confirmation Modal */}
      {deletingEntry && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="records-delete-confirm-title"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-5 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="records-delete-confirm-title" className="font-bold text-white text-base">
                  Delete {deletingEntry.badgeLabel}?
                </h3>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {getDeleteExplanation(deletingEntry)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeletingEntry(null)}
                aria-label="Close delete confirmation"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs font-mono flex items-center justify-between gap-2">
              <span className="text-slate-300 truncate">{deletingEntry.title}</span>
              <span className="text-rose-400 font-bold shrink-0">
                {formatCurrency(deletingEntry.amount)}
              </span>
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingEntry(null)}
                className="w-1/2 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Keep Record
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="w-1/2 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                Delete &amp; Reverse
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
