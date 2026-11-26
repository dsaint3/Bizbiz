import React, { useState } from 'react';
import { useChili } from '../context/ChiliContext';
import { formatCurrency } from '../utils/tradingMath';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  PlusCircle,
  Receipt,
  CheckCircle2,
  AlertCircle,
  X,
  CreditCard,
  Search,
} from 'lucide-react';

export const CashRegisterView: React.FC = () => {
  const {
    drawerCash,
    bankBalance,
    cashTransactions,
    recordCashExpense,
    recordCapitalInjection,
    saveEodReconciliation,
    eodHistory,
  } = useChili();

  const [activeTab, setActiveTab] = useState<'ALL' | 'CASH_DRAWER' | 'BANK'>('ALL');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Expense modal
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [expenseCategory, setExpenseCategory] = useState('Unloading & Handling Labor');
  const [expenseAmount, setExpenseAmount] = useState<number | ''>('');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseMode, setExpenseMode] = useState<'CASH_DRAWER' | 'BANK_UPI'>('CASH_DRAWER');

  // Capital in modal
  const [isCapitalInOpen, setIsCapitalInOpen] = useState(false);
  const [capitalAmount, setCapitalAmount] = useState<number | ''>('');
  const [capitalMode, setCapitalMode] = useState<'CASH_DRAWER' | 'BANK_UPI'>('CASH_DRAWER');
  const [capitalDesc, setCapitalDesc] = useState('Personal cash addition to drawer');

  // EOD Denomination modal
  const [isEodOpen, setIsEodOpen] = useState(false);
  const [d5000, setD5000] = useState<number | ''>('');
  const [d1000, setD1000] = useState<number | ''>('');
  const [d500, setD500] = useState<number | ''>('');
  const [d100, setD100] = useState<number | ''>('');
  const [d50, setD50] = useState<number | ''>('');
  const [d20, setD20] = useState<number | ''>('');
  const [coins, setCoins] = useState<number | ''>('');
  const [eodNotes, setEodNotes] = useState('');
  const [eodResult, setEodResult] = useState<any | null>(null);

  // Filter transactions
  const filteredTxs = cashTransactions.filter((tx) => {
    if (activeTab === 'CASH_DRAWER' && tx.paymentMode !== 'CASH_DRAWER') return false;
    if (activeTab === 'BANK' && tx.paymentMode !== 'BANK_UPI') return false;

    if (txTypeFilter !== 'ALL' && tx.type !== txTypeFilter) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const descMatch = tx.description ? tx.description.toLowerCase().includes(q) : false;
      const catMatch = tx.category.toLowerCase().includes(q);
      const dateMatch = tx.date.toLowerCase().includes(q);
      return descMatch || catMatch || dateMatch;
    }

    return true;
  });

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = typeof expenseAmount === 'number' ? expenseAmount : 0;
    if (amt <= 0) return;
    recordCashExpense(expenseCategory, amt, expenseDescription, expenseMode);
    setIsExpenseOpen(false);
    setExpenseAmount('');
    setExpenseDescription('');
  };

  const handleCapitalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = typeof capitalAmount === 'number' ? capitalAmount : 0;
    if (amt <= 0) return;
    recordCapitalInjection(amt, capitalMode, capitalDesc);
    setIsCapitalInOpen(false);
    setCapitalAmount('');
  };

  const handleEodSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const denoms = {
      d5000: typeof d5000 === 'number' ? d5000 : 0,
      d1000: typeof d1000 === 'number' ? d1000 : 0,
      d500: typeof d500 === 'number' ? d500 : 0,
      d100: typeof d100 === 'number' ? d100 : 0,
      d50: typeof d50 === 'number' ? d50 : 0,
      d20: typeof d20 === 'number' ? d20 : 0,
      coins: typeof coins === 'number' ? coins : 0,
    };

    const res = saveEodReconciliation(denoms, eodNotes);
    setEodResult(res);
  };

  // Live EOD physical sum
  const currentPhysicalSum =
    (typeof d5000 === 'number' ? d5000 * 5000 : 0) +
    (typeof d1000 === 'number' ? d1000 * 1000 : 0) +
    (typeof d500 === 'number' ? d500 * 500 : 0) +
    (typeof d100 === 'number' ? d100 * 100 : 0) +
    (typeof d50 === 'number' ? d50 * 50 : 0) +
    (typeof d20 === 'number' ? d20 * 20 : 0) +
    (typeof coins === 'number' ? coins : 0);

  const currentDiff = currentPhysicalSum - drawerCash;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Cash Register & Daybook</h1>
          <p className="text-xs text-slate-400 mt-1">
            Track daily cash inflows, farmer cash payouts, store expenses, and physical drawer balance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setIsExpenseOpen(true)}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-700"
          >
            <PlusCircle className="w-3.5 h-3.5 text-rose-400" />
            <span>Record Expense</span>
          </button>
          <button
            onClick={() => setIsCapitalInOpen(true)}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-700"
          >
            <PlusCircle className="w-3.5 h-3.5 text-emerald-400" />
            <span>Deposit Capital</span>
          </button>
          <button
            onClick={() => {
              setIsEodOpen(true);
              setEodResult(null);
            }}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow"
          >
            <Calculator className="w-4 h-4" />
            <span>End-of-Day Cash Count</span>
          </button>
        </div>
      </div>

      {/* Cash vs Bank Balances */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Cash in Store Drawer:</span>
          <div className="text-2xl font-bold text-emerald-400 font-mono mt-1 tabular-nums">
            {formatCurrency(drawerCash)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">Physical notes available for farmer trade</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Bank & Online Balance:</span>
          <div className="text-2xl font-bold text-blue-400 font-mono mt-1 tabular-nums">
            {formatCurrency(bankBalance)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">Online transfers received from buyers</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Total Liquid Cash:</span>
          <div className="text-2xl font-bold text-white font-mono mt-1 tabular-nums">
            {formatCurrency(drawerCash + bankBalance)}
          </div>
          <span className="text-[11px] text-slate-500 mt-1 block">Ready working liquidity</span>
        </div>
      </div>

      {/* Daybook Transaction Log */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow">
        <div className="p-4 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">Daybook Cash Movement Log</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Transaction Type Filter */}
            <select
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value)}
              className="bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-1.5 focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Transaction Types</option>
              <option value="FARMER_PAYOUT">Farmer Cash Payouts</option>
              <option value="BUYER_CASH_SALE">Buyer Cash Sales</option>
              <option value="CREDIT_COLLECTION">Credit Collections</option>
              <option value="OPERATING_EXPENSE">Store Expenses</option>
              <option value="CAPITAL_IN">Capital Injections</option>
            </select>

            {/* Search Input */}
            <div className="relative w-full sm:w-48">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search memo, notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-slate-500"
              />
            </div>

            {/* Channel Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-800 rounded-lg text-xs">
              <button
                onClick={() => setActiveTab('ALL')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  activeTab === 'ALL' ? 'bg-slate-700 text-white font-semibold' : 'text-slate-400'
                }`}
              >
                All
              </button>
              <button
                onClick={() => setActiveTab('CASH_DRAWER')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  activeTab === 'CASH_DRAWER' ? 'bg-slate-700 text-white font-semibold' : 'text-slate-400'
                }`}
              >
                Drawer
              </button>
              <button
                onClick={() => setActiveTab('BANK')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  activeTab === 'BANK' ? 'bg-slate-700 text-white font-semibold' : 'text-slate-400'
                }`}
              >
                Bank
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-800/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Time & Date</th>
                <th className="px-4 py-3">Transaction Type</th>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Inflow (+)</th>
                <th className="px-4 py-3 text-right">Outflow (-)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredTxs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No transactions recorded for this filter.
                  </td>
                </tr>
              ) : (
                filteredTxs.map((tx) => {
                  const isInflow =
                    tx.type === 'BUYER_CASH_SALE' ||
                    tx.type === 'CREDIT_COLLECTION' ||
                    tx.type === 'CAPITAL_IN';

                  return (
                    <tr key={tx.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                        <div>{tx.time}</div>
                        <div className="text-[10px] text-slate-500">{tx.date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-white">{tx.category}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {tx.paymentMode === 'CASH_DRAWER' ? 'Cash Drawer' : 'Bank Transfer'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{tx.description}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-emerald-400">
                        {isInflow ? `+${formatCurrency(tx.amount)}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-rose-400">
                        {!isInflow ? `-${formatCurrency(tx.amount)}` : '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Expense Modal */}
      {isExpenseOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-base">Record Operating Expense</h3>
              <button onClick={() => setIsExpenseOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleExpenseSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Expense Category *</label>
                <select
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  <option value="Unloading & Handling Labor">Unloading & Handling Labor</option>
                  <option value="Weighing Scale Fee">Weighing Scale Fee</option>
                  <option value="Gunny Sacks & Packaging">Gunny Sacks & Poly Bags</option>
                  <option value="Store Tea & Refreshments">Store Tea & Refreshments</option>
                  <option value="Transport / Lorry Freight">Transport / Lorry Freight</option>
                  <option value="Store Rent & Electricity">Store Rent & Electricity</option>
                  <option value="Misc Operating Expense">Other Misc Expense</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Amount (Rs.) *</label>
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="e.g. 3500"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Payment Channel</label>
                <select
                  value={expenseMode}
                  onChange={(e) => setExpenseMode(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  <option value="CASH_DRAWER">Cash Drawer</option>
                  <option value="BANK_UPI">Bank Account</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Description / Memo</label>
                <input
                  type="text"
                  placeholder="e.g. 5 laborers for loading 60 bags onto lorry"
                  value={expenseDescription}
                  onChange={(e) => setExpenseDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsExpenseOpen(false)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  Confirm Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Capital Addition Modal */}
      {isCapitalInOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-base">Deposit Working Capital</h3>
              <button onClick={() => setIsCapitalInOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCapitalSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Amount to Add (Rs.) *</label>
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="e.g. 500000"
                  value={capitalAmount}
                  onChange={(e) => setCapitalAmount(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Destination Channel</label>
                <select
                  value={capitalMode}
                  onChange={(e) => setCapitalMode(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  <option value="CASH_DRAWER">Cash Drawer (Physical Cash)</option>
                  <option value="BANK_UPI">Bank Account</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Source / Note</label>
                <input
                  type="text"
                  value={capitalDesc}
                  onChange={(e) => setCapitalDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsCapitalInOpen(false)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  Confirm Deposit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* End-of-Day Physical Cash Drawer Count Modal */}
      {isEodOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 text-slate-100 shadow-2xl my-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="font-bold text-white text-base">End-of-Day Cash Count</h3>
                  <p className="text-xs text-slate-400">Count physical currency notes to ensure zero register leaks</p>
                </div>
              </div>
              <button onClick={() => setIsEodOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {eodResult ? (
              <div className="py-6 space-y-4 text-center">
                <div className="flex items-center justify-center">
                  {eodResult.discrepancy === 0 ? (
                    <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                  ) : (
                    <div className="w-12 h-12 bg-amber-500/20 text-amber-400 rounded-full flex items-center justify-center">
                      <AlertCircle className="w-8 h-8" />
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-lg font-bold text-white">
                    {eodResult.discrepancy === 0 ? 'Drawer Perfectly Balanced!' : 'Cash Discrepancy Logged'}
                  </h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Book calculated balance: {formatCurrency(eodResult.calculatedDrawerCash)}
                  </p>
                  <p className="text-xs text-slate-400">
                    Physical counted cash: {formatCurrency(eodResult.physicalCashCount)}
                  </p>
                </div>

                {eodResult.discrepancy !== 0 && (
                  <div className={`p-3 rounded-lg text-sm font-bold font-mono ${eodResult.discrepancy < 0 ? 'bg-rose-950/60 text-rose-300 border border-rose-800' : 'bg-emerald-950/60 text-emerald-300 border border-emerald-800'}`}>
                    {eodResult.discrepancy < 0
                      ? `Shortage / Leak: -${formatCurrency(Math.abs(eodResult.discrepancy))}`
                      : `Surplus: +${formatCurrency(eodResult.discrepancy)}`}
                  </div>
                )}

                <button
                  onClick={() => setIsEodOpen(false)}
                  className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm font-semibold cursor-pointer"
                >
                  Close & Continue
                </button>
              </div>
            ) : (
              <form onSubmit={handleEodSubmit} className="mt-4 space-y-4">
                <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 flex justify-between items-center text-xs">
                  <span className="text-slate-400">Current Theoretical Drawer Cash:</span>
                  <span className="text-base font-bold text-emerald-400 font-mono">
                    {formatCurrency(drawerCash)}
                  </span>
                </div>

                {/* Currency note counts */}
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 5,000 Notes</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="Count"
                      value={d5000}
                      onChange={(e) => setD5000(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 1,000 Notes</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="Count"
                      value={d1000}
                      onChange={(e) => setD1000(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 500 Notes</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="Count"
                      value={d500}
                      onChange={(e) => setD500(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 100 Notes</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="Count"
                      value={d100}
                      onChange={(e) => setD100(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 50 Notes</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="Count"
                      value={d50}
                      onChange={(e) => setD50(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Rs. 20 Notes</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="Count"
                      value={d20}
                      onChange={(e) => setD20(e.target.value === '' ? '' : parseInt(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center bg-slate-800/40 p-2 rounded border border-slate-800">
                    <span className="text-xs font-semibold text-slate-200">Loose Coins (Total Rs.)</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="Total coins"
                      value={coins}
                      onChange={(e) => setCoins(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                      className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded text-xs text-white font-mono text-right"
                    />
                  </div>
                </div>

                {/* Total Physical vs Book */}
                <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-400">Total Physical Cash Counted:</span>
                    <span className="text-lg font-bold text-white font-mono">{formatCurrency(currentPhysicalSum)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-400">Difference (Variance):</span>
                    <span className={`text-base font-bold font-mono ${currentDiff === 0 ? 'text-emerald-400' : currentDiff < 0 ? 'text-rose-400' : 'text-amber-400'}`}>
                      {currentDiff === 0 ? 'Balanced (Rs. 0)' : currentDiff < 0 ? `Short by ${formatCurrency(Math.abs(currentDiff))}` : `Surplus of ${formatCurrency(currentDiff)}`}
                    </span>
                  </div>
                </div>

                <div className="pt-2 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setIsEodOpen(false)}
                    className="w-1/3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="w-2/3 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                  >
                    Save & Lock Daily Audit
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
