import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidLedgerSnapshot,
  selectNewerSnapshot,
  readSnapshotFromLocalStorage,
  writeSnapshotToLocalStorage,
  clearLocalStorageLedger,
  createEmptyLedgerSnapshot,
  isLedgerWiped,
  setLedgerWipedFlag,
  PersistedLedgerSnapshot,
  StorageLike,
  LEGACY_STORAGE_PREFIX,
  LEDGER_SCHEMA_VERSION,
  parseBackupJson,
  buildBackupFilename,
  buildEodBackupFilename,
} from './ledgerStorage';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key) => (store.has(key) ? store.get(key)! : null),
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

function makeSnapshot(overrides: Partial<PersistedLedgerSnapshot> = {}): PersistedLedgerSnapshot {
  return {
    version: LEDGER_SCHEMA_VERSION,
    updatedAt: 1000,
    varieties: [],
    stockLots: [],
    manualDailyProfits: {},
    drawerCash: 425000,
    bankBalance: 1250000,
    walletBalance: 0,
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    eodHistory: [],
    buyerContacts: [],
    ...overrides,
  };
}

test('isValidLedgerSnapshot validates complete ledger snapshots and rejects corrupted payloads', () => {
  assert.equal(isValidLedgerSnapshot(makeSnapshot()), true);
  assert.equal(isValidLedgerSnapshot(null), false);
  assert.equal(isValidLedgerSnapshot({ varieties: [] }), false);
  assert.equal(
    isValidLedgerSnapshot({ ...makeSnapshot(), stockLots: 'corrupt' as unknown as [] }),
    false
  );
});

test('existing snapshots without walletBalance/moneyTransfers/profitPayouts migrate cleanly with defaults', () => {
  const mem = createMemoryStorage();
  const defaults = makeSnapshot();
  const preTreasurySnap = {
    version: LEDGER_SCHEMA_VERSION,
    updatedAt: 1500,
    varieties: [],
    stockLots: [],
    manualDailyProfits: {},
    drawerCash: 425000,
    bankBalance: 1250000,
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    shrinkageLogs: [],
    eodHistory: [],
    buyerContacts: [],
  };
  mem.setItem('chilli_ledger_snapshot_v6', JSON.stringify(preTreasurySnap));

  const loaded = readSnapshotFromLocalStorage(defaults, mem);
  assert.ok(loaded);
  assert.equal(loaded.drawerCash, 425000);
  assert.equal(loaded.bankBalance, 1250000);
  assert.equal(loaded.walletBalance, 0);
  assert.deepEqual(loaded.moneyTransfers, []);
  assert.deepEqual(loaded.profitPayouts, []);
});

test('selectNewerSnapshot prefers fresher IndexedDB snapshot and recovers when localStorage is cleared', () => {
  const olderLocal = makeSnapshot({ updatedAt: 1000, drawerCash: 100000 });
  const newerIdb = makeSnapshot({ updatedAt: 2000, drawerCash: 550000 });

  // Newer IDB wins over older localStorage
  const res1 = selectNewerSnapshot(olderLocal, newerIdb);
  assert.equal(res1.source, 'idb');
  assert.equal(res1.snapshot?.drawerCash, 550000);

  // Recovers from IDB when localStorage is cleared/null
  const res2 = selectNewerSnapshot(null, newerIdb);
  assert.equal(res2.source, 'idb');
  assert.equal(res2.snapshot?.drawerCash, 550000);

  // Newer localStorage wins over older IDB
  const newerLocal = makeSnapshot({ updatedAt: 3000, drawerCash: 700000 });
  const res3 = selectNewerSnapshot(newerLocal, newerIdb);
  assert.equal(res3.source, 'local');
  assert.equal(res3.snapshot?.drawerCash, 700000);

  // Both missing returns none
  const res4 = selectNewerSnapshot(null, null);
  assert.equal(res4.source, 'none');
  assert.equal(res4.snapshot, null);
});

test('writeSnapshotToLocalStorage, readSnapshotFromLocalStorage, and clearLocalStorageLedger round-trip cleanly', () => {
  const mem = createMemoryStorage();
  const defaults = makeSnapshot();
  const snap = makeSnapshot({
    updatedAt: 5000,
    drawerCash: 888000,
    bankBalance: 2000000,
    walletBalance: 75000,
    moneyTransfers: [
      {
        id: 'trf-1',
        date: '2026-10-28',
        time: '10:00 AM',
        fromLocation: 'DRAWER',
        toLocation: 'WALLET',
        amount: 75000,
        description: 'Morning wallet top-up',
      },
    ],
    profitPayouts: [
      {
        id: 'pay-1',
        date: '2026-10-28',
        time: '04:00 PM',
        location: 'WALLET',
        amount: 25000,
        description: 'Home expenses',
      },
    ],
  });

  assert.equal(writeSnapshotToLocalStorage(snap, mem), true);
  const loaded = readSnapshotFromLocalStorage(defaults, mem);
  assert.ok(loaded);
  assert.equal(loaded.drawerCash, 888000);
  assert.equal(loaded.bankBalance, 2000000);
  assert.equal(loaded.walletBalance, 75000);
  assert.equal(loaded.moneyTransfers.length, 1);
  assert.equal(loaded.profitPayouts.length, 1);
  assert.equal(loaded.updatedAt, 5000);

  clearLocalStorageLedger(mem);
  assert.equal(readSnapshotFromLocalStorage(defaults, mem), null);
});

test('readSnapshotFromLocalStorage migrates legacy per-key localStorage records automatically', () => {
  const mem = createMemoryStorage();
  const defaults = makeSnapshot();
  mem.setItem(`${LEGACY_STORAGE_PREFIX}_drawerCash`, JSON.stringify(999500));
  mem.setItem(`${LEGACY_STORAGE_PREFIX}_stockLots`, JSON.stringify([]));

  const loaded = readSnapshotFromLocalStorage(defaults, mem);
  assert.ok(loaded);
  assert.equal(loaded.drawerCash, 999500);
  assert.equal(loaded.bankBalance, defaults.bankBalance);
});

test('parseBackupJson validates exported JSON backup files and rejects invalid files', () => {
  const validPayload = JSON.stringify({
    exportTime: '2026-10-28T10:00:00Z',
    varieties: [{ id: 'var-wanni', name: 'Wanni' }],
    stockLots: [{ id: 'lot-1' }, { id: 'lot-2' }],
    buyerSales: [{ id: 'sale-1' }],
    farmerPurchases: [{ id: 'pur-1' }],
    buyerContacts: [{ id: 'b-1' }],
    drawerCash: 500000,
  });

  const ok = parseBackupJson(validPayload);
  assert.equal(ok.success, true);
  assert.equal(ok.summary?.stockLotsCount, 2);
  assert.equal(ok.summary?.salesCount, 1);
  assert.equal(ok.summary?.purchasesCount, 1);
  assert.equal(ok.summary?.buyersCount, 1);

  assert.equal(parseBackupJson('').success, false);
  assert.equal(parseBackupJson('{invalid json').success, false);
  assert.equal(parseBackupJson(JSON.stringify({ drawerCash: 100 })).success, false);
  assert.equal(buildBackupFilename('2026-10-28'), 'chilli_ledger_backup_2026-10-28.json');
  assert.equal(buildEodBackupFilename('2026-11-28'), 'chilli-ledger-backup-2026-11-28.json');
});

test('createEmptyLedgerSnapshot zeroes all stock and balances while preserving variety definitions', () => {
  const empty = createEmptyLedgerSnapshot([
    {
      id: 'var-wanni',
      name: 'Wanni',
      localName: 'Wanni Green Chilli',
      grade: 'Grade A (Fresh Green)',
      bagsInStock: 110,
      netKgInStock: 4400,
      avgCostPerKg: 480.68,
      benchmarkMarketRate: 580,
      description: 'Fresh',
    },
  ]);

  assert.equal(empty.varieties.length, 1);
  assert.equal(empty.varieties[0].bagsInStock, 0);
  assert.equal(empty.varieties[0].netKgInStock, 0);
  assert.equal(empty.varieties[0].avgCostPerKg, 0);
  assert.equal(empty.stockLots.length, 0);
  assert.equal(empty.buyerSales.length, 0);
  assert.equal(empty.farmerPurchases.length, 0);
  assert.equal(empty.cashTransactions.length, 0);
  assert.equal(empty.moneyTransfers.length, 0);
  assert.equal(empty.profitPayouts.length, 0);
  assert.equal(empty.drawerCash, 0);
  assert.equal(empty.bankBalance, 0);
  assert.equal(empty.walletBalance, 0);
});

test('isLedgerWiped and setLedgerWipedFlag track device wipe state and reset when new data is written', () => {
  const mem = createMemoryStorage();
  assert.equal(isLedgerWiped(mem), false);

  setLedgerWipedFlag(true, mem);
  assert.equal(isLedgerWiped(mem), true);

  // Writing a new snapshot after wipe automatically clears the wiped flag
  const snap = makeSnapshot({ updatedAt: 9000, drawerCash: 10000 });
  assert.equal(writeSnapshotToLocalStorage(snap, mem), true);
  assert.equal(isLedgerWiped(mem), false);
});

test('older saved stock entries without newer fields normalize safely under chilli_ledger_snapshot_v6', () => {
  const mem = createMemoryStorage();
  const defaults = makeSnapshot();
  const legacySnap = {
    version: 5,
    varieties: [{ id: 'var-mango', name: 'Mango' }],
    stockLots: [
      {
        id: 'old-lot-1',
        varietyId: 'var-mango',
        itemName: 'Mango',
        purchaseDate: '2026-11-20',
        pricePerKg: 230,
        netWeightKg: 85,
      },
    ],
    manualDailyProfits: {},
    drawerCash: 120000,
    bankBalance: 300000,
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
    shrinkageLogs: [],
    eodHistory: [],
    buyerContacts: [],
  };

  mem.setItem('chilli_ledger_snapshot_v6', JSON.stringify(legacySnap));
  const loaded = readSnapshotFromLocalStorage(defaults, mem);
  assert.ok(loaded);
  assert.equal(loaded.varieties[0].name, 'Mango');
  assert.equal(loaded.varieties[0].netKgInStock, 0);
  assert.equal(loaded.stockLots[0].varietyName, 'Mango');
  assert.equal(loaded.stockLots[0].date, '2026-11-20');
  assert.equal(loaded.stockLots[0].ratePerKg, 230);
  assert.equal(loaded.stockLots[0].remainingWeightKg, 85);
  assert.equal(loaded.stockLots[0].remainingBags, 0);
  assert.deepEqual(loaded.loans, []);
  assert.deepEqual(loaded.loanMovements, []);
  assert.deepEqual(loaded.dailyCashHistory, []);
});

test('loans, loanMovements, and dailyCashHistory persist safely across round-trips', () => {
  const mem = createMemoryStorage();
  const defaults = makeSnapshot();
  const snap = makeSnapshot({
    updatedAt: 9500,
    loans: [
      {
        id: 'loan-1',
        date: '2026-12-06',
        time: '10:15',
        lenderName: 'Uncle Silva',
        totalAmount: 50000,
        unallocatedBalance: 20000,
        allocatedAmount: 30000,
        repaidAmount: 0,
        remainingBalance: 50000,
        status: 'ACTIVE',
      },
    ],
    loanMovements: [
      {
        id: 'lmov-1',
        loanId: 'loan-1',
        lenderName: 'Uncle Silva',
        date: '2026-12-06',
        time: '10:20',
        kind: 'ALLOCATE_TO_LOCATION',
        location: 'WALLET',
        amount: 30000,
        locationBefore: 10000,
        locationAfter: 40000,
      },
    ],
    dailyCashHistory: [
      {
        date: '2026-12-06',
        opening: { DRAWER: 10000, WALLET: 10000, BANK: 0, total: 20000 },
        netChange: { DRAWER: 0, WALLET: 30000, BANK: 0, total: 30000 },
        closing: { DRAWER: 10000, WALLET: 40000, BANK: 0, total: 50000 },
      },
    ],
  });

  assert.equal(writeSnapshotToLocalStorage(snap, mem), true);
  const loaded = readSnapshotFromLocalStorage(defaults, mem);
  assert.ok(loaded);
  assert.equal(loaded.loans?.length, 1);
  assert.equal(loaded.loanMovements?.length, 1);
  assert.equal(loaded.loanMovements?.[0].locationBefore, 10000);
  assert.equal(loaded.loanMovements?.[0].locationAfter, 40000);
  assert.equal(loaded.dailyCashHistory?.length, 1);
});


