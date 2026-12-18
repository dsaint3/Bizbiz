import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  ChiliVariety,
  FarmerPurchase,
  BuyerSale,
  SaleItem,
  CashTransaction,
  ShrinkageLog,
  EodReconciliation,
  CreditPaymentRecord,
  DailyProfitSummary,
  BuyerContact,
  BuyerSummary,
  StockLot,
  LotAllocation,
  ManualDailyProfitEntry,
  MoneyLocation,
  MoneyTransfer,
  ProfitPayout,
  ManualMarketRateEntry,
  LoanRecord,
  LoanMovement,
  DailyCashHistoryEntry,
  LoanCashByLocation,
  LentLoanRecord,
  LentLoanMovement,
  DeveloperOverrides,
  PreservedLifetimeTotals,
  BuyerAdvanceCashByLocation,
  BuyerAdvanceRecord,
  BuyerAdvanceMovement,
  MoneyLocationHistoryEntry,
} from '../types';
import {
  INITIAL_VARIETIES,
  INITIAL_STOCK_LOTS,
  INITIAL_DRAWER_CASH,
  INITIAL_PURCHASES,
  INITIAL_SALES,
  INITIAL_TRANSACTIONS,
  INITIAL_SHRINKAGE,
  INITIAL_BUYER_CONTACTS,
} from '../data/seedData';
import {
  calculateNetWeight,
  calculateWorkingCapital,
  calculateCreditAging,
  CreditAgingSummary,
  calculateLotSaleProfit,
  allocateFifoFromStockLots,
  allocateFromSpecificLotIds,
  deductFromStockLots,
  summarizeVarietyStockFromLots,
  calculateTotalInventoryValue,
  getLocalDateString,
  getSalePaymentTotals,
  formatWeight,
} from '../utils/tradingMath';
import {
  LEDGER_SCHEMA_VERSION,
  PersistedLedgerSnapshot,
  DEFAULT_LOAN_CASH_BY_LOCATION,
  DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION,
  DEFAULT_DEVELOPER_OVERRIDES,
  readSnapshotFromLocalStorage,
  writeSnapshotToLocalStorage,
  clearLocalStorageLedger,
  readSnapshotFromIndexedDB,
  writeSnapshotToIndexedDB,
  clearIndexedDBLedger,
  selectNewerSnapshot,
  requestPersistentStorage,
  parseBackupJson,
  createEmptyLedgerSnapshot,
  isLedgerWiped,
  setLedgerWipedFlag,
} from '../utils/ledgerStorage';
import {
  applyPurchaseEdit,
  applySaleEdit,
  applyDeletePurchase,
  applyDeleteSale,
  applyUpdateShrinkageLog,
  applyDeleteShrinkageLog,
  applyRecordMultiShrinkage,
  MultiShrinkageItemInput,
  PurchaseEditInput,
  SaleEditInput,
} from '../utils/ledgerEdit';
import {
  ALL_MONEY_LOCATIONS,
  MONEY_LOCATION_LABELS,
  calculateRetainedProfitSummary,
  calculateWorkingCapitalBreakdown,
  calculateCapitalWithdrawalsTotal,
  calculateNetBaseCapital,
  WorkingCapitalBreakdown,
  applyMoneyTransfer,
  applyUpdateMoneyTransfer,
  applyDeleteMoneyTransfer,
  applyCreatePayout,
  applyUpdatePayout,
  applyDeletePayout,
  applyCreateExpense,
  applyUpdateExpense,
  applyDeleteExpense,
  applyUpdateCapitalDeposit,
  applyDeleteCapitalDeposit,
  applyCreateCapitalWithdrawal,
  applyUpdateCapitalWithdrawal,
  applyDeleteCapitalWithdrawal,
  channelToLocation,
  locationToChannel,
  clampLoanCashByLocation,
  computeLoanCoveredPaymentSplit,
  getOwnCashAtLocation,
  roundMoney,
} from '../utils/treasuryMath';
import {
  applyCreateBuyerAdvance,
  applySpendBuyerAdvanceOnPurchase,
  applySaleDeliveryToBuyerAdvance,
  applyUpdateBuyerAdvance,
  applyDeleteBuyerAdvance,
  clampBuyerAdvanceCashByLocation,
  getTotalUnspentBuyerAdvanceObligation,
} from '../utils/buyerAdvanceMath';
import {
  applyCreateLoan,
  applySendLoanToLocation,
  applySettleLoan,
  applyUpdateLoan,
  applyDeleteLoan,
  applyUpdateLoanMovement,
  applyDeleteLoanMovement,
  applyGiveLoanOut,
  applySettleLentLoan,
  applyWriteOffLentLoan,
  applyDeleteLentLoan,
  computeLoanLocationUsage,
  LoansPortfolioUsageSummary,
} from '../utils/loansMath';
import { computeDailyCashHistory } from '../utils/dailyCashHistory';
import { LedgerAuditReport, runFullLedgerMathAudit } from '../utils/ledgerAudit';
import { normalizePriceItemIdentity } from '../utils/priceHistory';
import {
  allocateBuyBillAcrossItems,
  computeBuyBillSummary,
} from '../utils/transactionBill';
import {
  DEFAULT_LIFETIME_TOTALS,
  captureLifetimeTotalsForReset,
  combineLifetimeTotals,
  computeActiveLifetimeStats,
  normalizeLifetimeTotals,
} from '../utils/lifetimeTotals';
import {
  createOpeningBuyerCreditSale,
  createOpeningFarmerPayablePurchase,
  applyUpdateOpeningBuyerCredit,
  applyDeleteOpeningBuyerCredit,
  applyUpdateOpeningFarmerPayable,
  applyDeleteOpeningFarmerPayable,
  applyBuyerCreditWriteOff,
} from '../utils/openingCredits';
import { deleteStockBatchSafely } from '../utils/developerStock';
import {
  LocationBucketSnapshot,
  LocationHistoryTransitionMeta,
  captureBucketSnapshot,
  diffBucketSnapshotsToHistoryEntries,
  normalizeLocationHistoryEntries,
} from '../utils/locationHistory';

function formatTime24(dateObj: Date = new Date()): string {
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

interface ChiliContextType {
  varieties: ChiliVariety[];
  stockLots: StockLot[];
  manualDailyProfits: Record<string, ManualDailyProfitEntry>;
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  farmerPurchases: FarmerPurchase[];
  buyerSales: BuyerSale[];
  cashTransactions: CashTransaction[];
  moneyTransfers: MoneyTransfer[];
  profitPayouts: ProfitPayout[];
  shrinkageLogs: ShrinkageLog[];
  eodHistory: EodReconciliation[];
  buyerContacts: BuyerContact[];
  manualMarketRates: ManualMarketRateEntry[];
  loans: LoanRecord[];
  loanMovements: LoanMovement[];
  loanCashByLocation: LoanCashByLocation;
  loanUsageSummary: LoansPortfolioUsageSummary;
  heldUpBalance: number;
  lentLoans: LentLoanRecord[];
  lentLoanMovements: LentLoanMovement[];
  buyerAdvances: BuyerAdvanceRecord[];
  buyerAdvanceMovements: BuyerAdvanceMovement[];
  buyerAdvanceCashByLocation: BuyerAdvanceCashByLocation;
  developerOverrides: DeveloperOverrides;
  lifetimeTotals: PreservedLifetimeTotals;
  allTimeLifetimeTotals: PreservedLifetimeTotals;
  dailyCashHistory: DailyCashHistoryEntry[];
  moneyLocationHistory: MoneyLocationHistoryEntry[];
  todayDate: string;

  // Derived metrics
  totalLiquidCash: number;
  totalEarnedNetProfit: number;
  totalPaidOut: number;
  availableRetainedProfit: number;
  unspentBuyerAdvances: number;
  totalCapitalWithdrawals: number;
  netDepositedBaseCapital: number;
  totalWorkingCapital: number;
  workingCapitalBreakdown: WorkingCapitalBreakdown;
  inventoryValue: number;
  uncollectedCredits: number;
  totalFarmerPayables: number;
  totalBagsInStock: number;
  totalKgInStock: number;
  creditAging: CreditAgingSummary;
  capitalMeltRisk: number;
  dailyProfitsHistory: DailyProfitSummary[];
  todayProfitSummary: DailyProfitSummary;
  buyersDirectory: BuyerSummary[];
  totalBuyersCount: number;
  todayStats: {
    farmerPayouts: number;
    salesGross: number;
    cashCollected: number;
    realizedProfit: number;
    expenses: number;
    netProfit: number;
  };

  // Actions
  addBuyerContact: (data: {
    name: string;
    phone: string;
    town?: string;
    notes?: string;
  }) => { success: boolean; message: string; contact?: BuyerContact };
  addFarmerPurchase: (data: {
    farmerName: string;
    phone: string;
    village: string;
    varietyId: string;
    customItemName?: string;
    bagsCount?: number;
    grossWeightKg: number;
    tarePerBagKg?: number;
    ratePerKg: number;
    unloadingLaborFee: number;
    weighScaleFee: number;
    paymentType?: 'FULL_CASH' | 'PAY_LATER' | 'SPLIT';
    cashPaidNow?: number;
    paymentDueDate?: string;
    paymentModeForCash?: 'CASH' | 'BANK_UPI' | 'WALLET';
    coverShortfallFromLoan?: boolean;
    payFullyFromLoan?: boolean;
    buyerAdvanceId?: string;
    notes?: string;
  }) => { success: boolean; message: string; purchase?: FarmerPurchase };

  addFarmerPurchaseBill: (data: {
    farmerName: string;
    phone: string;
    village: string;
    items: Array<{
      varietyId?: string;
      customItemName?: string;
      bagsCount?: number;
      grossWeightKg: number;
      ratePerKg: number;
    }>;
    unloadingLaborFee: number;
    weighScaleFee: number;
    paymentType?: 'FULL_CASH' | 'PAY_LATER' | 'SPLIT';
    cashPaidNow?: number;
    paymentDueDate?: string;
    paymentModeForCash?: 'CASH' | 'BANK_UPI' | 'WALLET';
    coverShortfallFromLoan?: boolean;
    payFullyFromLoan?: boolean;
    buyerAdvanceId?: string;
    notes?: string;
  }) => {
    success: boolean;
    message: string;
    purchases?: FarmerPurchase[];
    billVoucherNo?: string;
  };

  updateFarmerPurchase: (input: PurchaseEditInput) => { success: boolean; message: string };
  deleteFarmerPurchase: (purchaseId: string) => { success: boolean; message: string };

  settleFarmerPayment: (
    purchaseId: string,
    amount: number,
    paymentMode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET',
    notes?: string,
    options?: { coverShortfallFromLoan?: boolean; payFullyFromLoan?: boolean }
  ) => { success: boolean; message: string };

  addBuyerSale: (data: {
    buyerName: string;
    buyerPhone: string;
    items?: Array<{
      varietyId: string;
      bagsCount: number;
      netWeightKg: number;
      ratePerKg: number;
      lotAllocations?: Array<{
        lotId: string;
        weightKg: number;
        bagsCount: number;
      }>;
    }>;
    varietyId?: string;
    bagsCount?: number;
    netWeightKg?: number;
    ratePerKg?: number;
    cashReceivedNow: number;
    dueDate: string;
    paymentModeForCash?: 'CASH' | 'BANK_UPI' | 'WALLET';
    applyBuyerAdvanceId?: string;
    notes?: string;
  }) => { success: boolean; message: string; sale?: BuyerSale };

  updateBuyerSale: (input: SaleEditInput) => { success: boolean; message: string };
  deleteBuyerSale: (saleId: string) => { success: boolean; message: string };

  saveManualDailyProfit: (entry: ManualDailyProfitEntry) => void;
  clearManualDailyProfit: (date: string) => void;

  recordCreditPayment: (
    saleId: string,
    amount: number,
    paymentMode: 'CASH' | 'BANK_UPI' | 'WALLET',
    referenceNo?: string,
    notes?: string
  ) => { success: boolean; message: string };

  writeOffBuyerCredit: (input: {
    saleId: string;
    amount?: number;
    reason?: string;
    date?: string;
  }) => { success: boolean; message: string; sale?: BuyerSale };

  recordShrinkage: (
    varietyId: string,
    lostKg: number,
    reason: 'DRYING_MOISTURE_LOSS' | 'STORAGE_INSPECTION' | 'HANDLING_DAMAGE',
    notes?: string
  ) => { success: boolean; message: string };

  recordMultiShrinkage: (input: {
    items: MultiShrinkageItemInput[];
    date?: string;
  }) => { success: boolean; message: string; logs?: ShrinkageLog[] };

  recordBatchSpoilage: (input: {
    varietyId: string;
    itemName: string;
    lotIds: string[];
    spoiledWeightKg: number;
    batchRatePerKg: number;
    disposalCashFee?: number;
    disposalFeeLocation?: MoneyLocation;
    notes?: string;
  }) => { success: boolean; message: string };

  updateShrinkageLog: (input: {
    id: string;
    date: string;
    lostKg: number;
    reason: ShrinkageLog['reason'];
    notes?: string;
  }) => { success: boolean; message: string };

  deleteShrinkageLog: (logId: string) => { success: boolean; message: string };

  recordCashExpense: (
    category: string,
    amount: number,
    description: string,
    mode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET',
    date?: string,
    options?: { coverShortfallFromLoan?: boolean; payFullyFromLoan?: boolean }
  ) => { success: boolean; message: string; expense?: CashTransaction };

  updateCashExpense: (input: {
    id: string;
    category: string;
    amount: number;
    description?: string;
    mode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET';
    date: string;
    coverShortfallFromLoan?: boolean;
    payFullyFromLoan?: boolean;
  }) => { success: boolean; message: string; expense?: CashTransaction };

  deleteCashExpense: (expenseId: string) => { success: boolean; message: string };

  recordCapitalInjection: (
    amount: number,
    mode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET',
    description: string
  ) => void;

  updateCapitalDeposit: (input: {
    id: string;
    amount: number;
    description?: string;
    mode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET';
    date: string;
    category?: string;
  }) => { success: boolean; message: string };

  deleteCapitalDeposit: (txId: string) => { success: boolean; message: string };

  recordCapitalWithdrawal: (input: {
    location: MoneyLocation;
    amount: number;
    date: string;
    description?: string;
  }) => { success: boolean; message: string; withdrawal?: CashTransaction };

  updateCapitalWithdrawal: (input: {
    id: string;
    amount: number;
    location: MoneyLocation;
    date: string;
    description?: string;
  }) => { success: boolean; message: string };

  deleteCapitalWithdrawal: (txId: string) => { success: boolean; message: string };

  transferMoney: (
    fromLocation: MoneyLocation,
    toLocation: MoneyLocation,
    amount: number,
    description?: string
  ) => { success: boolean; message: string; transfer?: MoneyTransfer };

  updateMoneyTransfer: (input: {
    id: string;
    fromLocation: MoneyLocation;
    toLocation: MoneyLocation;
    amount: number;
    description?: string;
    date: string;
  }) => { success: boolean; message: string; transfer?: MoneyTransfer };

  deleteMoneyTransfer: (idOrTxId: string) => { success: boolean; message: string };

  recordProfitPayout: (input: {
    location: MoneyLocation;
    amount: number;
    date: string;
    description?: string;
  }) => { success: boolean; message: string; payout?: ProfitPayout };

  updateProfitPayout: (input: {
    id: string;
    location: MoneyLocation;
    amount: number;
    date: string;
    description?: string;
  }) => { success: boolean; message: string; payout?: ProfitPayout };

  deleteProfitPayout: (payoutId: string) => { success: boolean; message: string };

  createLoan: (input: {
    lenderName: string;
    totalAmount: number;
    date?: string;
    initialLocation?: MoneyLocation;
    notes?: string;
  }) => { success: boolean; message: string; loan?: LoanRecord };

  sendLoanToLocation: (input: {
    loanId: string;
    location: MoneyLocation;
    amount: number;
    date?: string;
    notes?: string;
  }) => { success: boolean; message: string };

  repayLoan: (input: {
    loanId: string;
    location: MoneyLocation;
    amount: number;
    date?: string;
    repaySource?: 'OWN_CASH' | 'LOAN_MONEY';
    coverShortfallFromLoan?: boolean;
    notes?: string;
  }) => { success: boolean; message: string };

  updateLoan: (input: {
    id: string;
    lenderName: string;
    totalAmount: number;
    date: string;
    notes?: string;
  }) => { success: boolean; message: string };

  deleteLoan: (loanId: string) => { success: boolean; message: string };

  updateLoanMovement: (input: {
    id: string;
    location: MoneyLocation;
    amount: number;
    date: string;
    notes?: string;
  }) => { success: boolean; message: string };

  deleteLoanMovement: (idOrTxId: string) => { success: boolean; message: string };

  giveLoanOut: (input: {
    borrowerName: string;
    amount: number;
    location: MoneyLocation;
    date?: string;
    coverShortfallFromLoan?: boolean;
    payFullyFromLoan?: boolean;
    notes?: string;
  }) => { success: boolean; message: string; lentLoan?: LentLoanRecord };

  recoverLentLoan: (input: {
    lentLoanId: string;
    location: MoneyLocation;
    amount: number;
    date?: string;
    notes?: string;
  }) => { success: boolean; message: string };

  writeOffLentLoan: (input: {
    lentLoanId: string;
    amount?: number;
    date?: string;
    reason?: string;
  }) => { success: boolean; message: string };

  deleteLentLoan: (lentLoanId: string) => { success: boolean; message: string };

  createBuyerAdvance: (input: {
    buyerName: string;
    buyerPhone?: string;
    amount: number;
    location: MoneyLocation;
    date?: string;
    notes?: string;
  }) => { success: boolean; message: string; advance?: BuyerAdvanceRecord };

  updateBuyerAdvance: (input: {
    id: string;
    buyerName: string;
    buyerPhone?: string;
    originalAmount: number;
    location: MoneyLocation;
    date: string;
    notes?: string;
  }) => { success: boolean; message: string; advance?: BuyerAdvanceRecord };

  deleteBuyerAdvance: (advanceId: string) => { success: boolean; message: string };

  setDeveloperOverrides: (next: DeveloperOverrides) => void;
  updateLifetimeTotals: (next: Partial<PreservedLifetimeTotals>) => void;
  resetLifetimeTotals: () => void;
  applyDeveloperManualBalances: (input: {
    drawerOwn: number;
    drawerLoan: number;
    bankOwn: number;
    bankLoan: number;
    walletOwn: number;
    walletLoan: number;
    heldUpBalance: number;
  }) => { success: boolean; message: string };
  addDeveloperOpeningStockBatch: (input: {
    varietyId?: string;
    customItemName?: string;
    weightKg: number;
    costRatePerKg: number;
    bagsCount?: number;
    date?: string;
    supplierNote?: string;
    openingBaseline?: boolean;
    paymentLocation?: MoneyLocation;
  }) => { success: boolean; message: string; lot?: StockLot };
  addDeveloperOpeningBuyerCredit: (input: {
    buyerName: string;
    amount: number;
    notes?: string;
    date?: string;
  }) => { success: boolean; message: string; sale?: BuyerSale };
  addDeveloperOpeningFarmerPayable: (input: {
    farmerName: string;
    amount: number;
    notes?: string;
    date?: string;
  }) => { success: boolean; message: string; purchase?: FarmerPurchase };
  updateOpeningBuyerCredit: (input: {
    id: string;
    buyerName: string;
    totalAmount: number;
    dueDate: string;
    notes?: string;
  }) => { success: boolean; message: string; sale?: BuyerSale };
  deleteOpeningBuyerCredit: (saleId: string) => { success: boolean; message: string };
  updateOpeningFarmerPayable: (input: {
    id: string;
    farmerName: string;
    totalAmount: number;
    dueDate: string;
    notes?: string;
  }) => { success: boolean; message: string; purchase?: FarmerPurchase };
  deleteOpeningFarmerPayable: (purchaseId: string) => { success: boolean; message: string };
  deleteDeveloperStockBatch: (lotId: string) => { success: boolean; message: string };
  runLedgerAudit: () => LedgerAuditReport;

  saveEodReconciliation: (
    denominations: {
      d5000: number;
      d1000: number;
      d500: number;
      d100: number;
      d50: number;
      d20: number;
      coins: number;
    },
    notes?: string
  ) => EodReconciliation;

  saveManualMarketRate: (input: {
    date: string;
    varietyId?: string;
    itemName: string;
    buyRatePerKg?: number;
    sellRatePerKg?: number;
    notes?: string;
  }) => { success: boolean; message: string; entry?: ManualMarketRateEntry };

  setDailyBuyingRate: (input: {
    date: string;
    varietyId?: string;
    itemName: string;
    buyRatePerKg: number | null;
  }) => void;

  setDailySellingRate: (input: {
    date: string;
    varietyId?: string;
    itemName: string;
    sellRatePerKg: number | null;
  }) => void;

  resetToDemoData: () => void;
  wipeAllLedgerData: (options?: { keepLifetimeTotals?: boolean }) => Promise<void>;
  exportDataJson: (overrides?: { eodHistory?: EodReconciliation[] }) => string;
  importDataJson: (json: string) => { success: boolean; message: string };
}

const ChiliContext = createContext<ChiliContextType | null>(null);

export const ChiliProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [todayDate, setTodayDate] = useState<string>(() => getLocalDateString());

  useEffect(() => {
    const syncCurrentDate = () => {
      const next = getLocalDateString();
      setTodayDate((prev) => (prev === next ? prev : next));
    };

    const intervalId = window.setInterval(syncCurrentDate, 60_000);
    window.addEventListener('focus', syncCurrentDate);
    document.addEventListener('visibilitychange', syncCurrentDate);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncCurrentDate);
      document.removeEventListener('visibilitychange', syncCurrentDate);
    };
  }, []);

  const defaultLedger = useMemo(
    () => ({
      varieties: INITIAL_VARIETIES,
      stockLots: INITIAL_STOCK_LOTS,
      manualDailyProfits: {} as Record<string, ManualDailyProfitEntry>,
      drawerCash: INITIAL_DRAWER_CASH,
      bankBalance: 1250000,
      walletBalance: 0,
      farmerPurchases: INITIAL_PURCHASES,
      buyerSales: INITIAL_SALES,
      cashTransactions: INITIAL_TRANSACTIONS,
      moneyTransfers: [] as MoneyTransfer[],
      profitPayouts: [] as ProfitPayout[],
      shrinkageLogs: INITIAL_SHRINKAGE,
      eodHistory: [] as EodReconciliation[],
      buyerContacts: INITIAL_BUYER_CONTACTS,
      manualMarketRates: [] as ManualMarketRateEntry[],
      loans: [] as LoanRecord[],
      loanMovements: [] as LoanMovement[],
      dailyCashHistory: [] as DailyCashHistoryEntry[],
      loanCashByLocation: { ...DEFAULT_LOAN_CASH_BY_LOCATION },
      heldUpBalance: 0,
      lentLoans: [] as LentLoanRecord[],
      lentLoanMovements: [] as LentLoanMovement[],
      buyerAdvances: [] as BuyerAdvanceRecord[],
      buyerAdvanceMovements: [] as BuyerAdvanceMovement[],
      buyerAdvanceCashByLocation: { ...DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION },
      developerOverrides: { ...DEFAULT_DEVELOPER_OVERRIDES },
      lifetimeTotals: { ...DEFAULT_LIFETIME_TOTALS },
      moneyLocationHistory: [] as MoneyLocationHistoryEntry[],
    }),
    []
  );

  // Fast synchronous initial load from localStorage (unified snapshot or legacy keys)
  const initialLocalSnap = useMemo(
    () => readSnapshotFromLocalStorage(defaultLedger),
    [defaultLedger]
  );

  // If the user explicitly wiped storage on this device and hasn't added new records yet, start empty
  const initiallyWiped = useMemo(
    () => !initialLocalSnap && isLedgerWiped(),
    [initialLocalSnap]
  );

  const initialSeedOrEmpty = useMemo(() => {
    if (initialLocalSnap) return initialLocalSnap;
    if (initiallyWiped) return createEmptyLedgerSnapshot(INITIAL_VARIETIES);
    return defaultLedger;
  }, [initialLocalSnap, initiallyWiped, defaultLedger]);

  const [varieties, setVarieties] = useState<ChiliVariety[]>(
    () => initialSeedOrEmpty.varieties
  );
  const [stockLots, setStockLots] = useState<StockLot[]>(
    () => initialSeedOrEmpty.stockLots
  );
  const [manualDailyProfits, setManualDailyProfits] = useState<Record<string, ManualDailyProfitEntry>>(
    () => initialSeedOrEmpty.manualDailyProfits
  );
  const [drawerCash, setDrawerCash] = useState<number>(
    () => initialSeedOrEmpty.drawerCash
  );
  const [bankBalance, setBankBalance] = useState<number>(
    () => initialSeedOrEmpty.bankBalance
  );
  const [walletBalance, setWalletBalance] = useState<number>(
    () => initialSeedOrEmpty.walletBalance ?? 0
  );
  const [farmerPurchases, setFarmerPurchases] = useState<FarmerPurchase[]>(
    () => initialSeedOrEmpty.farmerPurchases
  );
  const [buyerSales, setBuyerSales] = useState<BuyerSale[]>(
    () => initialSeedOrEmpty.buyerSales
  );
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>(
    () => initialSeedOrEmpty.cashTransactions
  );
  const [moneyTransfers, setMoneyTransfers] = useState<MoneyTransfer[]>(
    () => initialSeedOrEmpty.moneyTransfers ?? []
  );
  const [profitPayouts, setProfitPayouts] = useState<ProfitPayout[]>(
    () => initialSeedOrEmpty.profitPayouts ?? []
  );
  const [shrinkageLogs, setShrinkageLogs] = useState<ShrinkageLog[]>(
    () => initialSeedOrEmpty.shrinkageLogs
  );
  const [eodHistory, setEodHistory] = useState<EodReconciliation[]>(
    () => initialSeedOrEmpty.eodHistory
  );
  const [buyerContacts, setBuyerContacts] = useState<BuyerContact[]>(
    () => initialSeedOrEmpty.buyerContacts
  );
  const [manualMarketRates, setManualMarketRates] = useState<ManualMarketRateEntry[]>(
    () => initialSeedOrEmpty.manualMarketRates ?? []
  );
  const [loans, setLoans] = useState<LoanRecord[]>(
    () => initialSeedOrEmpty.loans ?? []
  );
  const [loanMovements, setLoanMovements] = useState<LoanMovement[]>(
    () => initialSeedOrEmpty.loanMovements ?? []
  );
  const [loanCashByLocation, setLoanCashByLocation] = useState<LoanCashByLocation>(
    () =>
      initialSeedOrEmpty.loanCashByLocation ?? { ...DEFAULT_LOAN_CASH_BY_LOCATION }
  );
  const [heldUpBalance, setHeldUpBalance] = useState<number>(
    () => initialSeedOrEmpty.heldUpBalance ?? 0
  );
  const [lentLoans, setLentLoans] = useState<LentLoanRecord[]>(
    () => initialSeedOrEmpty.lentLoans ?? []
  );
  const [lentLoanMovements, setLentLoanMovements] = useState<LentLoanMovement[]>(
    () => initialSeedOrEmpty.lentLoanMovements ?? []
  );
  const [buyerAdvances, setBuyerAdvances] = useState<BuyerAdvanceRecord[]>(
    () => initialSeedOrEmpty.buyerAdvances ?? []
  );
  const [buyerAdvanceMovements, setBuyerAdvanceMovements] = useState<BuyerAdvanceMovement[]>(
    () => initialSeedOrEmpty.buyerAdvanceMovements ?? []
  );
  const [buyerAdvanceCashByLocation, setBuyerAdvanceCashByLocation] = useState<BuyerAdvanceCashByLocation>(
    () =>
      initialSeedOrEmpty.buyerAdvanceCashByLocation ?? {
        ...DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION,
      }
  );
  const [developerOverrides, setDeveloperOverridesState] = useState<DeveloperOverrides>(
    () => initialSeedOrEmpty.developerOverrides ?? { ...DEFAULT_DEVELOPER_OVERRIDES }
  );
  const [lifetimeTotals, setLifetimeTotalsState] = useState<PreservedLifetimeTotals>(
    () => normalizeLifetimeTotals(initialSeedOrEmpty.lifetimeTotals)
  );
  const [storedDailyCashHistory, setStoredDailyCashHistory] = useState<DailyCashHistoryEntry[]>(
    () => initialSeedOrEmpty.dailyCashHistory ?? []
  );
  const [moneyLocationHistory, setMoneyLocationHistory] = useState<MoneyLocationHistoryEntry[]>(
    () => initialSeedOrEmpty.moneyLocationHistory ?? []
  );

  // Guard flags: never overwrite IndexedDB until initial IDB hydration finishes,
  // never overwrite live user mutations during async hydration, and never re-write while wiped.
  const [isStorageHydrated, setIsStorageHydrated] = useState(false);
  const hasUserMutatedRef = useRef(false);
  const isWipedRef = useRef(initiallyWiped);

  const markActiveLedger = () => {
    hasUserMutatedRef.current = true;
    if (isWipedRef.current) {
      isWipedRef.current = false;
      setLedgerWipedFlag(false);
    }
  };

  const currentBucketSnap = (): LocationBucketSnapshot =>
    captureBucketSnapshot({
      drawerCash,
      bankBalance,
      walletBalance,
      heldUpBalance,
      loanCashByLocation,
      buyerAdvanceCashByLocation,
    });

  const recordBucketTransition = (
    before: LocationBucketSnapshot,
    afterInput: {
      drawerCash: number;
      bankBalance: number;
      walletBalance: number;
      heldUpBalance?: number;
      loanCashByLocation?: Partial<LoanCashByLocation>;
      buyerAdvanceCashByLocation?: Partial<BuyerAdvanceCashByLocation>;
    },
    meta: LocationHistoryTransitionMeta
  ) => {
    const after = captureBucketSnapshot({
      drawerCash: afterInput.drawerCash,
      bankBalance: afterInput.bankBalance,
      walletBalance: afterInput.walletBalance,
      heldUpBalance:
        typeof afterInput.heldUpBalance === 'number'
          ? afterInput.heldUpBalance
          : before.heldUpBalance,
      loanCashByLocation: afterInput.loanCashByLocation ?? before.loanCashByLocation,
      buyerAdvanceCashByLocation:
        afterInput.buyerAdvanceCashByLocation ?? before.buyerAdvanceCashByLocation,
    });
    const newEntries = diffBucketSnapshotsToHistoryEntries(before, after, meta);
    if (newEntries.length > 0) {
      setMoneyLocationHistory((prev) => [...newEntries.reverse(), ...prev]);
    }
  };

  // Hydrate from IndexedDB on mount (recovers full ledger if IDB is newer or localStorage was cleared)
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      void requestPersistentStorage();
      const idbSnap = await readSnapshotFromIndexedDB();
      if (cancelled || hasUserMutatedRef.current || isWipedRef.current) {
        if (!cancelled) setIsStorageHydrated(true);
        return;
      }

      const { source, snapshot } = selectNewerSnapshot(initialLocalSnap, idbSnap);
      if (source === 'idb' && snapshot) {
        setVarieties(snapshot.varieties);
        setStockLots(snapshot.stockLots);
        setManualDailyProfits(snapshot.manualDailyProfits);
        setDrawerCash(snapshot.drawerCash);
        setBankBalance(snapshot.bankBalance);
        setWalletBalance(snapshot.walletBalance ?? 0);
        setFarmerPurchases(snapshot.farmerPurchases);
        setBuyerSales(snapshot.buyerSales);
        setCashTransactions(snapshot.cashTransactions);
        setMoneyTransfers(snapshot.moneyTransfers ?? []);
        setProfitPayouts(snapshot.profitPayouts ?? []);
        setShrinkageLogs(snapshot.shrinkageLogs);
        setEodHistory(snapshot.eodHistory);
        setBuyerContacts(snapshot.buyerContacts);
        setManualMarketRates(snapshot.manualMarketRates ?? []);
        setLoans(snapshot.loans ?? []);
        setLoanMovements(snapshot.loanMovements ?? []);
        setLoanCashByLocation(
          snapshot.loanCashByLocation ?? { ...DEFAULT_LOAN_CASH_BY_LOCATION }
        );
        setHeldUpBalance(snapshot.heldUpBalance ?? 0);
        setLentLoans(snapshot.lentLoans ?? []);
        setLentLoanMovements(snapshot.lentLoanMovements ?? []);
        setBuyerAdvances(snapshot.buyerAdvances ?? []);
        setBuyerAdvanceMovements(snapshot.buyerAdvanceMovements ?? []);
        setBuyerAdvanceCashByLocation(
          snapshot.buyerAdvanceCashByLocation ?? { ...DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION }
        );
        setDeveloperOverridesState(
          snapshot.developerOverrides ?? { ...DEFAULT_DEVELOPER_OVERRIDES }
        );
        setLifetimeTotalsState(normalizeLifetimeTotals(snapshot.lifetimeTotals));
        setStoredDailyCashHistory(snapshot.dailyCashHistory ?? []);
        setMoneyLocationHistory(snapshot.moneyLocationHistory ?? []);
        writeSnapshotToLocalStorage(snapshot);
      }

      setIsStorageHydrated(true);
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [initialLocalSnap]);

  const dailyCashHistory = useMemo<DailyCashHistoryEntry[]>(() => {
    return computeDailyCashHistory({
      todayDate,
      drawerCash,
      bankBalance,
      walletBalance,
      cashTransactions,
      moneyTransfers,
      loanMovements,
      lentLoanMovements,
      eodHistory,
      existingHistory: storedDailyCashHistory,
    });
  }, [
    todayDate,
    drawerCash,
    bankBalance,
    walletBalance,
    cashTransactions,
    moneyTransfers,
    loanMovements,
    lentLoanMovements,
    eodHistory,
    storedDailyCashHistory,
  ]);

  // Automatically persist every stock batch, sale, purchase, cash & ledger update to BOTH localStorage and IndexedDB
  useEffect(() => {
    if (!isStorageHydrated || isWipedRef.current) return;

    const snapshot: PersistedLedgerSnapshot = {
      version: LEDGER_SCHEMA_VERSION,
      updatedAt: Date.now(),
      varieties,
      stockLots,
      manualDailyProfits,
      drawerCash,
      bankBalance,
      walletBalance,
      farmerPurchases,
      buyerSales,
      cashTransactions,
      moneyTransfers,
      profitPayouts,
      shrinkageLogs,
      eodHistory,
      buyerContacts,
      manualMarketRates,
      loans,
      loanMovements,
      loanCashByLocation,
      heldUpBalance,
      lentLoans,
      lentLoanMovements,
      buyerAdvances,
      buyerAdvanceMovements,
      buyerAdvanceCashByLocation,
      developerOverrides,
      lifetimeTotals,
      dailyCashHistory,
      moneyLocationHistory,
    };

    writeSnapshotToLocalStorage(snapshot);
    void writeSnapshotToIndexedDB(snapshot);
  }, [
    isStorageHydrated,
    varieties,
    stockLots,
    manualDailyProfits,
    drawerCash,
    bankBalance,
    walletBalance,
    farmerPurchases,
    buyerSales,
    cashTransactions,
    moneyTransfers,
    profitPayouts,
    shrinkageLogs,
    eodHistory,
    buyerContacts,
    manualMarketRates,
    loans,
    loanMovements,
    loanCashByLocation,
    heldUpBalance,
    lentLoans,
    lentLoanMovements,
    buyerAdvances,
    buyerAdvanceMovements,
    buyerAdvanceCashByLocation,
    developerOverrides,
    lifetimeTotals,
    dailyCashHistory,
    moneyLocationHistory,
  ]);

  // Derived Calculations
  const totalLiquidCash = useMemo(() => {
    return roundMoney(drawerCash + bankBalance + walletBalance);
  }, [drawerCash, bankBalance, walletBalance]);

  const loanUsageSummary = useMemo(() => {
    return computeLoanLocationUsage({
      loans,
      loanMovements,
      cashTransactions,
      moneyTransfers,
      loanCashByLocation,
      balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
    });
  }, [
    loans,
    loanMovements,
    cashTransactions,
    moneyTransfers,
    loanCashByLocation,
    drawerCash,
    bankBalance,
    walletBalance,
  ]);

  const activePreviousDaysOverride =
    developerOverrides.enabled &&
    typeof developerOverrides.previousDaysProfitOverride === 'number' &&
    Number.isFinite(developerOverrides.previousDaysProfitOverride)
      ? developerOverrides.previousDaysProfitOverride
      : null;

  const retainedProfitSummary = useMemo(() => {
    return calculateRetainedProfitSummary(
      buyerSales,
      cashTransactions,
      profitPayouts,
      shrinkageLogs,
      activePreviousDaysOverride !== null
        ? { todayDate, previousDaysProfitOverride: activePreviousDaysOverride }
        : undefined
    );
  }, [buyerSales, cashTransactions, profitPayouts, shrinkageLogs, activePreviousDaysOverride, todayDate]);

  const allTimeLifetimeTotals = useMemo<PreservedLifetimeTotals>(() => {
    const activeStats = computeActiveLifetimeStats({
      farmerPurchases,
      buyerSales,
      cashTransactions,
      shrinkageLogs,
      todayDate,
      developerOverrides,
    });
    return combineLifetimeTotals(lifetimeTotals, activeStats);
  }, [lifetimeTotals, farmerPurchases, buyerSales, cashTransactions, shrinkageLogs, todayDate, developerOverrides]);

  const inventoryValue = useMemo(() => {
    return calculateTotalInventoryValue(varieties, stockLots);
  }, [varieties, stockLots]);

  const totalBagsInStock = useMemo(() => {
    return varieties.reduce((acc, v) => acc + v.bagsInStock, 0);
  }, [varieties]);

  const totalKgInStock = useMemo(() => {
    return varieties.reduce((acc, v) => acc + v.netKgInStock, 0);
  }, [varieties]);

  const uncollectedCredits = useMemo(() => {
    return roundMoney(
      buyerSales.reduce((acc, s) => acc + getSalePaymentTotals(s).remainingCredit, 0)
    );
  }, [buyerSales]);

  const totalFarmerPayables = useMemo(() => {
    return farmerPurchases.reduce((acc, p) => acc + (p.unpaidPayableToFarmer || 0), 0);
  }, [farmerPurchases]);

  const unspentBuyerAdvances = useMemo(() => {
    return getTotalUnspentBuyerAdvanceObligation(buyerAdvances);
  }, [buyerAdvances]);

  const totalCapitalWithdrawals = useMemo(() => {
    return calculateCapitalWithdrawalsTotal(cashTransactions);
  }, [cashTransactions]);

  const netDepositedBaseCapital = useMemo(() => {
    return calculateNetBaseCapital(cashTransactions);
  }, [cashTransactions]);

  const totalWorkingCapital = useMemo(() => {
    return calculateWorkingCapital(
      roundMoney(totalLiquidCash + Math.max(0, heldUpBalance)),
      inventoryValue,
      uncollectedCredits,
      unspentBuyerAdvances
    ).totalWorkingCapital;
  }, [totalLiquidCash, heldUpBalance, inventoryValue, uncollectedCredits, unspentBuyerAdvances]);

  const workingCapitalBreakdown = useMemo(() => {
    return calculateWorkingCapitalBreakdown({
      todayDate,
      drawerCash,
      bankBalance,
      walletBalance,
      heldUpBalance,
      inventoryValue,
      uncollectedCredits,
      totalFarmerPayables,
      unspentBuyerAdvances,
      buyerSales,
      cashTransactions,
      profitPayouts,
      shrinkageLogs,
      previousDaysProfitOverride: activePreviousDaysOverride,
    });
  }, [
    todayDate,
    drawerCash,
    bankBalance,
    walletBalance,
    heldUpBalance,
    inventoryValue,
    uncollectedCredits,
    totalFarmerPayables,
    unspentBuyerAdvances,
    buyerSales,
    cashTransactions,
    profitPayouts,
    shrinkageLogs,
    activePreviousDaysOverride,
  ]);

  const creditAging = useMemo(() => {
    const items = buyerSales.map((s) => ({
      amountRemaining: getSalePaymentTotals(s).remainingCredit,
      dueDateStr: s.dueDate,
    }));
    return calculateCreditAging(items, todayDate);
  }, [buyerSales, todayDate]);

  const capitalMeltRisk = useMemo(() => {
    return creditAging.fourToSevenDays + creditAging.severeOverdue;
  }, [creditAging]);

  // Comprehensive Daily Profits History
  const dailyProfitsHistory = useMemo(() => {
    // Collect all unique dates across real trading sales, expenses, spoilage, and credit write-offs
    const realSales = buyerSales.filter((s) => !s.isOpeningBaseline);
    const datesSet = new Set<string>();
    realSales.forEach((s) => datesSet.add(s.date));
    buyerSales.forEach((s) => {
      if ((s.writeOffAmount || 0) > 0) {
        const wDate = (s.writeOffDate || '').trim() || s.date;
        if (wDate) datesSet.add(wDate);
      }
    });
    cashTransactions.forEach((t) => datesSet.add(t.date));
    shrinkageLogs.forEach((l) => {
      if (l.date) datesSet.add(l.date);
    });
    datesSet.add(todayDate);

    const sortedDates = Array.from(datesSet).sort((a, b) => b.localeCompare(a));

    return sortedDates.map((date) => {
      const dateSales = realSales.filter((s) => s.date === date);
      const dateExpenses = cashTransactions
        .filter((t) => t.date === date && t.type === 'OPERATING_EXPENSE')
        .reduce((acc, t) => acc + t.amount, 0);
      const dateSpoilageLosses = shrinkageLogs
        .filter((l) => l.date === date)
        .reduce((acc, l) => acc + (Number.isFinite(l.estimatedCostLoss) ? l.estimatedCostLoss : 0), 0);
      const dateWriteOffLosses = buyerSales
        .filter((s) => ((s.writeOffAmount || 0) > 0) && (((s.writeOffDate || '').trim() || s.date) === date))
        .reduce((acc, s) => acc + Math.max(0, s.writeOffAmount || 0), 0);

      const salesRevenue = dateSales.reduce((acc, s) => acc + s.totalAmount, 0);
      const grossProfit = dateSales.reduce((acc, s) => acc + s.grossProfit, 0);
      const costOfGoodsSold = dateSales.reduce((acc, s) => acc + (s.totalAmount - s.grossProfit), 0);
      const cashExpensesRounded = Math.round(dateExpenses);
      const shrinkageLossesRounded = Math.round(dateSpoilageLosses);
      const writeOffLossesRounded = roundMoney(dateWriteOffLosses);
      const totalExpensesWithShrinkage = cashExpensesRounded + shrinkageLossesRounded;
      const netDailyProfit = roundMoney(
        grossProfit - totalExpensesWithShrinkage - writeOffLossesRounded
      );
      const profitMarginPercent = salesRevenue > 0 ? (netDailyProfit / salesRevenue) * 100 : 0;
      const totalBagsSold = dateSales.reduce((acc, s) => acc + s.bagsCount, 0);
      const totalKgSold = dateSales.reduce((acc, s) => acc + s.netWeightKg, 0);

      // Variety breakdown across single and multi-variety items
      let wanniKg = 0;
      let wanniRevenue = 0;
      let wanniProfit = 0;

      let michKg = 0;
      let michRevenue = 0;
      let michProfit = 0;

      dateSales.forEach((s) => {
        if (s.items && s.items.length > 0) {
          s.items.forEach((item) => {
            if (item.varietyName.toLowerCase().includes('wanni') || item.varietyId === 'var-wanni') {
              wanniKg += item.netWeightKg;
              wanniRevenue += item.lineTotal;
              wanniProfit += item.lineGrossProfit;
            } else if (item.varietyName.toLowerCase().includes('mich') || item.varietyId === 'var-mich') {
              michKg += item.netWeightKg;
              michRevenue += item.lineTotal;
              michProfit += item.lineGrossProfit;
            }
          });
        } else {
          // Fallback legacy single-item
          if (s.varietyName.toLowerCase().includes('wanni') || s.varietyId === 'var-wanni') {
            wanniKg += s.netWeightKg;
            wanniRevenue += s.totalAmount;
            wanniProfit += s.grossProfit;
          } else if (s.varietyName.toLowerCase().includes('mich') || s.varietyId === 'var-mich') {
            michKg += s.netWeightKg;
            michRevenue += s.totalAmount;
            michProfit += s.grossProfit;
          }
        }
      });

      return {
        date,
        salesRevenue,
        costOfGoodsSold,
        grossProfit,
        operatingExpenses: totalExpensesWithShrinkage,
        cashExpenses: cashExpensesRounded,
        shrinkageLosses: shrinkageLossesRounded,
        writeOffLosses: writeOffLossesRounded,
        netDailyProfit,
        profitMarginPercent: Math.round(profitMarginPercent * 10) / 10,
        totalBagsSold,
        totalKgSold,
        salesCount: dateSales.length,
        varietyBreakdown: {
          wanniKg,
          wanniRevenue,
          wanniProfit,
          michKg,
          michRevenue,
          michProfit,
        },
      };
    });
  }, [buyerSales, cashTransactions, shrinkageLogs, todayDate]);

  const todayProfitSummary = useMemo(() => {
    return (
      dailyProfitsHistory.find((d) => d.date === todayDate) || {
        date: todayDate,
        salesRevenue: 0,
        costOfGoodsSold: 0,
        grossProfit: 0,
        operatingExpenses: 0,
        cashExpenses: 0,
        shrinkageLosses: 0,
        writeOffLosses: 0,
        netDailyProfit: 0,
        profitMarginPercent: 0,
        totalBagsSold: 0,
        totalKgSold: 0,
        salesCount: 0,
        varietyBreakdown: {
          wanniKg: 0,
          wanniRevenue: 0,
          wanniProfit: 0,
          michKg: 0,
          michRevenue: 0,
          michProfit: 0,
        },
      }
    );
  }, [dailyProfitsHistory, todayDate]);

  const todayStats = useMemo(() => {
    const todayPurchases = farmerPurchases.filter(
      (p) => p.date === todayDate && !p.isOpeningBaseline
    );
    const todaySales = buyerSales.filter(
      (s) => s.date === todayDate && !s.isOpeningBaseline
    );
    const todayTxs = cashTransactions.filter((t) => t.date === todayDate);

    const farmerPayouts = todayPurchases.reduce((acc, p) => acc + p.netCashPaidToFarmer, 0);
    const salesGross = todaySales.reduce((acc, s) => acc + s.totalAmount, 0);
    const realizedProfit = todaySales.reduce((acc, s) => acc + s.grossProfit, 0);

    const cashCollected = todayTxs
      .filter((t) => t.type === 'CREDIT_COLLECTION' || t.type === 'BUYER_CASH_SALE')
      .reduce((acc, t) => acc + t.amount, 0);

    const cashExpenses = todayTxs
      .filter((t) => t.type === 'OPERATING_EXPENSE')
      .reduce((acc, t) => acc + t.amount, 0);

    const spoilageLosses = shrinkageLogs
      .filter((l) => l.date === todayDate)
      .reduce((acc, l) => acc + (Number.isFinite(l.estimatedCostLoss) ? l.estimatedCostLoss : 0), 0);

    const writeOffLosses = buyerSales
      .filter(
        (s) =>
          (s.writeOffAmount || 0) > 0 && (((s.writeOffDate || '').trim() || s.date) === todayDate)
      )
      .reduce((acc, s) => acc + Math.max(0, s.writeOffAmount || 0), 0);

    const expenses = Math.round(cashExpenses + spoilageLosses);
    const netProfit = roundMoney(realizedProfit - expenses - writeOffLosses);

    return {
      farmerPayouts,
      salesGross,
      cashCollected,
      realizedProfit,
      expenses,
      netProfit,
    };
  }, [farmerPurchases, buyerSales, cashTransactions, shrinkageLogs, todayDate]);

  // Derived Buyers Directory (Combines contacts with transaction history)
  const buyersDirectory = useMemo<BuyerSummary[]>(() => {
    const buyersMap = new Map<string, BuyerSummary>();

    // 1. Initialize from buyerContacts
    buyerContacts.forEach((contact) => {
      const key = contact.name.trim().toLowerCase();
      buyersMap.set(key, {
        id: contact.id,
        name: contact.name,
        phone: contact.phone,
        town: contact.town || 'Local Wholesaler',
        notes: contact.notes,
        totalOrders: 0,
        totalKgBought: 0,
        totalBagsBought: 0,
        totalAmountBilled: 0,
        totalPaid: 0,
        outstandingBalance: 0,
        lastSaleDate: contact.createdAt,
        preferredVarieties: [],
      });
    });

    // 2. Aggregate sales metrics from all buyerSales
    buyerSales.forEach((sale) => {
      const key = sale.buyerName.trim().toLowerCase();
      let buyer = buyersMap.get(key);
      const { totalPaid, advanceApplied, remainingCredit: remaining } = getSalePaymentTotals(sale);
      const paid = totalPaid + advanceApplied;

      if (!buyer) {
        buyer = {
          id: `buy-${key.replace(/[^a-z0-9]/g, '-')}`,
          name: sale.buyerName,
          phone: sale.buyerPhone || 'Not provided',
          town: 'Local Wholesaler',
          totalOrders: 0,
          totalKgBought: 0,
          totalBagsBought: 0,
          totalAmountBilled: 0,
          totalPaid: 0,
          outstandingBalance: 0,
          lastSaleDate: sale.date,
          preferredVarieties: [],
        };
        buyersMap.set(key, buyer);
      }

      if (!sale.isOpeningBaseline) {
        buyer.totalOrders += 1;
        buyer.totalKgBought += sale.netWeightKg;
        buyer.totalBagsBought += sale.bagsCount;
        buyer.totalAmountBilled += sale.totalAmount;
        buyer.totalPaid += paid;
      }
      buyer.outstandingBalance += remaining;

      if (!buyer.phone || buyer.phone === 'Not provided') {
        if (sale.buyerPhone) buyer.phone = sale.buyerPhone;
      }

      if (!sale.isOpeningBaseline && new Date(sale.date).getTime() > new Date(buyer.lastSaleDate).getTime()) {
        buyer.lastSaleDate = sale.date;
      }

      if (!sale.isOpeningBaseline && sale.varietyName && !buyer.preferredVarieties.includes(sale.varietyName)) {
        buyer.preferredVarieties.push(sale.varietyName);
      }
    });

    return Array.from(buyersMap.values()).sort(
      (a, b) => b.totalAmountBilled - a.totalAmountBilled || b.outstandingBalance - a.outstandingBalance
    );
  }, [buyerContacts, buyerSales]);

  const totalBuyersCount = buyersDirectory.length;

  // Action: Add new Buyer Contact
  const addBuyerContact = (data: {
    name: string;
    phone: string;
    town?: string;
    notes?: string;
  }) => {
    if (!data.name.trim()) return { success: false, message: 'Buyer name is required' };
    markActiveLedger();
    const currentDay = getLocalDateString();
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const newContact: BuyerContact = {
      id: `buy-${Date.now()}`,
      name: data.name.trim(),
      phone: data.phone.trim(),
      town: data.town?.trim(),
      notes: data.notes?.trim(),
      createdAt: currentDay,
    };
    setBuyerContacts((prev) => [newContact, ...prev]);
    return { success: true, message: 'Buyer contact added successfully', contact: newContact };
  };

  // Action: Add Farmer Purchase (Supports Spot Cash, Pay Later, Split, and Buyer Advance Fund; Sacks Optional, No Tare)
  const addFarmerPurchase = (data: {
    farmerName: string;
    phone: string;
    village: string;
    varietyId: string;
    customItemName?: string;
    bagsCount?: number;
    grossWeightKg: number;
    tarePerBagKg?: number;
    ratePerKg: number;
    unloadingLaborFee: number;
    weighScaleFee: number;
    paymentType?: 'FULL_CASH' | 'PAY_LATER' | 'SPLIT';
    cashPaidNow?: number;
    paymentDueDate?: string;
    paymentModeForCash?: 'CASH' | 'BANK_UPI' | 'WALLET';
    coverShortfallFromLoan?: boolean;
    payFullyFromLoan?: boolean;
    buyerAdvanceId?: string;
    notes?: string;
  }) => {
    const trimmedCustom = data.customItemName?.trim();
    const resolvedFarmerName = data.farmerName.trim() || 'Market Supplier';

    let variety = trimmedCustom
      ? varieties.find((v) => v.name.trim().toLowerCase() === trimmedCustom.toLowerCase())
      : varieties.find((v) => v.id === data.varietyId);
    let isNewVariety = false;

    if (!variety && trimmedCustom) {
      const slug = trimmedCustom.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      variety = {
        id: `var-${slug || Date.now()}`,
        name: trimmedCustom,
        localName: trimmedCustom,
        grade: 'Commercial Green',
        bagsInStock: 0,
        netKgInStock: 0,
        avgCostPerKg: data.ratePerKg,
        benchmarkMarketRate: 0,
      };
      isNewVariety = true;
    }

    if (!variety) return { success: false, message: 'Selected item or variety not found' };

    const cleanBagsCount = Math.max(0, Math.round(data.bagsCount || 0));
    const cleanTare = Math.max(0, data.tarePerBagKg ?? 0);
    const netWeightKg = calculateNetWeight(data.grossWeightKg, cleanBagsCount, cleanTare);
    if (netWeightKg <= 0) return { success: false, message: 'Weight (kg) must be greater than zero' };
    if (!Number.isFinite(data.ratePerKg) || data.ratePerKg < 0) {
      return { success: false, message: 'Price per kg must be 0 or greater' };
    }

    const totalGross = roundMoney(netWeightKg * data.ratePerKg);
    const cleanLabor = Math.max(0, roundMoney(data.unloadingLaborFee || 0));
    const cleanScale = Math.max(0, roundMoney(data.weighScaleFee || 0));
    const netTotalPayable = Math.max(0, roundMoney(totalGross - cleanLabor - cleanScale));

    const paymentType = data.paymentType || 'FULL_CASH';
    let actualCashPaid = 0;
    let unpaidPayable = 0;

    if (paymentType === 'FULL_CASH') {
      actualCashPaid = netTotalPayable;
      unpaidPayable = 0;
    } else if (paymentType === 'PAY_LATER') {
      actualCashPaid = 0;
      unpaidPayable = netTotalPayable;
    } else {
      actualCashPaid = Math.min(netTotalPayable, Math.max(0, data.cashPaidNow ?? 0));
      unpaidPayable = Math.max(0, netTotalPayable - actualCashPaid);
    }

    const nowDateObj = new Date();
    const baseTs = nowDateObj.getTime();
    const nowIso = nowDateObj.toISOString();
    const timeLabel = formatTime24(nowDateObj);
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);

    const purchaseId = `pur-${baseTs}`;
    const invoiceNo = `FP-${nowDateObj.getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;

    let loc: MoneyLocation | undefined;
    let channel: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | undefined;
    let ownCashPaid = 0;
    let loanMoneyPaid = 0;
    let buyerAdvanceIdUsed: string | undefined;
    let buyerAdvancePaid = 0;
    let nextAdvState: ReturnType<typeof applySpendBuyerAdvanceOnPurchase>['nextState'] | undefined;

    if (actualCashPaid > 0) {
      if (data.buyerAdvanceId) {
        const advRes = applySpendBuyerAdvanceOnPurchase(
          {
            balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
            loanCashByLocation,
            buyerAdvanceCashByLocation,
            buyerAdvances,
            buyerAdvanceMovements,
            cashTransactions,
          },
          {
            advanceId: data.buyerAdvanceId,
            amount: actualCashPaid,
            purchaseId,
            date: currentDay,
            time: timeLabel,
            notes: `Stock purchased from ${resolvedFarmerName} (${netWeightKg} kg ${variety.name})`,
            idSeed: baseTs,
          }
        );
        if (!advRes.success || !advRes.nextState || !advRes.advance) {
          return { success: false, message: advRes.message };
        }
        loc = advRes.advance.location;
        channel = locationToChannel(loc);
        buyerAdvanceIdUsed = advRes.advance.id;
        buyerAdvancePaid = actualCashPaid;
        nextAdvState = advRes.nextState;
      } else {
        if (
          data.paymentModeForCash !== 'CASH' &&
          data.paymentModeForCash !== 'BANK_UPI' &&
          data.paymentModeForCash !== 'WALLET'
        ) {
          return {
            success: false,
            message: 'Please select a payment location (Drawer, Bank Account, or Wallet).',
          };
        }
        loc =
          data.paymentModeForCash === 'CASH'
            ? 'DRAWER'
            : data.paymentModeForCash === 'BANK_UPI'
            ? 'BANK'
            : 'WALLET';
        channel = locationToChannel(loc);
        const totalInLoc = loc === 'DRAWER' ? drawerCash : loc === 'BANK' ? bankBalance : walletBalance;
        const clampedLoans = clampLoanCashByLocation(
          { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
          loanCashByLocation
        );
        const clampedAdv = clampBuyerAdvanceCashByLocation(
          { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
          clampedLoans,
          buyerAdvanceCashByLocation
        );
        const loanInLoc = clampedLoans[loc];
        const advInLoc = clampedAdv[loc];
        const ownInLoc = getOwnCashAtLocation(totalInLoc, loanInLoc, advInLoc);

        const split = computeLoanCoveredPaymentSplit({
          locationLabel: MONEY_LOCATION_LABELS[loc],
          ownCash: ownInLoc,
          loanCash: loanInLoc,
          amount: actualCashPaid,
          coverShortfallFromLoan: Boolean(data.coverShortfallFromLoan),
          payFullyFromLoan: Boolean(data.payFullyFromLoan),
        });
        if (!split.ok) {
          return {
            success: false,
            message:
              split.message ||
              `Insufficient funds in ${MONEY_LOCATION_LABELS[loc]} (Own Cash: Rs. ${ownInLoc.toLocaleString('en-LK')}, Loan Money: Rs. ${loanInLoc.toLocaleString('en-LK')}).`,
          };
        }
        ownCashPaid = split.ownCashPaid;
        loanMoneyPaid = split.loanMoneyPaid;
      }
    }

    const paymentStatus = unpaidPayable === 0 ? 'PAID' : actualCashPaid > 0 ? 'PARTIAL' : 'PAY_LATER';

    const newPurchase: FarmerPurchase = {
      id: purchaseId,
      invoiceNo,
      date: currentDay,
      time: timeLabel,
      createdAt: nowIso,
      timestamp: baseTs,
      farmerName: resolvedFarmerName,
      phone: data.phone.trim(),
      village: data.village.trim(),
      varietyId: variety.id,
      varietyName: variety.name,
      bagsCount: cleanBagsCount,
      grossWeightKg: netWeightKg,
      tarePerBagKg: cleanTare,
      netWeightKg,
      ratePerKg: data.ratePerKg,
      totalGrossAmount: totalGross,
      unloadingLaborFee: data.unloadingLaborFee,
      weighScaleFee: data.weighScaleFee,
      netCashPaidToFarmer: actualCashPaid,
      paymentStatus,
      unpaidPayableToFarmer: unpaidPayable,
      paymentDueDate: unpaidPayable > 0 ? (data.paymentDueDate || currentDay) : currentDay,
      paymentSettledDate: unpaidPayable === 0 ? currentDay : undefined,
      paymentMode: channel,
      ownCashPaid,
      loanMoneyPaid,
      buyerAdvanceId: buyerAdvanceIdUsed,
      buyerAdvancePaid: buyerAdvancePaid > 0 ? buyerAdvancePaid : undefined,
      notes: data.notes,
    };

    const newLot: StockLot = {
      id: `lot-${baseTs}`,
      purchaseId: newPurchase.id,
      invoiceNo: newPurchase.invoiceNo,
      date: currentDay,
      time: timeLabel,
      createdAt: nowIso,
      timestamp: baseTs,
      farmerName: resolvedFarmerName,
      varietyId: variety.id,
      varietyName: variety.name,
      ratePerKg: data.ratePerKg,
      initialBags: cleanBagsCount,
      remainingBags: cleanBagsCount,
      initialWeightKg: netWeightKg,
      remainingWeightKg: netWeightKg,
    };

    const nextStockLots = [newLot, ...stockLots];
    setStockLots(nextStockLots);

    const resolvedVariety = variety;
    setVarieties((prev) => {
      const base = isNewVariety ? [...prev, resolvedVariety] : prev;
      return base.map((v) =>
        v.id === resolvedVariety.id ? summarizeVarietyStockFromLots(v, nextStockLots) : v
      );
    });

    if (actualCashPaid > 0 && loc && channel) {
      const beforeSnap = currentBucketSnap();
      if (nextAdvState) {
        setDrawerCash(nextAdvState.balances.DRAWER);
        setBankBalance(nextAdvState.balances.BANK);
        setWalletBalance(nextAdvState.balances.WALLET);
        setBuyerAdvances(nextAdvState.buyerAdvances);
        setBuyerAdvanceMovements(nextAdvState.buyerAdvanceMovements);
        if (nextAdvState.buyerAdvanceCashByLocation) {
          setBuyerAdvanceCashByLocation(nextAdvState.buyerAdvanceCashByLocation);
        }
        recordBucketTransition(
          beforeSnap,
          {
            drawerCash: nextAdvState.balances.DRAWER,
            bankBalance: nextAdvState.balances.BANK,
            walletBalance: nextAdvState.balances.WALLET,
            buyerAdvanceCashByLocation: nextAdvState.buyerAdvanceCashByLocation,
          },
          {
            actionType: 'PURCHASE',
            actionLabel: 'Farmer Purchase (Advance Fund)',
            linkedId: newPurchase.id,
            linkedLabel: newPurchase.invoiceNo,
            description: `Purchase from ${resolvedFarmerName} (${netWeightKg} kg ${variety.name}) paid via Buyer Advance`,
            timestamp: baseTs,
            createdAt: nowIso,
            date: currentDay,
            time: timeLabel,
          }
        );
      } else {
        const nextDrawer =
          loc === 'DRAWER' ? roundMoney(Math.max(0, drawerCash - actualCashPaid)) : drawerCash;
        const nextBank =
          loc === 'BANK' ? roundMoney(Math.max(0, bankBalance - actualCashPaid)) : bankBalance;
        const nextWallet =
          loc === 'WALLET' ? roundMoney(Math.max(0, walletBalance - actualCashPaid)) : walletBalance;
        const nextLoanCash =
          loanMoneyPaid > 0
            ? {
                ...loanCashByLocation,
                [loc]: roundMoney(Math.max(0, (loanCashByLocation[loc] || 0) - loanMoneyPaid)),
              }
            : loanCashByLocation;

        setDrawerCash(nextDrawer);
        setBankBalance(nextBank);
        setWalletBalance(nextWallet);
        if (loanMoneyPaid > 0) {
          setLoanCashByLocation(nextLoanCash);
        }
        recordBucketTransition(
          beforeSnap,
          {
            drawerCash: nextDrawer,
            bankBalance: nextBank,
            walletBalance: nextWallet,
            loanCashByLocation: nextLoanCash,
          },
          {
            actionType: 'PURCHASE',
            actionLabel: 'Farmer Purchase',
            linkedId: newPurchase.id,
            linkedLabel: newPurchase.invoiceNo,
            description: `Purchase from ${resolvedFarmerName} (${netWeightKg} kg ${variety.name})`,
            timestamp: baseTs,
            createdAt: nowIso,
            date: currentDay,
            time: timeLabel,
          }
        );
      }

      const sacksText = cleanBagsCount > 0 ? `${cleanBagsCount} sacks / ` : '';
      const newTx: CashTransaction = {
        id: `tx-${baseTs}`,
        date: currentDay,
        time: timeLabel,
        createdAt: nowIso,
        timestamp: baseTs,
        type: 'FARMER_PAYOUT',
        category: buyerAdvancePaid > 0 ? 'Buyer Advance Stock Purchase' : 'Farmer Cash Purchase',
        amount: actualCashPaid,
        description: `${paymentType === 'SPLIT' ? 'Advance cash paid' : 'Spot cash paid'} to ${resolvedFarmerName} (${sacksText}${netWeightKg} kg ${variety.name})${
          buyerAdvancePaid > 0
            ? ` [Paid from Buyer Advance Fund]`
            : loanMoneyPaid > 0
            ? ` [Loan Money covered: Rs. ${loanMoneyPaid.toLocaleString('en-LK')}]`
            : ''
        }`,
        paymentMode: channel,
        relatedEntityId: newPurchase.id,
        ownCashPortion: ownCashPaid,
        loanMoneyPortion: loanMoneyPaid,
        buyerAdvancePortion: buyerAdvancePaid > 0 ? buyerAdvancePaid : 0,
      };
      setCashTransactions((prev) => [newTx, ...prev]);
    }

    markActiveLedger();
    setFarmerPurchases((prev) => [newPurchase, ...prev]);

    return { success: true, message: 'Farmer purchase recorded successfully', purchase: newPurchase };
  };

  // Action: Atomic Multi-Item Farmer Purchase Bill (Chilli + Any Produce Items Together)
  const addFarmerPurchaseBill: ChiliContextType['addFarmerPurchaseBill'] = (data) => {
    const validInputItems = (data.items || []).filter(
      (it) => Number(it.grossWeightKg) > 0 || Number(it.ratePerKg) > 0 || (it.customItemName || '').trim()
    );
    if (validInputItems.length === 0) {
      return { success: false, message: 'Please add at least one item with weight and price' };
    }

    const workingVarieties = [...varieties];
    const resolvedItems: Array<{
      rowId: string;
      variety: ChiliVariety;
      bagsCount: number;
      weightKg: number;
      ratePerKg: number;
    }> = [];

    for (let idx = 0; idx < validInputItems.length; idx++) {
      const it = validInputItems[idx];
      const trimmedCustom = it.customItemName?.trim();
      let variety: ChiliVariety | undefined;

      if (trimmedCustom) {
        variety = workingVarieties.find(
          (v) => v.name.trim().toLowerCase() === trimmedCustom.toLowerCase()
        );
        if (!variety) {
          const slug = trimmedCustom
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          variety = {
            id: `var-${slug || `${Date.now()}-${idx}`}`,
            name: trimmedCustom,
            localName: trimmedCustom,
            grade: 'Commercial Green',
            bagsInStock: 0,
            netKgInStock: 0,
            avgCostPerKg: Number(it.ratePerKg) || 0,
            benchmarkMarketRate: 0,
          };
          workingVarieties.push(variety);
        }
      } else if (it.varietyId) {
        variety = workingVarieties.find((v) => v.id === it.varietyId);
      }

      if (!variety) {
        return { success: false, message: `Item #${idx + 1}: Please select or enter an item name` };
      }
      if (!(Number(it.grossWeightKg) > 0)) {
        return { success: false, message: `${variety.name}: Weight (kg) must be greater than zero` };
      }
      if (typeof it.ratePerKg !== 'number' || !Number.isFinite(it.ratePerKg) || it.ratePerKg < 0) {
        return { success: false, message: `${variety.name}: Price per kg must be 0 or greater` };
      }

      resolvedItems.push({
        rowId: `bill-${idx}`,
        variety,
        bagsCount: Math.max(0, Math.round(it.bagsCount || 0)),
        weightKg: Number(it.grossWeightKg),
        ratePerKg: Number(it.ratePerKg),
      });
    }

    const resolvedFarmerName = data.farmerName.trim() || 'Market Supplier';
    const paymentType = data.paymentType || 'FULL_CASH';

    const billSummary = computeBuyBillSummary(
      resolvedItems.map((r) => ({
        rowId: r.rowId,
        itemName: r.variety.name,
        varietyId: r.variety.id,
        weightKg: r.weightKg,
        ratePerKg: r.ratePerKg,
        bagsCount: r.bagsCount,
      })),
      data.unloadingLaborFee,
      data.weighScaleFee,
      paymentType,
      data.cashPaidNow ?? 0
    );

    const actualCashPaid = billSummary.actualCashPaid;
    let loc: MoneyLocation | undefined;
    let channel: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | undefined;
    let totalOwnCashPaid = 0;
    let totalLoanMoneyPaid = 0;
    let buyerAdvanceUsed: BuyerAdvanceRecord | undefined;

    if (actualCashPaid > 0) {
      if (data.buyerAdvanceId) {
        buyerAdvanceUsed = buyerAdvances.find((a) => a.id === data.buyerAdvanceId);
        if (!buyerAdvanceUsed) {
          return { success: false, message: 'Selected Buyer Advance fund was not found.' };
        }
        loc = buyerAdvanceUsed.location;
        channel = locationToChannel(loc);
        const clampedLoans = clampLoanCashByLocation(
          { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
          loanCashByLocation
        );
        const clampedAdv = clampBuyerAdvanceCashByLocation(
          { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
          clampedLoans,
          buyerAdvanceCashByLocation
        );
        if (actualCashPaid > buyerAdvanceUsed.remainingPurchaseCash + 0.01) {
          return {
            success: false,
            message: `${buyerAdvanceUsed.buyerName}'s Buyer Advance only has Rs. ${buyerAdvanceUsed.remainingPurchaseCash.toLocaleString('en-LK')} cash left for stock purchases.`,
          };
        }
        if (actualCashPaid > clampedAdv[loc] + 0.01) {
          return {
            success: false,
            message: `Insufficient Buyer Advance Cash in ${MONEY_LOCATION_LABELS[loc]} (Rs. ${clampedAdv[loc].toLocaleString('en-LK')} available).`,
          };
        }
      } else {
        if (
          data.paymentModeForCash !== 'CASH' &&
          data.paymentModeForCash !== 'BANK_UPI' &&
          data.paymentModeForCash !== 'WALLET'
        ) {
          return {
            success: false,
            message: 'Please select a payment location (Drawer, Bank Account, or Wallet).',
          };
        }
        loc =
          data.paymentModeForCash === 'CASH'
            ? 'DRAWER'
            : data.paymentModeForCash === 'BANK_UPI'
            ? 'BANK'
            : 'WALLET';
        channel = locationToChannel(loc);
        const totalInLoc = loc === 'DRAWER' ? drawerCash : loc === 'BANK' ? bankBalance : walletBalance;
        const clampedLoans = clampLoanCashByLocation(
          { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
          loanCashByLocation
        );
        const clampedAdv = clampBuyerAdvanceCashByLocation(
          { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
          clampedLoans,
          buyerAdvanceCashByLocation
        );
        const loanInLoc = clampedLoans[loc];
        const advInLoc = clampedAdv[loc];
        const ownInLoc = getOwnCashAtLocation(totalInLoc, loanInLoc, advInLoc);

        const split = computeLoanCoveredPaymentSplit({
          locationLabel: MONEY_LOCATION_LABELS[loc],
          ownCash: ownInLoc,
          loanCash: loanInLoc,
          amount: actualCashPaid,
          coverShortfallFromLoan: Boolean(data.coverShortfallFromLoan),
          payFullyFromLoan: Boolean(data.payFullyFromLoan),
        });
        if (!split.ok) {
          return {
            success: false,
            message:
              split.message ||
              `Insufficient funds in ${MONEY_LOCATION_LABELS[loc]} (Own Cash: Rs. ${ownInLoc.toLocaleString('en-LK')}, Loan Money: Rs. ${loanInLoc.toLocaleString('en-LK')}).`,
          };
        }
        totalOwnCashPaid = split.ownCashPaid;
        totalLoanMoneyPaid = split.loanMoneyPaid;
      }
    }

    const allocatedLines = allocateBuyBillAcrossItems(billSummary);
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);

    const baseTs = nowDateObj.getTime();
    const nowIso = nowDateObj.toISOString();
    const billCode = `FP-${nowDateObj.getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const timeLabel = formatTime24(nowDateObj);

    const newPurchases: FarmerPurchase[] = [];
    const newLots: StockLot[] = [];
    const newTxs: CashTransaction[] = [];

    let remainingOwnToAssign = totalOwnCashPaid;
    let remainingLoanToAssign = totalLoanMoneyPaid;
    let workingAdvState = {
      balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
      loanCashByLocation,
      buyerAdvanceCashByLocation,
      buyerAdvances,
      buyerAdvanceMovements,
      cashTransactions,
    };

    for (let idx = 0; idx < allocatedLines.length; idx++) {
      const line = allocatedLines[idx];
      const matched = resolvedItems[idx];
      const invoiceNo = allocatedLines.length > 1 ? `${billCode}-${idx + 1}` : billCode;
      const paymentStatus =
        line.unpaidPayableToFarmer === 0
          ? 'PAID'
          : line.netCashPaidToFarmer > 0
          ? 'PARTIAL'
          : 'PAY_LATER';

      const lineCash = line.netCashPaidToFarmer;
      let lineOwn = 0;
      let lineLoan = 0;
      let lineAdvPaid = 0;
      const purchaseId = `pur-${baseTs}-${idx}`;
      const itemTs = baseTs + idx;

      if (lineCash > 0) {
        if (buyerAdvanceUsed) {
          const stepRes = applySpendBuyerAdvanceOnPurchase(workingAdvState, {
            advanceId: buyerAdvanceUsed.id,
            amount: lineCash,
            purchaseId,
            date: currentDay,
            time: timeLabel,
            notes: `Stock purchased from ${resolvedFarmerName} (${line.netWeightKg} kg ${matched.variety.name})`,
            idSeed: itemTs,
          });
          if (!stepRes.success || !stepRes.nextState) {
            return { success: false, message: stepRes.message };
          }
          workingAdvState = {
            balances: stepRes.nextState.balances,
            loanCashByLocation: stepRes.nextState.loanCashByLocation || workingAdvState.loanCashByLocation,
            buyerAdvanceCashByLocation:
              stepRes.nextState.buyerAdvanceCashByLocation || workingAdvState.buyerAdvanceCashByLocation,
            buyerAdvances: stepRes.nextState.buyerAdvances,
            buyerAdvanceMovements: stepRes.nextState.buyerAdvanceMovements,
            cashTransactions: stepRes.nextState.cashTransactions,
          };
          lineAdvPaid = lineCash;
        } else {
          lineOwn = roundMoney(Math.min(lineCash, remainingOwnToAssign));
          remainingOwnToAssign = roundMoney(Math.max(0, remainingOwnToAssign - lineOwn));
          lineLoan = roundMoney(Math.min(Math.max(0, lineCash - lineOwn), remainingLoanToAssign));
          remainingLoanToAssign = roundMoney(Math.max(0, remainingLoanToAssign - lineLoan));
        }
      }

      const newPurchase: FarmerPurchase = {
        id: purchaseId,
        invoiceNo,
        date: currentDay,
        time: timeLabel,
        createdAt: nowIso,
        timestamp: itemTs,
        farmerName: resolvedFarmerName,
        phone: data.phone.trim(),
        village: data.village.trim(),
        varietyId: matched.variety.id,
        varietyName: matched.variety.name,
        bagsCount: line.bagsCount || 0,
        grossWeightKg: line.netWeightKg,
        tarePerBagKg: 0,
        netWeightKg: line.netWeightKg,
        ratePerKg: line.ratePerKg,
        totalGrossAmount: line.lineTotal,
        unloadingLaborFee: line.unloadingLaborFee,
        weighScaleFee: line.weighScaleFee,
        netCashPaidToFarmer: line.netCashPaidToFarmer,
        paymentStatus,
        unpaidPayableToFarmer: line.unpaidPayableToFarmer,
        paymentDueDate:
          line.unpaidPayableToFarmer > 0 ? data.paymentDueDate || currentDay : currentDay,
        paymentSettledDate: line.unpaidPayableToFarmer === 0 ? currentDay : undefined,
        paymentMode: lineCash > 0 ? channel : undefined,
        ownCashPaid: lineOwn,
        loanMoneyPaid: lineLoan,
        buyerAdvanceId: buyerAdvanceUsed && lineAdvPaid > 0 ? buyerAdvanceUsed.id : undefined,
        buyerAdvancePaid: lineAdvPaid > 0 ? lineAdvPaid : undefined,
        notes: data.notes?.trim() || undefined,
      };
      newPurchases.push(newPurchase);

      newLots.push({
        id: `lot-${baseTs}-${idx}`,
        purchaseId,
        invoiceNo,
        date: currentDay,
        time: timeLabel,
        createdAt: nowIso,
        timestamp: itemTs,
        farmerName: resolvedFarmerName,
        varietyId: matched.variety.id,
        varietyName: matched.variety.name,
        ratePerKg: line.ratePerKg,
        initialBags: line.bagsCount || 0,
        remainingBags: line.bagsCount || 0,
        initialWeightKg: line.netWeightKg,
        remainingWeightKg: line.netWeightKg,
      });

      if (line.netCashPaidToFarmer > 0 && channel) {
        const sacksText = (line.bagsCount || 0) > 0 ? `${line.bagsCount} sacks / ` : '';
        newTxs.push({
          id: `tx-${baseTs}-${idx}`,
          date: currentDay,
          time: timeLabel,
          createdAt: nowIso,
          timestamp: itemTs,
          type: 'FARMER_PAYOUT',
          category: lineAdvPaid > 0 ? 'Buyer Advance Stock Purchase' : 'Farmer Cash Purchase',
          amount: line.netCashPaidToFarmer,
          description: `${
            paymentType === 'SPLIT' ? 'Advance cash paid' : 'Spot cash paid'
          } to ${resolvedFarmerName} (${sacksText}${line.netWeightKg} kg ${matched.variety.name})${
            lineAdvPaid > 0
              ? ` [Paid from ${buyerAdvanceUsed?.buyerName || 'Buyer'}'s Advance Fund]`
              : lineLoan > 0
              ? ` [Loan Money: Rs. ${lineLoan.toLocaleString('en-LK')}]`
              : ''
          }`,
          paymentMode: channel,
          relatedEntityId: purchaseId,
          ownCashPortion: lineOwn,
          loanMoneyPortion: lineLoan,
          buyerAdvancePortion: lineAdvPaid > 0 ? lineAdvPaid : 0,
        });
      }
    }

    const nextStockLots = [...newLots.reverse(), ...stockLots];
    setStockLots(nextStockLots);
    setVarieties(
      workingVarieties.map((v) => summarizeVarietyStockFromLots(v, nextStockLots))
    );

    if (actualCashPaid > 0 && loc) {
      const beforeSnap = currentBucketSnap();
      if (buyerAdvanceUsed) {
        setDrawerCash(workingAdvState.balances.DRAWER);
        setBankBalance(workingAdvState.balances.BANK);
        setWalletBalance(workingAdvState.balances.WALLET);
        setBuyerAdvances(workingAdvState.buyerAdvances);
        setBuyerAdvanceMovements(workingAdvState.buyerAdvanceMovements);
        setBuyerAdvanceCashByLocation(workingAdvState.buyerAdvanceCashByLocation);
        recordBucketTransition(
          beforeSnap,
          {
            drawerCash: workingAdvState.balances.DRAWER,
            bankBalance: workingAdvState.balances.BANK,
            walletBalance: workingAdvState.balances.WALLET,
            buyerAdvanceCashByLocation: workingAdvState.buyerAdvanceCashByLocation,
          },
          {
            actionType: 'PURCHASE_BILL',
            actionLabel: 'Purchase Voucher (Advance Fund)',
            linkedId: newPurchases[0]?.id,
            linkedLabel: billCode,
            description: `${newPurchases.length}-item purchase bill from ${resolvedFarmerName} (${billCode})`,
            timestamp: baseTs,
            createdAt: nowIso,
            date: currentDay,
            time: timeLabel,
          }
        );
      } else {
        const nextDrawer =
          loc === 'DRAWER' ? roundMoney(Math.max(0, drawerCash - actualCashPaid)) : drawerCash;
        const nextBank =
          loc === 'BANK' ? roundMoney(Math.max(0, bankBalance - actualCashPaid)) : bankBalance;
        const nextWallet =
          loc === 'WALLET' ? roundMoney(Math.max(0, walletBalance - actualCashPaid)) : walletBalance;
        const nextLoanCash =
          totalLoanMoneyPaid > 0
            ? {
                ...loanCashByLocation,
                [loc]: roundMoney(Math.max(0, (loanCashByLocation[loc] || 0) - totalLoanMoneyPaid)),
              }
            : loanCashByLocation;
        setDrawerCash(nextDrawer);
        setBankBalance(nextBank);
        setWalletBalance(nextWallet);
        if (totalLoanMoneyPaid > 0) {
          setLoanCashByLocation(nextLoanCash);
        }
        recordBucketTransition(
          beforeSnap,
          {
            drawerCash: nextDrawer,
            bankBalance: nextBank,
            walletBalance: nextWallet,
            loanCashByLocation: nextLoanCash,
          },
          {
            actionType: 'PURCHASE_BILL',
            actionLabel: 'Purchase Voucher',
            linkedId: newPurchases[0]?.id,
            linkedLabel: billCode,
            description: `${newPurchases.length}-item purchase bill from ${resolvedFarmerName} (${billCode})`,
            timestamp: baseTs,
            createdAt: nowIso,
            date: currentDay,
            time: timeLabel,
          }
        );
      }
      if (newTxs.length > 0) {
        setCashTransactions((prev) => [...newTxs.reverse(), ...prev]);
      }
    }

    markActiveLedger();
    setFarmerPurchases((prev) => [...newPurchases.slice().reverse(), ...prev]);

    return {
      success: true,
      message:
        newPurchases.length > 1
          ? `Recorded ${newPurchases.length} items on voucher ${billCode}`
          : 'Farmer purchase recorded successfully',
      purchases: newPurchases,
      billVoucherNo: billCode,
    };
  };

  // Action: Edit existing Farmer Purchase and recalculate stock, cash, payables & profit
  const updateFarmerPurchase = (input: PurchaseEditInput) => {
    const beforeSnap = currentBucketSnap();
    const existingPur = farmerPurchases.find((p) => p.id === input.id);
    const res = applyPurchaseEdit(
      {
        varieties,
        stockLots,
        farmerPurchases,
        buyerSales,
        cashTransactions,
        drawerCash,
        bankBalance,
        walletBalance,
        loanCashByLocation,
        buyerAdvances,
        buyerAdvanceMovements,
        buyerAdvanceCashByLocation,
      },
      input
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setVarieties(res.nextState.varieties);
    setStockLots(res.nextState.stockLots);
    setFarmerPurchases(res.nextState.farmerPurchases);
    setBuyerSales(res.nextState.buyerSales);
    setCashTransactions(res.nextState.cashTransactions);
    setDrawerCash(res.nextState.drawerCash);
    setBankBalance(res.nextState.bankBalance);
    setWalletBalance(res.nextState.walletBalance);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    if (res.nextState.buyerAdvances) {
      setBuyerAdvances(res.nextState.buyerAdvances);
    }
    if (res.nextState.buyerAdvanceMovements) {
      setBuyerAdvanceMovements(res.nextState.buyerAdvanceMovements);
    }
    if (res.nextState.buyerAdvanceCashByLocation) {
      setBuyerAdvanceCashByLocation(res.nextState.buyerAdvanceCashByLocation);
    }
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.drawerCash,
        bankBalance: res.nextState.bankBalance,
        walletBalance: res.nextState.walletBalance,
        loanCashByLocation: res.nextState.loanCashByLocation,
        buyerAdvanceCashByLocation: res.nextState.buyerAdvanceCashByLocation,
      },
      {
        actionType: 'PURCHASE_EDIT',
        actionLabel: 'Purchase Edit',
        linkedId: input.id,
        linkedLabel: existingPur?.invoiceNo || input.id,
        description: `Updated purchase from ${input.farmerName || existingPur?.farmerName || 'Farmer'}`,
        isEdit: true,
        normalDirection: 'OUTFLOW',
      }
    );
    return { success: true, message: res.message };
  };

  // Action: Delete existing Farmer Purchase
  const deleteFarmerPurchase = (purchaseId: string) => {
    const beforeSnap = currentBucketSnap();
    const existingPur = farmerPurchases.find((p) => p.id === purchaseId);
    const res = applyDeletePurchase(
      {
        varieties,
        stockLots,
        farmerPurchases,
        buyerSales,
        cashTransactions,
        drawerCash,
        bankBalance,
        walletBalance,
        loanCashByLocation,
        buyerAdvances,
        buyerAdvanceMovements,
        buyerAdvanceCashByLocation,
      },
      purchaseId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setVarieties(res.nextState.varieties);
    setStockLots(res.nextState.stockLots);
    setFarmerPurchases(res.nextState.farmerPurchases);
    setBuyerSales(res.nextState.buyerSales);
    setCashTransactions(res.nextState.cashTransactions);
    setDrawerCash(res.nextState.drawerCash);
    setBankBalance(res.nextState.bankBalance);
    setWalletBalance(res.nextState.walletBalance);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    if (res.nextState.buyerAdvances) {
      setBuyerAdvances(res.nextState.buyerAdvances);
    }
    if (res.nextState.buyerAdvanceMovements) {
      setBuyerAdvanceMovements(res.nextState.buyerAdvanceMovements);
    }
    if (res.nextState.buyerAdvanceCashByLocation) {
      setBuyerAdvanceCashByLocation(res.nextState.buyerAdvanceCashByLocation);
    }
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.drawerCash,
        bankBalance: res.nextState.bankBalance,
        walletBalance: res.nextState.walletBalance,
        loanCashByLocation: res.nextState.loanCashByLocation,
        buyerAdvanceCashByLocation: res.nextState.buyerAdvanceCashByLocation,
      },
      {
        actionType: 'PURCHASE_DELETE',
        actionLabel: 'Delete Reversal · Purchase',
        linkedId: purchaseId,
        linkedLabel: existingPur?.invoiceNo || purchaseId,
        description: `Deleted purchase (${existingPur?.farmerName || purchaseId}) and reversed cash paid`,
      }
    );
    return { success: true, message: res.message };
  };

  // Action: Edit existing Buyer Sale and recalculate stock, credits, cash & profits
  const updateBuyerSale = (input: SaleEditInput) => {
    const beforeSnap = currentBucketSnap();
    const existingSale = buyerSales.find((s) => s.id === input.id);
    const res = applySaleEdit(
      {
        varieties,
        stockLots,
        farmerPurchases,
        buyerSales,
        cashTransactions,
        drawerCash,
        bankBalance,
        walletBalance,
        loanCashByLocation,
        buyerAdvances,
        buyerAdvanceMovements,
        buyerAdvanceCashByLocation,
      },
      input
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setVarieties(res.nextState.varieties);
    setStockLots(res.nextState.stockLots);
    setFarmerPurchases(res.nextState.farmerPurchases);
    setBuyerSales(res.nextState.buyerSales);
    setCashTransactions(res.nextState.cashTransactions);
    setDrawerCash(res.nextState.drawerCash);
    setBankBalance(res.nextState.bankBalance);
    setWalletBalance(res.nextState.walletBalance);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    if (res.nextState.buyerAdvances) {
      setBuyerAdvances(res.nextState.buyerAdvances);
    }
    if (res.nextState.buyerAdvanceMovements) {
      setBuyerAdvanceMovements(res.nextState.buyerAdvanceMovements);
    }
    if (res.nextState.buyerAdvanceCashByLocation) {
      setBuyerAdvanceCashByLocation(res.nextState.buyerAdvanceCashByLocation);
    }
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.drawerCash,
        bankBalance: res.nextState.bankBalance,
        walletBalance: res.nextState.walletBalance,
        loanCashByLocation: res.nextState.loanCashByLocation,
        buyerAdvanceCashByLocation: res.nextState.buyerAdvanceCashByLocation,
      },
      {
        actionType: 'SALE_EDIT',
        actionLabel: 'Sale Edit',
        linkedId: input.id,
        linkedLabel: existingSale?.invoiceNo || input.id,
        description: `Updated sale for ${input.buyerName || existingSale?.buyerName || 'Buyer'}`,
        isEdit: true,
        normalDirection: 'INFLOW',
      }
    );
    return { success: true, message: res.message };
  };

  // Action: Delete existing Buyer Sale
  const deleteBuyerSale = (saleId: string) => {
    const beforeSnap = currentBucketSnap();
    const existingSale = buyerSales.find((s) => s.id === saleId);
    const res = applyDeleteSale(
      {
        varieties,
        stockLots,
        farmerPurchases,
        buyerSales,
        cashTransactions,
        drawerCash,
        bankBalance,
        walletBalance,
        loanCashByLocation,
        buyerAdvances,
        buyerAdvanceMovements,
        buyerAdvanceCashByLocation,
      },
      saleId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setVarieties(res.nextState.varieties);
    setStockLots(res.nextState.stockLots);
    setFarmerPurchases(res.nextState.farmerPurchases);
    setBuyerSales(res.nextState.buyerSales);
    setCashTransactions(res.nextState.cashTransactions);
    setDrawerCash(res.nextState.drawerCash);
    setBankBalance(res.nextState.bankBalance);
    setWalletBalance(res.nextState.walletBalance);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    if (res.nextState.buyerAdvances) {
      setBuyerAdvances(res.nextState.buyerAdvances);
    }
    if (res.nextState.buyerAdvanceMovements) {
      setBuyerAdvanceMovements(res.nextState.buyerAdvanceMovements);
    }
    if (res.nextState.buyerAdvanceCashByLocation) {
      setBuyerAdvanceCashByLocation(res.nextState.buyerAdvanceCashByLocation);
    }
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.drawerCash,
        bankBalance: res.nextState.bankBalance,
        walletBalance: res.nextState.walletBalance,
        loanCashByLocation: res.nextState.loanCashByLocation,
        buyerAdvanceCashByLocation: res.nextState.buyerAdvanceCashByLocation,
      },
      {
        actionType: 'SALE_DELETE',
        actionLabel: 'Delete Reversal · Sale',
        linkedId: saleId,
        linkedLabel: existingSale?.invoiceNo || saleId,
        description: `Deleted sale (${existingSale?.buyerName || saleId}) and reversed cash collected`,
      }
    );
    return { success: true, message: res.message };
  };

  // Action: Settle Pending Farmer Payment (Pay Later settlement - requires explicit bucket, supports Cover From Loan)
  const settleFarmerPayment: ChiliContextType['settleFarmerPayment'] = (
    purchaseId,
    amount,
    paymentMode,
    notes,
    options
  ) => {
    if (paymentMode !== 'CASH_DRAWER' && paymentMode !== 'BANK_UPI' && paymentMode !== 'WALLET') {
      return { success: false, message: 'Please select a payment location (Drawer, Bank Account, or Wallet).' };
    }
    const purchase = farmerPurchases.find((p) => p.id === purchaseId);
    if (!purchase) return { success: false, message: 'Farmer purchase record not found' };

    const remainingDue = purchase.unpaidPayableToFarmer || 0;
    if (remainingDue <= 0) return { success: false, message: 'This farmer purchase is already fully paid!' };

    const cleanAmount = roundMoney(amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return { success: false, message: 'Settlement amount must be greater than zero' };
    }
    if (cleanAmount > remainingDue + 0.001) {
      return { success: false, message: `Amount exceeds remaining payable of Rs. ${remainingDue.toLocaleString('en-LK')}` };
    }

    const loc = channelToLocation(paymentMode);
    const totalInLoc = loc === 'DRAWER' ? drawerCash : loc === 'BANK' ? bankBalance : walletBalance;
    const clampedLoans = clampLoanCashByLocation(
      { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
      loanCashByLocation
    );
    const clampedAdv = clampBuyerAdvanceCashByLocation(
      { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
      clampedLoans,
      buyerAdvanceCashByLocation
    );
    const loanInLoc = clampedLoans[loc];
    const advInLoc = clampedAdv[loc];
    const ownInLoc = getOwnCashAtLocation(totalInLoc, loanInLoc, advInLoc);

    const split = computeLoanCoveredPaymentSplit({
      locationLabel: MONEY_LOCATION_LABELS[loc],
      ownCash: ownInLoc,
      loanCash: loanInLoc,
      amount: cleanAmount,
      coverShortfallFromLoan: Boolean(options?.coverShortfallFromLoan),
      payFullyFromLoan: Boolean(options?.payFullyFromLoan),
    });

    if (!split.ok) {
      return {
        success: false,
        message: split.message || `Insufficient funds in ${MONEY_LOCATION_LABELS[loc]}.`,
      };
    }

    const beforeSnap = currentBucketSnap();
    markActiveLedger();
    const nextDrawer =
      paymentMode === 'CASH_DRAWER' ? roundMoney(Math.max(0, drawerCash - cleanAmount)) : drawerCash;
    const nextBank =
      paymentMode === 'BANK_UPI' ? roundMoney(Math.max(0, bankBalance - cleanAmount)) : bankBalance;
    const nextWallet =
      paymentMode === 'WALLET' ? roundMoney(Math.max(0, walletBalance - cleanAmount)) : walletBalance;
    const nextLoanCash =
      split.loanMoneyPaid > 0
        ? {
            ...loanCashByLocation,
            [loc]: roundMoney(Math.max(0, (loanCashByLocation[loc] || 0) - split.loanMoneyPaid)),
          }
        : loanCashByLocation;

    setDrawerCash(nextDrawer);
    setBankBalance(nextBank);
    setWalletBalance(nextWallet);
    if (split.loanMoneyPaid > 0) {
      setLoanCashByLocation(nextLoanCash);
    }

    const newRemaining = Math.max(0, roundMoney(remainingDue - cleanAmount));
    const isFullyPaid = newRemaining <= 0.001;
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);

    setFarmerPurchases((prev) =>
      prev.map((p) =>
        p.id === purchaseId
          ? {
              ...p,
              unpaidPayableToFarmer: newRemaining,
              netCashPaidToFarmer: roundMoney(p.netCashPaidToFarmer + cleanAmount),
              ownCashPaid: roundMoney((p.ownCashPaid ?? 0) + split.ownCashPaid),
              loanMoneyPaid: roundMoney((p.loanMoneyPaid ?? 0) + split.loanMoneyPaid),
              paymentMode: p.paymentMode || paymentMode,
              paymentStatus: isFullyPaid ? 'PAID' : 'PARTIAL',
              paymentSettledDate: isFullyPaid ? currentDay : p.paymentSettledDate,
            }
          : p
      )
    );

    const baseTs = nowDateObj.getTime();
    const newTx: CashTransaction = {
      id: `tx-${baseTs}`,
      date: currentDay,
      time: formatTime24(nowDateObj),
      createdAt: nowDateObj.toISOString(),
      timestamp: baseTs,
      type: 'FARMER_PAYOUT',
      category: 'Farmer Pay-Later Settlement',
      amount: cleanAmount,
      description: `Settled ${isFullyPaid ? 'full' : 'partial'} pay-later balance to farmer ${purchase.farmerName} (Voucher ${purchase.invoiceNo})${split.loanMoneyPaid > 0 ? ` [Loan Money: Rs. ${split.loanMoneyPaid.toLocaleString('en-LK')}]` : ''}${notes ? ` - ${notes}` : ''}`,
      paymentMode,
      relatedEntityId: purchase.id,
      ownCashPortion: split.ownCashPaid,
      loanMoneyPortion: split.loanMoneyPaid,
    };
    setCashTransactions((prev) => [newTx, ...prev]);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: nextDrawer,
        bankBalance: nextBank,
        walletBalance: nextWallet,
        loanCashByLocation: nextLoanCash,
      },
      {
        actionType: 'FARMER_SETTLEMENT',
        actionLabel: 'Farmer Pay-Later Settlement',
        linkedId: purchase.id,
        linkedLabel: purchase.invoiceNo,
        description: `Settled ${isFullyPaid ? 'full' : 'partial'} payable to ${purchase.farmerName}`,
        timestamp: baseTs,
        createdAt: nowDateObj.toISOString(),
        date: currentDay,
        time: formatTime24(nowDateObj),
      }
    );

    return {
      success: true,
      message: `Successfully paid Rs. ${cleanAmount.toLocaleString('en-LK')} from ${MONEY_LOCATION_LABELS[loc]} to farmer ${purchase.farmerName}.${isFullyPaid ? ' Account fully settled.' : ` Remaining due: Rs. ${newRemaining.toLocaleString('en-LK')}`}`,
    };
  };

  // Action: Add Buyer Sale (Supports Single/Multi-Variety, Exact Stock Lot Selection, & Rs. 0 Buyer Advance Settlement)
  const addBuyerSale = (data: {
    buyerName: string;
    buyerPhone: string;
    items?: Array<{
      varietyId: string;
      bagsCount: number;
      netWeightKg: number;
      ratePerKg: number;
      lotAllocations?: Array<{
        lotId: string;
        weightKg: number;
        bagsCount: number;
      }>;
    }>;
    varietyId?: string;
    bagsCount?: number;
    netWeightKg?: number;
    ratePerKg?: number;
    cashReceivedNow: number;
    dueDate: string;
    paymentModeForCash?: 'CASH' | 'BANK_UPI' | 'WALLET';
    applyBuyerAdvanceId?: string;
    notes?: string;
  }) => {
    // 1. Normalize items list
    let inputItems = data.items;
    if (!inputItems || inputItems.length === 0) {
      if (data.varietyId && typeof data.netWeightKg === 'number' && data.netWeightKg > 0) {
        inputItems = [
          {
            varietyId: data.varietyId,
            bagsCount: data.bagsCount || 0,
            netWeightKg: data.netWeightKg,
            ratePerKg: data.ratePerKg || 0,
          },
        ];
      } else {
        return { success: false, message: 'Please select and specify quantities for at least one chilli variety' };
      }
    }

    const validItems = inputItems.filter((it) => it.netWeightKg > 0);
    if (validItems.length === 0) {
      return { success: false, message: 'Total weight sold must be greater than zero' };
    }

    // 2. Validate cumulative stock per variety and per stock lot across all price lines
    const requestedKgByVariety = new Map<string, number>();
    const requestedKgByLot = new Map<string, { varietyId: string; weightKg: number }>();

    for (const item of validItems) {
      const v = varieties.find((varObj) => varObj.id === item.varietyId);
      if (!v) return { success: false, message: 'Selected chilli variety not found' };
      requestedKgByVariety.set(
        v.id,
        (requestedKgByVariety.get(v.id) || 0) + item.netWeightKg
      );
      if (item.lotAllocations && item.lotAllocations.length > 0) {
        for (const alloc of item.lotAllocations) {
          if (alloc.weightKg <= 0) continue;
          const prev = requestedKgByLot.get(alloc.lotId);
          requestedKgByLot.set(alloc.lotId, {
            varietyId: v.id,
            weightKg: (prev?.weightKg || 0) + alloc.weightKg,
          });
        }
      }
    }

    for (const [varId, totalReqKg] of requestedKgByVariety.entries()) {
      const v = varieties.find((varObj) => varObj.id === varId)!;
      if (v.netKgInStock < totalReqKg - 0.01) {
        return {
          success: false,
          message: `Insufficient stock for ${v.name}: requested ${totalReqKg} kg, available ${v.netKgInStock} kg`,
        };
      }
    }

    for (const [lotId, req] of requestedKgByLot.entries()) {
      const lot = stockLots.find((l) => l.id === lotId && l.varietyId === req.varietyId);
      if (!lot) {
        return { success: false, message: 'Selected purchase batch was not found.' };
      }
      if (req.weightKg > lot.remainingWeightKg + 0.01) {
        return {
          success: false,
          message: `Batch ${lot.invoiceNo} (${lot.farmerName} @ Rs. ${lot.ratePerKg}/kg) only has ${lot.remainingWeightKg} kg left.`,
        };
      }
    }

    // 3. Compute line items with exact purchase-lot cost basis and exact gross profit
    let workingLots = stockLots;
    const allLotDeductions: Array<{ lotId: string; weightKg: number; bagsCount: number }> = [];

    const computedItems: SaleItem[] = validItems.map((item) => {
      const v = varieties.find((varObj) => varObj.id === item.varietyId)!;
      let resolvedAllocations: LotAllocation[] = [];

      if (item.lotAllocations && item.lotAllocations.some((a) => a.weightKg > 0)) {
        resolvedAllocations = item.lotAllocations
          .filter((a) => a.weightKg > 0)
          .map((a) => {
            const lot = workingLots.find((l) => l.id === a.lotId)!;
            return {
              lotId: lot.id,
              lotLabel: `${lot.invoiceNo} · ${lot.farmerName}`,
              purchaseRatePerKg: lot.ratePerKg,
              weightKg: Math.round(a.weightKg * 1000) / 1000,
              bagsCount: a.bagsCount,
            };
          });
      } else {
        resolvedAllocations = allocateFifoFromStockLots(
          workingLots,
          v.id,
          item.netWeightKg,
          item.bagsCount
        );
      }

      if (resolvedAllocations.length > 0) {
        resolvedAllocations.forEach((a) =>
          allLotDeductions.push({ lotId: a.lotId, weightKg: a.weightKg, bagsCount: a.bagsCount })
        );
        workingLots = deductFromStockLots(workingLots, resolvedAllocations);
        const breakdown = calculateLotSaleProfit(resolvedAllocations, item.ratePerKg);
        return {
          varietyId: v.id,
          varietyName: v.name,
          bagsCount: item.bagsCount,
          netWeightKg: breakdown.totalWeightKg,
          ratePerKg: item.ratePerKg,
          costBasisPerKg: breakdown.weightedCostPerKg,
          lineTotal: breakdown.totalRevenue,
          lineGrossProfit: breakdown.grossProfit,
          lotAllocations: resolvedAllocations,
        };
      }

      const costBasis = v.avgCostPerKg;
      const lineTotal = roundMoney(item.netWeightKg * item.ratePerKg);
      const lineCost = roundMoney(item.netWeightKg * costBasis);
      const lineGrossProfit = roundMoney(lineTotal - lineCost);
      return {
        varietyId: v.id,
        varietyName: v.name,
        bagsCount: item.bagsCount,
        netWeightKg: item.netWeightKg,
        ratePerKg: item.ratePerKg,
        costBasisPerKg: costBasis,
        lineTotal,
        lineGrossProfit,
      };
    });

    const totalAmount = roundMoney(computedItems.reduce((acc, it) => acc + it.lineTotal, 0));
    const grossProfit = roundMoney(computedItems.reduce((acc, it) => acc + it.lineGrossProfit, 0));
    const totalBags = computedItems.reduce((acc, it) => acc + it.bagsCount, 0);
    const totalNetKg = Math.round(computedItems.reduce((acc, it) => acc + it.netWeightKg, 0) * 1000) / 1000;

    const uniqueVarietyNames = Array.from(new Set(computedItems.map((it) => it.varietyName)));
    const uniqueVarietyIds = Array.from(new Set(computedItems.map((it) => it.varietyId)));
    const varietyName =
      uniqueVarietyNames.length === 1
        ? uniqueVarietyNames[0]
        : uniqueVarietyNames.join(' & ') + ' (Both)';
    const varietyId = uniqueVarietyIds.length === 1 ? uniqueVarietyIds[0] : 'var-multi';
    const effectiveRate = totalNetKg > 0 ? roundMoney(totalAmount / totalNetKg) : 0;
    const effectiveCostBasis =
      totalNetKg > 0 ? roundMoney((totalAmount - grossProfit) / totalNetKg) : 0;

    const nowDateObj = new Date();
    const baseTs = nowDateObj.getTime();
    const nowIso = nowDateObj.toISOString();
    const timeLabel = formatTime24(nowDateObj);
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);

    const saleId = `sale-${baseTs}`;
    let cashNow = 0;
    let creditAmount = totalAmount;
    let status: BuyerSale['status'] = 'PENDING';
    const initialPayments: CreditPaymentRecord[] = [];
    let appliedAdvanceId: string | undefined;
    let appliedAdvanceAmount = 0;
    let nextAdvDeliveryState: ReturnType<typeof applySaleDeliveryToBuyerAdvance>['nextState'] | undefined;

    if (data.applyBuyerAdvanceId) {
      const advRes = applySaleDeliveryToBuyerAdvance(
        {
          balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
          loanCashByLocation,
          buyerAdvanceCashByLocation,
          buyerAdvances,
          buyerAdvanceMovements,
          cashTransactions,
        },
        {
          advanceId: data.applyBuyerAdvanceId,
          amount: totalAmount,
          saleId,
          date: currentDay,
          time: timeLabel,
          notes: `Rs. 0 Cash Due delivery bill (${totalNetKg} kg ${varietyName})`,
          idSeed: baseTs,
        }
      );
      if (!advRes.success || !advRes.nextState || !advRes.advance) {
        return { success: false, message: advRes.message };
      }
      appliedAdvanceId = advRes.advance.id;
      appliedAdvanceAmount = totalAmount;
      nextAdvDeliveryState = advRes.nextState;
      cashNow = 0;
      creditAmount = 0;
      status = 'PAID';
    } else {
      cashNow = Math.min(totalAmount, Math.max(0, roundMoney(data.cashReceivedNow)));
      if (cashNow > 0) {
        if (
          data.paymentModeForCash !== 'CASH' &&
          data.paymentModeForCash !== 'BANK_UPI' &&
          data.paymentModeForCash !== 'WALLET'
        ) {
          return {
            success: false,
            message: 'Please select a receiving location (Drawer, Bank Account, or Wallet).',
          };
        }
        initialPayments.push({
          id: `cp-${baseTs}`,
          date: currentDay,
          amount: cashNow,
          paymentMode: data.paymentModeForCash,
          notes: 'Advance deposit on pickup / dispatch',
        });
      }
      const remainingDue = roundMoney(totalAmount - cashNow);
      if (remainingDue === 0) {
        status = 'PAID';
      } else if (cashNow > 0) {
        status = 'PARTIAL';
      }
    }

    const newSale: BuyerSale = {
      id: saleId,
      invoiceNo: `INV-${nowDateObj.getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      date: currentDay,
      time: timeLabel,
      createdAt: nowIso,
      timestamp: baseTs,
      buyerName: data.buyerName.trim(),
      buyerPhone: data.buyerPhone.trim(),
      items: computedItems,
      varietyId,
      varietyName,
      bagsCount: totalBags,
      netWeightKg: totalNetKg,
      ratePerKg: effectiveRate,
      totalAmount,
      costBasisPerKg: effectiveCostBasis,
      grossProfit,
      cashReceivedNow: cashNow,
      creditAmount,
      dueDate: data.dueDate,
      status,
      paymentHistory: initialPayments,
      buyerAdvanceId: appliedAdvanceId,
      buyerAdvanceAppliedAmount: appliedAdvanceAmount > 0 ? appliedAdvanceAmount : undefined,
      notes: data.notes,
    };

    markActiveLedger();
    // Deduct stock from exact lots and sync variety summary totals + remaining weighted cost
    const updatedStockLots = deductFromStockLots(stockLots, allLotDeductions);
    setStockLots(updatedStockLots);
    setVarieties((prev) => prev.map((v) => summarizeVarietyStockFromLots(v, updatedStockLots)));

    if (nextAdvDeliveryState) {
      setBuyerAdvances(nextAdvDeliveryState.buyerAdvances);
      setBuyerAdvanceMovements(nextAdvDeliveryState.buyerAdvanceMovements);
    }

    // If cash received immediately (non-advance sale), credit to explicitly chosen drawer, bank, or wallet
    if (cashNow > 0 && data.paymentModeForCash) {
      const beforeSnap = currentBucketSnap();
      const nextDrawer =
        data.paymentModeForCash === 'CASH' ? roundMoney(drawerCash + cashNow) : drawerCash;
      const nextBank =
        data.paymentModeForCash === 'BANK_UPI' ? roundMoney(bankBalance + cashNow) : bankBalance;
      const nextWallet =
        data.paymentModeForCash === 'WALLET' ? roundMoney(walletBalance + cashNow) : walletBalance;

      setDrawerCash(nextDrawer);
      setBankBalance(nextBank);
      setWalletBalance(nextWallet);

      recordBucketTransition(
        beforeSnap,
        {
          drawerCash: nextDrawer,
          bankBalance: nextBank,
          walletBalance: nextWallet,
        },
        {
          actionType: 'SALE',
          actionLabel: 'Buyer Sale Receipt',
          linkedId: newSale.id,
          linkedLabel: newSale.invoiceNo,
          description: `Sale cash received from ${data.buyerName.trim()} (${formatWeight(totalNetKg)} ${varietyName})`,
          timestamp: baseTs,
          createdAt: nowIso,
          date: currentDay,
          time: timeLabel,
        }
      );

      setCashTransactions((prev) => [
        {
          id: `tx-${baseTs}`,
          date: currentDay,
          time: timeLabel,
          createdAt: nowIso,
          timestamp: baseTs,
          type: 'BUYER_CASH_SALE',
          category: 'Sale Cash Receipt',
          amount: cashNow,
          description: `Advance receipt from ${data.buyerName} for ${
            totalBags > 0 ? `${totalBags} bags` : formatWeight(totalNetKg)
          } (${varietyName})`,
          paymentMode:
            data.paymentModeForCash === 'CASH'
              ? 'CASH_DRAWER'
              : data.paymentModeForCash === 'WALLET'
              ? 'WALLET'
              : 'BANK_UPI',
          relatedEntityId: newSale.id,
        },
        ...prev,
      ]);
    }

    setBuyerSales((prev) => [newSale, ...prev]);

    return {
      success: true,
      message: appliedAdvanceAmount > 0
        ? `Recorded Rs. 0 Cash Due delivery (${formatWeight(totalNetKg)}) worked off against Buyer Advance`
        : 'Sale recorded and invoice created',
      sale: newSale,
    };
  };

  // Action: Record Credit Payment from Buyer
  const recordCreditPayment = (
    saleId: string,
    amount: number,
    paymentMode: 'CASH' | 'BANK_UPI' | 'WALLET',
    referenceNo?: string,
    notes?: string
  ) => {
    if (paymentMode !== 'CASH' && paymentMode !== 'BANK_UPI' && paymentMode !== 'WALLET') {
      return { success: false, message: 'Please select a receiving location (Drawer, Bank Account, or Wallet).' };
    }
    const sale = buyerSales.find((s) => s.id === saleId);
    if (!sale) return { success: false, message: 'Sale invoice not found' };

    const { totalPaid: totalPaidSoFar, remainingCredit: balanceRemaining } =
      getSalePaymentTotals(sale);

    if (amount <= 0) return { success: false, message: 'Payment amount must be greater than zero' };
    if (amount > balanceRemaining + 0.01) {
      return {
        success: false,
        message: `Amount exceeds outstanding balance of Rs. ${balanceRemaining.toLocaleString('en-LK')}`,
      };
    }

    const appliedAmount = Math.min(amount, balanceRemaining);
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);

    const newPaymentRecord: CreditPaymentRecord = {
      id: `cp-${Date.now()}`,
      date: currentDay,
      amount: appliedAmount,
      paymentMode,
      referenceNo,
      notes,
    };

    const nextRemaining = Math.max(0, roundMoney(balanceRemaining - appliedAmount));
    const newStatus: BuyerSale['status'] = nextRemaining <= 0.01 ? 'PAID' : 'PARTIAL';

    markActiveLedger();
    setBuyerSales((prev) =>
      prev.map((s) =>
        s.id === saleId
          ? {
              ...s,
              status: newStatus,
              paymentHistory: [...s.paymentHistory, newPaymentRecord],
            }
          : s
      )
    );

    // Deposit to Drawer, Bank, or Wallet
    const beforeSnap = currentBucketSnap();
    const nextDrawer = paymentMode === 'CASH' ? roundMoney(drawerCash + appliedAmount) : drawerCash;
    const nextBank = paymentMode === 'BANK_UPI' ? roundMoney(bankBalance + appliedAmount) : bankBalance;
    const nextWallet = paymentMode === 'WALLET' ? roundMoney(walletBalance + appliedAmount) : walletBalance;
    setDrawerCash(nextDrawer);
    setBankBalance(nextBank);
    setWalletBalance(nextWallet);

    // Add Cash Transaction Log
    const baseTs = nowDateObj.getTime();
    const timeLabel = formatTime24(nowDateObj);
    const nowIso = nowDateObj.toISOString();
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: nextDrawer,
        bankBalance: nextBank,
        walletBalance: nextWallet,
      },
      {
        actionType: 'CREDIT_COLLECTION',
        actionLabel: 'Buyer Credit Collection',
        linkedId: sale.id,
        linkedLabel: sale.invoiceNo,
        description: `Collected credit from ${sale.buyerName} (${sale.invoiceNo})`,
        timestamp: baseTs,
        createdAt: nowIso,
        date: currentDay,
        time: timeLabel,
      }
    );
    setCashTransactions((prev) => [
      {
        id: `tx-${baseTs}`,
        date: currentDay,
        time: timeLabel,
        createdAt: nowIso,
        timestamp: baseTs,
        type: 'CREDIT_COLLECTION',
        category: 'Buyer Credit Collection',
        amount: appliedAmount,
        description: `Credit collected from ${sale.buyerName} for invoice ${sale.invoiceNo}`,
        paymentMode:
          paymentMode === 'CASH'
            ? 'CASH_DRAWER'
            : paymentMode === 'WALLET'
            ? 'WALLET'
            : 'BANK_UPI',
        relatedEntityId: sale.id,
      },
      ...prev,
    ]);

    return {
      success: true,
      message: `Successfully recorded collection of Rs. ${appliedAmount.toLocaleString('en-LK')}`,
    };
  };

  // Action: Safe Buyer Credit Write-Off / Price Adjustment (preserves all collected cash)
  const writeOffBuyerCredit: ChiliContextType['writeOffBuyerCredit'] = (input) => {
    const res = applyBuyerCreditWriteOff(
      { buyerSales },
      {
        saleId: input.saleId,
        amount: input.amount,
        reason: input.reason,
        date: input.date || todayDate,
      }
    );
    if (!res.success || !res.buyerSales) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setBuyerSales(res.buyerSales);
    return { success: true, message: res.message, sale: res.sale };
  };

  // Action: Record Moisture / Drying Shrinkage Loss
  const recordShrinkage = (
    varietyId: string,
    lostKg: number,
    reason: 'DRYING_MOISTURE_LOSS' | 'STORAGE_INSPECTION' | 'HANDLING_DAMAGE',
    notes?: string
  ) => {
    const variety = varieties.find((v) => v.id === varietyId);
    if (!variety) return { success: false, message: 'Chilli variety not found' };
    const cleanLostKg = Math.round(lostKg * 1000) / 1000;
    if (!Number.isFinite(cleanLostKg) || cleanLostKg <= 0) {
      return { success: false, message: 'Weight lost must be greater than zero' };
    }
    if (cleanLostKg > variety.netKgInStock + 0.0005) {
      return { success: false, message: 'Loss cannot exceed stock weight' };
    }

    const clampedLostKg = Math.min(cleanLostKg, variety.netKgInStock);
    const nowDateObj = new Date();
    const baseTs = nowDateObj.getTime();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);

    const shrinkageAllocs = allocateFifoFromStockLots(stockLots, variety.id, clampedLostKg, 0);
    const estimatedCostLoss =
      shrinkageAllocs.length > 0
        ? roundMoney(
            shrinkageAllocs.reduce((sum, a) => sum + a.weightKg * a.purchaseRatePerKg, 0)
          )
        : roundMoney(clampedLostKg * variety.avgCostPerKg);

    const newLog: ShrinkageLog = {
      id: `sh-${baseTs}`,
      date: currentDay,
      time: formatTime24(nowDateObj),
      createdAt: nowDateObj.toISOString(),
      timestamp: baseTs,
      varietyId: variety.id,
      varietyName: variety.name,
      lostKg: clampedLostKg,
      reason,
      estimatedCostLoss,
      lotIds: shrinkageAllocs.length > 0 ? shrinkageAllocs.map((a) => a.lotId) : undefined,
      notes: notes?.trim() || undefined,
    };

    markActiveLedger();
    if (shrinkageAllocs.length > 0) {
      const updatedLots = deductFromStockLots(
        stockLots,
        shrinkageAllocs.map((a) => ({ lotId: a.lotId, weightKg: a.weightKg, bagsCount: 0 }))
      );
      setStockLots(updatedLots);
      setVarieties((prev) =>
        prev.map((v) => (v.id === variety.id ? summarizeVarietyStockFromLots(v, updatedLots) : v))
      );
    } else {
      const nextKg = Math.max(0, Math.round((variety.netKgInStock - clampedLostKg) * 1000) / 1000);
      setVarieties((prev) =>
        prev.map((v) =>
          v.id === variety.id
            ? {
                ...v,
                netKgInStock: nextKg,
                bagsInStock: nextKg <= 0 ? 0 : v.bagsInStock,
              }
            : v
        )
      );
    }

    setShrinkageLogs((prev) => [newLog, ...prev]);

    return {
      success: true,
      message: `Adjusted ${formatWeight(clampedLostKg)} shrinkage for ${variety.name} (Rs. ${estimatedCostLoss.toLocaleString('en-LK')} deducted from stock & net profit)`,
    };
  };

  // Action: Atomic Multi-Crop Moisture / Drying Shrinkage Loss
  const recordMultiShrinkage: ChiliContextType['recordMultiShrinkage'] = (input) => {
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const res = applyRecordMultiShrinkage(
      { varieties, stockLots, shrinkageLogs },
      {
        items: input.items,
        date: input.date?.trim() || currentDay,
        time: formatTime24(nowDateObj),
        idSeed: nowDateObj.getTime(),
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setVarieties(res.nextState.varieties);
    setStockLots(res.nextState.stockLots);
    setShrinkageLogs(res.nextState.shrinkageLogs);
    return { success: true, message: res.message, logs: res.logs };
  };

  // Action: Record Batch Spoilage Loss (deducts ONLY stock & profit; NEVER subtracts cash unless an optional Disposal Cash Fee is explicitly entered)
  const recordBatchSpoilage: ChiliContextType['recordBatchSpoilage'] = (input) => {
    const cleanWeightKg = Math.round(input.spoiledWeightKg * 1000) / 1000;
    if (!Number.isFinite(cleanWeightKg) || cleanWeightKg <= 0) {
      return { success: false, message: 'Spoiled weight must be greater than zero' };
    }

    const cleanDisposalFee = roundMoney(input.disposalCashFee || 0);
    if (cleanDisposalFee < 0 || !Number.isFinite(cleanDisposalFee)) {
      return { success: false, message: 'Disposal cash fee cannot be negative.' };
    }

    const nowDateObj = new Date();
    const baseTs = nowDateObj.getTime();
    const nowIso = nowDateObj.toISOString();
    const timeLabel = formatTime24(nowDateObj);
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);

    let disposalExpenseRes: ReturnType<typeof applyCreateExpense> | undefined;
    if (cleanDisposalFee > 0) {
      if (!input.disposalFeeLocation || !ALL_MONEY_LOCATIONS.includes(input.disposalFeeLocation)) {
        return {
          success: false,
          message: 'Please select which location paid the Spoilage Disposal fee (Drawer, Bank Account, or Wallet).',
        };
      }
      disposalExpenseRes = applyCreateExpense(
        {
          balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
          loanCashByLocation,
          buyerAdvanceCashByLocation,
          cashTransactions,
        },
        {
          category: 'Spoilage Disposal',
          amount: cleanDisposalFee,
          description: `Spoilage disposal fee for ${input.itemName} (${formatWeight(cleanWeightKg)})`,
          location: input.disposalFeeLocation,
          date: currentDay,
          time: timeLabel,
          idSeed: baseTs + 1,
        }
      );
      if (!disposalExpenseRes.success || !disposalExpenseRes.nextState) {
        return { success: false, message: disposalExpenseRes.message };
      }
    }

    const matchingBatchLots = stockLots.filter(
      (l) => input.lotIds.includes(l.id) && l.remainingWeightKg > 0
    );

    if (matchingBatchLots.length > 0) {
      const batchAvailableKg =
        Math.round(
          matchingBatchLots.reduce((sum, l) => sum + l.remainingWeightKg, 0) * 1000
        ) / 1000;

      if (cleanWeightKg > batchAvailableKg + 0.0005) {
        return {
          success: false,
          message: `Spoiled weight (${formatWeight(cleanWeightKg)}) exceeds remaining batch weight (${formatWeight(batchAvailableKg)}).`,
        };
      }

      const clampedWeightKg = Math.min(cleanWeightKg, batchAvailableKg);
      const allocs = allocateFromSpecificLotIds(
        stockLots,
        input.lotIds,
        clampedWeightKg,
        0
      );
      if (allocs.length === 0) {
        return { success: false, message: 'Selected stock batch is already empty.' };
      }

      const estimatedCostLoss = roundMoney(
        allocs.reduce((sum, a) => sum + a.weightKg * a.purchaseRatePerKg, 0)
      );

      markActiveLedger();
      const updatedLots = deductFromStockLots(
        stockLots,
        allocs.map((a) => ({
          lotId: a.lotId,
          weightKg: a.weightKg,
          bagsCount: a.bagsCount,
        }))
      );
      setStockLots(updatedLots);
      setVarieties((prev) =>
        prev.map((v) => summarizeVarietyStockFromLots(v, updatedLots))
      );

      if (disposalExpenseRes?.nextState) {
        const beforeSnap = currentBucketSnap();
        setDrawerCash(disposalExpenseRes.nextState.balances.DRAWER);
        setBankBalance(disposalExpenseRes.nextState.balances.BANK);
        setWalletBalance(disposalExpenseRes.nextState.balances.WALLET);
        if (disposalExpenseRes.nextState.loanCashByLocation) {
          setLoanCashByLocation(disposalExpenseRes.nextState.loanCashByLocation);
        }
        setCashTransactions(disposalExpenseRes.nextState.cashTransactions);
        recordBucketTransition(
          beforeSnap,
          {
            drawerCash: disposalExpenseRes.nextState.balances.DRAWER,
            bankBalance: disposalExpenseRes.nextState.balances.BANK,
            walletBalance: disposalExpenseRes.nextState.balances.WALLET,
            loanCashByLocation: disposalExpenseRes.nextState.loanCashByLocation,
          },
          {
            actionType: 'SPOILAGE_DISPOSAL_FEE',
            actionLabel: 'Spoilage Disposal Fee',
            linkedId: `sp-${baseTs}`,
            linkedLabel: input.itemName,
            description: `Spoilage disposal fee for ${input.itemName} (${formatWeight(clampedWeightKg)})`,
            timestamp: baseTs,
            createdAt: nowIso,
            date: currentDay,
            time: timeLabel,
          }
        );
      }

      const newLog: ShrinkageLog = {
        id: `sp-${baseTs}`,
        date: currentDay,
        time: timeLabel,
        createdAt: nowIso,
        timestamp: baseTs,
        varietyId: input.varietyId,
        varietyName: input.itemName,
        lostKg: clampedWeightKg,
        reason: 'SPOILAGE_LOSS',
        estimatedCostLoss,
        lotIds: allocs.map((a) => a.lotId),
        ratePerKg: input.batchRatePerKg,
        disposalCashFee: cleanDisposalFee > 0 ? cleanDisposalFee : undefined,
        disposalFeeLocation: cleanDisposalFee > 0 ? input.disposalFeeLocation : undefined,
        linkedExpenseTxId: disposalExpenseRes?.expense?.id,
        notes: input.notes?.trim() || undefined,
      };
      setShrinkageLogs((prev) => [newLog, ...prev]);

      return {
        success: true,
        message: `Logged ${formatWeight(clampedWeightKg)} spoilage loss on ${input.itemName} (Rs. ${estimatedCostLoss.toLocaleString('en-LK')} deducted from stock & profit; cash untouched${
          cleanDisposalFee > 0 && input.disposalFeeLocation
            ? ` except Rs. ${cleanDisposalFee.toLocaleString('en-LK')} disposal fee from ${MONEY_LOCATION_LABELS[input.disposalFeeLocation]}`
            : ''
        }).`,
      };
    }

    // Legacy fallback if batch had no backing StockLot records
    const variety = varieties.find((v) => v.id === input.varietyId);
    if (!variety || variety.netKgInStock <= 0) {
      return { success: false, message: 'Selected stock batch was not found or is empty.' };
    }
    if (cleanWeightKg > variety.netKgInStock + 0.0005) {
      return {
        success: false,
        message: `Spoiled weight (${formatWeight(cleanWeightKg)}) exceeds remaining stock (${formatWeight(variety.netKgInStock)}).`,
      };
    }

    const clampedWeightKg = Math.min(cleanWeightKg, variety.netKgInStock);
    const rate = input.batchRatePerKg > 0 ? input.batchRatePerKg : variety.avgCostPerKg;
    const estimatedCostLoss = roundMoney(clampedWeightKg * rate);
    const nextKg = Math.max(
      0,
      Math.round((variety.netKgInStock - clampedWeightKg) * 1000) / 1000
    );

    markActiveLedger();
    setVarieties((prev) =>
      prev.map((v) =>
        v.id === variety.id
          ? {
              ...v,
              netKgInStock: nextKg,
              bagsInStock: nextKg <= 0 ? 0 : v.bagsInStock,
            }
          : v
      )
    );

    if (disposalExpenseRes?.nextState) {
      const beforeSnap = currentBucketSnap();
      setDrawerCash(disposalExpenseRes.nextState.balances.DRAWER);
      setBankBalance(disposalExpenseRes.nextState.balances.BANK);
      setWalletBalance(disposalExpenseRes.nextState.balances.WALLET);
      if (disposalExpenseRes.nextState.loanCashByLocation) {
        setLoanCashByLocation(disposalExpenseRes.nextState.loanCashByLocation);
      }
      setCashTransactions(disposalExpenseRes.nextState.cashTransactions);
      recordBucketTransition(
        beforeSnap,
        {
          drawerCash: disposalExpenseRes.nextState.balances.DRAWER,
          bankBalance: disposalExpenseRes.nextState.balances.BANK,
          walletBalance: disposalExpenseRes.nextState.balances.WALLET,
          loanCashByLocation: disposalExpenseRes.nextState.loanCashByLocation,
        },
        {
          actionType: 'SPOILAGE_DISPOSAL_FEE',
          actionLabel: 'Spoilage Disposal Fee',
          linkedId: `sp-${baseTs}`,
          linkedLabel: input.itemName,
          description: `Spoilage disposal fee for ${input.itemName} (${formatWeight(clampedWeightKg)})`,
          timestamp: baseTs,
          createdAt: nowIso,
          date: currentDay,
          time: timeLabel,
        }
      );
    }

    const newLog: ShrinkageLog = {
      id: `sp-${baseTs}`,
      date: currentDay,
      time: timeLabel,
      createdAt: nowIso,
      timestamp: baseTs,
      varietyId: variety.id,
      varietyName: input.itemName || variety.name,
      lostKg: clampedWeightKg,
      reason: 'SPOILAGE_LOSS',
      estimatedCostLoss,
      ratePerKg: rate,
      disposalCashFee: cleanDisposalFee > 0 ? cleanDisposalFee : undefined,
      disposalFeeLocation: cleanDisposalFee > 0 ? input.disposalFeeLocation : undefined,
      linkedExpenseTxId: disposalExpenseRes?.expense?.id,
      notes: input.notes?.trim() || undefined,
    };
    setShrinkageLogs((prev) => [newLog, ...prev]);

    return {
      success: true,
      message: `Logged ${formatWeight(clampedWeightKg)} spoilage loss on ${input.itemName} (Rs. ${estimatedCostLoss.toLocaleString('en-LK')} deducted from stock & profit; cash untouched${
        cleanDisposalFee > 0 && input.disposalFeeLocation
          ? ` except Rs. ${cleanDisposalFee.toLocaleString('en-LK')} disposal fee from ${MONEY_LOCATION_LABELS[input.disposalFeeLocation]}`
          : ''
      }).`,
    };
  };

  // Action: Edit existing Moisture Loss / Shrinkage / Spoilage log
  const updateShrinkageLog: ChiliContextType['updateShrinkageLog'] = (input) => {
    const res = applyUpdateShrinkageLog(
      { varieties, stockLots, shrinkageLogs },
      input
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setVarieties(res.nextState.varieties);
    setStockLots(res.nextState.stockLots);
    setShrinkageLogs(res.nextState.shrinkageLogs);
    return { success: true, message: res.message };
  };

  // Action: Delete Moisture Loss / Shrinkage / Spoilage log
  const deleteShrinkageLog: ChiliContextType['deleteShrinkageLog'] = (logId) => {
    const res = applyDeleteShrinkageLog(
      { varieties, stockLots, shrinkageLogs },
      logId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setVarieties(res.nextState.varieties);
    setStockLots(res.nextState.stockLots);
    setShrinkageLogs(res.nextState.shrinkageLogs);
    return { success: true, message: res.message };
  };

  // Action: Record Daily Expense (Food, Transport, Labor, Weighing, Packaging, etc.)
  const recordCashExpense: ChiliContextType['recordCashExpense'] = (
    category,
    amount,
    description,
    mode,
    date,
    options
  ) => {
    if (mode !== 'CASH_DRAWER' && mode !== 'BANK_UPI' && mode !== 'WALLET') {
      return {
        success: false,
        message: 'Please select an expense payment location (Drawer, Bank Account, or Wallet).',
      };
    }
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const timeNow = formatTime24(nowDateObj);
    const res = applyCreateExpense(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        cashTransactions,
      },
      {
        category,
        amount,
        description,
        location: channelToLocation(mode),
        date: date?.trim() || currentDay,
        time: timeNow,
        coverShortfallFromLoan: options?.coverShortfallFromLoan,
        payFullyFromLoan: options?.payFullyFromLoan,
        idSeed: nowDateObj.getTime(),
      }
    );

    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }

    const beforeSnap = currentBucketSnap();
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'EXPENSE',
        actionLabel: `Expense · ${category}`,
        linkedId: res.expense?.id,
        linkedLabel: category,
        description: description?.trim() || category,
        timestamp: res.expense?.timestamp,
        createdAt: res.expense?.createdAt,
        date: res.expense?.date,
        time: res.expense?.time,
      }
    );
    return { success: true, message: res.message, expense: res.expense };
  };

  const updateCashExpense: ChiliContextType['updateCashExpense'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const res = applyUpdateExpense(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        cashTransactions,
      },
      {
        id: input.id,
        category: input.category,
        amount: input.amount,
        description: input.description,
        location: channelToLocation(input.mode),
        date: input.date,
        coverShortfallFromLoan: input.coverShortfallFromLoan,
        payFullyFromLoan: input.payFullyFromLoan,
      }
    );

    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }

    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'EXPENSE_EDIT',
        actionLabel: `Expense Edit (${input.category})`,
        linkedId: input.id,
        linkedLabel: input.category,
        description: input.description?.trim() || input.category,
        isEdit: true,
        normalDirection: 'OUTFLOW',
      }
    );
    return { success: true, message: res.message, expense: res.expense };
  };

  const deleteCashExpense = (expenseId: string) => {
    const beforeSnap = currentBucketSnap();
    const existingExp = cashTransactions.find((t) => t.id === expenseId);
    const res = applyDeleteExpense(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        cashTransactions,
      },
      expenseId
    );

    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }

    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'EXPENSE_DELETE',
        actionLabel: 'Delete Reversal · Expense',
        linkedId: expenseId,
        linkedLabel: existingExp?.category || 'Expense',
        description: existingExp?.description || 'Deleted operating expense',
      }
    );
    return { success: true, message: res.message };
  };

  // Action: Record Capital In / Infusion
  const recordCapitalInjection = (
    amount: number,
    mode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET',
    description: string
  ) => {
    if (amount <= 0) return;
    if (mode !== 'CASH_DRAWER' && mode !== 'BANK_UPI' && mode !== 'WALLET') return;
    const beforeSnap = currentBucketSnap();
    markActiveLedger();
    const nowDateObj = new Date();
    const baseTs = nowDateObj.getTime();
    const nowIso = nowDateObj.toISOString();
    const timeLabel = formatTime24(nowDateObj);
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);

    const nextDrawer = mode === 'CASH_DRAWER' ? roundMoney(drawerCash + amount) : drawerCash;
    const nextBank = mode === 'BANK_UPI' ? roundMoney(bankBalance + amount) : bankBalance;
    const nextWallet = mode === 'WALLET' ? roundMoney(walletBalance + amount) : walletBalance;

    setDrawerCash(nextDrawer);
    setBankBalance(nextBank);
    setWalletBalance(nextWallet);

    const txId = `tx-${baseTs}`;
    setCashTransactions((prev) => [
      {
        id: txId,
        date: currentDay,
        time: timeLabel,
        createdAt: nowIso,
        timestamp: baseTs,
        type: 'CAPITAL_IN',
        category: 'Capital Addition',
        amount: roundMoney(amount),
        description,
        paymentMode: mode,
      },
      ...prev,
    ]);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: nextDrawer,
        bankBalance: nextBank,
        walletBalance: nextWallet,
      },
      {
        actionType: 'CAPITAL_IN',
        actionLabel: 'Capital Deposit',
        linkedId: txId,
        linkedLabel: 'Capital Addition',
        description: description?.trim() || 'Capital Addition',
        timestamp: baseTs,
        createdAt: nowIso,
        date: currentDay,
        time: timeLabel,
      }
    );
  };

  const updateCapitalDeposit: ChiliContextType['updateCapitalDeposit'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const res = applyUpdateCapitalDeposit(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        cashTransactions,
      },
      {
        id: input.id,
        amount: input.amount,
        description: input.description,
        location: channelToLocation(input.mode),
        date: input.date,
        category: input.category,
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
      },
      {
        actionType: 'CAPITAL_IN_EDIT',
        actionLabel: 'Capital Deposit Edit',
        linkedId: input.id,
        linkedLabel: input.category || 'Capital Addition',
        description: input.description?.trim() || 'Updated capital deposit',
        isEdit: true,
        normalDirection: 'INFLOW',
      }
    );
    return { success: true, message: res.message };
  };

  const deleteCapitalDeposit: ChiliContextType['deleteCapitalDeposit'] = (txId) => {
    const beforeSnap = currentBucketSnap();
    const existingCap = cashTransactions.find((t) => t.id === txId);
    const res = applyDeleteCapitalDeposit(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        cashTransactions,
      },
      txId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
      },
      {
        actionType: 'CAPITAL_IN_DELETE',
        actionLabel: 'Delete Reversal · Capital Deposit',
        linkedId: txId,
        linkedLabel: existingCap?.category || 'Capital Deposit',
        description: existingCap?.description || 'Deleted capital deposit',
      }
    );
    return { success: true, message: res.message };
  };

  const recordCapitalWithdrawal: ChiliContextType['recordCapitalWithdrawal'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const res = applyCreateCapitalWithdrawal(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        cashTransactions,
      },
      {
        location: input.location,
        amount: input.amount,
        date: input.date?.trim() || currentDay,
        time: formatTime24(nowDateObj),
        description: input.description,
        idSeed: nowDateObj.getTime(),
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
      },
      {
        actionType: 'CAPITAL_OUT',
        actionLabel: 'Capital Withdrawal',
        linkedId: res.expense?.id,
        linkedLabel: 'Capital Return',
        description: input.description?.trim() || 'Returning Base Capital',
        timestamp: res.expense?.timestamp,
        createdAt: res.expense?.createdAt,
        date: res.expense?.date,
        time: res.expense?.time,
      }
    );
    return { success: true, message: res.message, withdrawal: res.expense };
  };

  const updateCapitalWithdrawal: ChiliContextType['updateCapitalWithdrawal'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const res = applyUpdateCapitalWithdrawal(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        cashTransactions,
      },
      input
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
      },
      {
        actionType: 'CAPITAL_OUT_EDIT',
        actionLabel: 'Capital Withdrawal Edit',
        linkedId: input.id,
        linkedLabel: 'Capital Return',
        description: input.description?.trim() || 'Updated capital withdrawal',
        isEdit: true,
        normalDirection: 'OUTFLOW',
      }
    );
    return { success: true, message: res.message };
  };

  const deleteCapitalWithdrawal: ChiliContextType['deleteCapitalWithdrawal'] = (txId) => {
    const beforeSnap = currentBucketSnap();
    const existingCapOut = cashTransactions.find((t) => t.id === txId);
    const res = applyDeleteCapitalWithdrawal(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        cashTransactions,
      },
      txId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
      },
      {
        actionType: 'CAPITAL_OUT_DELETE',
        actionLabel: 'Delete Reversal · Capital Withdrawal',
        linkedId: txId,
        linkedLabel: 'Capital Return',
        description: existingCapOut?.description || 'Deleted capital withdrawal',
      }
    );
    return { success: true, message: res.message };
  };

  // Action: Internal Send / Fill transfer between Drawer, Bank Account, and Wallet
  const transferMoney = (
    fromLocation: MoneyLocation,
    toLocation: MoneyLocation,
    amount: number,
    description?: string
  ) => {
    const beforeSnap = currentBucketSnap();
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const timeNow = formatTime24(nowDateObj);
    const res = applyMoneyTransfer(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        moneyTransfers,
        cashTransactions,
      },
      {
        fromLocation,
        toLocation,
        amount,
        description,
        date: currentDay,
        time: timeNow,
        idSeed: nowDateObj.getTime(),
      }
    );

    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }

    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setMoneyTransfers(res.nextState.moneyTransfers);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'TRANSFER_OUT',
        actionLabel: 'Internal Transfer',
        linkedId: res.transfer?.id,
        linkedLabel: `${MONEY_LOCATION_LABELS[fromLocation]} → ${MONEY_LOCATION_LABELS[toLocation]}`,
        description:
          description?.trim() ||
          `Transfer from ${MONEY_LOCATION_LABELS[fromLocation]} to ${MONEY_LOCATION_LABELS[toLocation]}`,
        timestamp: res.transfer?.timestamp,
        createdAt: res.transfer?.createdAt,
        date: res.transfer?.date || currentDay,
        time: res.transfer?.time || timeNow,
        isTransfer: true,
      }
    );
    return { success: true, message: res.message, transfer: res.transfer };
  };

  const updateMoneyTransfer: ChiliContextType['updateMoneyTransfer'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const res = applyUpdateMoneyTransfer(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        moneyTransfers,
        cashTransactions,
      },
      input
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setMoneyTransfers(res.nextState.moneyTransfers);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'TRANSFER_EDIT',
        actionLabel: 'Transfer Edit',
        linkedId: input.id,
        linkedLabel: `${MONEY_LOCATION_LABELS[input.fromLocation]} → ${MONEY_LOCATION_LABELS[input.toLocation]}`,
        description:
          input.description?.trim() ||
          `Edited transfer ${MONEY_LOCATION_LABELS[input.fromLocation]} → ${MONEY_LOCATION_LABELS[input.toLocation]}`,
        isTransfer: true,
        isEdit: true,
      }
    );
    return { success: true, message: res.message, transfer: res.transfer };
  };

  const deleteMoneyTransfer: ChiliContextType['deleteMoneyTransfer'] = (idOrTxId) => {
    const beforeSnap = currentBucketSnap();
    const relatedTx = cashTransactions.find((c) => c.id === idOrTxId);
    const existingTrf = moneyTransfers.find(
      (t) => t.id === idOrTxId || (relatedTx?.relatedEntityId && t.id === relatedTx.relatedEntityId)
    );
    const res = applyDeleteMoneyTransfer(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        moneyTransfers,
        cashTransactions,
      },
      idOrTxId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setMoneyTransfers(res.nextState.moneyTransfers);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'TRANSFER_DELETE',
        actionLabel: 'Delete Reversal · Transfer',
        linkedId: existingTrf?.id || idOrTxId,
        linkedLabel: existingTrf
          ? `${MONEY_LOCATION_LABELS[existingTrf.fromLocation]} → ${MONEY_LOCATION_LABELS[existingTrf.toLocation]}`
          : 'Transfer',
        description: existingTrf?.description || 'Deleted internal transfer',
      }
    );
    return { success: true, message: res.message };
  };

  // Action: Record Owner Profit Payout
  const recordProfitPayout = (input: {
    location: MoneyLocation;
    amount: number;
    date: string;
    description?: string;
  }) => {
    const beforeSnap = currentBucketSnap();
    const nowDateObj = new Date();
    const timeNow = formatTime24(nowDateObj);
    const res = applyCreatePayout(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        profitPayouts,
        cashTransactions,
        buyerSales,
        shrinkageLogs,
      },
      {
        ...input,
        time: timeNow,
        idSeed: nowDateObj.getTime(),
      }
    );

    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }

    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    const nextLoanCash = clampLoanCashByLocation(res.nextState.balances, loanCashByLocation);
    setLoanCashByLocation(nextLoanCash);
    setProfitPayouts(res.nextState.profitPayouts);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: nextLoanCash,
      },
      {
        actionType: 'PROFIT_PAYOUT',
        actionLabel: 'Owner Profit Payout',
        linkedId: res.payout?.id,
        linkedLabel: MONEY_LOCATION_LABELS[input.location],
        description: input.description?.trim() || 'Owner profit payout',
        timestamp: res.payout?.timestamp,
        createdAt: res.payout?.createdAt,
        date: res.payout?.date || input.date,
        time: res.payout?.time || timeNow,
      }
    );
    return { success: true, message: res.message, payout: res.payout };
  };

  // Action: Edit existing Owner Profit Payout (reverses old effect before applying new)
  const updateProfitPayout = (input: {
    id: string;
    location: MoneyLocation;
    amount: number;
    date: string;
    description?: string;
  }) => {
    const beforeSnap = currentBucketSnap();
    const res = applyUpdatePayout(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        profitPayouts,
        cashTransactions,
        buyerSales,
        shrinkageLogs,
      },
      input
    );

    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }

    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    const nextLoanCash = clampLoanCashByLocation(res.nextState.balances, loanCashByLocation);
    setLoanCashByLocation(nextLoanCash);
    setProfitPayouts(res.nextState.profitPayouts);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: nextLoanCash,
      },
      {
        actionType: 'PROFIT_PAYOUT_EDIT',
        actionLabel: 'Profit Payout Edit',
        linkedId: input.id,
        linkedLabel: MONEY_LOCATION_LABELS[input.location],
        description: input.description?.trim() || 'Updated owner profit payout',
        isEdit: true,
        normalDirection: 'OUTFLOW',
      }
    );
    return { success: true, message: res.message, payout: res.payout };
  };

  // Action: Delete Owner Profit Payout (restores cash balance and retained profit)
  const deleteProfitPayout = (payoutId: string) => {
    const beforeSnap = currentBucketSnap();
    const existingPayout = profitPayouts.find((p) => p.id === payoutId);
    const res = applyDeletePayout(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        profitPayouts,
        cashTransactions,
      },
      payoutId
    );

    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }

    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    setProfitPayouts(res.nextState.profitPayouts);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
      },
      {
        actionType: 'PROFIT_PAYOUT_DELETE',
        actionLabel: 'Delete Reversal · Profit Payout',
        linkedId: payoutId,
        linkedLabel: existingPayout
          ? MONEY_LOCATION_LABELS[existingPayout.location]
          : 'Profit Payout',
        description: existingPayout?.description || 'Deleted owner profit payout',
      }
    );
    return { success: true, message: res.message };
  };

  // Actions: Standalone Business Loans (distinct Loan Money tracking, zero phantom Drawer routing)
  const createLoan: ChiliContextType['createLoan'] = (input) => {
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const res = applyCreateLoan(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        loans,
        loanMovements,
        cashTransactions,
      },
      {
        lenderName: input.lenderName,
        totalAmount: input.totalAmount,
        date: input.date?.trim() || currentDay,
        time: formatTime24(nowDateObj),
        initialLocation: input.initialLocation,
        notes: input.notes,
        idSeed: nowDateObj.getTime(),
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    const beforeSnap = currentBucketSnap();
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setLoans(res.nextState.loans);
    setLoanMovements(res.nextState.loanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'LOAN_ALLOCATION',
        actionLabel: 'Loan Received',
        linkedId: res.loan?.id,
        linkedLabel: input.lenderName,
        description: input.notes?.trim()
          ? `Loan from ${input.lenderName}: ${input.notes.trim()}`
          : `Loan funds from ${input.lenderName}`,
        timestamp: res.movement?.timestamp,
        createdAt: res.movement?.createdAt,
        date: res.movement?.date,
        time: res.movement?.time,
      }
    );
    return { success: true, message: res.message, loan: res.loan };
  };

  const sendLoanToLocation: ChiliContextType['sendLoanToLocation'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const res = applySendLoanToLocation(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        loans,
        loanMovements,
        cashTransactions,
      },
      {
        loanId: input.loanId,
        location: input.location,
        amount: input.amount,
        date: input.date?.trim() || currentDay,
        time: formatTime24(nowDateObj),
        notes: input.notes,
        idSeed: nowDateObj.getTime(),
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setLoans(res.nextState.loans);
    setLoanMovements(res.nextState.loanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'LOAN_ALLOCATION',
        actionLabel: 'Loan Allocated',
        linkedId: res.loan?.id || input.loanId,
        linkedLabel: res.loan?.lenderName || 'Loan',
        description: `Sent loan funds (${res.loan?.lenderName || 'Lender'}) to ${MONEY_LOCATION_LABELS[input.location]}`,
        timestamp: res.movement?.timestamp,
        createdAt: res.movement?.createdAt,
        date: res.movement?.date,
        time: res.movement?.time,
      }
    );
    return { success: true, message: res.message };
  };

  const repayLoan: ChiliContextType['repayLoan'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const res = applySettleLoan(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        loans,
        loanMovements,
        cashTransactions,
      },
      {
        loanId: input.loanId,
        location: input.location,
        amount: input.amount,
        date: input.date?.trim() || currentDay,
        time: formatTime24(nowDateObj),
        repaySource: input.repaySource,
        coverShortfallFromLoan: input.coverShortfallFromLoan,
        notes: input.notes,
        idSeed: nowDateObj.getTime(),
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setLoans(res.nextState.loans);
    setLoanMovements(res.nextState.loanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'LOAN_REPAYMENT',
        actionLabel: 'Loan Repayment',
        linkedId: res.loan?.id || input.loanId,
        linkedLabel: res.loan?.lenderName || 'Loan',
        description: `Repaid loan to ${res.loan?.lenderName || 'Lender'} from ${MONEY_LOCATION_LABELS[input.location]}`,
        timestamp: res.movement?.timestamp,
        createdAt: res.movement?.createdAt,
        date: res.movement?.date,
        time: res.movement?.time,
      }
    );
    return { success: true, message: res.message };
  };

  const updateLoan: ChiliContextType['updateLoan'] = (input) => {
    const res = applyUpdateLoan(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        loans,
        loanMovements,
        cashTransactions,
      },
      input
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setLoans(res.nextState.loans);
    setLoanMovements(res.nextState.loanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    return { success: true, message: res.message };
  };

  const deleteLoan: ChiliContextType['deleteLoan'] = (loanId) => {
    const beforeSnap = currentBucketSnap();
    const res = applyDeleteLoan(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        loans,
        loanMovements,
        cashTransactions,
      },
      loanId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setLoans(res.nextState.loans);
    setLoanMovements(res.nextState.loanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'LOAN_DELETE',
        actionLabel: 'Delete Reversal · Loan',
        linkedId: loanId,
        linkedLabel: res.loan?.lenderName || loanId,
        description: res.message,
      }
    );
    return { success: true, message: res.message };
  };

  const updateLoanMovement: ChiliContextType['updateLoanMovement'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const res = applyUpdateLoanMovement(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        loans,
        loanMovements,
        cashTransactions,
      },
      input
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setLoans(res.nextState.loans);
    setLoanMovements(res.nextState.loanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'LOAN_EDIT',
        actionLabel: 'Loan Movement Edit',
        linkedId: res.movement?.id || input.id,
        linkedLabel: res.loan?.lenderName || 'Loan',
        description: res.message,
        isEdit: true,
      }
    );
    return { success: true, message: res.message };
  };

  const deleteLoanMovement: ChiliContextType['deleteLoanMovement'] = (idOrTxId) => {
    const beforeSnap = currentBucketSnap();
    const res = applyDeleteLoanMovement(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        loans,
        loanMovements,
        cashTransactions,
      },
      idOrTxId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setLoans(res.nextState.loans);
    setLoanMovements(res.nextState.loanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'LOAN_DELETE',
        actionLabel: 'Delete Reversal · Loan Movement',
        linkedId: res.movement?.id || idOrTxId,
        linkedLabel: res.movement?.lenderName || 'Loan',
        description: res.message,
      }
    );
    return { success: true, message: res.message };
  };

  // Actions: Money Lent Out ("Held Up" 4th Money Location)
  const giveLoanOut: ChiliContextType['giveLoanOut'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const res = applyGiveLoanOut(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        heldUpBalance,
        lentLoans,
        lentLoanMovements,
        cashTransactions,
      },
      {
        borrowerName: input.borrowerName,
        amount: input.amount,
        location: input.location,
        date: input.date?.trim() || currentDay,
        time: formatTime24(nowDateObj),
        coverShortfallFromLoan: input.coverShortfallFromLoan,
        payFullyFromLoan: input.payFullyFromLoan,
        notes: input.notes,
        idSeed: nowDateObj.getTime(),
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setHeldUpBalance(res.nextState.heldUpBalance);
    setLentLoans(res.nextState.lentLoans);
    setLentLoanMovements(res.nextState.lentLoanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        heldUpBalance: res.nextState.heldUpBalance,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'LENT_OUT',
        actionLabel: 'Money Lent Out',
        perLocationActionLabel: { HELD_UP: 'Lent Out → Held Up' },
        linkedId: res.lentLoan?.id,
        linkedLabel: input.borrowerName.trim(),
        description: `Lent to ${input.borrowerName.trim()} from ${MONEY_LOCATION_LABELS[input.location]} (Held Up)`,
        timestamp: res.movement?.timestamp,
        createdAt: res.movement?.createdAt,
        date: res.movement?.date,
        time: res.movement?.time,
      }
    );
    return { success: true, message: res.message, lentLoan: res.lentLoan };
  };

  const recoverLentLoan: ChiliContextType['recoverLentLoan'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const res = applySettleLentLoan(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        heldUpBalance,
        lentLoans,
        lentLoanMovements,
        cashTransactions,
      },
      {
        lentLoanId: input.lentLoanId,
        location: input.location,
        amount: input.amount,
        date: input.date?.trim() || currentDay,
        time: formatTime24(nowDateObj),
        notes: input.notes,
        idSeed: nowDateObj.getTime(),
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setHeldUpBalance(res.nextState.heldUpBalance);
    setLentLoans(res.nextState.lentLoans);
    setLentLoanMovements(res.nextState.lentLoanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        heldUpBalance: res.nextState.heldUpBalance,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'LENT_RECOVERY',
        actionLabel: 'Lent Loan Recovered',
        perLocationActionLabel: { HELD_UP: 'Held Up Recovered' },
        linkedId: res.lentLoan?.id || input.lentLoanId,
        linkedLabel: res.lentLoan?.borrowerName || 'Borrower',
        description: `Recovered from ${res.lentLoan?.borrowerName || 'Borrower'} into ${MONEY_LOCATION_LABELS[input.location]}`,
        timestamp: res.movement?.timestamp,
        createdAt: res.movement?.createdAt,
        date: res.movement?.date,
        time: res.movement?.time,
      }
    );
    return { success: true, message: res.message };
  };

  const writeOffLentLoan: ChiliContextType['writeOffLentLoan'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const res = applyWriteOffLentLoan(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        heldUpBalance,
        lentLoans,
        lentLoanMovements,
        cashTransactions,
      },
      {
        lentLoanId: input.lentLoanId,
        amount: input.amount,
        date: input.date?.trim() || currentDay,
        time: formatTime24(nowDateObj),
        reason: input.reason,
        idSeed: nowDateObj.getTime(),
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setHeldUpBalance(res.nextState.heldUpBalance);
    setLentLoans(res.nextState.lentLoans);
    setLentLoanMovements(res.nextState.lentLoanMovements);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash,
        bankBalance,
        walletBalance,
        heldUpBalance: res.nextState.heldUpBalance,
        loanCashByLocation,
      },
      {
        actionType: 'HELD_UP_WRITE_OFF',
        actionLabel: 'Held-Up Write-Off',
        perLocationActionLabel: { HELD_UP: 'Held-Up Write-Off' },
        linkedId: res.lentLoan?.id || input.lentLoanId,
        linkedLabel: res.lentLoan?.borrowerName || 'Borrower',
        description: input.reason?.trim()
          ? `Never Received from ${res.lentLoan?.borrowerName || 'Borrower'}: ${input.reason.trim()} (No cash added)`
          : `Marked Never Received from ${res.lentLoan?.borrowerName || 'Borrower'} (No cash added)`,
        timestamp: res.movement?.timestamp,
        createdAt: res.movement?.createdAt,
        date: res.movement?.date,
        time: res.movement?.time,
      }
    );
    return { success: true, message: res.message };
  };

  const deleteLentLoan: ChiliContextType['deleteLentLoan'] = (lentLoanId) => {
    const beforeSnap = currentBucketSnap();
    const res = applyDeleteLentLoan(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        heldUpBalance,
        lentLoans,
        lentLoanMovements,
        cashTransactions,
      },
      lentLoanId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.loanCashByLocation) {
      setLoanCashByLocation(res.nextState.loanCashByLocation);
    }
    setHeldUpBalance(res.nextState.heldUpBalance);
    setLentLoans(res.nextState.lentLoans);
    setLentLoanMovements(res.nextState.lentLoanMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        heldUpBalance: res.nextState.heldUpBalance,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'LENT_DELETE',
        actionLabel: 'Delete Reversal · Lent Loan',
        linkedId: lentLoanId,
        linkedLabel: res.lentLoan?.borrowerName || lentLoanId,
        description: res.message,
      }
    );
    return { success: true, message: res.message };
  };

  // Actions: Dedicated Buyer Advance Funds
  const createBuyerAdvance: ChiliContextType['createBuyerAdvance'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const nowDateObj = new Date();
    const currentDay = getLocalDateString(nowDateObj);
    if (currentDay !== todayDate) setTodayDate(currentDay);
    const res = applyCreateBuyerAdvance(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        buyerAdvances,
        buyerAdvanceMovements,
        cashTransactions,
      },
      {
        buyerName: input.buyerName,
        buyerPhone: input.buyerPhone,
        amount: input.amount,
        location: input.location,
        date: input.date?.trim() || currentDay,
        time: formatTime24(nowDateObj),
        notes: input.notes,
        idSeed: nowDateObj.getTime(),
      }
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.buyerAdvanceCashByLocation) {
      setBuyerAdvanceCashByLocation(res.nextState.buyerAdvanceCashByLocation);
    }
    setBuyerAdvances(res.nextState.buyerAdvances);
    setBuyerAdvanceMovements(res.nextState.buyerAdvanceMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        buyerAdvanceCashByLocation: res.nextState.buyerAdvanceCashByLocation,
      },
      {
        actionType: 'BUYER_ADVANCE_IN',
        actionLabel: 'Buyer Advance Deposit',
        linkedId: res.advance?.id,
        linkedLabel: input.buyerName.trim(),
        description: `Advance received from ${input.buyerName.trim()} into ${MONEY_LOCATION_LABELS[input.location]}`,
        timestamp: res.movement?.timestamp,
        createdAt: res.movement?.createdAt,
        date: res.movement?.date,
        time: res.movement?.time,
      }
    );
    return { success: true, message: res.message, advance: res.advance };
  };

  const updateBuyerAdvance: ChiliContextType['updateBuyerAdvance'] = (input) => {
    const beforeSnap = currentBucketSnap();
    const res = applyUpdateBuyerAdvance(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        buyerAdvances,
        buyerAdvanceMovements,
        cashTransactions,
      },
      input
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.buyerAdvanceCashByLocation) {
      setBuyerAdvanceCashByLocation(res.nextState.buyerAdvanceCashByLocation);
    }
    setBuyerAdvances(res.nextState.buyerAdvances);
    setBuyerAdvanceMovements(res.nextState.buyerAdvanceMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        buyerAdvanceCashByLocation: res.nextState.buyerAdvanceCashByLocation,
      },
      {
        actionType: 'BUYER_ADVANCE_EDIT',
        actionLabel: 'Buyer Advance Edit',
        linkedId: input.id,
        linkedLabel: input.buyerName || res.advance?.buyerName || 'Buyer Advance',
        description: res.message,
        isEdit: true,
        normalDirection: 'INFLOW',
      }
    );
    return { success: true, message: res.message, advance: res.advance };
  };

  const deleteBuyerAdvance: ChiliContextType['deleteBuyerAdvance'] = (advanceId) => {
    const beforeSnap = currentBucketSnap();
    const existingAdv = buyerAdvances.find((a) => a.id === advanceId);
    const res = applyDeleteBuyerAdvance(
      {
        balances: { DRAWER: drawerCash, BANK: bankBalance, WALLET: walletBalance },
        loanCashByLocation,
        buyerAdvanceCashByLocation,
        buyerAdvances,
        buyerAdvanceMovements,
        cashTransactions,
      },
      advanceId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setDrawerCash(res.nextState.balances.DRAWER);
    setBankBalance(res.nextState.balances.BANK);
    setWalletBalance(res.nextState.balances.WALLET);
    if (res.nextState.buyerAdvanceCashByLocation) {
      setBuyerAdvanceCashByLocation(res.nextState.buyerAdvanceCashByLocation);
    }
    setBuyerAdvances(res.nextState.buyerAdvances);
    setBuyerAdvanceMovements(res.nextState.buyerAdvanceMovements);
    setCashTransactions(res.nextState.cashTransactions);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.balances.DRAWER,
        bankBalance: res.nextState.balances.BANK,
        walletBalance: res.nextState.balances.WALLET,
        buyerAdvanceCashByLocation: res.nextState.buyerAdvanceCashByLocation,
      },
      {
        actionType: 'BUYER_ADVANCE_DELETE',
        actionLabel: 'Delete Reversal · Buyer Advance',
        linkedId: advanceId,
        linkedLabel: existingAdv?.buyerName || advanceId,
        description: res.message,
      }
    );
    return { success: true, message: res.message };
  };

  const setDeveloperOverrides: ChiliContextType['setDeveloperOverrides'] = (next) => {
    markActiveLedger();
    setDeveloperOverridesState(next);
  };

  const updateLifetimeTotals: ChiliContextType['updateLifetimeTotals'] = (next) => {
    markActiveLedger();
    setLifetimeTotalsState((prev) =>
      normalizeLifetimeTotals({
        ...prev,
        ...next,
      })
    );
  };

  const resetLifetimeTotals: ChiliContextType['resetLifetimeTotals'] = () => {
    markActiveLedger();
    setLifetimeTotalsState({ ...DEFAULT_LIFETIME_TOTALS });
  };

  const applyDeveloperManualBalances: ChiliContextType['applyDeveloperManualBalances'] = (input) => {
    const fields = [
      input.drawerOwn,
      input.drawerLoan,
      input.bankOwn,
      input.bankLoan,
      input.walletOwn,
      input.walletLoan,
      input.heldUpBalance,
    ];
    if (fields.some((n) => !Number.isFinite(n) || n < 0)) {
      return { success: false, message: 'All manual balance override fields must be 0 or greater.' };
    }
    const beforeSnap = currentBucketSnap();
    markActiveLedger();
    const drawerAdv = roundMoney(buyerAdvanceCashByLocation.DRAWER || 0);
    const bankAdv = roundMoney(buyerAdvanceCashByLocation.BANK || 0);
    const walletAdv = roundMoney(buyerAdvanceCashByLocation.WALLET || 0);
    const nextDrawer = roundMoney(input.drawerOwn + input.drawerLoan + drawerAdv);
    const nextBank = roundMoney(input.bankOwn + input.bankLoan + bankAdv);
    const nextWallet = roundMoney(input.walletOwn + input.walletLoan + walletAdv);
    const nextLoanCash = {
      DRAWER: roundMoney(input.drawerLoan),
      BANK: roundMoney(input.bankLoan),
      WALLET: roundMoney(input.walletLoan),
    };
    const nextHeldUp = roundMoney(input.heldUpBalance);

    setDrawerCash(nextDrawer);
    setBankBalance(nextBank);
    setWalletBalance(nextWallet);
    setLoanCashByLocation(nextLoanCash);
    setHeldUpBalance(nextHeldUp);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: nextDrawer,
        bankBalance: nextBank,
        walletBalance: nextWallet,
        heldUpBalance: nextHeldUp,
        loanCashByLocation: nextLoanCash,
      },
      {
        actionType: 'MANUAL_OVERRIDE',
        actionLabel: 'Manual Override',
        linkedLabel: 'Developer Mode',
        description: 'Manual bucket balance / split override applied in Developer Mode',
      }
    );
    return {
      success: true,
      message: 'Applied Developer Mode manual bucket & Held Up balance overrides.',
    };
  };

  const addDeveloperOpeningStockBatch: ChiliContextType['addDeveloperOpeningStockBatch'] = (input) => {
    const cleanWeight = Math.round((Number(input.weightKg) || 0) * 1000) / 1000;
    if (!Number.isFinite(cleanWeight) || cleanWeight <= 0) {
      return { success: false, message: 'Weight (kg) must be greater than zero.' };
    }
    const cleanCostRate = Math.round((Number(input.costRatePerKg) || 0) * 100) / 100;
    if (!Number.isFinite(cleanCostRate) || cleanCostRate < 0) {
      return { success: false, message: 'Cost rate (Rs./kg) must be 0 or greater.' };
    }

    const trimmedCustom = input.customItemName?.trim();
    let variety = trimmedCustom
      ? varieties.find((v) => v.name.trim().toLowerCase() === trimmedCustom.toLowerCase())
      : varieties.find((v) => v.id === input.varietyId);
    let isNewVariety = false;

    if (!variety && trimmedCustom) {
      const slug = trimmedCustom.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      variety = {
        id: `var-${slug || Date.now()}`,
        name: trimmedCustom,
        localName: trimmedCustom,
        grade: 'Commercial Green',
        bagsInStock: 0,
        netKgInStock: 0,
        avgCostPerKg: cleanCostRate,
        benchmarkMarketRate: 0,
      };
      isNewVariety = true;
    }

    if (!variety) {
      return { success: false, message: 'Please select an item or enter a custom produce name.' };
    }

    const openingBaseline = input.openingBaseline ?? true;
    const totalBatchCost = roundMoney(cleanWeight * cleanCostRate);
    if (!openingBaseline && totalBatchCost > 0) {
      if (!input.paymentLocation || !ALL_MONEY_LOCATIONS.includes(input.paymentLocation)) {
        return {
          success: false,
          message: 'Please select which location paid for this batch (Drawer, Bank Account, or Wallet).',
        };
      }
      const loc = input.paymentLocation;
      const locTotal = loc === 'DRAWER' ? drawerCash : loc === 'BANK' ? bankBalance : walletBalance;
      const locAdv = buyerAdvanceCashByLocation[loc] || 0;
      const maxSpendable = roundMoney(Math.max(0, locTotal - locAdv));
      if (totalBatchCost > maxSpendable + 0.01) {
        return {
          success: false,
          message: `Insufficient Own + Loan cash in ${MONEY_LOCATION_LABELS[loc]} (Rs. ${maxSpendable.toLocaleString('en-LK')} available).`,
        };
      }
    }

    const nowDateObj = new Date();
    const baseTs = nowDateObj.getTime();
    const cleanDate = input.date?.trim() || getLocalDateString(nowDateObj);
    const timeLabel = formatTime24(nowDateObj);
    const cleanBags = Math.max(0, Math.round(input.bagsCount || 0));
    const supplierNote = input.supplierNote?.trim() || (openingBaseline ? 'Opening Stock Baseline' : 'Developer Entry');
    const invoiceNo = `${openingBaseline ? 'OPEN' : 'DEV'}-${cleanDate.replace(/-/g, '')}-${String(baseTs).slice(-3)}`;

    const newLot: StockLot = {
      id: `lot-open-${baseTs}`,
      purchaseId: openingBaseline ? '' : `pur-dev-${baseTs}`,
      invoiceNo,
      date: cleanDate,
      time: timeLabel,
      createdAt: nowDateObj.toISOString(),
      timestamp: baseTs,
      farmerName: supplierNote,
      varietyId: variety.id,
      varietyName: variety.name,
      ratePerKg: cleanCostRate,
      initialBags: cleanBags,
      remainingBags: cleanBags,
      initialWeightKg: cleanWeight,
      remainingWeightKg: cleanWeight,
      isOpeningBaseline: openingBaseline,
    };

    markActiveLedger();
    const nextLots = [newLot, ...stockLots];
    setStockLots(nextLots);
    const resolvedVar = variety;
    setVarieties((prev) => {
      const base = isNewVariety ? [...prev, resolvedVar] : prev;
      return base.map((v) =>
        v.id === resolvedVar.id ? summarizeVarietyStockFromLots(v, nextLots) : v
      );
    });

    if (!openingBaseline && totalBatchCost > 0 && input.paymentLocation) {
      const beforeSnap = currentBucketSnap();
      const loc = input.paymentLocation;
      const locTotal = loc === 'DRAWER' ? drawerCash : loc === 'BANK' ? bankBalance : walletBalance;
      const locLoan = Math.min(locTotal, loanCashByLocation[loc] || 0);
      const locOwn = getOwnCashAtLocation(locTotal, locLoan, buyerAdvanceCashByLocation[loc] || 0);
      const loanUsed = totalBatchCost > locOwn ? roundMoney(Math.min(locLoan, totalBatchCost - locOwn)) : 0;
      const ownUsed = roundMoney(totalBatchCost - loanUsed);

      const nextDrawer =
        loc === 'DRAWER' ? roundMoney(Math.max(0, drawerCash - totalBatchCost)) : drawerCash;
      const nextBank =
        loc === 'BANK' ? roundMoney(Math.max(0, bankBalance - totalBatchCost)) : bankBalance;
      const nextWallet =
        loc === 'WALLET' ? roundMoney(Math.max(0, walletBalance - totalBatchCost)) : walletBalance;
      const nextLoanCash =
        loanUsed > 0
          ? {
              ...loanCashByLocation,
              [loc]: roundMoney(Math.max(0, (loanCashByLocation[loc] || 0) - loanUsed)),
            }
          : loanCashByLocation;

      setDrawerCash(nextDrawer);
      setBankBalance(nextBank);
      setWalletBalance(nextWallet);
      if (loanUsed > 0) {
        setLoanCashByLocation(nextLoanCash);
      }
      recordBucketTransition(
        beforeSnap,
        {
          drawerCash: nextDrawer,
          bankBalance: nextBank,
          walletBalance: nextWallet,
          loanCashByLocation: nextLoanCash,
        },
        {
          actionType: 'DEV_STOCK_PURCHASE',
          actionLabel: 'Developer Stock Purchase',
          linkedId: newLot.id,
          linkedLabel: invoiceNo,
          description: `Developer stock batch (${cleanWeight} kg ${resolvedVar.name}) from ${supplierNote}`,
          timestamp: baseTs,
          createdAt: nowDateObj.toISOString(),
          date: cleanDate,
          time: timeLabel,
        }
      );
      setCashTransactions((prev) => [
        {
          id: `tx-dev-${baseTs}`,
          date: cleanDate,
          time: timeLabel,
          createdAt: nowDateObj.toISOString(),
          timestamp: baseTs,
          type: 'FARMER_PAYOUT',
          category: 'Farmer Cash Purchase',
          amount: totalBatchCost,
          description: `Developer stock batch (${cleanWeight} kg ${resolvedVar.name}) from ${supplierNote}`,
          paymentMode: locationToChannel(loc),
          relatedEntityId: newLot.id,
          ownCashPortion: ownUsed,
          loanMoneyPortion: loanUsed,
        },
        ...prev,
      ]);
    }

    return {
      success: true,
      message: `Added ${formatWeight(cleanWeight)} of ${variety.name} @ Rs. ${cleanCostRate.toLocaleString('en-LK')}/kg (${
        openingBaseline ? 'Opening Baseline — Cash untouched' : `Deducted Rs. ${totalBatchCost.toLocaleString('en-LK')}`
      }).`,
      lot: newLot,
    };
  };

  const addDeveloperOpeningBuyerCredit: ChiliContextType['addDeveloperOpeningBuyerCredit'] = (input) => {
    const res = createOpeningBuyerCreditSale({
      buyerName: input.buyerName,
      amount: input.amount,
      notes: input.notes,
      date: input.date || todayDate,
    });
    if (!res.success || !res.sale) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setBuyerSales((prev) => [res.sale!, ...prev]);
    return res;
  };

  const addDeveloperOpeningFarmerPayable: ChiliContextType['addDeveloperOpeningFarmerPayable'] = (input) => {
    const res = createOpeningFarmerPayablePurchase({
      farmerName: input.farmerName,
      amount: input.amount,
      notes: input.notes,
      date: input.date || todayDate,
    });
    if (!res.success || !res.purchase) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setFarmerPurchases((prev) => [res.purchase!, ...prev]);
    return res;
  };

  const updateOpeningBuyerCredit: ChiliContextType['updateOpeningBuyerCredit'] = (input) => {
    const res = applyUpdateOpeningBuyerCredit({ buyerSales }, input);
    if (!res.success || !res.buyerSales) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setBuyerSales(res.buyerSales);
    return { success: true, message: res.message, sale: res.sale };
  };

  const deleteOpeningBuyerCredit: ChiliContextType['deleteOpeningBuyerCredit'] = (saleId) => {
    const beforeSnap = currentBucketSnap();
    const res = applyDeleteOpeningBuyerCredit(
      {
        buyerSales,
        cashTransactions,
        drawerCash,
        bankBalance,
        walletBalance,
        loanCashByLocation,
        buyerAdvanceCashByLocation,
      },
      saleId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setBuyerSales(res.nextState.buyerSales);
    setCashTransactions(res.nextState.cashTransactions);
    setDrawerCash(res.nextState.drawerCash);
    setBankBalance(res.nextState.bankBalance);
    setWalletBalance(res.nextState.walletBalance);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.drawerCash,
        bankBalance: res.nextState.bankBalance,
        walletBalance: res.nextState.walletBalance,
      },
      {
        actionType: 'OPENING_CREDIT_DELETE',
        actionLabel: 'Delete Reversal · Opening Credit',
        linkedId: saleId,
        linkedLabel: saleId,
        description: res.message,
      }
    );
    return { success: true, message: res.message };
  };

  const updateOpeningFarmerPayable: ChiliContextType['updateOpeningFarmerPayable'] = (input) => {
    const res = applyUpdateOpeningFarmerPayable({ farmerPurchases }, input);
    if (!res.success || !res.farmerPurchases) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setFarmerPurchases(res.farmerPurchases);
    return { success: true, message: res.message, purchase: res.purchase };
  };

  const deleteOpeningFarmerPayable: ChiliContextType['deleteOpeningFarmerPayable'] = (purchaseId) => {
    const beforeSnap = currentBucketSnap();
    const res = applyDeleteOpeningFarmerPayable(
      {
        farmerPurchases,
        cashTransactions,
        drawerCash,
        bankBalance,
        walletBalance,
        loanCashByLocation,
      },
      purchaseId
    );
    if (!res.success || !res.nextState) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setFarmerPurchases(res.nextState.farmerPurchases);
    setCashTransactions(res.nextState.cashTransactions);
    setDrawerCash(res.nextState.drawerCash);
    setBankBalance(res.nextState.bankBalance);
    setWalletBalance(res.nextState.walletBalance);
    setLoanCashByLocation(res.nextState.loanCashByLocation);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: res.nextState.drawerCash,
        bankBalance: res.nextState.bankBalance,
        walletBalance: res.nextState.walletBalance,
        loanCashByLocation: res.nextState.loanCashByLocation,
      },
      {
        actionType: 'OPENING_PAYABLE_DELETE',
        actionLabel: 'Delete Reversal · Opening Payable',
        linkedId: purchaseId,
        linkedLabel: purchaseId,
        description: res.message,
      }
    );
    return { success: true, message: res.message };
  };

  const deleteDeveloperStockBatch: ChiliContextType['deleteDeveloperStockBatch'] = (lotId) => {
    const res = deleteStockBatchSafely({
      lotId,
      stockLots,
      varieties,
      buyerSales,
      shrinkageLogs,
    });
    if (!res.success) {
      return { success: false, message: res.message };
    }
    markActiveLedger();
    setStockLots(res.nextStockLots);
    setVarieties(res.nextVarieties);
    return { success: true, message: res.message };
  };

  const runLedgerAudit: ChiliContextType['runLedgerAudit'] = () => {
    return runFullLedgerMathAudit({
      todayDate,
      drawerCash,
      bankBalance,
      walletBalance,
      loanCashByLocation,
      heldUpBalance,
      varieties,
      stockLots,
      farmerPurchases,
      buyerSales,
      cashTransactions,
      moneyTransfers,
      profitPayouts,
      shrinkageLogs,
      loans,
      loanMovements,
      lentLoans,
      lentLoanMovements,
      buyerAdvanceCashByLocation,
      buyerAdvances,
      previousDaysProfitOverride: activePreviousDaysOverride,
    });
  };

  // Action: Save EOD Cash Drawer Reconciliation
  const saveEodReconciliation = (
    denominations: {
      d5000: number;
      d1000: number;
      d500: number;
      d100: number;
      d50: number;
      d20: number;
      coins: number;
    },
    notes?: string
  ) => {
    const physicalCount =
      denominations.d5000 * 5000 +
      denominations.d1000 * 1000 +
      denominations.d500 * 500 +
      denominations.d100 * 100 +
      denominations.d50 * 50 +
      denominations.d20 * 20 +
      denominations.coins;

    const discrepancy = physicalCount - drawerCash;
    const currentDay = getLocalDateString();
    if (currentDay !== todayDate) setTodayDate(currentDay);

    const record: EodReconciliation = {
      id: `eod-${Date.now()}`,
      date: currentDay,
      calculatedDrawerCash: drawerCash,
      physicalCashCount: physicalCount,
      denominations,
      discrepancy,
      notes,
    };

    markActiveLedger();
    setEodHistory((prev) => [record, ...prev]);
    return record;
  };

  const saveManualDailyProfit = (entry: ManualDailyProfitEntry) => {
    markActiveLedger();
    setManualDailyProfits((prev) => ({
      ...prev,
      [entry.date]: entry,
    }));
  };

  const clearManualDailyProfit = (date: string) => {
    markActiveLedger();
    setManualDailyProfits((prev) => {
      const next = { ...prev };
      delete next[date];
      return next;
    });
  };

  const saveManualMarketRate = (input: {
    date: string;
    varietyId?: string;
    itemName: string;
    buyRatePerKg?: number;
    sellRatePerKg?: number;
    notes?: string;
  }) => {
    const cleanDate = (input.date || getLocalDateString()).trim();
    const { itemKey, displayName } = normalizePriceItemIdentity(input.varietyId, input.itemName);
    const cleanBuy =
      typeof input.buyRatePerKg === 'number' && Number.isFinite(input.buyRatePerKg) && input.buyRatePerKg > 0
        ? Math.round(input.buyRatePerKg * 100) / 100
        : undefined;
    const cleanSell =
      typeof input.sellRatePerKg === 'number' && Number.isFinite(input.sellRatePerKg) && input.sellRatePerKg > 0
        ? Math.round(input.sellRatePerKg * 100) / 100
        : undefined;

    if (!cleanBuy && !cleanSell) {
      return { success: false, message: 'Enter at least one market rate (Buy Rs./kg or Sell Rs./kg).' };
    }

    const entry: ManualMarketRateEntry = {
      id: `mkt-${itemKey}-${cleanDate}`,
      date: cleanDate,
      itemKey,
      varietyId: input.varietyId,
      itemName: displayName,
      buyRatePerKg: cleanBuy,
      sellRatePerKg: cleanSell,
      notes: input.notes?.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };

    markActiveLedger();
    setManualMarketRates((prev) => {
      const filtered = prev.filter((r) => !(r.date === cleanDate && r.itemKey === itemKey));
      return [entry, ...filtered].sort((a, b) => b.date.localeCompare(a.date));
    });
    return { success: true, message: `Saved ${displayName} market rate for ${cleanDate}.`, entry };
  };

  const setDailyBuyingRate = (input: {
    date: string;
    varietyId?: string;
    itemName: string;
    buyRatePerKg: number | null;
  }) => {
    const cleanDate = (input.date || getLocalDateString()).trim();
    const { itemKey, displayName } = normalizePriceItemIdentity(input.varietyId, input.itemName);
    const cleanBuy =
      typeof input.buyRatePerKg === 'number' &&
      Number.isFinite(input.buyRatePerKg) &&
      input.buyRatePerKg > 0
        ? Math.round(input.buyRatePerKg * 100) / 100
        : undefined;

    markActiveLedger();
    setManualMarketRates((prev) => {
      const existing = prev.find((r) => r.date === cleanDate && r.itemKey === itemKey);
      const rest = prev.filter((r) => !(r.date === cleanDate && r.itemKey === itemKey));

      if (!cleanBuy) {
        if (existing && typeof existing.sellRatePerKg === 'number' && existing.sellRatePerKg > 0) {
          const updated: ManualMarketRateEntry = {
            ...existing,
            buyRatePerKg: undefined,
            updatedAt: new Date().toISOString(),
          };
          return [updated, ...rest].sort((a, b) => b.date.localeCompare(a.date));
        }
        return rest;
      }

      const entry: ManualMarketRateEntry = {
        id: existing?.id || `mkt-${itemKey}-${cleanDate}`,
        date: cleanDate,
        itemKey,
        varietyId: input.varietyId ?? existing?.varietyId,
        itemName: displayName,
        buyRatePerKg: cleanBuy,
        sellRatePerKg: existing?.sellRatePerKg,
        notes: existing?.notes,
        updatedAt: new Date().toISOString(),
      };
      return [entry, ...rest].sort((a, b) => b.date.localeCompare(a.date));
    });
  };

  const setDailySellingRate = (input: {
    date: string;
    varietyId?: string;
    itemName: string;
    sellRatePerKg: number | null;
  }) => {
    const cleanDate = (input.date || getLocalDateString()).trim();
    const { itemKey, displayName } = normalizePriceItemIdentity(input.varietyId, input.itemName);
    const cleanSell =
      typeof input.sellRatePerKg === 'number' &&
      Number.isFinite(input.sellRatePerKg) &&
      input.sellRatePerKg > 0
        ? Math.round(input.sellRatePerKg * 100) / 100
        : undefined;

    markActiveLedger();
    setManualMarketRates((prev) => {
      const existing = prev.find((r) => r.date === cleanDate && r.itemKey === itemKey);
      const rest = prev.filter((r) => !(r.date === cleanDate && r.itemKey === itemKey));

      if (!cleanSell) {
        if (existing && typeof existing.buyRatePerKg === 'number' && existing.buyRatePerKg > 0) {
          const updated: ManualMarketRateEntry = {
            ...existing,
            sellRatePerKg: undefined,
            updatedAt: new Date().toISOString(),
          };
          return [updated, ...rest].sort((a, b) => b.date.localeCompare(a.date));
        }
        return rest;
      }

      const entry: ManualMarketRateEntry = {
        id: existing?.id || `mkt-${itemKey}-${cleanDate}`,
        date: cleanDate,
        itemKey,
        varietyId: input.varietyId ?? existing?.varietyId,
        itemName: displayName,
        buyRatePerKg: existing?.buyRatePerKg,
        sellRatePerKg: cleanSell,
        notes: existing?.notes,
        updatedAt: new Date().toISOString(),
      };
      return [entry, ...rest].sort((a, b) => b.date.localeCompare(a.date));
    });
  };

  const resetToDemoData = () => {
    const beforeSnap = currentBucketSnap();
    markActiveLedger();
    setVarieties(INITIAL_VARIETIES);
    setStockLots(INITIAL_STOCK_LOTS);
    setManualDailyProfits({});
    setDrawerCash(INITIAL_DRAWER_CASH);
    setBankBalance(1250000);
    setWalletBalance(0);
    setFarmerPurchases(INITIAL_PURCHASES);
    setBuyerSales(INITIAL_SALES);
    setCashTransactions(INITIAL_TRANSACTIONS);
    setMoneyTransfers([]);
    setProfitPayouts([]);
    setShrinkageLogs(INITIAL_SHRINKAGE);
    setEodHistory([]);
    setBuyerContacts(INITIAL_BUYER_CONTACTS);
    setManualMarketRates([]);
    setLoans([]);
    setLoanMovements([]);
    setLoanCashByLocation({ ...DEFAULT_LOAN_CASH_BY_LOCATION });
    setHeldUpBalance(0);
    setLentLoans([]);
    setLentLoanMovements([]);
    setBuyerAdvances([]);
    setBuyerAdvanceMovements([]);
    setBuyerAdvanceCashByLocation({ ...DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION });
    setDeveloperOverridesState({ ...DEFAULT_DEVELOPER_OVERRIDES });
    setLifetimeTotalsState({ ...DEFAULT_LIFETIME_TOTALS });
    setStoredDailyCashHistory([]);
    recordBucketTransition(
      beforeSnap,
      {
        drawerCash: INITIAL_DRAWER_CASH,
        bankBalance: 1250000,
        walletBalance: 0,
        heldUpBalance: 0,
        loanCashByLocation: { ...DEFAULT_LOAN_CASH_BY_LOCATION },
        buyerAdvanceCashByLocation: { ...DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION },
      },
      {
        actionType: 'DEMO_RESET',
        actionLabel: 'Demo Data Reset',
        linkedLabel: 'System Reset',
        description: 'Reset ledger balances to Demo Data baseline',
      }
    );
  };

  const wipeAllLedgerData = async (options?: { keepLifetimeTotals?: boolean }) => {
    hasUserMutatedRef.current = true;
    const keepLifetime = Boolean(options?.keepLifetimeTotals);
    const nextLifetimeBaseline = keepLifetime
      ? captureLifetimeTotalsForReset(lifetimeTotals, {
          farmerPurchases,
          buyerSales,
          cashTransactions,
          shrinkageLogs,
          todayDate,
          developerOverrides,
        })
      : { ...DEFAULT_LIFETIME_TOTALS };

    const empty = createEmptyLedgerSnapshot(INITIAL_VARIETIES);

    if (keepLifetime) {
      isWipedRef.current = false;
      setLedgerWipedFlag(false);
      const resetSnapshot: PersistedLedgerSnapshot = {
        ...empty,
        version: LEDGER_SCHEMA_VERSION,
        updatedAt: Date.now(),
        lifetimeTotals: nextLifetimeBaseline,
        moneyLocationHistory: [],
      };
      writeSnapshotToLocalStorage(resetSnapshot);
      await writeSnapshotToIndexedDB(resetSnapshot);
    } else {
      isWipedRef.current = true;
      clearLocalStorageLedger();
      setLedgerWipedFlag(true);
      await clearIndexedDBLedger();
    }

    setVarieties(empty.varieties);
    setStockLots(empty.stockLots);
    setManualDailyProfits(empty.manualDailyProfits);
    setDrawerCash(empty.drawerCash);
    setBankBalance(empty.bankBalance);
    setWalletBalance(empty.walletBalance);
    setFarmerPurchases(empty.farmerPurchases);
    setBuyerSales(empty.buyerSales);
    setCashTransactions(empty.cashTransactions);
    setMoneyTransfers(empty.moneyTransfers);
    setProfitPayouts(empty.profitPayouts);
    setShrinkageLogs(empty.shrinkageLogs);
    setEodHistory(empty.eodHistory);
    setBuyerContacts(empty.buyerContacts);
    setManualMarketRates(empty.manualMarketRates ?? []);
    setLoans(empty.loans ?? []);
    setLoanMovements(empty.loanMovements ?? []);
    setLoanCashByLocation(empty.loanCashByLocation ?? { ...DEFAULT_LOAN_CASH_BY_LOCATION });
    setHeldUpBalance(empty.heldUpBalance ?? 0);
    setLentLoans(empty.lentLoans ?? []);
    setLentLoanMovements(empty.lentLoanMovements ?? []);
    setBuyerAdvances(empty.buyerAdvances ?? []);
    setBuyerAdvanceMovements(empty.buyerAdvanceMovements ?? []);
    setBuyerAdvanceCashByLocation(
      empty.buyerAdvanceCashByLocation ?? { ...DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION }
    );
    setDeveloperOverridesState(
      empty.developerOverrides ?? { ...DEFAULT_DEVELOPER_OVERRIDES }
    );
    setLifetimeTotalsState(nextLifetimeBaseline);
    setStoredDailyCashHistory(empty.dailyCashHistory ?? []);
    setMoneyLocationHistory([]);
  };

  const exportDataJson = (overrides?: { eodHistory?: EodReconciliation[] }) => {
    const dump = {
      version: LEDGER_SCHEMA_VERSION,
      exportTime: new Date().toISOString(),
      settings: {
        currency: 'LKR',
        appName: 'Chilli Ledger & Capital Guard',
        varietiesTracked: varieties.map((v) => ({
          id: v.id,
          name: v.name,
          benchmarkMarketRate: v.benchmarkMarketRate,
        })),
      },
      varieties,
      stockLots,
      manualDailyProfits,
      drawerCash,
      bankBalance,
      walletBalance,
      farmerPurchases,
      buyerSales,
      cashTransactions,
      moneyTransfers,
      profitPayouts,
      shrinkageLogs,
      eodHistory: overrides?.eodHistory ?? eodHistory,
      buyerContacts,
      manualMarketRates,
      loans,
      loanMovements,
      loanCashByLocation,
      heldUpBalance,
      lentLoans,
      lentLoanMovements,
      buyerAdvances,
      buyerAdvanceMovements,
      buyerAdvanceCashByLocation,
      developerOverrides,
      lifetimeTotals,
      dailyCashHistory,
      moneyLocationHistory,
    };
    return JSON.stringify(dump, null, 2);
  };

  const importDataJson = (json: string) => {
    const parsed = parseBackupJson(json);
    if (!parsed.success || !parsed.data) {
      return { success: false, message: parsed.message };
    }
    markActiveLedger();
    const data = parsed.data;
    setVarieties(data.varieties);
    if (Array.isArray(data.stockLots)) setStockLots(data.stockLots);
    if (data.manualDailyProfits && typeof data.manualDailyProfits === 'object') {
      setManualDailyProfits(data.manualDailyProfits);
    }
    if (typeof data.drawerCash === 'number') setDrawerCash(data.drawerCash);
    if (typeof data.bankBalance === 'number') setBankBalance(data.bankBalance);
    if (typeof data.walletBalance === 'number') {
      setWalletBalance(data.walletBalance);
    } else {
      setWalletBalance(0);
    }
    if (Array.isArray(data.farmerPurchases)) setFarmerPurchases(data.farmerPurchases);
    if (Array.isArray(data.buyerSales)) setBuyerSales(data.buyerSales);
    if (Array.isArray(data.cashTransactions)) setCashTransactions(data.cashTransactions);
    if (Array.isArray(data.moneyTransfers)) {
      setMoneyTransfers(data.moneyTransfers);
    } else {
      setMoneyTransfers([]);
    }
    if (Array.isArray(data.profitPayouts)) {
      setProfitPayouts(data.profitPayouts);
    } else {
      setProfitPayouts([]);
    }
    if (Array.isArray(data.shrinkageLogs)) setShrinkageLogs(data.shrinkageLogs);
    if (Array.isArray(data.eodHistory)) setEodHistory(data.eodHistory);
    if (Array.isArray(data.buyerContacts)) setBuyerContacts(data.buyerContacts);
    if (Array.isArray(data.manualMarketRates)) {
      setManualMarketRates(data.manualMarketRates);
    } else {
      setManualMarketRates([]);
    }
    setLoans(Array.isArray(data.loans) ? data.loans : []);
    setLoanMovements(Array.isArray(data.loanMovements) ? data.loanMovements : []);
    setLoanCashByLocation(
      data.loanCashByLocation ?? { ...DEFAULT_LOAN_CASH_BY_LOCATION }
    );
    setHeldUpBalance(typeof data.heldUpBalance === 'number' ? data.heldUpBalance : 0);
    setLentLoans(Array.isArray(data.lentLoans) ? data.lentLoans : []);
    setLentLoanMovements(Array.isArray(data.lentLoanMovements) ? data.lentLoanMovements : []);
    setBuyerAdvances(Array.isArray(data.buyerAdvances) ? data.buyerAdvances : []);
    setBuyerAdvanceMovements(
      Array.isArray(data.buyerAdvanceMovements) ? data.buyerAdvanceMovements : []
    );
    setBuyerAdvanceCashByLocation(
      data.buyerAdvanceCashByLocation ?? { ...DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION }
    );
    setDeveloperOverridesState(
      data.developerOverrides ?? { ...DEFAULT_DEVELOPER_OVERRIDES }
    );
    setLifetimeTotalsState(normalizeLifetimeTotals(data.lifetimeTotals));
    setStoredDailyCashHistory(Array.isArray(data.dailyCashHistory) ? data.dailyCashHistory : []);
    setMoneyLocationHistory(
      Array.isArray(data.moneyLocationHistory)
        ? normalizeLocationHistoryEntries(data.moneyLocationHistory)
        : []
    );
    return { success: true, message: parsed.message };
  };

  return (
    <ChiliContext.Provider
      value={{
        varieties,
        stockLots,
        manualDailyProfits,
        drawerCash,
        bankBalance,
        walletBalance,
        farmerPurchases,
        buyerSales,
        cashTransactions,
        moneyTransfers,
        profitPayouts,
        shrinkageLogs,
        eodHistory,
        buyerContacts,
        manualMarketRates,
        loans,
        loanMovements,
        loanCashByLocation,
        loanUsageSummary,
        heldUpBalance,
        lentLoans,
        lentLoanMovements,
        buyerAdvances,
        buyerAdvanceMovements,
        buyerAdvanceCashByLocation,
        developerOverrides,
        lifetimeTotals,
        allTimeLifetimeTotals,
        dailyCashHistory,
        moneyLocationHistory,
        todayDate,
        totalLiquidCash,
        totalEarnedNetProfit: retainedProfitSummary.totalEarnedNetProfit,
        totalPaidOut: retainedProfitSummary.totalPaidOut,
        availableRetainedProfit: retainedProfitSummary.availableRetainedProfit,
        unspentBuyerAdvances,
        totalCapitalWithdrawals,
        netDepositedBaseCapital,
        totalWorkingCapital,
        workingCapitalBreakdown,
        inventoryValue,
        uncollectedCredits,
        totalFarmerPayables,
        totalBagsInStock,
        totalKgInStock,
        creditAging,
        capitalMeltRisk,
        dailyProfitsHistory,
        todayProfitSummary,
        buyersDirectory,
        totalBuyersCount,
        todayStats,
        addBuyerContact,
        addFarmerPurchase,
        addFarmerPurchaseBill,
        updateFarmerPurchase,
        deleteFarmerPurchase,
        settleFarmerPayment,
        addBuyerSale,
        updateBuyerSale,
        deleteBuyerSale,
        saveManualDailyProfit,
        clearManualDailyProfit,
        recordCreditPayment,
        writeOffBuyerCredit,
        recordShrinkage,
        recordMultiShrinkage,
        recordBatchSpoilage,
        updateShrinkageLog,
        deleteShrinkageLog,
        recordCashExpense,
        updateCashExpense,
        deleteCashExpense,
        recordCapitalInjection,
        updateCapitalDeposit,
        deleteCapitalDeposit,
        recordCapitalWithdrawal,
        updateCapitalWithdrawal,
        deleteCapitalWithdrawal,
        transferMoney,
        updateMoneyTransfer,
        deleteMoneyTransfer,
        recordProfitPayout,
        updateProfitPayout,
        deleteProfitPayout,
        createLoan,
        sendLoanToLocation,
        repayLoan,
        updateLoan,
        deleteLoan,
        updateLoanMovement,
        deleteLoanMovement,
        giveLoanOut,
        recoverLentLoan,
        writeOffLentLoan,
        deleteLentLoan,
        createBuyerAdvance,
        updateBuyerAdvance,
        deleteBuyerAdvance,
        setDeveloperOverrides,
        updateLifetimeTotals,
        resetLifetimeTotals,
        applyDeveloperManualBalances,
        addDeveloperOpeningStockBatch,
        addDeveloperOpeningBuyerCredit,
        addDeveloperOpeningFarmerPayable,
        updateOpeningBuyerCredit,
        deleteOpeningBuyerCredit,
        updateOpeningFarmerPayable,
        deleteOpeningFarmerPayable,
        deleteDeveloperStockBatch,
        runLedgerAudit,
        saveEodReconciliation,
        saveManualMarketRate,
        setDailyBuyingRate,
        setDailySellingRate,
        resetToDemoData,
        wipeAllLedgerData,
        exportDataJson,
        importDataJson,
      }}
    >
      {children}
    </ChiliContext.Provider>
  );
};

export const useChili = (): ChiliContextType => {
  const ctx = useContext(ChiliContext);
  if (!ctx) throw new Error('useChili must be used within a ChiliProvider');
  return ctx;
};
