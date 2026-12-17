import {
  ChiliVariety,
  FarmerPurchase,
  BuyerSale,
  CashTransaction,
  ShrinkageLog,
  EodReconciliation,
  BuyerContact,
  StockLot,
  ManualDailyProfitEntry,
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
  BuyerAdvanceRecord,
  BuyerAdvanceMovement,
  BuyerAdvanceCashByLocation,
  MoneyLocationHistoryEntry,
} from '../types';
import { normalizeLegacyNamesInSnapshot } from './legacyNameCleanup';
import { DEFAULT_LIFETIME_TOTALS, normalizeLifetimeTotals } from './lifetimeTotals';
import { normalizeLocationHistoryEntries } from './locationHistory';

export const LEGACY_STORAGE_PREFIX = 'chilli_ledger_data_v6';
export const UNIFIED_STORAGE_KEY = 'chilli_ledger_snapshot_v6';
export const WIPED_STORAGE_FLAG_KEY = 'chilli_ledger_wiped_v6';
export const LEDGER_SCHEMA_VERSION = 6;

export const IDB_DB_NAME = 'ChilliLedgerDB';
export const IDB_VERSION = 1;
export const IDB_STORE_NAME = 'ledger_snapshots';
export const IDB_PRIMARY_KEY = 'primary';

export interface PersistedLedgerSnapshot {
  version: number;
  updatedAt: number;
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
  manualMarketRates?: ManualMarketRateEntry[];
  loans?: LoanRecord[];
  loanMovements?: LoanMovement[];
  dailyCashHistory?: DailyCashHistoryEntry[];
  loanCashByLocation?: LoanCashByLocation;
  heldUpBalance?: number;
  lentLoans?: LentLoanRecord[];
  lentLoanMovements?: LentLoanMovement[];
  developerOverrides?: DeveloperOverrides;
  lifetimeTotals?: PreservedLifetimeTotals;
  buyerAdvances?: BuyerAdvanceRecord[];
  buyerAdvanceMovements?: BuyerAdvanceMovement[];
  buyerAdvanceCashByLocation?: BuyerAdvanceCashByLocation;
  moneyLocationHistory?: MoneyLocationHistoryEntry[];
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

const LEGACY_KEYS = [
  'varieties',
  'stockLots',
  'manualProfits',
  'drawerCash',
  'bankBalance',
  'walletBalance',
  'purchases',
  'sales',
  'transactions',
  'moneyTransfers',
  'profitPayouts',
  'shrinkage',
  'eod',
  'buyerContacts',
  'manualMarketRates',
  'loans',
  'loanMovements',
  'dailyCashHistory',
  'loanCashByLocation',
  'heldUpBalance',
  'lentLoans',
  'lentLoanMovements',
  'developerOverrides',
  'lifetimeTotals',
  'buyerAdvances',
  'buyerAdvanceMovements',
  'buyerAdvanceCashByLocation',
  'moneyLocationHistory',
] as const;

export const DEFAULT_LOAN_CASH_BY_LOCATION: LoanCashByLocation = {
  DRAWER: 0,
  BANK: 0,
  WALLET: 0,
};

export const DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION: BuyerAdvanceCashByLocation = {
  DRAWER: 0,
  BANK: 0,
  WALLET: 0,
};

export const DEFAULT_DEVELOPER_OVERRIDES: DeveloperOverrides = {
  enabled: false,
  previousDaysProfitOverride: null,
  baseCapitalOverride: null,
  cumulativeKgSoldOverride: null,
  cumulativeKgBoughtOverride: null,
};

function normalizeLoanCashByLocation(
  raw: unknown,
  drawerCash: number,
  bankBalance: number,
  walletBalance: number
): LoanCashByLocation {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<LoanCashByLocation>) : {};
  const clamp = (val: unknown, max: number) => {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.round(Math.min(Math.max(0, max), num) * 100) / 100;
  };
  return {
    DRAWER: clamp(obj.DRAWER, drawerCash),
    BANK: clamp(obj.BANK, bankBalance),
    WALLET: clamp(obj.WALLET, walletBalance),
  };
}

function normalizeDeveloperOverrides(raw: unknown): DeveloperOverrides {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<DeveloperOverrides>) : {};
  const optNum = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
  };
  return {
    enabled: Boolean(obj.enabled),
    previousDaysProfitOverride: optNum(obj.previousDaysProfitOverride),
    baseCapitalOverride: optNum(obj.baseCapitalOverride),
    cumulativeKgSoldOverride: optNum(obj.cumulativeKgSoldOverride),
    cumulativeKgBoughtOverride: optNum(obj.cumulativeKgBoughtOverride),
  };
}

export function createEmptyLedgerSnapshot(
  baseVarieties: ChiliVariety[]
): Omit<PersistedLedgerSnapshot, 'version' | 'updatedAt'> {
  return {
    varieties: baseVarieties.map((v) => ({
      ...v,
      bagsInStock: 0,
      netKgInStock: 0,
      avgCostPerKg: 0,
    })),
    stockLots: [],
    manualDailyProfits: {},
    drawerCash: 0,
    bankBalance: 0,
    walletBalance: 0,
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    eodHistory: [],
    buyerContacts: [],
    manualMarketRates: [],
    loans: [],
    loanMovements: [],
    dailyCashHistory: [],
    loanCashByLocation: { ...DEFAULT_LOAN_CASH_BY_LOCATION },
    heldUpBalance: 0,
    lentLoans: [],
    lentLoanMovements: [],
    developerOverrides: { ...DEFAULT_DEVELOPER_OVERRIDES },
    lifetimeTotals: { ...DEFAULT_LIFETIME_TOTALS },
    buyerAdvances: [],
    buyerAdvanceMovements: [],
    buyerAdvanceCashByLocation: { ...DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION },
    moneyLocationHistory: [],
  };
}

function normalizeVarietyEntry(raw: unknown, idx: number): ChiliVariety {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<ChiliVariety> & Record<string, unknown>;
  const name =
    typeof v.name === 'string' && v.name.trim()
      ? v.name.trim()
      : typeof v.localName === 'string' && v.localName.trim()
      ? v.localName.trim()
      : `Item ${idx + 1}`;
  return {
    ...v,
    id: typeof v.id === 'string' && v.id ? v.id : `var-legacy-${idx}`,
    name,
    localName: typeof v.localName === 'string' && v.localName.trim() ? v.localName : name,
    grade: typeof v.grade === 'string' && v.grade.trim() ? v.grade : 'Grade A (Fresh Green)',
    bagsInStock: Number.isFinite(Number(v.bagsInStock)) ? Number(v.bagsInStock) : 0,
    netKgInStock: Number.isFinite(Number(v.netKgInStock)) ? Number(v.netKgInStock) : 0,
    avgCostPerKg: Number.isFinite(Number(v.avgCostPerKg)) ? Number(v.avgCostPerKg) : 0,
    benchmarkMarketRate: Number.isFinite(Number(v.benchmarkMarketRate)) ? Number(v.benchmarkMarketRate) : 0,
  };
}

function normalizeStockLotEntry(raw: unknown, idx: number): StockLot {
  const lot = (raw && typeof raw === 'object' ? raw : {}) as Partial<StockLot> & Record<string, unknown>;
  const resolvedRemainingWeight = Number.isFinite(Number(lot.remainingWeightKg))
    ? Number(lot.remainingWeightKg)
    : Number.isFinite(Number(lot.remainingKg))
    ? Number(lot.remainingKg)
    : Number.isFinite(Number(lot.netWeightKg))
    ? Number(lot.netWeightKg)
    : Number.isFinite(Number(lot.weightKg))
    ? Number(lot.weightKg)
    : Number.isFinite(Number(lot.initialWeightKg))
    ? Number(lot.initialWeightKg)
    : Number.isFinite(Number(lot.originalKg))
    ? Number(lot.originalKg)
    : 0;
  const resolvedInitialWeight = Number.isFinite(Number(lot.initialWeightKg))
    ? Number(lot.initialWeightKg)
    : Number.isFinite(Number(lot.originalKg))
    ? Number(lot.originalKg)
    : resolvedRemainingWeight;
  const resolvedRate = Number.isFinite(Number(lot.ratePerKg))
    ? Number(lot.ratePerKg)
    : Number.isFinite(Number(lot.purchaseRatePerKg))
    ? Number(lot.purchaseRatePerKg)
    : Number.isFinite(Number(lot.pricePerKg))
    ? Number(lot.pricePerKg)
    : 0;
  const resolvedName =
    typeof lot.varietyName === 'string' && lot.varietyName.trim()
      ? lot.varietyName.trim()
      : typeof lot.itemName === 'string' && lot.itemName.trim()
      ? lot.itemName.trim()
      : typeof lot.name === 'string' && lot.name.trim()
      ? lot.name.trim()
      : '';

  return {
    ...lot,
    id: typeof lot.id === 'string' && lot.id ? lot.id : `lot-legacy-${idx}`,
    invoiceNo: typeof lot.invoiceNo === 'string' ? lot.invoiceNo : '',
    date:
      typeof lot.date === 'string'
        ? lot.date
        : typeof lot.purchaseDate === 'string'
        ? lot.purchaseDate
        : '',
    farmerName: typeof lot.farmerName === 'string' ? lot.farmerName : 'Supplier',
    varietyId: typeof lot.varietyId === 'string' ? lot.varietyId : '',
    varietyName: resolvedName,
    ratePerKg: Math.max(0, resolvedRate),
    initialBags: Number.isFinite(Number(lot.initialBags)) ? Math.max(0, Number(lot.initialBags)) : 0,
    remainingBags: Number.isFinite(Number(lot.remainingBags)) ? Math.max(0, Number(lot.remainingBags)) : 0,
    initialWeightKg: Math.max(0, resolvedInitialWeight),
    remainingWeightKg: Math.max(0, resolvedRemainingWeight),
  };
}

export function normalizeLedgerSnapshot(
  raw: Partial<PersistedLedgerSnapshot>
): PersistedLedgerSnapshot {
  const normalized: PersistedLedgerSnapshot = {
    version: typeof raw.version === 'number' ? raw.version : LEDGER_SCHEMA_VERSION,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    varieties: Array.isArray(raw.varieties) ? raw.varieties.map(normalizeVarietyEntry) : [],
    stockLots: Array.isArray(raw.stockLots) ? raw.stockLots.map(normalizeStockLotEntry) : [],
    manualDailyProfits:
      raw.manualDailyProfits && typeof raw.manualDailyProfits === 'object'
        ? raw.manualDailyProfits
        : {},
    drawerCash: typeof raw.drawerCash === 'number' ? raw.drawerCash : 0,
    bankBalance: typeof raw.bankBalance === 'number' ? raw.bankBalance : 0,
    walletBalance: typeof raw.walletBalance === 'number' ? raw.walletBalance : 0,
    farmerPurchases: Array.isArray(raw.farmerPurchases) ? raw.farmerPurchases : [],
    buyerSales: Array.isArray(raw.buyerSales) ? raw.buyerSales : [],
    cashTransactions: Array.isArray(raw.cashTransactions) ? raw.cashTransactions : [],
    moneyTransfers: Array.isArray(raw.moneyTransfers) ? raw.moneyTransfers : [],
    profitPayouts: Array.isArray(raw.profitPayouts) ? raw.profitPayouts : [],
    shrinkageLogs: Array.isArray(raw.shrinkageLogs) ? raw.shrinkageLogs : [],
    eodHistory: Array.isArray(raw.eodHistory) ? raw.eodHistory : [],
    buyerContacts: Array.isArray(raw.buyerContacts) ? raw.buyerContacts : [],
    manualMarketRates: Array.isArray(raw.manualMarketRates) ? raw.manualMarketRates : [],
    loans: Array.isArray(raw.loans) ? raw.loans : [],
    loanMovements: Array.isArray(raw.loanMovements) ? raw.loanMovements : [],
    dailyCashHistory: Array.isArray(raw.dailyCashHistory) ? raw.dailyCashHistory : [],
    loanCashByLocation: normalizeLoanCashByLocation(
      raw.loanCashByLocation,
      typeof raw.drawerCash === 'number' ? raw.drawerCash : 0,
      typeof raw.bankBalance === 'number' ? raw.bankBalance : 0,
      typeof raw.walletBalance === 'number' ? raw.walletBalance : 0
    ),
    heldUpBalance:
      typeof raw.heldUpBalance === 'number' && Number.isFinite(raw.heldUpBalance)
        ? Math.max(0, Math.round(raw.heldUpBalance * 100) / 100)
        : 0,
    lentLoans: Array.isArray(raw.lentLoans) ? raw.lentLoans : [],
    lentLoanMovements: Array.isArray(raw.lentLoanMovements) ? raw.lentLoanMovements : [],
    developerOverrides: normalizeDeveloperOverrides(raw.developerOverrides),
    lifetimeTotals: normalizeLifetimeTotals(raw.lifetimeTotals),
    buyerAdvances: Array.isArray(raw.buyerAdvances) ? raw.buyerAdvances : [],
    buyerAdvanceMovements: Array.isArray(raw.buyerAdvanceMovements) ? raw.buyerAdvanceMovements : [],
    buyerAdvanceCashByLocation: (() => {
      const loan = normalizeLoanCashByLocation(
        raw.loanCashByLocation,
        typeof raw.drawerCash === 'number' ? raw.drawerCash : 0,
        typeof raw.bankBalance === 'number' ? raw.bankBalance : 0,
        typeof raw.walletBalance === 'number' ? raw.walletBalance : 0
      );
      const src =
        raw.buyerAdvanceCashByLocation && typeof raw.buyerAdvanceCashByLocation === 'object'
          ? (raw.buyerAdvanceCashByLocation as Partial<BuyerAdvanceCashByLocation>)
          : {};
      const clampAdv = (val: unknown, total: number, loanAmt: number) => {
        const num = Number(val);
        if (!Number.isFinite(num) || num <= 0) return 0;
        const maxAvail = Math.max(0, Math.round((total - loanAmt) * 100) / 100);
        return Math.round(Math.min(maxAvail, num) * 100) / 100;
      };
      return {
        DRAWER: clampAdv(src.DRAWER, typeof raw.drawerCash === 'number' ? raw.drawerCash : 0, loan.DRAWER),
        BANK: clampAdv(src.BANK, typeof raw.bankBalance === 'number' ? raw.bankBalance : 0, loan.BANK),
        WALLET: clampAdv(src.WALLET, typeof raw.walletBalance === 'number' ? raw.walletBalance : 0, loan.WALLET),
      };
    })(),
    moneyLocationHistory: normalizeLocationHistoryEntries(raw.moneyLocationHistory),
  };
  return normalizeLegacyNamesInSnapshot(normalized);
}

export function isValidLedgerSnapshot(data: unknown): data is PersistedLedgerSnapshot {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<PersistedLedgerSnapshot>;
  return (
    Array.isArray(candidate.varieties) &&
    Array.isArray(candidate.stockLots) &&
    Array.isArray(candidate.farmerPurchases) &&
    Array.isArray(candidate.buyerSales) &&
    Array.isArray(candidate.cashTransactions) &&
    Array.isArray(candidate.shrinkageLogs) &&
    Array.isArray(candidate.eodHistory) &&
    Array.isArray(candidate.buyerContacts) &&
    typeof candidate.drawerCash === 'number' &&
    typeof candidate.bankBalance === 'number' &&
    typeof candidate.manualDailyProfits === 'object' &&
    candidate.manualDailyProfits !== null &&
    (candidate.walletBalance === undefined || typeof candidate.walletBalance === 'number') &&
    (candidate.moneyTransfers === undefined || Array.isArray(candidate.moneyTransfers)) &&
    (candidate.profitPayouts === undefined || Array.isArray(candidate.profitPayouts)) &&
    (candidate.manualMarketRates === undefined || Array.isArray(candidate.manualMarketRates)) &&
    (candidate.loans === undefined || Array.isArray(candidate.loans)) &&
    (candidate.loanMovements === undefined || Array.isArray(candidate.loanMovements)) &&
    (candidate.dailyCashHistory === undefined || Array.isArray(candidate.dailyCashHistory)) &&
    (candidate.loanCashByLocation === undefined ||
      (typeof candidate.loanCashByLocation === 'object' && candidate.loanCashByLocation !== null)) &&
    (candidate.heldUpBalance === undefined || typeof candidate.heldUpBalance === 'number') &&
    (candidate.lentLoans === undefined || Array.isArray(candidate.lentLoans)) &&
    (candidate.lentLoanMovements === undefined || Array.isArray(candidate.lentLoanMovements)) &&
    (candidate.developerOverrides === undefined ||
      (typeof candidate.developerOverrides === 'object' && candidate.developerOverrides !== null)) &&
    (candidate.lifetimeTotals === undefined ||
      (typeof candidate.lifetimeTotals === 'object' && candidate.lifetimeTotals !== null)) &&
    (candidate.buyerAdvances === undefined || Array.isArray(candidate.buyerAdvances)) &&
    (candidate.buyerAdvanceMovements === undefined || Array.isArray(candidate.buyerAdvanceMovements)) &&
    (candidate.buyerAdvanceCashByLocation === undefined ||
      (typeof candidate.buyerAdvanceCashByLocation === 'object' && candidate.buyerAdvanceCashByLocation !== null)) &&
    (candidate.moneyLocationHistory === undefined || Array.isArray(candidate.moneyLocationHistory))
  );
}

/**
 * Pure helper to determine which durable snapshot (IndexedDB vs localStorage) is fresher.
 */
export function selectNewerSnapshot(
  localSnap: PersistedLedgerSnapshot | null,
  idbSnap: PersistedLedgerSnapshot | null
): { source: 'idb' | 'local' | 'none'; snapshot: PersistedLedgerSnapshot | null } {
  const validLocal = isValidLedgerSnapshot(localSnap) ? normalizeLedgerSnapshot(localSnap) : null;
  const validIdb = isValidLedgerSnapshot(idbSnap) ? normalizeLedgerSnapshot(idbSnap) : null;

  if (validIdb && !validLocal) {
    return { source: 'idb', snapshot: validIdb };
  }
  if (validLocal && !validIdb) {
    return { source: 'local', snapshot: validLocal };
  }
  if (validIdb && validLocal) {
    const idbTs = typeof validIdb.updatedAt === 'number' ? validIdb.updatedAt : 0;
    const localTs = typeof validLocal.updatedAt === 'number' ? validLocal.updatedAt : 0;
    if (idbTs > localTs) {
      return { source: 'idb', snapshot: validIdb };
    }
    return { source: 'local', snapshot: validLocal };
  }
  return { source: 'none', snapshot: null };
}

function getBrowserStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function isLedgerWiped(storage: StorageLike | null = getBrowserStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(WIPED_STORAGE_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLedgerWipedFlag(
  wiped: boolean,
  storage: StorageLike | null = getBrowserStorage()
): void {
  if (!storage) return;
  try {
    if (wiped) {
      storage.setItem(WIPED_STORAGE_FLAG_KEY, '1');
    } else {
      storage.removeItem(WIPED_STORAGE_FLAG_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Reads the persisted ledger synchronously from localStorage (unified snapshot first,
 * falling back seamlessly to legacy per-collection keys if present).
 */
export function readSnapshotFromLocalStorage(
  fallbackDefaults: Omit<PersistedLedgerSnapshot, 'version' | 'updatedAt'>,
  storage: StorageLike | null = getBrowserStorage()
): PersistedLedgerSnapshot | null {
  if (!storage) return null;

  try {
    const unifiedRaw = storage.getItem(UNIFIED_STORAGE_KEY);
    if (unifiedRaw) {
      const parsed = JSON.parse(unifiedRaw);
      if (isValidLedgerSnapshot(parsed)) {
        return normalizeLedgerSnapshot(parsed);
      }
    }
  } catch {
    // Fall through to legacy keys
  }

  // Check if any legacy per-key entries exist
  try {
    const hasAnyLegacy = LEGACY_KEYS.some(
      (suffix) => storage.getItem(`${LEGACY_STORAGE_PREFIX}_${suffix}`) !== null
    );
    if (!hasAnyLegacy) return null;

    const readKey = <T,>(suffix: string, def: T): T => {
      try {
        const raw = storage.getItem(`${LEGACY_STORAGE_PREFIX}_${suffix}`);
        return raw !== null ? (JSON.parse(raw) as T) : def;
      } catch {
        return def;
      }
    };

    const assembled: PersistedLedgerSnapshot = {
      version: LEDGER_SCHEMA_VERSION,
      updatedAt: 1, // Older than fresh IndexedDB timestamps so fresher IDB wins if present
      varieties: readKey('varieties', fallbackDefaults.varieties),
      stockLots: readKey('stockLots', fallbackDefaults.stockLots),
      manualDailyProfits: readKey('manualProfits', fallbackDefaults.manualDailyProfits),
      drawerCash: readKey('drawerCash', fallbackDefaults.drawerCash),
      bankBalance: readKey('bankBalance', fallbackDefaults.bankBalance),
      walletBalance: readKey('walletBalance', fallbackDefaults.walletBalance),
      farmerPurchases: readKey('purchases', fallbackDefaults.farmerPurchases),
      buyerSales: readKey('sales', fallbackDefaults.buyerSales),
      cashTransactions: readKey('transactions', fallbackDefaults.cashTransactions),
      moneyTransfers: readKey('moneyTransfers', fallbackDefaults.moneyTransfers),
      profitPayouts: readKey('profitPayouts', fallbackDefaults.profitPayouts),
      shrinkageLogs: readKey('shrinkage', fallbackDefaults.shrinkageLogs),
      eodHistory: readKey('eod', fallbackDefaults.eodHistory),
      buyerContacts: readKey('buyerContacts', fallbackDefaults.buyerContacts),
      manualMarketRates: readKey('manualMarketRates', fallbackDefaults.manualMarketRates ?? []),
      loans: readKey('loans', fallbackDefaults.loans ?? []),
      loanMovements: readKey('loanMovements', fallbackDefaults.loanMovements ?? []),
      dailyCashHistory: readKey('dailyCashHistory', fallbackDefaults.dailyCashHistory ?? []),
      loanCashByLocation: readKey(
        'loanCashByLocation',
        fallbackDefaults.loanCashByLocation ?? { ...DEFAULT_LOAN_CASH_BY_LOCATION }
      ),
      heldUpBalance: readKey('heldUpBalance', fallbackDefaults.heldUpBalance ?? 0),
      lentLoans: readKey('lentLoans', fallbackDefaults.lentLoans ?? []),
      lentLoanMovements: readKey('lentLoanMovements', fallbackDefaults.lentLoanMovements ?? []),
      developerOverrides: readKey(
        'developerOverrides',
        fallbackDefaults.developerOverrides ?? { ...DEFAULT_DEVELOPER_OVERRIDES }
      ),
      lifetimeTotals: readKey(
        'lifetimeTotals',
        fallbackDefaults.lifetimeTotals ?? { ...DEFAULT_LIFETIME_TOTALS }
      ),
      buyerAdvances: readKey('buyerAdvances', fallbackDefaults.buyerAdvances ?? []),
      buyerAdvanceMovements: readKey(
        'buyerAdvanceMovements',
        fallbackDefaults.buyerAdvanceMovements ?? []
      ),
      buyerAdvanceCashByLocation: readKey(
        'buyerAdvanceCashByLocation',
        fallbackDefaults.buyerAdvanceCashByLocation ?? { ...DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION }
      ),
      moneyLocationHistory: readKey(
        'moneyLocationHistory',
        fallbackDefaults.moneyLocationHistory ?? []
      ),
    };

    return isValidLedgerSnapshot(assembled) ? normalizeLedgerSnapshot(assembled) : null;
  } catch {
    return null;
  }
}

export function writeSnapshotToLocalStorage(
  snapshot: PersistedLedgerSnapshot,
  storage: StorageLike | null = getBrowserStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(WIPED_STORAGE_FLAG_KEY);
    storage.setItem(UNIFIED_STORAGE_KEY, JSON.stringify(snapshot));
    // Keep per-collection keys mirrored for backwards compatibility
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_varieties`, JSON.stringify(snapshot.varieties));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_stockLots`, JSON.stringify(snapshot.stockLots));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_manualProfits`, JSON.stringify(snapshot.manualDailyProfits));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_drawerCash`, JSON.stringify(snapshot.drawerCash));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_bankBalance`, JSON.stringify(snapshot.bankBalance));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_walletBalance`, JSON.stringify(snapshot.walletBalance));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_purchases`, JSON.stringify(snapshot.farmerPurchases));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_sales`, JSON.stringify(snapshot.buyerSales));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_transactions`, JSON.stringify(snapshot.cashTransactions));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_moneyTransfers`, JSON.stringify(snapshot.moneyTransfers));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_profitPayouts`, JSON.stringify(snapshot.profitPayouts));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_shrinkage`, JSON.stringify(snapshot.shrinkageLogs));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_eod`, JSON.stringify(snapshot.eodHistory));
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_buyerContacts`, JSON.stringify(snapshot.buyerContacts));
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_manualMarketRates`,
      JSON.stringify(snapshot.manualMarketRates ?? [])
    );
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_loans`, JSON.stringify(snapshot.loans ?? []));
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_loanMovements`,
      JSON.stringify(snapshot.loanMovements ?? [])
    );
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_dailyCashHistory`,
      JSON.stringify(snapshot.dailyCashHistory ?? [])
    );
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_loanCashByLocation`,
      JSON.stringify(snapshot.loanCashByLocation ?? DEFAULT_LOAN_CASH_BY_LOCATION)
    );
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_heldUpBalance`,
      JSON.stringify(snapshot.heldUpBalance ?? 0)
    );
    storage.setItem(`${LEGACY_STORAGE_PREFIX}_lentLoans`, JSON.stringify(snapshot.lentLoans ?? []));
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_lentLoanMovements`,
      JSON.stringify(snapshot.lentLoanMovements ?? [])
    );
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_developerOverrides`,
      JSON.stringify(snapshot.developerOverrides ?? DEFAULT_DEVELOPER_OVERRIDES)
    );
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_lifetimeTotals`,
      JSON.stringify(snapshot.lifetimeTotals ?? DEFAULT_LIFETIME_TOTALS)
    );
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_buyerAdvances`,
      JSON.stringify(snapshot.buyerAdvances ?? [])
    );
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_buyerAdvanceMovements`,
      JSON.stringify(snapshot.buyerAdvanceMovements ?? [])
    );
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_buyerAdvanceCashByLocation`,
      JSON.stringify(snapshot.buyerAdvanceCashByLocation ?? DEFAULT_BUYER_ADVANCE_CASH_BY_LOCATION)
    );
    storage.setItem(
      `${LEGACY_STORAGE_PREFIX}_moneyLocationHistory`,
      JSON.stringify(snapshot.moneyLocationHistory ?? [])
    );
    return true;
  } catch (err) {
    console.warn('localStorage quota/sync warning (IndexedDB remains active):', err);
    return false;
  }
}

export function clearLocalStorageLedger(storage: StorageLike | null = getBrowserStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(UNIFIED_STORAGE_KEY);
    for (const suffix of LEGACY_KEYS) {
      storage.removeItem(`${LEGACY_STORAGE_PREFIX}_${suffix}`);
    }
  } catch {
    // Ignore storage access errors
  }
}

function openLedgerIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_DB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        console.warn('IndexedDB open warning:', request.error);
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}

export async function readSnapshotFromIndexedDB(): Promise<PersistedLedgerSnapshot | null> {
  const db = await openLedgerIndexedDB();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(IDB_PRIMARY_KEY);
      req.onsuccess = () => {
        const res = req.result;
        db.close();
        resolve(isValidLedgerSnapshot(res) ? normalizeLedgerSnapshot(res) : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function writeSnapshotToIndexedDB(snapshot: PersistedLedgerSnapshot): Promise<boolean> {
  const db = await openLedgerIndexedDB();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(snapshot, IDB_PRIMARY_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        console.warn('IndexedDB write error:', tx.error);
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function clearIndexedDBLedger(): Promise<void> {
  const db = await openLedgerIndexedDB();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.delete(IDB_PRIMARY_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported environments
  }
  return false;
}

export interface ParsedBackupResult {
  success: boolean;
  message: string;
  data?: Partial<PersistedLedgerSnapshot> & { varieties: ChiliVariety[] };
  summary?: {
    stockLotsCount: number;
    salesCount: number;
    purchasesCount: number;
    buyersCount: number;
  };
}

/**
 * Pure validator/parser for JSON ledger backup files before importing into app state.
 */
export function parseBackupJson(rawJson: string): ParsedBackupResult {
  if (!rawJson || !rawJson.trim()) {
    return { success: false, message: 'Backup file is empty.' };
  }

  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') {
      return { success: false, message: 'Invalid backup format: expected a JSON object.' };
    }
    if (!Array.isArray(parsed.varieties) || parsed.varieties.length === 0) {
      return { success: false, message: 'Invalid backup file: missing chilli varieties data.' };
    }

    const normalizedBackup = normalizeLegacyNamesInSnapshot(
      normalizeLedgerSnapshot(parsed)
    );
    const stockLotsCount = normalizedBackup.stockLots.length;
    const salesCount = normalizedBackup.buyerSales.length;
    const purchasesCount = normalizedBackup.farmerPurchases.length;
    const buyersCount = normalizedBackup.buyerContacts.length;

    return {
      success: true,
      message: `Backup restored: ${stockLotsCount} stock batches, ${salesCount} sales, ${purchasesCount} purchases, and ${buyersCount} buyers.`,
      data: normalizedBackup,
      summary: {
        stockLotsCount,
        salesCount,
        purchasesCount,
        buyersCount,
      },
    };
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : 'Invalid JSON syntax';
    return { success: false, message: `Could not read JSON backup file: ${detail}` };
  }
}

export function buildBackupFilename(dateStr: string = new Date().toISOString().split('T')[0]): string {
  return `chilli_ledger_backup_${dateStr}.json`;
}

export function buildEodBackupFilename(dateStr: string): string {
  const cleanDate = (dateStr || new Date().toISOString().split('T')[0]).trim();
  return `chilli-ledger-backup-${cleanDate}.json`;
}

