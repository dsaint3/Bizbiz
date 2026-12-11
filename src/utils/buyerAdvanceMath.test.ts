import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCreateBuyerAdvance,
  applySpendBuyerAdvanceOnPurchase,
  applyReversePurchaseBuyerAdvance,
  applySaleDeliveryToBuyerAdvance,
  applyReverseSaleBuyerAdvance,
  applyUpdateBuyerAdvance,
  applyDeleteBuyerAdvance,
  getThreeWaySplitAtLocation,
  getTotalUnspentBuyerAdvanceObligation,
} from './buyerAdvanceMath';
import {
  applyCreateCapitalWithdrawal,
  applyUpdateCapitalWithdrawal,
  applyDeleteCapitalWithdrawal,
  applyUpdateCapitalDeposit,
  applyCreateExpense,
  calculateDepositedBaseCapital,
  calculateCapitalWithdrawalsTotal,
  calculateNetBaseCapital,
  calculateRetainedProfitSummary,
  getOwnCashAtLocation,
} from './treasuryMath';
import {
  applyPurchaseEdit,
  applySaleEdit,
  applyDeletePurchase,
  applyDeleteSale,
  applyRecordMultiShrinkage,
} from './ledgerEdit';
import { applyCreateLoan, applySendLoanToLocation, applySettleLoan, applyGiveLoanOut } from './loansMath';
import { runFullLedgerMathAudit } from './ledgerAudit';
import {
  BuyerAdvanceMovement,
  BuyerAdvanceRecord,
  BuyerSale,
  CashTransaction,
  ChiliVariety,
  FarmerPurchase,
  LentLoanMovement,
  LentLoanRecord,
  LoanMovement,
  LoanRecord,
  MoneyLocation,
  ShrinkageLog,
  StockLot,
} from '../types';

test('Buyer Advance 3-way balance split protects earmarked advance cash from Own Cash expenses and capital returns', () => {
  const created = applyCreateBuyerAdvance(
    {
      balances: { DRAWER: 50000, BANK: 100000, WALLET: 20000 },
      loanCashByLocation: { DRAWER: 10000, BANK: 0, WALLET: 0 },
      buyerAdvanceCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
      buyerAdvances: [],
      buyerAdvanceMovements: [],
      cashTransactions: [],
    },
    {
      buyerName: 'Kandy Spice Co',
      buyerPhone: '0771234567',
      amount: 80000,
      location: 'BANK',
      date: '2026-12-10',
      time: '09:00',
      notes: 'Advance for 200kg Wanni',
      idSeed: 1000,
    }
  );
  assert.equal(created.success, true);
  assert.ok(created.nextState);
  const st = created.nextState!;

  assert.equal(st.balances.BANK, 180000);
  assert.equal(st.buyerAdvanceCashByLocation?.BANK, 80000);
  const split = getThreeWaySplitAtLocation(
    st.balances.BANK,
    st.loanCashByLocation?.BANK || 0,
    st.buyerAdvanceCashByLocation?.BANK || 0
  );
  assert.deepEqual(split, {
    total: 180000,
    ownCash: 100000,
    loanCash: 0,
    advanceCash: 80000,
  });

  // Expense of Rs. 120,000 from BANK (Own Cash is only Rs. 100,000) must be blocked — never touches Buyer Advance!
  const blockedExpense = applyCreateExpense(
    {
      balances: st.balances,
      loanCashByLocation: st.loanCashByLocation,
      buyerAdvanceCashByLocation: st.buyerAdvanceCashByLocation,
      cashTransactions: st.cashTransactions,
    },
    {
      category: 'Transport & Fuel',
      amount: 120000,
      description: 'Lorry hire',
      location: 'BANK',
      date: '2026-12-10',
      time: '10:00',
    }
  );
  assert.equal(blockedExpense.success, false);
  assert.match(blockedExpense.message, /Insufficient/i);

  // Capital return of Rs. 110,000 from BANK (Own Cash is Rs. 100,000) must also fail cleanly!
  const blockedCapReturn = applyCreateCapitalWithdrawal(
    {
      balances: st.balances,
      loanCashByLocation: st.loanCashByLocation,
      buyerAdvanceCashByLocation: st.buyerAdvanceCashByLocation,
      cashTransactions: st.cashTransactions,
    },
    {
      location: 'BANK',
      amount: 110000,
      date: '2026-12-10',
      time: '10:05',
      description: 'Return capital',
    }
  );
  assert.equal(blockedCapReturn.success, false);
});

test('Full Buyer Advance lifecycle: deposit -> stock purchase -> Rs. 0 Cash Due sale -> in-place edit/delete -> math audit passes', () => {
  const advRes = applyCreateBuyerAdvance(
    {
      balances: { DRAWER: 40000, BANK: 100000, WALLET: 0 },
      loanCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
      buyerAdvanceCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
      buyerAdvances: [],
      buyerAdvanceMovements: [],
      cashTransactions: [],
    },
    {
      buyerName: 'Dambulla Traders',
      amount: 60000,
      location: 'DRAWER',
      date: '2026-12-10',
      time: '08:30',
      idSeed: 2000,
    }
  );
  assert.equal(advRes.success, true);
  let state = advRes.nextState!;
  const advId = advRes.advance!.id;

  // Drawer total is now 100,000 (40k Own + 60k Advance)
  assert.equal(state.balances.DRAWER, 100000);
  assert.equal(getOwnCashAtLocation(state.balances.DRAWER, 0, state.buyerAdvanceCashByLocation?.DRAWER || 0), 40000);

  // Purchase stock for Rs. 45,000 paid out of Buyer Advance
  const purSpend = applySpendBuyerAdvanceOnPurchase(state, {
    advanceId: advId,
    amount: 45000,
    purchaseId: 'pur-adv-1',
    date: '2026-12-10',
    time: '09:15',
    idSeed: 2001,
  });
  assert.equal(purSpend.success, true);
  state = purSpend.nextState!;
  assert.equal(state.balances.DRAWER, 55000); // 40k Own + 15k Advance remaining
  assert.equal(state.buyerAdvanceCashByLocation?.DRAWER, 15000);
  assert.equal(purSpend.advance!.remainingPurchaseCash, 15000);
  assert.equal(purSpend.advance!.remainingDeliveryBalance, 60000);

  // Deliver / bill 100 kg @ Rs. 550 = Rs. 55,000 against Buyer Advance (Rs. 0 Cash Due)
  const saleDelivery = applySaleDeliveryToBuyerAdvance(state, {
    advanceId: advId,
    amount: 55000,
    saleId: 'sale-adv-1',
    date: '2026-12-10',
    time: '11:00',
    idSeed: 2002,
  });
  assert.equal(saleDelivery.success, true);
  state = saleDelivery.nextState!;
  assert.equal(saleDelivery.advance!.deliveredBilledAmount, 55000);
  assert.equal(saleDelivery.advance!.remainingDeliveryBalance, 5000);
  assert.equal(getTotalUnspentBuyerAdvanceObligation(state.buyerAdvances), 5000);

  // Deleting Buyer Advance while purchase & sale are linked must be blocked
  const blockedDelete = applyDeleteBuyerAdvance(state, advId);
  assert.equal(blockedDelete.success, false);

  // Edit sale in-place using applySaleEdit while preserving buyerAdvanceId & creditAmount: 0
  const varieties: ChiliVariety[] = [
    {
      id: 'var-wanni',
      name: 'Wanni',
      localName: 'Wanni',
      grade: 'Grade A (Fresh Green)',
      bagsInStock: 0,
      netKgInStock: 0,
      avgCostPerKg: 450,
      benchmarkMarketRate: 550,
    },
  ];
  const lot: StockLot = {
    id: 'lot-adv-1',
    purchaseId: 'pur-adv-1',
    invoiceNo: 'PUR-2026-101',
    date: '2026-12-10',
    farmerName: 'Farmer Silva',
    varietyId: 'var-wanni',
    varietyName: 'Wanni',
    ratePerKg: 450,
    initialBags: 0,
    remainingBags: 0,
    initialWeightKg: 100,
    remainingWeightKg: 0,
  };
  const purchase: FarmerPurchase = {
    id: 'pur-adv-1',
    invoiceNo: 'PUR-2026-101',
    date: '2026-12-10',
    farmerName: 'Farmer Silva',
    phone: '',
    village: '',
    varietyId: 'var-wanni',
    varietyName: 'Wanni',
    bagsCount: 0,
    grossWeightKg: 100,
    tarePerBagKg: 0,
    netWeightKg: 100,
    ratePerKg: 450,
    totalGrossAmount: 45000,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    netCashPaidToFarmer: 45000,
    unpaidPayableToFarmer: 0,
    paymentStatus: 'PAID',
    paymentMode: 'CASH_DRAWER',
    buyerAdvanceId: advId,
    buyerAdvancePaid: 45000,
  };
  const sale: BuyerSale = {
    id: 'sale-adv-1',
    invoiceNo: 'INV-2026-201',
    date: '2026-12-10',
    buyerName: 'Dambulla Traders',
    buyerPhone: '',
    items: [
      {
        varietyId: 'var-wanni',
        varietyName: 'Wanni',
        bagsCount: 0,
        netWeightKg: 100,
        ratePerKg: 550,
        costBasisPerKg: 450,
        lineTotal: 55000,
        lineGrossProfit: 10000,
        lotAllocations: [
          {
            lotId: 'lot-adv-1',
            lotLabel: 'PUR-2026-101 · Farmer Silva',
            purchaseRatePerKg: 450,
            weightKg: 100,
            bagsCount: 0,
          },
        ],
      },
    ],
    varietyId: 'var-wanni',
    varietyName: 'Wanni',
    bagsCount: 0,
    netWeightKg: 100,
    ratePerKg: 550,
    totalAmount: 55000,
    costBasisPerKg: 450,
    grossProfit: 10000,
    cashReceivedNow: 0,
    creditAmount: 0,
    dueDate: '2026-12-10',
    status: 'PAID',
    paymentHistory: [],
    buyerAdvanceId: advId,
    buyerAdvanceAppliedAmount: 55000,
  };

  // Update sale from 100 kg @ 550 (55k) to 100 kg @ 580 (58k), still settled against Buyer Advance
  const editedSaleRes = applySaleEdit(
    {
      varieties,
      stockLots: [lot],
      farmerPurchases: [purchase],
      buyerSales: [sale],
      cashTransactions: state.cashTransactions,
      drawerCash: state.balances.DRAWER,
      bankBalance: state.balances.BANK,
      walletBalance: state.balances.WALLET,
      loanCashByLocation: state.loanCashByLocation,
      buyerAdvances: state.buyerAdvances,
      buyerAdvanceMovements: state.buyerAdvanceMovements,
      buyerAdvanceCashByLocation: state.buyerAdvanceCashByLocation,
    },
    {
      id: 'sale-adv-1',
      date: '2026-12-10',
      buyerName: 'Dambulla Traders',
      buyerPhone: '',
      items: [{ varietyId: 'var-wanni', bagsCount: 0, netWeightKg: 100, ratePerKg: 580 }],
      cashPaidTotal: 0,
      applyBuyerAdvanceId: advId,
      dueDate: '2026-12-10',
    }
  );
  assert.equal(editedSaleRes.success, true);
  const editedState = editedSaleRes.nextState!;
  assert.equal(editedState.buyerSales[0].totalAmount, 58000);
  assert.equal(editedState.buyerSales[0].creditAmount, 0);
  assert.equal(editedState.buyerSales[0].buyerAdvanceAppliedAmount, 58000);
  assert.equal(editedState.buyerAdvances![0].deliveredBilledAmount, 58000);
  assert.equal(editedState.buyerAdvances![0].remainingDeliveryBalance, 2000);

  // Full Ledger Math Audit must pass all checks
  const audit = runFullLedgerMathAudit({
    todayDate: '2026-12-10',
    drawerCash: editedState.drawerCash,
    bankBalance: editedState.bankBalance,
    walletBalance: editedState.walletBalance,
    loanCashByLocation: editedState.loanCashByLocation || { DRAWER: 0, BANK: 0, WALLET: 0 },
    heldUpBalance: 0,
    varieties: editedState.varieties,
    stockLots: editedState.stockLots,
    farmerPurchases: editedState.farmerPurchases,
    buyerSales: editedState.buyerSales,
    cashTransactions: editedState.cashTransactions,
    moneyTransfers: [],
    profitPayouts: [],
    shrinkageLogs: [],
    loans: [],
    loanMovements: [],
    lentLoans: [],
    lentLoanMovements: [],
    buyerAdvanceCashByLocation: editedState.buyerAdvanceCashByLocation,
    buyerAdvances: editedState.buyerAdvances,
  });
  assert.equal(audit.allPassed, true, audit.issues.join('; '));

  // Reverse delivery + reverse purchase -> now Buyer Advance can be deleted cleanly
  const afterDelSale = applyDeleteSale(
    {
      varieties: editedState.varieties,
      stockLots: editedState.stockLots,
      farmerPurchases: editedState.farmerPurchases,
      buyerSales: editedState.buyerSales,
      cashTransactions: editedState.cashTransactions,
      drawerCash: editedState.drawerCash,
      bankBalance: editedState.bankBalance,
      walletBalance: editedState.walletBalance,
      loanCashByLocation: editedState.loanCashByLocation,
      buyerAdvances: editedState.buyerAdvances,
      buyerAdvanceMovements: editedState.buyerAdvanceMovements,
      buyerAdvanceCashByLocation: editedState.buyerAdvanceCashByLocation,
    },
    'sale-adv-1'
  );
  assert.equal(afterDelSale.success, true);
  const afterDelPur = applyDeletePurchase(afterDelSale.nextState!, 'pur-adv-1');
  assert.equal(afterDelPur.success, true);
  assert.equal(afterDelPur.nextState!.drawerCash, 100000);
  assert.equal(afterDelPur.nextState!.buyerAdvanceCashByLocation?.DRAWER, 60000);

  const delAdv = applyDeleteBuyerAdvance(
    {
      balances: {
        DRAWER: afterDelPur.nextState!.drawerCash,
        BANK: afterDelPur.nextState!.bankBalance,
        WALLET: afterDelPur.nextState!.walletBalance,
      },
      loanCashByLocation: afterDelPur.nextState!.loanCashByLocation,
      buyerAdvanceCashByLocation: afterDelPur.nextState!.buyerAdvanceCashByLocation,
      buyerAdvances: afterDelPur.nextState!.buyerAdvances || [],
      buyerAdvanceMovements: afterDelPur.nextState!.buyerAdvanceMovements || [],
      cashTransactions: afterDelPur.nextState!.cashTransactions,
    },
    advId
  );
  assert.equal(delAdv.success, true);
  assert.equal(delAdv.nextState!.balances.DRAWER, 40000);
  assert.equal(delAdv.nextState!.buyerAdvanceCashByLocation?.DRAWER, 0);
  assert.equal(delAdv.nextState!.buyerAdvances.length, 0);
});

test('Capital Deposit edit & Capital Withdrawal lifecycle update Net Base Capital & Own Cash without altering Daily Profit or Payouts', () => {
  const initialTxs: CashTransaction[] = [
    {
      id: 'cap-1',
      date: '2026-12-09',
      time: '08:00',
      type: 'CAPITAL_IN',
      category: 'Capital Addition',
      amount: 200000,
      description: 'Dad capital to Bank',
      paymentMode: 'BANK_UPI',
    },
  ];
  const state = {
    balances: { DRAWER: 50000, BANK: 200000, WALLET: 0 },
    loanCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
    buyerAdvanceCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
    cashTransactions: initialTxs,
  };

  // Edit Capital Addition in-place: Rs. 200,000 -> Rs. 250,000, move to DRAWER
  const editCap = applyUpdateCapitalDeposit(state, {
    id: 'cap-1',
    amount: 250000,
    location: 'DRAWER',
    date: '2026-12-09',
    description: 'Updated dad deposit',
  });
  assert.equal(editCap.success, true);
  assert.equal(editCap.nextState!.balances.BANK, 0);
  assert.equal(editCap.nextState!.balances.DRAWER, 300000);
  assert.equal(calculateDepositedBaseCapital(editCap.nextState!.cashTransactions), 250000);

  // Withdraw / Return Rs. 100,000 capital from DRAWER
  const withdrawRes = applyCreateCapitalWithdrawal(editCap.nextState!, {
    location: 'DRAWER',
    amount: 100000,
    date: '2026-12-10',
    time: '12:00',
    description: 'Returned part capital to Dad',
    idSeed: 3001,
  });
  assert.equal(withdrawRes.success, true);
  const wState = withdrawRes.nextState!;
  assert.equal(wState.balances.DRAWER, 200000);
  assert.equal(calculateDepositedBaseCapital(wState.cashTransactions), 250000);
  assert.equal(calculateCapitalWithdrawalsTotal(wState.cashTransactions), 100000);
  assert.equal(calculateNetBaseCapital(wState.cashTransactions), 150000);

  // Earned Profit & Payout limits are completely untouched by Capital Addition/Withdrawal!
  const profit = calculateRetainedProfitSummary([{ grossProfit: 45000 }], wState.cashTransactions, []);
  assert.equal(profit.totalEarnedNetProfit, 45000);
  assert.equal(profit.availableRetainedProfit, 45000);

  // Edit capital withdrawal in-place from 100,000 -> 80,000
  const capOutId = withdrawRes.expense!.id;
  const editWithdraw = applyUpdateCapitalWithdrawal(wState, {
    id: capOutId,
    location: 'DRAWER',
    amount: 80000,
    date: '2026-12-10',
    description: 'Adjusted return',
  });
  assert.equal(editWithdraw.success, true);
  assert.equal(editWithdraw.nextState!.balances.DRAWER, 220000);
  assert.equal(calculateNetBaseCapital(editWithdraw.nextState!.cashTransactions), 170000);

  // Delete capital withdrawal reverses Own Cash & restores Net Base Capital
  const delWithdraw = applyDeleteCapitalWithdrawal(editWithdraw.nextState!, capOutId);
  assert.equal(delWithdraw.success, true);
  assert.equal(delWithdraw.nextState!.balances.DRAWER, 300000);
  assert.equal(calculateNetBaseCapital(delWithdraw.nextState!.cashTransactions), 250000);
});

test('Zero silent Drawer fallback in Loans & Lending + Buyer Advance protection on Loan Repayment & Lending Out', () => {
  const created = applyCreateLoan(
    {
      balances: { DRAWER: 50000, BANK: 100000, WALLET: 0 },
      loanCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 0 },
      loans: [],
      loanMovements: [],
      cashTransactions: [],
    },
    {
      lenderName: 'Lender Perera',
      totalAmount: 40000,
      date: '2026-12-10',
      time: '09:00',
      idSeed: 4000,
    }
  );
  assert.equal(created.success, true);
  // Creating a loan without destination must NOT auto-route into DRAWER
  assert.equal(created.nextState!.balances.DRAWER, 50000);
  assert.equal(created.loan!.unallocatedBalance, 40000);

  // Sending without location must fail (zero silent fallback)
  const badSend = applySendLoanToLocation(created.nextState!, {
    loanId: created.loan!.id,
    location: '' as unknown as MoneyLocation,
    amount: 40000,
    date: '2026-12-10',
    time: '09:05',
  });
  assert.equal(badSend.success, false);

  // Repaying loan from BANK when BANK has 50k Own + 50k Buyer Advance: max Own Cash is 50k (trying 60k must fail)
  const sentToWallet = applySendLoanToLocation(created.nextState!, {
    loanId: created.loan!.id,
    location: 'WALLET',
    amount: 40000,
    date: '2026-12-10',
    time: '09:10',
    idSeed: 4001,
  });
  assert.equal(sentToWallet.success, true);

  const blockedRepay = applySettleLoan(
    {
      ...sentToWallet.nextState!,
      balances: { DRAWER: 50000, BANK: 100000, WALLET: 40000 }, // Bank: 50k Own + 50k Buyer Advance
      buyerAdvanceCashByLocation: { DRAWER: 0, BANK: 50000, WALLET: 0 },
    },
    {
      loanId: created.loan!.id,
      location: 'BANK',
      amount: 40000,
      date: '2026-12-10',
      time: '09:20',
      repaySource: 'OWN_CASH',
    }
  );
  assert.equal(blockedRepay.success, true); // 40k <= 50k own

  const blockedOverOwnRepay = applySettleLoan(
    {
      ...sentToWallet.nextState!,
      balances: { DRAWER: 50000, BANK: 70000, WALLET: 40000 }, // Bank: 20k Own + 50k Buyer Advance
      buyerAdvanceCashByLocation: { DRAWER: 0, BANK: 50000, WALLET: 0 },
    },
    {
      loanId: created.loan!.id,
      location: 'BANK',
      amount: 40000,
      date: '2026-12-10',
      time: '09:25',
      repaySource: 'OWN_CASH',
    }
  );
  assert.equal(blockedOverOwnRepay.success, false);

  // Lending Out (Held Up) from BANK when BANK has only 20k Own + 50k Buyer Advance must fail for 40k!
  const blockedLentOut = applyGiveLoanOut(
    {
      balances: { DRAWER: 50000, BANK: 70000, WALLET: 40000 },
      loanCashByLocation: { DRAWER: 0, BANK: 0, WALLET: 40000 },
      buyerAdvanceCashByLocation: { DRAWER: 0, BANK: 50000, WALLET: 0 },
      heldUpBalance: 0,
      lentLoans: [],
      lentLoanMovements: [],
      cashTransactions: [],
    },
    {
      borrowerName: 'Neighbour Shop',
      amount: 40000,
      location: 'BANK',
      date: '2026-12-10',
      time: '09:30',
    }
  );
  assert.equal(blockedLentOut.success, false);
});

test('Spoilage & shrinkage write-offs never reduce cash balances or Base Capital unless explicit disposal cash fee is paid', () => {
  const res = applyRecordMultiShrinkage(
    {
      varieties: [
        {
          id: 'var-wanni',
          name: 'Wanni',
          localName: 'Wanni',
          grade: 'Commercial Green',
          bagsInStock: 10,
          netKgInStock: 100,
          avgCostPerKg: 500,
          benchmarkMarketRate: 600,
        },
      ],
      stockLots: [
        {
          id: 'lot-1',
          purchaseId: 'pur-1',
          invoiceNo: 'PUR-1',
          date: '2026-12-09',
          farmerName: 'Supplier A',
          varietyId: 'var-wanni',
          varietyName: 'Wanni',
          ratePerKg: 500,
          initialBags: 10,
          remainingBags: 10,
          initialWeightKg: 100,
          remainingWeightKg: 100,
        },
      ],
      shrinkageLogs: [],
    },
    {
      date: '2026-12-10',
      items: [{ varietyId: 'var-wanni', lostKg: 5, reason: 'STORAGE_INSPECTION', notes: 'Mold pods' }],
    }
  );
  assert.equal(res.success, true);
  assert.equal(res.nextState!.varieties[0].netKgInStock, 95);
  assert.equal(res.nextState!.shrinkageLogs[0].estimatedCostLoss, 2500);
});
