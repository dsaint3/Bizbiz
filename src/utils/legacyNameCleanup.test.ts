import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeLegacyFarmerName,
  normalizeLegacyBuyerName,
  normalizeLotLabelFarmer,
  normalizeLegacyNamesInSnapshot,
} from './legacyNameCleanup';
import type { PersistedLedgerSnapshot } from './ledgerStorage';

function buildFixtureSnapshot(): PersistedLedgerSnapshot {
  return {
    version: 6,
    updatedAt: 1700000000000,
    varieties: [
      {
        id: 'var-wanni',
        name: 'Wanni',
        localName: 'Wanni',
        grade: 'Grade A (Fresh Green)',
        bagsInStock: 2,
        netKgInStock: 80,
        avgCostPerKg: 500,
        benchmarkMarketRate: 520,
      },
    ],
    stockLots: [
      {
        id: 'lot-1',
        invoiceNo: 'FP-1001',
        date: '2026-11-28',
        farmerName: 'Random',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        ratePerKg: 500,
        initialBags: 1,
        remainingBags: 1,
        initialWeightKg: 40,
        remainingWeightKg: 40,
      },
      {
        id: 'lot-2',
        invoiceNo: 'FP-1002',
        date: '2026-11-29',
        farmerName: ' c ',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        ratePerKg: 510,
        initialBags: 1,
        remainingBags: 1,
        initialWeightKg: 40,
        remainingWeightKg: 40,
      },
      {
        id: 'lot-3',
        invoiceNo: 'FP-1003',
        date: '2026-11-30',
        farmerName: 'C. Silva',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        ratePerKg: 520,
        initialBags: 1,
        remainingBags: 1,
        initialWeightKg: 25,
        remainingWeightKg: 25,
      },
    ],
    manualDailyProfits: {},
    drawerCash: 50000,
    bankBalance: 100000,
    walletBalance: 10000,
    farmerPurchases: [
      {
        id: 'fp-1',
        invoiceNo: 'FP-1001',
        date: '2026-11-28',
        farmerName: ' random ',
        phone: '',
        village: '',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 1,
        grossWeightKg: 40,
        tarePerBagKg: 0,
        netWeightKg: 40,
        ratePerKg: 500,
        totalGrossAmount: 20000,
        unloadingLaborFee: 0,
        weighScaleFee: 0,
        netCashPaidToFarmer: 20000,
        paymentStatus: 'PAID',
        unpaidPayableToFarmer: 0,
        paymentDueDate: '2026-11-28',
      },
      {
        id: 'fp-2',
        invoiceNo: 'FP-1002',
        date: '2026-11-29',
        farmerName: 'C',
        phone: '',
        village: '',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 1,
        grossWeightKg: 40,
        tarePerBagKg: 0,
        netWeightKg: 40,
        ratePerKg: 510,
        totalGrossAmount: 20400,
        unloadingLaborFee: 0,
        weighScaleFee: 0,
        netCashPaidToFarmer: 0,
        paymentStatus: 'PAY_LATER',
        unpaidPayableToFarmer: 20400,
        paymentDueDate: '2026-12-05',
      },
      {
        id: 'fp-3',
        invoiceNo: 'FP-1003',
        date: '2026-11-30',
        farmerName: 'Bandara',
        phone: '',
        village: '',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 1,
        grossWeightKg: 25,
        tarePerBagKg: 0,
        netWeightKg: 25,
        ratePerKg: 520,
        totalGrossAmount: 13000,
        unloadingLaborFee: 0,
        weighScaleFee: 0,
        netCashPaidToFarmer: 13000,
        paymentStatus: 'PAID',
        unpaidPayableToFarmer: 0,
        paymentDueDate: '2026-11-30',
      },
    ],
    buyerSales: [
      {
        id: 'bs-1',
        invoiceNo: 'BS-2001',
        date: '2026-11-29',
        buyerName: 'Random',
        buyerPhone: '0771112223',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 1,
        netWeightKg: 20,
        ratePerKg: 600,
        costBasisPerKg: 500,
        totalAmount: 12000,
        cashReceivedNow: 12000,
        creditAmount: 0,
        dueDate: '2026-11-29',
        grossProfit: 2000,
        status: 'PAID',
        paymentHistory: [],
        items: [
          {
            varietyId: 'var-wanni',
            varietyName: 'Wanni',
            bagsCount: 1,
            netWeightKg: 20,
            ratePerKg: 600,
            costBasisPerKg: 500,
            lineTotal: 12000,
            lineGrossProfit: 2000,
            lotAllocations: [
              { lotId: 'lot-1', weightKg: 20, bagsCount: 1, purchaseRatePerKg: 500, lotLabel: 'FP-1001 · Random' },
            ],
          },
        ],
      },
      {
        id: 'bs-2',
        invoiceNo: 'BS-2002',
        date: '2026-11-30',
        buyerName: ' r ',
        buyerPhone: '',
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 1,
        netWeightKg: 15,
        ratePerKg: 620,
        costBasisPerKg: 510,
        totalAmount: 9300,
        cashReceivedNow: 0,
        creditAmount: 9300,
        dueDate: '2026-12-03',
        grossProfit: 1650,
        status: 'PENDING',
        paymentHistory: [],
        items: [
          {
            varietyId: 'var-wanni',
            varietyName: 'Wanni',
            bagsCount: 1,
            netWeightKg: 15,
            ratePerKg: 620,
            costBasisPerKg: 510,
            lineTotal: 9300,
            lineGrossProfit: 1650,
            lotAllocations: [
              { lotId: 'lot-2', weightKg: 15, bagsCount: 1, purchaseRatePerKg: 510, lotLabel: 'FP-1002 · C' },
            ],
          },
        ],
      },
      {
        id: 'bs-3',
        invoiceNo: 'BS-2003',
        date: '2026-11-30',
        buyerName: 'R. Perera',
        buyerPhone: '0712223334',
        items: [
          {
            varietyId: 'var-wanni',
            varietyName: 'Wanni',
            bagsCount: 1,
            netWeightKg: 10,
            ratePerKg: 620,
            costBasisPerKg: 520,
            lineTotal: 6200,
            lineGrossProfit: 1000,
          },
        ],
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 1,
        netWeightKg: 10,
        ratePerKg: 620,
        costBasisPerKg: 520,
        totalAmount: 6200,
        cashReceivedNow: 6200,
        creditAmount: 0,
        dueDate: '2026-11-30',
        grossProfit: 1000,
        status: 'PAID',
        paymentHistory: [],
      },
    ],
    cashTransactions: [
      {
        id: 'tx-1',
        date: '2026-11-28',
        time: '09:15 AM',
        type: 'FARMER_PAYOUT',
        category: 'Farmer Cash Purchase',
        amount: 20000,
        description: 'Spot cash paid to Random (1 sacks / 40 kg Wanni)',
        paymentMode: 'CASH_DRAWER',
        relatedEntityId: 'fp-1',
      },
      {
        id: 'tx-2',
        date: '2026-11-29',
        time: '10:30 AM',
        type: 'BUYER_CASH_SALE',
        category: 'Sale Cash Receipt',
        amount: 12000,
        description: 'Advance receipt from R for 1 bags (Wanni)',
        paymentMode: 'CASH_DRAWER',
        relatedEntityId: 'bs-1',
      },
      {
        id: 'tx-3',
        date: '2026-11-30',
        time: '02:00 PM',
        type: 'CREDIT_COLLECTION',
        category: 'Buyer Credit Collection',
        amount: 4000,
        description: 'Credit collected from random for invoice BS-2002',
        paymentMode: 'BANK_UPI',
        relatedEntityId: 'bs-2',
      },
    ],
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    eodHistory: [],
    buyerContacts: [
      {
        id: 'bc-1',
        name: 'Random',
        phone: 'Not provided',
        town: '',
        createdAt: '2026-11-28',
      },
      {
        id: 'bc-2',
        name: 'R',
        phone: '0779998887',
        town: 'Dambulla',
        createdAt: '2026-11-29',
      },
      {
        id: 'bc-3',
        name: 'Kandy Traders',
        phone: '0775554443',
        createdAt: '2026-11-25',
      },
    ],
    manualMarketRates: [],
  };
}

test('normalizes single legacy farmer and buyer tokens case-insensitively with trimming', () => {
  assert.equal(normalizeLegacyFarmerName('Random'), 'Market Supplier');
  assert.equal(normalizeLegacyFarmerName('  random '), 'Market Supplier');
  assert.equal(normalizeLegacyFarmerName('c'), 'Market Supplier');
  assert.equal(normalizeLegacyFarmerName(' C '), 'Market Supplier');
  assert.equal(normalizeLegacyFarmerName('C. Silva'), 'C. Silva');
  assert.equal(normalizeLegacyFarmerName('Random Farms'), 'Random Farms');

  assert.equal(normalizeLegacyBuyerName('Random'), 'Walk-in Cash');
  assert.equal(normalizeLegacyBuyerName(' RANDOM '), 'Walk-in Cash');
  assert.equal(normalizeLegacyBuyerName('r'), 'Walk-in Cash');
  assert.equal(normalizeLegacyBuyerName(' R '), 'Walk-in Cash');
  assert.equal(normalizeLegacyBuyerName('R. Perera'), 'R. Perera');
});

test('normalizes lot allocation label farmer suffix while preserving voucher code', () => {
  assert.equal(normalizeLotLabelFarmer('FP-1001 · Random'), 'FP-1001 · Market Supplier');
  assert.equal(normalizeLotLabelFarmer('FP-1002 · C'), 'FP-1002 · Market Supplier');
  assert.equal(normalizeLotLabelFarmer('FP-1003 · Bandara'), 'FP-1003 · Bandara');
});

test('normalizes full snapshot cleanly, preserves numeric totals, merges duplicate Walk-in Cash contacts, and is idempotent', () => {
  const cleaned = normalizeLegacyNamesInSnapshot(buildFixtureSnapshot());

  // Farmers normalized + non-legacy preserved
  assert.deepEqual(
    cleaned.farmerPurchases.map((p) => p.farmerName),
    ['Market Supplier', 'Market Supplier', 'Bandara']
  );
  assert.equal(cleaned.farmerPurchases[0].netWeightKg, 40);
  assert.equal(cleaned.farmerPurchases[0].ratePerKg, 500);
  assert.equal(cleaned.farmerPurchases[0].totalGrossAmount, 20000);
  assert.equal(cleaned.farmerPurchases[1].unpaidPayableToFarmer, 20400);

  // Stock lots normalized
  assert.deepEqual(
    cleaned.stockLots.map((l) => l.farmerName),
    ['Market Supplier', 'Market Supplier', 'C. Silva']
  );

  // Buyer sales & lot allocation labels normalized + amounts intact
  assert.deepEqual(
    cleaned.buyerSales.map((s) => s.buyerName),
    ['Walk-in Cash', 'Walk-in Cash', 'R. Perera']
  );
  assert.equal(
    cleaned.buyerSales[0].items?.[0].lotAllocations?.[0].lotLabel,
    'FP-1001 · Market Supplier'
  );
  assert.equal(
    cleaned.buyerSales[1].items?.[0].lotAllocations?.[0].lotLabel,
    'FP-1002 · Market Supplier'
  );
  assert.equal(cleaned.buyerSales[1].creditAmount, 9300);

  // Buyer contacts merged into single Walk-in Cash retaining valid phone & town
  assert.equal(cleaned.buyerContacts.length, 2);
  assert.equal(cleaned.buyerContacts[0].name, 'Walk-in Cash');
  assert.equal(cleaned.buyerContacts[0].phone, '0779998887');
  assert.equal(cleaned.buyerContacts[0].town, 'Dambulla');
  assert.equal(cleaned.buyerContacts[1].name, 'Kandy Traders');

  // Cash transaction descriptions normalized
  assert.equal(
    cleaned.cashTransactions[0].description,
    'Spot cash paid to Market Supplier (1 sacks / 40 kg Wanni)'
  );
  assert.equal(
    cleaned.cashTransactions[1].description,
    'Advance receipt from Walk-in Cash for 1 bags (Wanni)'
  );
  assert.equal(
    cleaned.cashTransactions[2].description,
    'Credit collected from Walk-in Cash for invoice BS-2002'
  );

  // Idempotent on second pass
  const secondPass = normalizeLegacyNamesInSnapshot(cleaned);
  assert.deepEqual(secondPass, cleaned);
});
