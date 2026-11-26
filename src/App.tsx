/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ChiliProvider, useChili } from './context/ChiliContext';
import { BuyerSale } from './types';
import { Navbar, ActiveTab } from './components/Navbar';
import { CapitalShield } from './components/CapitalShield';
import { AllRecordsView } from './components/AllRecordsView';
import { QuickGraphs } from './components/QuickGraphs';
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

function MainApp() {
  const { wipeAllLedgerData } = useChili();
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [isFarmerModalOpen, setIsFarmerModalOpen] = useState(false);
  const [isBuyerModalOpen, setIsBuyerModalOpen] = useState(false);
  const [isCustomReceiptOpen, setIsCustomReceiptOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [resetCompletedCount, setResetCompletedCount] = useState(0);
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

  const handleConfirmWipe = async () => {
    await wipeAllLedgerData();
    setResetCompletedCount((c) => c + 1);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500 selection:text-white">
      {/* 3-Zone Top Navigation Contract */}
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenFarmerModal={() => setIsFarmerModalOpen(true)}
        onOpenBuyerModal={() => {
          setSelectedBuyerForSale(null);
          setIsBuyerModalOpen(true);
        }}
        onOpenReceiptMaker={() => setIsCustomReceiptOpen(true)}
        onOpenBackupModal={() => setIsBackupModalOpen(true)}
        onOpenResetModal={() => setIsResetModalOpen(true)}
        resetCompletedCount={resetCompletedCount}
      />

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'overview' && (
          <CapitalShield
            onOpenFarmerModal={() => setIsFarmerModalOpen(true)}
            onOpenBuyerModal={() => {
              setSelectedBuyerForSale(null);
              setIsBuyerModalOpen(true);
            }}
            onNavigateToCredits={() => setActiveTab('credits')}
            onNavigateToStock={() => setActiveTab('stock')}
            onNavigateToRegister={() => setActiveTab('register')}
            onNavigateToProfits={() => setActiveTab('profits')}
            onNavigateToGraphs={() => setActiveTab('graphs')}
            onNavigateToRecords={() => setActiveTab('records')}
            onOpenBackupModal={() => setIsBackupModalOpen(true)}
            onOpenExpenseModal={() => setIsExpenseModalOpen(true)}
          />
        )}

        {activeTab === 'records' && (
          <AllRecordsView onOpenReceipt={(sale) => setReceiptSale(sale)} />
        )}

        {activeTab === 'graphs' && <QuickGraphs />}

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
          />
        )}
      </main>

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
      />

      <SafeResetModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onConfirmReset={handleConfirmWipe}
      />

      <DailyExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ChiliProvider>
      <MainApp />
    </ChiliProvider>
  );
}
