import {
  CashTransaction,
  DailyCashHistoryEntry,
  DailyCashLocationSnapshot,
  EodReconciliation,
  LentLoanMovement,
  LoanMovement,
  MoneyLocation,
  MoneyTransfer,
} from '../types';
import { channelToLocation, roundMoney } from './treasuryMath';

function emptyLocationSnapshot(): DailyCashLocationSnapshot {
  return {
    DRAWER: 0,
    WALLET: 0,
    BANK: 0,
    total: 0,
  };
}

function finalizeSnapshot(snap: {
  DRAWER: number;
  WALLET: number;
  BANK: number;
}): DailyCashLocationSnapshot {
  const DRAWER = roundMoney(snap.DRAWER);
  const WALLET = roundMoney(snap.WALLET);
  const BANK = roundMoney(snap.BANK);
  return {
    DRAWER,
    WALLET,
    BANK,
    total: roundMoney(DRAWER + WALLET + BANK),
  };
}

function addDelta(
  map: Map<string, { DRAWER: number; WALLET: number; BANK: number }>,
  date: string,
  location: MoneyLocation,
  delta: number
) {
  const cleanDate = (date || '').trim();
  if (!cleanDate || !Number.isFinite(delta) || delta === 0) return;
  const entry = map.get(cleanDate) || { DRAWER: 0, WALLET: 0, BANK: 0 };
  entry[location] = roundMoney(entry[location] + delta);
  map.set(cleanDate, entry);
}

/**
 * Computes Daily Cash History (Opening Balance, Net Day Change, Closing Balance per Drawer/Wallet/Bank/Total)
 * by aggregating net daily cash movements across all CashTransactions, deduplicated MoneyTransfers, and
 * deduplicated LoanMovements, then reconciling backwards from the current live cash balances.
 * Historical days are automatically backfilled and returned newest-first.
 */
export function computeDailyCashHistory(input: {
  todayDate: string;
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  cashTransactions: CashTransaction[];
  moneyTransfers?: MoneyTransfer[];
  loanMovements?: LoanMovement[];
  lentLoanMovements?: LentLoanMovement[];
  eodHistory?: Pick<EodReconciliation, 'date'>[];
  existingHistory?: DailyCashHistoryEntry[];
}): DailyCashHistoryEntry[] {
  const deltaByDate = new Map<
    string,
    { DRAWER: number; WALLET: number; BANK: number }
  >();
  const activeDates = new Set<string>();

  if (input.todayDate && input.todayDate.trim()) {
    activeDates.add(input.todayDate.trim());
  }

  for (const eod of input.eodHistory || []) {
    if (eod.date?.trim()) activeDates.add(eod.date.trim());
  }
  for (const prev of input.existingHistory || []) {
    if (prev.date?.trim()) activeDates.add(prev.date.trim());
  }

  const coveredTransferIds = new Set<string>();
  const coveredLoanMovIds = new Set<string>();
  const coveredLentMovIds = new Set<string>();

  for (const tx of input.cashTransactions || []) {
    const cleanDate = (tx.date || '').trim();
    if (!cleanDate) continue;
    activeDates.add(cleanDate);

    const amt = Number.isFinite(tx.amount) ? tx.amount : 0;
    if (amt === 0) continue;

    switch (tx.type) {
      case 'BUYER_CASH_SALE':
      case 'CREDIT_COLLECTION':
      case 'CAPITAL_IN': {
        addDelta(deltaByDate, cleanDate, channelToLocation(tx.paymentMode), amt);
        break;
      }
      case 'FARMER_PAYOUT':
      case 'OPERATING_EXPENSE':
      case 'CAPITAL_OUT':
      case 'PROFIT_PAYOUT': {
        const loc = tx.fromLocation || channelToLocation(tx.paymentMode);
        addDelta(deltaByDate, cleanDate, loc, -amt);
        break;
      }
      case 'TRANSFER': {
        if (tx.relatedEntityId) coveredTransferIds.add(tx.relatedEntityId);
        const fromLoc = tx.fromLocation || channelToLocation(tx.paymentMode);
        addDelta(deltaByDate, cleanDate, fromLoc, -amt);
        if (tx.toLocation) {
          addDelta(deltaByDate, cleanDate, tx.toLocation, amt);
        }
        break;
      }
      case 'LOAN_ALLOCATION': {
        if (tx.relatedEntityId) coveredLoanMovIds.add(tx.relatedEntityId);
        const toLoc = tx.toLocation || channelToLocation(tx.paymentMode);
        addDelta(deltaByDate, cleanDate, toLoc, amt);
        break;
      }
      case 'LOAN_REPAYMENT': {
        if (tx.relatedEntityId) coveredLoanMovIds.add(tx.relatedEntityId);
        const fromLoc = tx.fromLocation || channelToLocation(tx.paymentMode);
        addDelta(deltaByDate, cleanDate, fromLoc, -amt);
        break;
      }
      case 'LENT_OUT': {
        if (tx.relatedEntityId) coveredLentMovIds.add(tx.relatedEntityId);
        const fromLoc = tx.fromLocation || channelToLocation(tx.paymentMode);
        addDelta(deltaByDate, cleanDate, fromLoc, -amt);
        break;
      }
      case 'LENT_REPAYMENT': {
        if (tx.relatedEntityId) coveredLentMovIds.add(tx.relatedEntityId);
        const toLoc = tx.toLocation || channelToLocation(tx.paymentMode);
        addDelta(deltaByDate, cleanDate, toLoc, amt);
        break;
      }
      case 'BUYER_ADVANCE_IN': {
        const toLoc = tx.toLocation || channelToLocation(tx.paymentMode);
        addDelta(deltaByDate, cleanDate, toLoc, amt);
        break;
      }
      case 'BUYER_ADVANCE_REFUND': {
        const fromLoc = tx.fromLocation || channelToLocation(tx.paymentMode);
        addDelta(deltaByDate, cleanDate, fromLoc, -amt);
        break;
      }
    }
  }

  for (const trf of input.moneyTransfers || []) {
    const cleanDate = (trf.date || '').trim();
    if (!cleanDate) continue;
    activeDates.add(cleanDate);
    if (coveredTransferIds.has(trf.id)) continue;
    const amt = Number.isFinite(trf.amount) ? trf.amount : 0;
    addDelta(deltaByDate, cleanDate, trf.fromLocation, -amt);
    addDelta(deltaByDate, cleanDate, trf.toLocation, amt);
  }

  for (const mov of input.loanMovements || []) {
    const cleanDate = (mov.date || '').trim();
    if (!cleanDate) continue;
    activeDates.add(cleanDate);
    if (coveredLoanMovIds.has(mov.id)) continue;
    const amt = Number.isFinite(mov.amount) ? mov.amount : 0;
    addDelta(
      deltaByDate,
      cleanDate,
      mov.location,
      mov.kind === 'ALLOCATE_TO_LOCATION' ? amt : -amt
    );
  }

  for (const lmov of input.lentLoanMovements || []) {
    if (lmov.kind === 'WRITE_OFF_LOAN') continue;
    const cleanDate = (lmov.date || '').trim();
    if (!cleanDate) continue;
    activeDates.add(cleanDate);
    if (coveredLentMovIds.has(lmov.id)) continue;
    const amt = Number.isFinite(lmov.amount) ? lmov.amount : 0;
    addDelta(
      deltaByDate,
      cleanDate,
      lmov.location,
      lmov.kind === 'RECOVER_LOAN' ? amt : -amt
    );
  }

  const sortedAsc = Array.from(activeDates).sort((a, b) => a.localeCompare(b));
  if (sortedAsc.length === 0) return [];

  let runningClosing = finalizeSnapshot({
    DRAWER: input.drawerCash,
    WALLET: input.walletBalance,
    BANK: input.bankBalance,
  });

  const chronologicalDesc: DailyCashHistoryEntry[] = [];

  for (let i = sortedAsc.length - 1; i >= 0; i--) {
    const date = sortedAsc[i];
    const netRaw = deltaByDate.get(date) || { DRAWER: 0, WALLET: 0, BANK: 0 };
    const netChange = finalizeSnapshot(netRaw);
    const closing = runningClosing;
    const opening = finalizeSnapshot({
      DRAWER: closing.DRAWER - netChange.DRAWER,
      WALLET: closing.WALLET - netChange.WALLET,
      BANK: closing.BANK - netChange.BANK,
    });

    chronologicalDesc.push({
      date,
      opening,
      netChange,
      closing,
      isToday: date === input.todayDate,
    });

    runningClosing = opening;
  }

  return chronologicalDesc;
}

export function createZeroCashSnapshot(): DailyCashLocationSnapshot {
  return emptyLocationSnapshot();
}
