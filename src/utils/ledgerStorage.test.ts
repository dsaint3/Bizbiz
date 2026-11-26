import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidLedgerSnapshot,
  selectNewerSnapshot,
  readSnapshotFromLocalStorage,
  writeSnapshotToLocalStorage,
  clearLocalStorageLedger,
  PersistedLedgerSnapshot,
  StorageLike,
  LEGACY_STORAGE_PREFIX,
  LEDGER_SCHEMA_VERSION,
  parseBackupJson,
  buildBackupFilename,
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
    farmerPurchases: [],
    buyerSales: [],
    cashTransactions: [],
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
  const snap = makeSnapshot({ updatedAt: 5000, drawerCash: 888000, bankBalance: 2000000 });

  assert.equal(writeSnapshotToLocalStorage(snap, mem), true);
  const loaded = readSnapshotFromLocalStorage(defaults, mem);
  assert.ok(loaded);
  assert.equal(loaded.drawerCash, 888000);
  assert.equal(loaded.bankBalance, 2000000);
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
});

