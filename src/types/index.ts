export type ChiliGrade = 'Grade A (Fresh Green)' | 'Medium Green' | 'Thin Spicy Green' | 'Commercial Green';

export interface ChiliVariety {
  id: string;
  name: string; // 'Wanni' or 'MICH'
  localName: string;
  grade: ChiliGrade;
  bagsInStock: number;
  netKgInStock: number;
  avgCostPerKg: number;
  benchmarkMarketRate: number; // current market selling benchmark
  description?: string;
}

export type FarmerPaymentStatus = 'PAID' | 'PAY_LATER' | 'PARTIAL';

export interface FarmerPurchase {
  id: string;
  invoiceNo: string;
  date: string; // ISO date 'YYYY-MM-DD'
  time?: string;
  createdAt?: string;
  timestamp?: number;
  farmerName: string;
  phone: string;
  village: string;
  varietyId: string;
  varietyName: string;
  bagsCount: number;
  grossWeightKg: number;
  tarePerBagKg: number;
  netWeightKg: number;
  ratePerKg: number;
  totalGrossAmount: number;
  unloadingLaborFee: number; // labor / handling fee
  weighScaleFee: number; // weighing scale platform fee
  netCashPaidToFarmer: number; // Actual cash handed over right now
  paymentStatus: FarmerPaymentStatus; // 'PAID' | 'PAY_LATER' | 'PARTIAL'
  unpaidPayableToFarmer: number; // Amount remaining to pay farmer later
  paymentDueDate?: string; // Expected date to pay farmer
  paymentSettledDate?: string; // Date when settled
  paymentMode?: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET';
  ownCashPaid?: number;
  loanMoneyPaid?: number;
  buyerAdvanceId?: string;
  buyerAdvancePaid?: number;
  notes?: string;
  isOpeningBaseline?: boolean;
}

export type SalePaymentStatus = 'PAID' | 'PARTIAL' | 'PENDING' | 'OVERDUE';

export interface CreditPaymentRecord {
  id: string;
  date: string;
  amount: number;
  paymentMode: 'CASH' | 'BANK_UPI' | 'WALLET';
  referenceNo?: string;
  notes?: string;
}

export interface StockLot {
  id: string;
  purchaseId?: string;
  invoiceNo: string;
  date: string;
  time?: string;
  createdAt?: string;
  timestamp?: number;
  farmerName: string;
  varietyId: string;
  varietyName: string;
  ratePerKg: number; // exact purchase price per kg
  initialBags: number;
  remainingBags: number;
  initialWeightKg: number;
  remainingWeightKg: number;
  isOpeningBaseline?: boolean;
}

export interface LotAllocation {
  lotId: string;
  lotLabel: string;
  purchaseRatePerKg: number;
  weightKg: number;
  bagsCount: number;
}

export interface SaleItem {
  varietyId: string;
  varietyName: string;
  bagsCount: number;
  netWeightKg: number;
  ratePerKg: number;
  costBasisPerKg: number;
  lineTotal: number;
  lineGrossProfit: number;
  lotAllocations?: LotAllocation[];
}

export interface BuyerSale {
  id: string;
  invoiceNo: string;
  date: string;
  time?: string;
  createdAt?: string;
  timestamp?: number;
  buyerName: string;
  buyerPhone: string;
  items: SaleItem[];
  varietyId: string;
  varietyName: string;
  bagsCount: number;
  netWeightKg: number;
  ratePerKg: number;
  totalAmount: number;
  costBasisPerKg: number;
  grossProfit: number;
  cashReceivedNow: number;
  creditAmount: number;
  dueDate: string;
  status: SalePaymentStatus;
  paymentHistory: CreditPaymentRecord[];
  writeOffAmount?: number;
  writeOffDate?: string;
  writeOffReason?: string;
  buyerAdvanceId?: string;
  buyerAdvanceAppliedAmount?: number;
  notes?: string;
  isOpeningBaseline?: boolean;
}

export interface BuyerContact {
  id: string;
  name: string;
  phone: string;
  town?: string;
  notes?: string;
  createdAt: string;
}

export interface BuyerSummary {
  id: string;
  name: string;
  phone: string;
  town?: string;
  notes?: string;
  totalOrders: number;
  totalKgBought: number;
  totalBagsBought: number;
  totalAmountBilled: number;
  totalPaid: number;
  outstandingBalance: number;
  lastSaleDate: string;
  preferredVarieties: string[];
}

export type MoneyLocation = 'DRAWER' | 'BANK' | 'WALLET';

export type LoanCashByLocation = Record<MoneyLocation, number>;

export type BuyerAdvanceCashByLocation = Record<MoneyLocation, number>;

export interface BuyerAdvanceRecord {
  id: string;
  buyerName: string;
  buyerPhone: string;
  date: string;
  time?: string;
  createdAt?: string;
  timestamp?: number;
  originalAmount: number;
  location: MoneyLocation;
  cashSpentOnPurchases: number;
  deliveredBilledAmount: number;
  refundedAmount: number;
  remainingPurchaseCash: number;
  remainingDeliveryBalance: number;
  status: 'ACTIVE' | 'SETTLED';
  notes?: string;
  updatedAt?: string;
}

export type BuyerAdvanceMovementKind =
  | 'ADVANCE_DEPOSIT'
  | 'ADVANCE_PURCHASE'
  | 'ADVANCE_DELIVERY'
  | 'ADVANCE_REFUND';

export interface BuyerAdvanceMovement {
  id: string;
  advanceId: string;
  buyerName: string;
  kind: BuyerAdvanceMovementKind;
  amount: number;
  location?: MoneyLocation;
  relatedEntityId?: string;
  date: string;
  time: string;
  createdAt?: string;
  timestamp?: number;
  notes?: string;
}

export type CashTxType =
  | 'FARMER_PAYOUT'
  | 'BUYER_CASH_SALE'
  | 'CREDIT_COLLECTION'
  | 'OPERATING_EXPENSE'
  | 'CAPITAL_IN'
  | 'CAPITAL_OUT'
  | 'TRANSFER'
  | 'PROFIT_PAYOUT'
  | 'LOAN_ALLOCATION'
  | 'LOAN_REPAYMENT'
  | 'LENT_OUT'
  | 'LENT_REPAYMENT'
  | 'BUYER_ADVANCE_IN'
  | 'BUYER_ADVANCE_REFUND';

export interface CashTransaction {
  id: string;
  date: string;
  time: string;
  createdAt?: string;
  timestamp?: number;
  type: CashTxType;
  category: string;
  amount: number;
  description: string;
  paymentMode: 'CASH_DRAWER' | 'BANK_UPI' | 'WALLET';
  relatedEntityId?: string;
  fromLocation?: MoneyLocation;
  toLocation?: MoneyLocation;
  fromBefore?: number;
  fromAfter?: number;
  toBefore?: number;
  toAfter?: number;
  ownCashPortion?: number;
  loanMoneyPortion?: number;
  buyerAdvancePortion?: number;
  loanRepaySource?: 'OWN_CASH' | 'LOAN_MONEY';
}

export interface MoneyTransfer {
  id: string;
  date: string;
  time: string;
  createdAt?: string;
  timestamp?: number;
  fromLocation: MoneyLocation;
  toLocation: MoneyLocation;
  amount: number;
  loanMoneyMoved?: number;
  fromBefore?: number;
  fromAfter?: number;
  toBefore?: number;
  toAfter?: number;
  description?: string;
}

export type LoanStatus = 'ACTIVE' | 'SETTLED';

export interface LoanRecord {
  id: string;
  date: string;
  time?: string;
  createdAt?: string;
  timestamp?: number;
  lenderName: string;
  totalAmount: number;
  unallocatedBalance: number;
  allocatedAmount: number;
  repaidAmount: number;
  remainingBalance: number;
  status: LoanStatus;
  notes?: string;
  updatedAt?: string;
}

export type LoanMovementKind = 'ALLOCATE_TO_LOCATION' | 'REPAY_FROM_LOCATION';

export interface LoanMovement {
  id: string;
  loanId: string;
  lenderName: string;
  kind: LoanMovementKind;
  date: string;
  time: string;
  createdAt?: string;
  timestamp?: number;
  location: MoneyLocation;
  amount: number;
  ownCashPortion?: number;
  loanMoneyPortion?: number;
  loanRepaySource?: 'OWN_CASH' | 'LOAN_MONEY';
  locationBefore?: number;
  locationAfter?: number;
  notes?: string;
}

export interface LentLoanRecord {
  id: string;
  date: string;
  time?: string;
  createdAt?: string;
  timestamp?: number;
  borrowerName: string;
  totalAmount: number;
  repaidAmount: number;
  remainingBalance: number;
  sourceLocation: MoneyLocation;
  sourceOwnCash: number;
  sourceLoanMoney: number;
  writtenOffAmount?: number;
  writeOffDate?: string;
  writeOffReason?: string;
  status: LoanStatus;
  notes?: string;
  updatedAt?: string;
}

export type LentLoanMovementKind = 'GIVE_LOAN' | 'RECOVER_LOAN' | 'WRITE_OFF_LOAN';

export interface LentLoanMovement {
  id: string;
  lentLoanId: string;
  borrowerName: string;
  kind: LentLoanMovementKind;
  date: string;
  time: string;
  createdAt?: string;
  timestamp?: number;
  location: MoneyLocation;
  amount: number;
  ownCashPortion?: number;
  loanMoneyPortion?: number;
  locationBefore?: number;
  locationAfter?: number;
  heldUpBefore?: number;
  heldUpAfter?: number;
  notes?: string;
}

export interface DeveloperOverrides {
  enabled: boolean;
  previousDaysProfitOverride: number | null;
  baseCapitalOverride: number | null;
  cumulativeKgSoldOverride: number | null;
  cumulativeKgBoughtOverride: number | null;
}

export interface PreservedLifetimeTotals {
  netProfit: number;
  grossProfit: number;
  kgBought: number;
  kgSold: number;
  salesRevenue: number;
  cashExpenses: number;
  shrinkageKg: number;
  shrinkageLossValue: number;
  writeOffLossValue?: number;
  resetCount: number;
  lastResetAt: string | null;
}

export interface DailyCashLocationSnapshot {
  DRAWER: number;
  WALLET: number;
  BANK: number;
  total: number;
}

export interface DailyCashHistoryEntry {
  date: string;
  opening: DailyCashLocationSnapshot;
  netChange: DailyCashLocationSnapshot;
  closing: DailyCashLocationSnapshot;
  isToday?: boolean;
}

export interface ProfitPayout {
  id: string;
  date: string;
  time: string;
  createdAt?: string;
  timestamp?: number;
  location: MoneyLocation;
  amount: number;
  description?: string;
  updatedAt?: string;
}

export interface ShrinkageLog {
  id: string;
  date: string;
  time?: string;
  createdAt?: string;
  timestamp?: number;
  varietyId: string;
  varietyName: string;
  lostKg: number;
  reason: 'DRYING_MOISTURE_LOSS' | 'STORAGE_INSPECTION' | 'HANDLING_DAMAGE' | 'SPOILAGE_LOSS';
  estimatedCostLoss: number;
  lotIds?: string[];
  ratePerKg?: number;
  disposalCashFee?: number;
  disposalFeeLocation?: MoneyLocation;
  linkedExpenseTxId?: string;
  notes?: string;
}

export interface EodReconciliation {
  id: string;
  date: string;
  calculatedDrawerCash: number;
  physicalCashCount: number;
  denominations: {
    d5000: number;
    d1000: number;
    d500: number;
    d100: number;
    d50: number;
    d20: number;
    coins: number;
  };
  discrepancy: number; // physical - calculated
  notes?: string;
}

export interface DailyProfitSummary {
  date: string;
  salesRevenue: number;
  costOfGoodsSold: number;
  grossProfit: number;
  operatingExpenses: number;
  cashExpenses?: number;
  shrinkageLosses?: number;
  writeOffLosses?: number;
  netDailyProfit: number;
  profitMarginPercent: number;
  totalBagsSold: number;
  totalKgSold: number;
  salesCount: number;
  varietyBreakdown: {
    wanniKg: number;
    wanniRevenue: number;
    wanniProfit: number;
    michKg: number;
    michRevenue: number;
    michProfit: number;
  };
}

export interface ManualProfitRow {
  id: string;
  label: string; // e.g., 'Wanni Green Chilli', 'MICH Green Chilli', 'Afternoon Batch'
  weightKg: number;
  profitPerKg: number;
}

export interface ManualDailyProfitEntry {
  date: string;
  rows: ManualProfitRow[];
  deductOperatingExpenses: boolean;
  operatingExpensesUsed: number;
  totalKg: number;
  grossManualProfit: number;
  netManualProfit: number;
  updatedAt: string;
}

export interface ManualMarketRateEntry {
  id: string;
  date: string; // 'YYYY-MM-DD'
  itemKey: string; // 'WANNI' | 'MICH' | 'OTHER:<lowercase>'
  varietyId?: string;
  itemName: string;
  buyRatePerKg?: number;
  sellRatePerKg?: number;
  notes?: string;
  updatedAt: string;
}

export type AuditMoneyLocation = MoneyLocation | 'HELD_UP';

export type LocationHistorySourceType =
  | 'PURCHASE'
  | 'PURCHASE_BILL'
  | 'PURCHASE_EDIT'
  | 'PURCHASE_DELETE'
  | 'FARMER_SETTLEMENT'
  | 'OPENING_PAYABLE_DELETE'
  | 'SALE'
  | 'SALE_EDIT'
  | 'SALE_DELETE'
  | 'CREDIT_COLLECTION'
  | 'OPENING_CREDIT_DELETE'
  | 'EXPENSE'
  | 'SPOILAGE_DISPOSAL_FEE'
  | 'EXPENSE_EDIT'
  | 'EXPENSE_DELETE'
  | 'CAPITAL_IN'
  | 'CAPITAL_IN_EDIT'
  | 'CAPITAL_IN_DELETE'
  | 'CAPITAL_OUT'
  | 'CAPITAL_OUT_EDIT'
  | 'CAPITAL_OUT_DELETE'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'TRANSFER_EDIT'
  | 'TRANSFER_DELETE'
  | 'PROFIT_PAYOUT'
  | 'PROFIT_PAYOUT_EDIT'
  | 'PROFIT_PAYOUT_DELETE'
  | 'LOAN_ALLOCATION'
  | 'LOAN_REPAYMENT'
  | 'LOAN_EDIT'
  | 'LOAN_DELETE'
  | 'LENT_OUT'
  | 'LENT_RECOVERY'
  | 'LENT_DELETE'
  | 'HELD_UP_WRITE_OFF'
  | 'BUYER_ADVANCE_IN'
  | 'BUYER_ADVANCE_EDIT'
  | 'BUYER_ADVANCE_DELETE'
  | 'MANUAL_OVERRIDE'
  | 'DEV_STOCK_PURCHASE'
  | 'DEMO_RESET'
  | 'FULL_RESET';

export interface MoneyLocationHistoryEntry {
  id: string;
  timestamp: number;
  createdAt: string;
  date: string;
  time: string;
  location: AuditMoneyLocation;
  actionType: LocationHistorySourceType;
  actionLabel: string;
  linkedId?: string;
  linkedLabel?: string;
  description: string;
  amountDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  ownCashDelta?: number;
  loanMoneyDelta?: number;
  buyerAdvanceDelta?: number;
  ownCashBefore?: number;
  ownCashAfter?: number;
  loanMoneyBefore?: number;
  loanMoneyAfter?: number;
  buyerAdvanceBefore?: number;
  buyerAdvanceAfter?: number;
  cashSplitSummary?: string;
}
