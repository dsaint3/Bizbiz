import React, { useState, useMemo } from 'react';
import { useChili } from '../context/ChiliContext';
import { BuyerSummary } from '../types';
import { formatCurrency, formatWeight } from '../utils/tradingMath';
import { exportBuyersDirectoryCSV } from '../utils/exportData';
import {
  Users,
  Phone,
  PhoneCall,
  MessageSquare,
  Search,
  PlusCircle,
  Copy,
  Check,
  MapPin,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  X,
  Clock,
  ArrowUpRight,
  Download,
} from 'lucide-react';

interface BuyersDirectoryViewProps {
  onOpenSaleForBuyer?: (buyerName: string, buyerPhone: string) => void;
  onNavigateToCredits?: () => void;
}

export const BuyersDirectoryView: React.FC<BuyersDirectoryViewProps> = ({
  onOpenSaleForBuyer,
  onNavigateToCredits,
}) => {
  const { buyersDirectory, totalBuyersCount, addBuyerContact } = useChili();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'ALL' | 'HAS_CREDIT' | 'SETTLED'>('ALL');
  const [sortBy, setSortBy] = useState<'VOLUME' | 'CREDIT' | 'NAME' | 'RECENT'>('VOLUME');
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);

  // New Buyer Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newBuyerName, setNewBuyerName] = useState('');
  const [newBuyerPhone, setNewBuyerPhone] = useState('');
  const [newBuyerTown, setNewBuyerTown] = useState('');
  const [newBuyerNotes, setNewBuyerNotes] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  // Copy phone handler
  const handleCopyPhone = (id: string, phone: string) => {
    navigator.clipboard.writeText(phone);
    setCopiedPhoneId(id);
    setTimeout(() => setCopiedPhoneId(null), 2000);
  };

  // Add buyer submit
  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);

    if (!newBuyerName.trim()) {
      setAddError('Buyer name is required');
      return;
    }
    if (!newBuyerPhone.trim()) {
      setAddError('Phone number is required');
      return;
    }

    const res = addBuyerContact({
      name: newBuyerName,
      phone: newBuyerPhone,
      town: newBuyerTown,
      notes: newBuyerNotes,
    });

    if (!res.success) {
      setAddError(res.message);
    } else {
      setIsAddModalOpen(false);
      setNewBuyerName('');
      setNewBuyerPhone('');
      setNewBuyerTown('');
      setNewBuyerNotes('');
    }
  };

  // Filtered and sorted buyers
  const filteredBuyers = useMemo(() => {
    return buyersDirectory
      .filter((buyer) => {
        // Tab filter
        if (filterTab === 'HAS_CREDIT' && buyer.outstandingBalance <= 0) return false;
        if (filterTab === 'SETTLED' && buyer.outstandingBalance > 0) return false;

        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const nameMatch = buyer.name.toLowerCase().includes(q);
          const phoneMatch = buyer.phone.toLowerCase().includes(q);
          const townMatch = buyer.town ? buyer.town.toLowerCase().includes(q) : false;
          return nameMatch || phoneMatch || townMatch;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'VOLUME') return b.totalKgBought - a.totalKgBought;
        if (sortBy === 'CREDIT') return b.outstandingBalance - a.outstandingBalance;
        if (sortBy === 'NAME') return a.name.localeCompare(b.name);
        if (sortBy === 'RECENT') return b.lastSaleDate.localeCompare(a.lastSaleDate);
        return 0;
      });
  }, [buyersDirectory, filterTab, searchQuery, sortBy]);

  // Aggregate stats
  const totalOutstandingCredit = buyersDirectory.reduce((acc, b) => acc + b.outstandingBalance, 0);
  const buyersWithDebtCount = buyersDirectory.filter((b) => b.outstandingBalance > 0).length;
  const totalKgTraded = buyersDirectory.reduce((acc, b) => acc + b.totalKgBought, 0);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Users className="w-6 h-6 text-emerald-400" />
            <span>Buyers Directory & Contacts</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Track all {totalBuyersCount} registered chilli buyers, make direct phone calls, and check credit standings.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => exportBuyersDirectoryCSV(buyersDirectory)}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow"
            title="Export Buyers Directory to CSV"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add New Buyer</span>
          </button>
        </div>
      </div>

      {/* Aggregate Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Total Buyers:</span>
          <div className="text-2xl font-bold text-white font-mono mt-1 tabular-nums">
            {totalBuyersCount} Buyers
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Active trade network</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Buyers with Due Credit:</span>
          <div className="text-2xl font-bold text-amber-400 font-mono mt-1 tabular-nums">
            {buyersWithDebtCount} Buyers
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Owe {formatCurrency(totalOutstandingCredit)}</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Total Volume Sold:</span>
          <div className="text-2xl font-bold text-emerald-400 font-mono mt-1 tabular-nums">
            {formatWeight(totalKgTraded)}
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Across all orders</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Debt-Free Buyers:</span>
          <div className="text-2xl font-bold text-blue-400 font-mono mt-1 tabular-nums">
            {totalBuyersCount - buyersWithDebtCount} Buyers
          </div>
          <span className="text-[11px] text-slate-500 mt-0.5 block">Fully settled accounts</span>
        </div>
      </div>

      {/* Controls Bar: Search, Filter Tabs, Sort */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-900 p-3 rounded-xl border border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-800 rounded-lg text-xs font-medium">
          <button
            onClick={() => setFilterTab('ALL')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              filterTab === 'ALL' ? 'bg-slate-700 text-white font-semibold shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            All ({totalBuyersCount})
          </button>
          <button
            onClick={() => setFilterTab('HAS_CREDIT')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              filterTab === 'HAS_CREDIT' ? 'bg-amber-900/60 text-amber-200 font-semibold shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            Has Credit Due ({buyersWithDebtCount})
          </button>
          <button
            onClick={() => setFilterTab('SETTLED')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              filterTab === 'SETTLED' ? 'bg-emerald-950/60 text-emerald-300 font-semibold shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            Debt-Free ({totalBuyersCount - buyersWithDebtCount})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Sort Selector */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-slate-800 border border-slate-700 text-xs text-white rounded-lg px-2.5 py-1.5 focus:outline-none cursor-pointer"
          >
            <option value="VOLUME">Highest Volume Traded</option>
            <option value="CREDIT">Highest Credit Due</option>
            <option value="NAME">Name (A-Z)</option>
            <option value="RECENT">Most Recent Trade</option>
          </select>

          {/* Search Box */}
          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Search buyer, phone, town..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Buyers Grid Cards */}
      {filteredBuyers.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-500 text-sm">
          No buyers found matching your search or filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredBuyers.map((buyer) => {
            const hasDebt = buyer.outstandingBalance > 0;
            const cleanPhone = buyer.phone.replace(/[^0-9+]/g, '');

            return (
              <div
                key={buyer.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4 hover:border-slate-700 transition-all shadow-sm flex flex-col justify-between"
              >
                {/* Buyer Header & Balance Badge */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-white text-base leading-snug">{buyer.name}</h3>
                      {buyer.town && (
                        <div className="flex items-center gap-1 text-xs text-slate-400 mt-0.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>{buyer.town}</span>
                        </div>
                      )}
                    </div>

                    <span
                      className={`text-xs px-2.5 py-1 rounded-full font-semibold shrink-0 font-mono ${
                        hasDebt
                          ? 'bg-rose-950/70 border border-rose-800 text-rose-300'
                          : 'bg-emerald-950/70 border border-emerald-800 text-emerald-300'
                      }`}
                    >
                      {hasDebt ? `Owes ${formatCurrency(buyer.outstandingBalance)}` : 'Clear ✓'}
                    </span>
                  </div>

                  {/* Phone Call Box */}
                  <div className="bg-slate-800/80 rounded-lg p-2.5 border border-slate-700/60 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="font-mono text-sm font-semibold text-white tracking-wide">
                        {buyer.phone}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      {/* 1-Click Phone Call */}
                      <a
                        href={`tel:${cleanPhone}`}
                        title="Call Buyer"
                        className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold px-2"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>Call</span>
                      </a>

                      {/* 1-Click Copy */}
                      <button
                        onClick={() => handleCopyPhone(buyer.id, buyer.phone)}
                        title="Copy Phone Number"
                        className="p-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-slate-300 hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedPhoneId === buyer.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {/* 1-Click WhatsApp */}
                      <a
                        href={`https://wa.me/${cleanPhone.startsWith('0') ? '94' + cleanPhone.slice(1) : cleanPhone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Message on WhatsApp"
                        className="p-1.5 rounded-md bg-emerald-950/60 hover:bg-emerald-900 border border-emerald-800 text-emerald-400 transition-colors cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {buyer.notes && (
                    <p className="text-[11px] text-slate-400 italic bg-slate-950/50 p-2 rounded border border-slate-800/60">
                      "{buyer.notes}"
                    </p>
                  )}
                </div>

                {/* Trading Stats Grid */}
                <div className="space-y-3 pt-3 border-t border-slate-800 text-xs">
                  <div className="grid grid-cols-2 gap-2 text-slate-400">
                    <div>
                      <span>Total Chilli Bought:</span>
                      <p className="font-mono font-bold text-white text-sm mt-0.5">
                        {formatWeight(buyer.totalKgBought)}
                      </p>
                      <span className="text-[10px] text-slate-500">{buyer.totalBagsBought} bags · {buyer.totalOrders} invoices</span>
                    </div>

                    <div>
                      <span>Total Value Billed:</span>
                      <p className="font-mono font-bold text-white text-sm mt-0.5">
                        {formatCurrency(buyer.totalAmountBilled)}
                      </p>
                      <span className="text-[10px] text-emerald-400 font-mono">Paid: {formatCurrency(buyer.totalPaid)}</span>
                    </div>
                  </div>

                  {buyer.preferredVarieties.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-slate-500">Buys:</span>
                      {buyer.preferredVarieties.map((v) => (
                        <span
                          key={v}
                          className="px-2 py-0.5 rounded bg-slate-800 text-emerald-400 text-[10px] font-medium"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Actions footer */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-800/60 text-xs">
                    <span className="text-[11px] text-slate-500 font-mono">Last: {buyer.lastSaleDate}</span>

                    <div className="flex items-center gap-2">
                      {hasDebt && onNavigateToCredits && (
                        <button
                          onClick={onNavigateToCredits}
                          className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                        >
                          View Debt →
                        </button>
                      )}
                      {onOpenSaleForBuyer && (
                        <button
                          onClick={() => onOpenSaleForBuyer(buyer.name, buyer.phone)}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded text-[11px] font-semibold transition-colors cursor-pointer flex items-center gap-1"
                        >
                          <span>New Sale</span>
                          <ArrowUpRight className="w-3 h-3 text-emerald-400" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add New Buyer Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-white text-base">Add New Buyer Contact</h3>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="mt-4 space-y-4">
              {addError && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-800 rounded text-rose-300 text-xs">
                  {addError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Buyer / Business Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Kurunegala Spice Mart"
                  value={newBuyerName}
                  onChange={(e) => setNewBuyerName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Phone Number (for Calls & WhatsApp) *
                </label>
                <input
                  type="tel"
                  required
                  placeholder="e.g. 077-123-4567"
                  value={newBuyerPhone}
                  onChange={(e) => setNewBuyerPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Market / Town Location
                </label>
                <input
                  type="text"
                  placeholder="e.g. Dambulla Economic Centre"
                  value={newBuyerTown}
                  onChange={(e) => setNewBuyerTown(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes (Payment habits, lorry schedule, etc.)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Buys 30 bags every Tuesday"
                  value={newBuyerNotes}
                  onChange={(e) => setNewBuyerNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="w-1/3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-2/3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  Save Buyer Contact
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
