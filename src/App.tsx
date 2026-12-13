/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ChiliProvider, useChili } from './context/ChiliContext';
import { BuyerSale } from './types';
import { Navbar, ActiveTab } from './components/Navbar';
import { TodayView } from './components/TodayView';
import { CapitalShield } from './components/CapitalShield';
import { AllRecordsView } from './components/AllRecordsView';
import { DailyProfitsView } from './components/DailyProfitsView';
import { BuyerCreditsView } from './components/BuyerCreditsView';
import { BuyersDirectoryView } from './components/BuyersDirectoryView';
import { WarehouseStockView } from './components/WarehouseStockView';
import { CashRegisterView } from './components/CashRegisterView';
import { PayoutView } from './components/PayoutView';
import { AnalyticsView } from './components/AnalyticsView';
import { FarmerPurchaseModal } from './components/FarmerPurchaseModal';
import { BuyerSaleModal } from './components/BuyerSaleModal';
import { ReceiptModal } from './components/ReceiptModal';
import { CustomReceiptModal } from './components/CustomReceiptModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { SafeResetModal } from './components/SafeResetModal';
import { DailyExpenseModal } from './components/DailyExpenseModal';
import { BottomActionDock } from './components/BottomActionDock';

function MainApp() {
  const { wipeAllLedgerData, allTimeLifetimeTotals } = useChili();
  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const [isFarmerModalOpen, setIsFarmerModalOpen] = useState(false);
  const [isBuyerModalOpen, setIsBuyerModalOpen] = useState(false);
  const [isCustomReceiptOpen, setIsCustomReceiptOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [resetCompletedCount, setResetCompletedCount] = useState(0);
  const [lastResetKeptLifetime, setLastResetKeptLifetime] = useState(false);
  const [receiptSale, setReceiptSale] = useState<BuyerSale | null>(null);
  const [selectedBuyerForSale, setSelectedBuyerForSale] = useState<{ name: string; phone: string } | null>(null);

  const handleOpenSaleForBuyer = (name: string, phone: string) => {
    setSelectedBuyerForSale({ name, phone });
    setIsBuyerModalOpen(true);
  };

  const handleCloseBuyerModal = () => {
    setIsBuyerModalOpen(false);
    setSelectedBuyerForSale(null);
  };

  const handleConfirmWipe = async (options?: { keepLifetimeTotals?: boolean }) => {
    const keepLifetime = Boolean(options?.keepLifetimeTotals);
    await wipeAllLedgerData({ keepLifetimeTotals: keepLifetime });
    setLastResetKeptLifetime(keepLifetime);
    setResetCompletedCount((c) => c + 1);
  };

  return (
    <>
      <div className="min-h-dvh flex-1 bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500 selection:text-white overflow-x-clip">
        {/* 3-Zone Top Navigation Contract */}
        <Navbar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onOpenReceiptMaker={() => setIsCustomReceiptOpen(true)}
          onOpenBackupModal={() => setIsBackupModalOpen(true)}
          onOpenResetModal={() => setIsResetModalOpen(true)}
          resetCompletedCount={resetCompletedCount}
          lastResetKeptLifetime={lastResetKeptLifetime}
        />

        {/* Main Content Workspace */}
        <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-28 sm:pb-24 overflow-x-clip">
          {activeTab === 'today' && <TodayView />}

          {activeTab === 'overview' && (
            <CapitalShield
              onNavigateToCredits={() => setActiveTab('credits')}
              onNavigateToStock={() => setActiveTab('stock')}
              onNavigateToRegister={() => setActiveTab('register')}
              onNavigateToProfits={() => setActiveTab('profits')}
            />
          )}

          {activeTab === 'records' && (
            <AllRecordsView onOpenReceipt={(sale) => setReceiptSale(sale)} />
          )}

          {activeTab === 'profits' && (
            <DailyProfitsView onOpenReceipt={(sale) => setReceiptSale(sale)} />
          )}

          {activeTab === 'credits' && (
            <BuyerCreditsView onOpenReceipt={(sale) => setReceiptSale(sale)} />
          )}

          {activeTab === 'buyers' && (
            <BuyersDirectoryView
              onOpenSaleForBuyer={handleOpenSaleForBuyer}
              onNavigateToCredits={() => setActiveTab('credits')}
            />
          )}

          {activeTab === 'stock' && <WarehouseStockView />}

          {activeTab === 'register' && <CashRegisterView />}

          {activeTab === 'payout' && <PayoutView />}

          {activeTab === 'analytics' && (
            <AnalyticsView
              onOpenResetModal={() => setIsResetModalOpen(true)}
              resetCompletedCount={resetCompletedCount}
              lastResetKeptLifetime={lastResetKeptLifetime}
            />
          )}
        </main>
      </div>

      {/* Global Quick Action Modals */}
      <FarmerPurchaseModal
        isOpen={isFarmerModalOpen}
        onClose={() => setIsFarmerModalOpen(false)}
      />

      <BuyerSaleModal
        isOpen={isBuyerModalOpen}
        onClose={handleCloseBuyerModal}
        initialBuyerName={selectedBuyerForSale?.name}
        initialBuyerPhone={selectedBuyerForSale?.phone}
        onViewFullReceipt={(sale) => setReceiptSale(sale)}
      />

      <CustomReceiptModal
        isOpen={isCustomReceiptOpen}
        onClose={() => setIsCustomReceiptOpen(false)}
        onOpenReceiptViewer={(sale) => setReceiptSale(sale)}
      />

      <ReceiptModal
        isOpen={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        sale={receiptSale}
      />

      <BackupRestoreModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
        onOpenResetModal={() => setIsResetModalOpen(true)}
        resetCompletedCount={resetCompletedCount}
        lastResetKeptLifetime={lastResetKeptLifetime}
      />

      <SafeResetModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirmReset={handleConfirmWipe}
        lifetimeTotalsPreview={allTimeLifetimeTotals}
      />

      <DailyExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
      />

      <OfflineIndicator />

      <BottomActionDock
        onOpenBuy={() => setIsFarmerModalOpen(true)}
        onOpenSell={() => {
          setSelectedBuyerForSale(null);
          setIsBuyerModalOpen(true);
        }}
        onOpenExpense={() => setIsExpenseModalOpen(true)}
      />
    </>
  );
}

export default function App() {
  return (
    <ChiliProvider>
      <MainApp />
    </ChiliProvider>
  );
}
