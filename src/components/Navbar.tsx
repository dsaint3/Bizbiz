import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Plus,
  Wallet,
  Package,
  Users,
  TrendingUp,
  BookOpen,
  DollarSign,
  Phone,
  BarChart3,
  FileText,
  Settings,
  Download,
  Upload,
  HardDrive,
  CheckCircle2,
  AlertCircle,
  X,
  Trash2,
  ClipboardList,
  HandCoins,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { useChili } from '../context/ChiliContext';
import { buildBackupFilename } from '../utils/ledgerStorage';

export type ActiveTab = 'overview' | 'records' | 'graphs' | 'profits' | 'credits' | 'buyers' | 'stock' | 'register' | 'payout' | 'analytics';

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenFarmerModal: () => void;
  onOpenBuyerModal: () => void;
  onOpenReceiptMaker: () => void;
  onOpenBackupModal: () => void;
  onOpenResetModal: () => void;
  resetCompletedCount?: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onTabChange,
  onOpenFarmerModal,
  onOpenBuyerModal,
  onOpenReceiptMaker,
  onOpenBackupModal,
  onOpenResetModal,
  resetCompletedCount = 0,
}) => {
  const { exportDataJson, importDataJson, stockLots, buyerSales, farmerPurchases } = useChili();
  const [isBackupMenuOpen, setIsBackupMenuOpen] = useState(false);
  const [headerToast, setHeaderToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isBackupMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsBackupMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isBackupMenuOpen]);

  useEffect(() => {
    if (!headerToast) return;
    const timer = window.setTimeout(() => setHeaderToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [headerToast]);

  useEffect(() => {
    if (resetCompletedCount > 0) {
      setHeaderToast({
        type: 'success',
        text: 'All saved ledger records on this device have been permanently erased.',
      });
    }
  }, [resetCompletedCount]);

  const handleHeaderExportBackup = () => {
    const filename = buildBackupFilename();
    const json = exportDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setIsBackupMenuOpen(false);
    setHeaderToast({
      type: 'success',
      text: `Backup saved to Downloads (${filename}).`,
    });
  };

  const handleHeaderImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = importDataJson(content);
      setIsBackupMenuOpen(false);
      setHeaderToast({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setIsBackupMenuOpen(false);
      setHeaderToast({
        type: 'error',
        text: 'Failed to read the selected JSON backup file.',
      });
    };
    reader.readAsText(file);
  };

  return (
    <header className="sticky top-0 z-40 bg-slate-900 border-b border-slate-800 text-slate-100 shadow-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-5">
        <div className="flex items-center justify-between gap-2 h-16">
          {/* Zone 1: Single text wordmark */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center text-white font-bold shadow-inner">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <button
              onClick={() => onTabChange('overview')}
              className="text-left font-bold text-sm lg:text-base tracking-tight text-white hover:text-emerald-400 transition-colors whitespace-nowrap cursor-pointer"
            >
              Chilli Ledger
            </button>
          </div>

          {/* Zone 2: Navigation links */}
          <nav className="hidden md:flex flex-1 items-center justify-center gap-0.5 text-xs font-medium min-w-0 overflow-x-auto">
            <button
              onClick={() => onTabChange('overview')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'overview'
                  ? 'bg-slate-800 text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 hidden xl:block" />
              <span>Capital</span>
            </button>

            <button
              onClick={() => onTabChange('records')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'records'
                  ? 'bg-slate-800 text-emerald-400 font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-emerald-300 hover:bg-slate-800/50'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5 text-emerald-400 hidden xl:block" />
              <span>Records</span>
            </button>

            <button
              onClick={() => onTabChange('graphs')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'graphs'
                  ? 'bg-slate-800 text-emerald-400 font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-emerald-300 hover:bg-slate-800/50'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-emerald-400 hidden xl:block" />
              <span>Graphs</span>
            </button>

            <button
              onClick={() => onTabChange('profits')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'profits'
                  ? 'bg-slate-800 text-emerald-400 font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-emerald-300 hover:bg-slate-800/50'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5 text-emerald-400 hidden xl:block" />
              <span>Profits</span>
            </button>

            <button
              onClick={() => onTabChange('credits')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'credits'
                  ? 'bg-slate-800 text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <Users className="w-3.5 h-3.5 hidden xl:block" />
              <span>Credits</span>
            </button>

            <button
              onClick={() => onTabChange('buyers')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'buyers'
                  ? 'bg-slate-800 text-emerald-400 font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-emerald-300 hover:bg-slate-800/50'
              }`}
            >
              <Phone className="w-3.5 h-3.5 text-emerald-400 hidden xl:block" />
              <span>Buyers</span>
            </button>

            <button
              onClick={() => onTabChange('stock')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'stock'
                  ? 'bg-slate-800 text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <Package className="w-3.5 h-3.5 hidden xl:block" />
              <span>Stock</span>
            </button>

            <button
              onClick={() => onTabChange('register')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'register'
                  ? 'bg-slate-800 text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 hidden xl:block" />
              <span>Drawer</span>
            </button>

            <button
              onClick={() => onTabChange('payout')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'payout'
                  ? 'bg-slate-800 text-amber-400 font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-amber-300 hover:bg-slate-800/50'
              }`}
            >
              <HandCoins className="w-3.5 h-3.5 text-amber-400 hidden xl:block" />
              <span>Payout</span>
            </button>

            <button
              onClick={() => onTabChange('analytics')}
              className={`px-1.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                activeTab === 'analytics'
                  ? 'bg-slate-800 text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 hidden xl:block" />
              <span>Reports</span>
            </button>
          </nav>

          {/* Zone 3: Quick Actions */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton />

            {/* Hidden File Input for Header Backup Import */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Header Import Backup (JSON) file input"
              onChange={handleHeaderImportFile}
              className="hidden"
            />

            {/* Header Settings & JSON Backup Menu */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setIsBackupMenuOpen((prev) => !prev)}
                aria-expanded={isBackupMenuOpen}
                aria-haspopup="menu"
                aria-label="Backup and Settings"
                title="Export or Import Backup (JSON)"
                className={`px-2 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 shadow-sm cursor-pointer ${
                  isBackupMenuOpen
                    ? 'bg-slate-700 text-white border-emerald-500/60'
                    : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                }`}
              >
                <Settings className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden lg:inline">Backup</span>
              </button>

              {isBackupMenuOpen && (
                <div
                  role="menu"
                  className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-72 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-3 space-y-2.5 z-50"
                >
                  <div className="pb-2 border-b border-slate-800">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Ledger Backup &amp; Settings</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {stockLots.length} batches · {buyerSales.length} sales · {farmerPurchases.length} purchases
                    </p>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleHeaderExportBackup}
                    className="w-full py-2 px-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Backup (JSON)</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-2 px-3 bg-slate-800 hover:bg-slate-700 text-white border border-amber-500/50 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-400" />
                    <span>Import Backup (JSON)</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsBackupMenuOpen(false);
                      onOpenBackupModal();
                    }}
                    className="w-full py-1.5 px-3 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors text-center cursor-pointer"
                  >
                    View Storage Summary &amp; Settings
                  </button>

                  <div className="pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsBackupMenuOpen(false);
                        onOpenResetModal();
                      }}
                      className="w-full py-2 px-3 bg-rose-950/50 hover:bg-rose-900/70 text-rose-200 border border-rose-800/60 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                      <span>Reset Data</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenReceiptMaker}
              aria-label="Make and Download Buyer Receipt"
              className="px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-slate-100 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 shadow-sm cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden 2xl:inline">Make Receipt</span>
              <span className="hidden sm:inline 2xl:hidden">Receipt</span>
            </button>
            <button
              type="button"
              onClick={onOpenFarmerModal}
              aria-label="Buy (Farmer)"
              className="px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 shadow-sm cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="2xl:hidden">Buy</span>
              <span className="hidden 2xl:inline">Buy (Farmer)</span>
            </button>
            <button
              type="button"
              onClick={onOpenBuyerModal}
              aria-label="Sell (Buyer)"
              className="px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 shadow-sm cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="2xl:hidden">Sell</span>
              <span className="hidden 2xl:inline">Sell (Buyer)</span>
            </button>
          </div>
        </div>

        {/* Inline Header Feedback Banner after Export / Import */}
        {headerToast && (
          <div
            role="status"
            className={`mb-2 px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 border ${
              headerToast.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-700/70 text-emerald-200'
                : 'bg-rose-950/90 border-rose-700/70 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {headerToast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span className="truncate">{headerToast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setHeaderToast(null)}
              aria-label="Dismiss notification"
              className="p-0.5 rounded hover:bg-slate-800 text-slate-300 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Mobile Navigation Bar */}
        <div className="md:hidden flex items-center justify-between gap-1 py-2 border-t border-slate-800 text-[11px] overflow-x-auto">
          <button
            onClick={() => onTabChange('overview')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'overview' ? 'text-emerald-400 font-bold' : 'text-slate-400'
            }`}
          >
            <TrendingUp className="w-4 h-4 mb-0.5" />
            <span>Capital</span>
          </button>
          <button
            onClick={() => onTabChange('records')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'records' ? 'text-emerald-400 font-bold' : 'text-slate-400'
            }`}
          >
            <ClipboardList className="w-4 h-4 mb-0.5" />
            <span>Records</span>
          </button>
          <button
            onClick={() => onTabChange('graphs')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'graphs' ? 'text-emerald-400 font-bold' : 'text-slate-400'
            }`}
          >
            <BarChart3 className="w-4 h-4 mb-0.5" />
            <span>Graphs</span>
          </button>
          <button
            onClick={() => onTabChange('profits')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'profits' ? 'text-emerald-400 font-bold' : 'text-slate-400'
            }`}
          >
            <DollarSign className="w-4 h-4 mb-0.5" />
            <span>Profits</span>
          </button>
          <button
            onClick={() => onTabChange('credits')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'credits' ? 'text-emerald-400 font-bold' : 'text-slate-400'
            }`}
          >
            <Users className="w-4 h-4 mb-0.5" />
            <span>Credits</span>
          </button>
          <button
            onClick={() => onTabChange('buyers')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'buyers' ? 'text-emerald-400 font-bold' : 'text-slate-400'
            }`}
          >
            <Phone className="w-4 h-4 mb-0.5" />
            <span>Buyers</span>
          </button>
          <button
            onClick={() => onTabChange('stock')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'stock' ? 'text-red-400 font-bold' : 'text-slate-400'
            }`}
          >
            <Package className="w-4 h-4 mb-0.5" />
            <span>Stock</span>
          </button>
          <button
            onClick={() => onTabChange('register')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'register' ? 'text-red-400 font-bold' : 'text-slate-400'
            }`}
          >
            <Wallet className="w-4 h-4 mb-0.5" />
            <span>Drawer</span>
          </button>
          <button
            onClick={() => onTabChange('payout')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'payout' ? 'text-amber-400 font-bold' : 'text-slate-400'
            }`}
          >
            <HandCoins className="w-4 h-4 mb-0.5" />
            <span>Payout</span>
          </button>
          <button
            onClick={() => onTabChange('analytics')}
            className={`py-1 px-1.5 rounded flex flex-col items-center shrink-0 ${
              activeTab === 'analytics' ? 'text-red-400 font-bold' : 'text-slate-400'
            }`}
          >
            <BookOpen className="w-4 h-4 mb-0.5" />
            <span>Reports</span>
          </button>
        </div>
      </div>
    </header>
  );
};
