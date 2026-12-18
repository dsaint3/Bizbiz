import {
  BuyerAdvanceRecord,
  BuyerSale,
  CashTransaction,
  FarmerPurchase,
  MoneyLocation,
  MoneyTransfer,
  ProfitPayout,
  ShrinkageLog,
  StockLot,
  LoanRecord,
  LoanMovement,
  LentLoanRecord,
  LentLoanMovement,
} from '../types';
import { MONEY_LOCATION_LABELS, channelToLocation, formatRupees } from './treasuryMath';
import { getSalePaymentTotals } from './tradingMath';

export type RecordsFilterTab =
  | 'ALL'
  | 'PURCHASES'
  | 'SALES'
  | 'EXPENSES'
  | 'MOISTURE_LOSS'
  | 'TRANSFERS'
  | 'CAPITAL'
  | 'LOANS';

export type UnifiedRecordKind =
  | 'PURCHASE'
  | 'SALE'
  | 'OPERATING_EXPENSE'
  | 'MOISTURE_LOSS'
  | 'TRANSFER'
  | 'CAPITAL_IN'
  | 'CAPITAL_OUT'
  | 'BUYER_ADVANCE_IN'
  | 'PROFIT_PAYOUT'
  | 'LOAN'
  | 'LOAN_ALLOCATION'
  | 'LOAN_REPAYMENT'
  | 'LENT_OUT'
  | 'LENT_REPAYMENT'
  | 'LENT_WRITE_OFF';

export interface UnifiedRecordEntry {
  uid: string;
  entityId: string;
  kind: UnifiedRecordKind;
  filterGroup: Exclude<RecordsFilterTab, 'ALL'> | 'PAYOUT';
  date: string;
  timeDisplay: string;
  timestamp: number;
  title: string;
  subtitle: string;
  reference: string;
  amount: number;
  amountTone: 'outflow' | 'inflow' | 'neutral' | 'loss';
  badgeLabel: string;
  locationLabel?: string;
  snapshotLine?: string;
  notes?: string;
  searchText: string;
  purchase?: FarmerPurchase;
  sale?: BuyerSale;
  cashTx?: CashTransaction;
  shrinkage?: ShrinkageLog;
  transfer?: MoneyTransfer;
  payout?: ProfitPayout;
  loan?: LoanRecord;
  loanMovement?: LoanMovement;
  lentLoan?: LentLoanRecord;
  lentLoanMovement?: LentLoanMovement;
  buyerAdvance?: BuyerAdvanceRecord;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatTime24h(input: {
  timestamp?: number;
  createdAt?: string;
  time?: string;
}): string {
  if (typeof input.timestamp === 'number' && Number.isFinite(input.timestamp) && input.timestamp > 0) {
    const d = new Date(input.timestamp);
    if (!Number.isNaN(d.getTime())) {
      return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }
  }
  if (input.createdAt) {
    const d = new Date(input.createdAt);
    if (!Number.isNaN(d.getTime())) {
      return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }
  }
  const raw = (input.time || '').trim();
  if (!raw) return '';

  const amPmMatch = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (amPmMatch) {
    let hour = Number(amPmMatch[1]);
    const min = Number(amPmMatch[2]);
    const period = amPmMatch[3].toUpperCase();
    if (period === 'PM' && hour < 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    return `${pad2(hour)}:${pad2(min)}`;
  }

  const h24Match = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (h24Match) {
    return `${pad2(Number(h24Match[1]))}:${pad2(Number(h24Match[2]))}`;
  }

  return raw;
}

export function parseTimeMinutes(timeLabel?: string): number {
  const formatted = formatTime24h({ time: timeLabel });
  if (!formatted) return -1;
  const match = formatted.match(/^(\d{2}):(\d{2})$/);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function extractIdSeed(id?: string, reference?: string): number {
  const idMatch = (id || '').match(/(\d{6,})(?:-(\d+))?/);
  if (idMatch) {
    const base = Number(idMatch[1]);
    const idx = idMatch[2] ? Number(idMatch[2]) : 0;
    if (Number.isFinite(base)) return base * 100 + idx;
  }
  const numMatches = `${id || ''} ${reference || ''}`.match(/\d+/g);
  if (numMatches && numMatches.length > 0) {
    const last = Number(numMatches[numMatches.length - 1]);
    if (Number.isFinite(last)) return last;
  }
  return 0;
}

export function computeSortableTimestamp(input: {
  date: string;
  time?: string;
  createdAt?: string;
  timestamp?: number;
  id?: string;
}): number {
  if (typeof input.timestamp === 'number' && Number.isFinite(input.timestamp) && input.timestamp > 0) {
    return input.timestamp;
  }
  if (input.createdAt) {
    const parsed = Date.parse(input.createdAt);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const minutes = parseTimeMinutes(input.time);
  const datePart = (input.date || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const [y, m, d] = datePart.split('-').map(Number);
    const hrs = minutes >= 0 ? Math.floor(minutes / 60) : 0;
    const mins = minutes >= 0 ? minutes % 60 : 0;
    const utcGuess = new Date(y, m - 1, d, hrs, mins, 0, 0).getTime();
    if (Number.isFinite(utcGuess)) return utcGuess;
  }
  return extractIdSeed(input.id);
}

export function sortRecordsNewestFirst<
  T extends {
    date: string;
    timestamp?: number;
    timeDisplay?: string;
    time?: string;
    createdAt?: string;
    id?: string;
    entityId?: string;
    reference?: string;
  }
>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const dateDiff = (b.date || '').localeCompare(a.date || '');
    if (dateDiff !== 0) return dateDiff;

    const minA = parseTimeMinutes(a.timeDisplay || a.time || formatTime24h(a));
    const minB = parseTimeMinutes(b.timeDisplay || b.time || formatTime24h(b));
    if (minA >= 0 && minB >= 0 && minA !== minB) {
      return minB - minA;
    }

    const tsA = computeSortableTimestamp({
      date: a.date,
      time: a.timeDisplay || a.time,
      createdAt: a.createdAt,
      timestamp: a.timestamp,
      id: a.entityId || a.id,
    });
    const tsB = computeSortableTimestamp({
      date: b.date,
      time: b.timeDisplay || b.time,
      createdAt: b.createdAt,
      timestamp: b.timestamp,
      id: b.entityId || b.id,
    });
    if (tsA !== tsB) return tsB - tsA;

    const seedA = extractIdSeed(a.entityId || a.id, a.reference);
    const seedB = extractIdSeed(b.entityId || b.id, b.reference);
    if (seedA !== seedB) return seedB - seedA;

    return (b.entityId || b.id || '').localeCompare(a.entityId || a.id || '');
  });
}

function getShrinkageReasonLabel(reason: ShrinkageLog['reason']): string {
  switch (reason) {
    case 'DRYING_MOISTURE_LOSS':
      return 'Moisture Loss';
    case 'SPOILAGE_LOSS':
      return 'Batch Spoilage';
    case 'HANDLING_DAMAGE':
      return 'Handling Damage';
    case 'STORAGE_INSPECTION':
      return 'Storage Shrinkage';
    default:
      return 'Moisture Loss';
  }
}

export function formatTransferSnapshotLine(input: {
  fromLocation: MoneyLocation;
  toLocation: MoneyLocation;
  fromBefore?: number;
  fromAfter?: number;
  toBefore?: number;
  toAfter?: number;
}): string | undefined {
  if (
    typeof input.fromBefore !== 'number' ||
    typeof input.fromAfter !== 'number' ||
    typeof input.toBefore !== 'number' ||
    typeof input.toAfter !== 'number'
  ) {
    return undefined;
  }
  const fromLabel =
    input.fromLocation === 'BANK' ? 'Bank' : MONEY_LOCATION_LABELS[input.fromLocation];
  const toLabel =
    input.toLocation === 'BANK' ? 'Bank' : MONEY_LOCATION_LABELS[input.toLocation];
  return `${fromLabel}: ${formatRupees(input.fromBefore)} → ${formatRupees(input.fromAfter)} | ${toLabel}: ${formatRupees(input.toBefore)} → ${formatRupees(input.toAfter)}`;
}

export function buildUnifiedRecordsFeed(input: {
  farmerPurchases: FarmerPurchase[];
  buyerSales: BuyerSale[];
  cashTransactions: CashTransaction[];
  shrinkageLogs: ShrinkageLog[];
  moneyTransfers: MoneyTransfer[];
  profitPayouts: ProfitPayout[];
  stockLots?: StockLot[];
  loans?: LoanRecord[];
  loanMovements?: LoanMovement[];
  lentLoans?: LentLoanRecord[];
  lentLoanMovements?: LentLoanMovement[];
  buyerAdvances?: BuyerAdvanceRecord[];
}): UnifiedRecordEntry[] {
  const entries: UnifiedRecordEntry[] = [];
  const stockLots = input.stockLots || [];

  const lotByPurchaseId = new Map<string, StockLot>();
  for (const lot of stockLots) {
    if (lot.purchaseId && !lotByPurchaseId.has(lot.purchaseId)) {
      lotByPurchaseId.set(lot.purchaseId, lot);
    }
  }

  const txByRelatedId = new Map<string, CashTransaction>();
  for (const tx of input.cashTransactions) {
    if (tx.relatedEntityId && !txByRelatedId.has(tx.relatedEntityId)) {
      txByRelatedId.set(tx.relatedEntityId, tx);
    }
  }

  // 1. Farmer Purchases
  for (const p of input.farmerPurchases) {
    const linkedLot = lotByPurchaseId.get(p.id);
    const linkedTx = txByRelatedId.get(p.id);
    const timeMeta = {
      timestamp: p.timestamp ?? linkedLot?.timestamp ?? linkedTx?.timestamp,
      createdAt: p.createdAt ?? linkedLot?.createdAt ?? linkedTx?.createdAt,
      time: p.time ?? linkedLot?.time ?? linkedTx?.time,
    };
    const timeDisplay = formatTime24h(timeMeta);
    const isOpening = Boolean(p.isOpeningBaseline);
    const locLabel = isOpening
      ? p.unpaidPayableToFarmer > 0
        ? 'Opening Payable'
        : 'Settled'
      : p.buyerAdvanceId && (p.buyerAdvancePaid || 0) > 0
      ? 'Buyer Advance'
      : linkedTx
      ? MONEY_LOCATION_LABELS[channelToLocation(linkedTx.paymentMode)]
      : p.paymentMode
      ? MONEY_LOCATION_LABELS[channelToLocation(p.paymentMode)]
      : p.paymentStatus === 'PAY_LATER'
      ? 'Pay Later'
      : 'Recorded';

    entries.push({
      uid: `PURCHASE:${p.id}`,
      entityId: p.id,
      kind: 'PURCHASE',
      filterGroup: 'PURCHASES',
      date: p.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({ date: p.date, ...timeMeta, id: p.id }),
      title: p.farmerName,
      subtitle: isOpening
        ? `Opening Supplier Payable · Unpaid ${formatRupees(p.unpaidPayableToFarmer || 0)}`
        : `${p.varietyName} · ${p.netWeightKg} kg @ Rs. ${p.ratePerKg.toLocaleString('en-LK')}/kg`,
      reference: p.invoiceNo,
      amount: p.totalGrossAmount,
      amountTone: 'outflow',
      badgeLabel: isOpening ? 'Opening Payable' : 'Purchase',
      locationLabel: locLabel,
      notes: p.notes,
      searchText: `${p.invoiceNo} ${p.farmerName} ${p.varietyName} ${p.village} ${p.notes || ''} ${isOpening ? 'opening payable credit' : ''}`.toLowerCase(),
      purchase: p,
    });
  }

  // 2. Buyer Sales
  for (const s of input.buyerSales) {
    const linkedTx = txByRelatedId.get(s.id);
    const timeMeta = {
      timestamp: s.timestamp ?? linkedTx?.timestamp,
      createdAt: s.createdAt ?? linkedTx?.createdAt,
      time: s.time ?? linkedTx?.time,
    };
    const timeDisplay = formatTime24h(timeMeta);
    const payTotals = getSalePaymentTotals(s);
    const lastMode =
      s.paymentHistory?.[0]?.paymentMode ||
      (linkedTx
        ? linkedTx.paymentMode === 'CASH_DRAWER'
          ? 'CASH'
          : linkedTx.paymentMode
        : undefined);
    const isOpening = Boolean(s.isOpeningBaseline);
    const locLabel = isOpening
      ? payTotals.remainingCredit > 0
        ? 'Opening Credit'
        : 'Collected'
      : s.buyerAdvanceId && (s.buyerAdvanceAppliedAmount || 0) > 0 && payTotals.totalPaid === 0
      ? 'Buyer Advance'
      : payTotals.totalPaid === 0
      ? 'Credit'
      : lastMode === 'BANK_UPI'
      ? 'Bank'
      : lastMode === 'WALLET'
      ? 'Wallet'
      : lastMode === 'CASH'
      ? 'Drawer'
      : 'Recorded';

    entries.push({
      uid: `SALE:${s.id}`,
      entityId: s.id,
      kind: 'SALE',
      filterGroup: 'SALES',
      date: s.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({ date: s.date, ...timeMeta, id: s.id }),
      title: s.buyerName,
      subtitle: isOpening
        ? `Opening Buyer Receivable · Remaining ${formatRupees(payTotals.remainingCredit)}`
        : `${s.varietyName} · ${s.netWeightKg} kg @ Rs. ${s.ratePerKg.toLocaleString('en-LK')}/kg (Profit ${s.grossProfit >= 0 ? '+' : ''}Rs. ${Math.round(s.grossProfit).toLocaleString('en-LK')})`,
      reference: s.invoiceNo,
      amount: s.totalAmount,
      amountTone: 'inflow',
      badgeLabel: isOpening ? 'Opening Credit' : 'Sale',
      locationLabel: locLabel,
      notes: s.notes,
      searchText: `${s.invoiceNo} ${s.buyerName} ${s.varietyName} ${s.notes || ''} ${isOpening ? 'opening receivable credit' : ''}`.toLowerCase(),
      sale: s,
    });
  }

  // 3. Operating Expenses
  for (const tx of input.cashTransactions) {
    if (tx.type !== 'OPERATING_EXPENSE') continue;
    const timeDisplay = formatTime24h(tx);
    const locLabel = MONEY_LOCATION_LABELS[channelToLocation(tx.paymentMode)];
    entries.push({
      uid: `EXPENSE:${tx.id}`,
      entityId: tx.id,
      kind: 'OPERATING_EXPENSE',
      filterGroup: 'EXPENSES',
      date: tx.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({ date: tx.date, time: tx.time, createdAt: tx.createdAt, timestamp: tx.timestamp, id: tx.id }),
      title: tx.category || 'Operating Expense',
      subtitle: tx.description || tx.category,
      reference: tx.id.slice(0, 14),
      amount: tx.amount,
      amountTone: 'outflow',
      badgeLabel: 'Expense',
      locationLabel: locLabel,
      notes: tx.description,
      searchText: `${tx.category} ${tx.description} ${locLabel}`.toLowerCase(),
      cashTx: tx,
    });
  }

  // 4. Moisture Loss & Shrinkage Logs
  for (const sh of input.shrinkageLogs) {
    const timeDisplay = formatTime24h(sh);
    const reasonLabel = getShrinkageReasonLabel(sh.reason);
    entries.push({
      uid: `SHRINKAGE:${sh.id}`,
      entityId: sh.id,
      kind: 'MOISTURE_LOSS',
      filterGroup: 'MOISTURE_LOSS',
      date: sh.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({ date: sh.date, time: sh.time, createdAt: sh.createdAt, timestamp: sh.timestamp, id: sh.id }),
      title: `${sh.varietyName} · ${sh.lostKg} kg`,
      subtitle: `${reasonLabel}${sh.notes ? ` · ${sh.notes}` : ''}`,
      reference: reasonLabel,
      amount: sh.estimatedCostLoss,
      amountTone: 'loss',
      badgeLabel: 'Moisture Loss',
      notes: sh.notes,
      searchText: `${sh.varietyName} ${reasonLabel} ${sh.notes || ''}`.toLowerCase(),
      shrinkage: sh,
    });
  }

  // 5. Internal Transfers (deduplicate MoneyTransfer + linked CashTransaction)
  const seenTransferIds = new Set<string>();
  for (const trf of input.moneyTransfers) {
    seenTransferIds.add(trf.id);
    const timeDisplay = formatTime24h(trf);
    const fromLabel = MONEY_LOCATION_LABELS[trf.fromLocation];
    const toLabel = MONEY_LOCATION_LABELS[trf.toLocation];
    const snapshotLine = formatTransferSnapshotLine(trf);
    entries.push({
      uid: `TRANSFER:${trf.id}`,
      entityId: trf.id,
      kind: 'TRANSFER',
      filterGroup: 'TRANSFERS',
      date: trf.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({ date: trf.date, time: trf.time, createdAt: trf.createdAt, timestamp: trf.timestamp, id: trf.id }),
      title: `${fromLabel} → ${toLabel}`,
      subtitle: trf.description || `Moved funds from ${fromLabel} to ${toLabel}`,
      reference: 'Internal Transfer',
      amount: trf.amount,
      amountTone: 'neutral',
      badgeLabel: 'Transfer',
      locationLabel: `${fromLabel} → ${toLabel}`,
      snapshotLine,
      notes: trf.description,
      searchText: `${fromLabel} ${toLabel} ${trf.description || ''} ${snapshotLine || ''} transfer`.toLowerCase(),
      transfer: trf,
    });
  }

  for (const tx of input.cashTransactions) {
    if (tx.type !== 'TRANSFER') continue;
    if (tx.relatedEntityId && seenTransferIds.has(tx.relatedEntityId)) continue;
    if (!tx.toLocation) continue;
    const fromLoc: MoneyLocation = tx.fromLocation || channelToLocation(tx.paymentMode);
    const toLoc: MoneyLocation = tx.toLocation;
    const fromLabel = MONEY_LOCATION_LABELS[fromLoc];
    const toLabel = MONEY_LOCATION_LABELS[toLoc];
    const timeDisplay = formatTime24h(tx);
    const snapshotLine = formatTransferSnapshotLine({
      fromLocation: fromLoc,
      toLocation: toLoc,
      fromBefore: tx.fromBefore,
      fromAfter: tx.fromAfter,
      toBefore: tx.toBefore,
      toAfter: tx.toAfter,
    });
    entries.push({
      uid: `TRANSFER_TX:${tx.id}`,
      entityId: tx.relatedEntityId || tx.id,
      kind: 'TRANSFER',
      filterGroup: 'TRANSFERS',
      date: tx.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({ date: tx.date, time: tx.time, createdAt: tx.createdAt, timestamp: tx.timestamp, id: tx.id }),
      title: `${fromLabel} → ${toLabel}`,
      subtitle: tx.description,
      reference: 'Internal Transfer',
      amount: tx.amount,
      amountTone: 'neutral',
      badgeLabel: 'Transfer',
      locationLabel: `${fromLabel} → ${toLabel}`,
      snapshotLine,
      notes: tx.description,
      searchText: `${fromLabel} ${toLabel} ${tx.description} ${snapshotLine || ''} transfer`.toLowerCase(),
      cashTx: tx,
      transfer: {
        id: tx.relatedEntityId || tx.id,
        date: tx.date,
        time: tx.time,
        createdAt: tx.createdAt,
        timestamp: tx.timestamp,
        fromLocation: fromLoc,
        toLocation: toLoc,
        amount: tx.amount,
        fromBefore: tx.fromBefore,
        fromAfter: tx.fromAfter,
        toBefore: tx.toBefore,
        toAfter: tx.toAfter,
        description: tx.description,
      },
    });
  }

  // 6. Capital Deposits, Capital Withdrawals & Buyer Advances
  const buyerAdvanceById = new Map<string, BuyerAdvanceRecord>();
  for (const adv of input.buyerAdvances || []) {
    buyerAdvanceById.set(adv.id, adv);
  }

  for (const tx of input.cashTransactions) {
    if (tx.type === 'CAPITAL_IN') {
      const timeDisplay = formatTime24h(tx);
      const locLabel = MONEY_LOCATION_LABELS[channelToLocation(tx.paymentMode)];
      entries.push({
        uid: `CAPITAL:${tx.id}`,
        entityId: tx.id,
        kind: 'CAPITAL_IN',
        filterGroup: 'CAPITAL',
        date: tx.date,
        timeDisplay,
        timestamp: computeSortableTimestamp({ date: tx.date, time: tx.time, createdAt: tx.createdAt, timestamp: tx.timestamp, id: tx.id }),
        title: tx.category || 'Capital Deposit',
        subtitle: tx.description || `Added capital to ${locLabel}`,
        reference: locLabel,
        amount: tx.amount,
        amountTone: 'inflow',
        badgeLabel: 'Capital',
        locationLabel: locLabel,
        notes: tx.description,
        searchText: `${tx.category} ${tx.description} ${locLabel} capital`.toLowerCase(),
        cashTx: tx,
      });
    } else if (tx.type === 'CAPITAL_OUT' && tx.category === 'Capital Withdrawal') {
      const timeDisplay = formatTime24h(tx);
      const loc = tx.fromLocation || channelToLocation(tx.paymentMode);
      const locLabel = MONEY_LOCATION_LABELS[loc];
      entries.push({
        uid: `CAPITAL_OUT:${tx.id}`,
        entityId: tx.id,
        kind: 'CAPITAL_OUT',
        filterGroup: 'CAPITAL',
        date: tx.date,
        timeDisplay,
        timestamp: computeSortableTimestamp({ date: tx.date, time: tx.time, createdAt: tx.createdAt, timestamp: tx.timestamp, id: tx.id }),
        title: 'Capital Return / Withdrawal',
        subtitle: tx.description || `Returned capital from ${locLabel}`,
        reference: locLabel,
        amount: tx.amount,
        amountTone: 'outflow',
        badgeLabel: 'Capital Out',
        locationLabel: locLabel,
        notes: tx.description,
        searchText: `capital return withdrawal ${tx.description} ${locLabel}`.toLowerCase(),
        cashTx: tx,
      });
    } else if (tx.type === 'BUYER_ADVANCE_IN') {
      const timeDisplay = formatTime24h(tx);
      const loc = tx.toLocation || channelToLocation(tx.paymentMode);
      const locLabel = MONEY_LOCATION_LABELS[loc];
      const adv = tx.relatedEntityId ? buyerAdvanceById.get(tx.relatedEntityId) : undefined;
      entries.push({
        uid: `BUYER_ADVANCE:${tx.id}`,
        entityId: adv?.id || tx.relatedEntityId || tx.id,
        kind: 'BUYER_ADVANCE_IN',
        filterGroup: 'CAPITAL',
        date: tx.date,
        timeDisplay,
        timestamp: computeSortableTimestamp({ date: tx.date, time: tx.time, createdAt: tx.createdAt, timestamp: tx.timestamp, id: tx.id }),
        title: adv ? `Buyer Advance · ${adv.buyerName}` : 'Buyer Advance Deposit',
        subtitle: adv
          ? `Held in ${locLabel} · Rem. Cash ${formatRupees(adv.remainingPurchaseCash)} · Rem. Delivery ${formatRupees(adv.remainingDeliveryBalance)}`
          : tx.description,
        reference: 'Advance Fund',
        amount: tx.amount,
        amountTone: 'inflow',
        badgeLabel: 'Buyer Advance',
        locationLabel: locLabel,
        notes: adv?.notes || tx.description,
        searchText: `buyer advance ${adv?.buyerName || ''} ${tx.description} ${locLabel}`.toLowerCase(),
        cashTx: tx,
        buyerAdvance: adv,
      });
    }
  }

  // 7. Profit Payouts (visible under ALL tab)
  const seenPayoutIds = new Set<string>();
  for (const p of input.profitPayouts) {
    seenPayoutIds.add(p.id);
    const timeDisplay = formatTime24h(p);
    const locLabel = MONEY_LOCATION_LABELS[p.location];
    entries.push({
      uid: `PAYOUT:${p.id}`,
      entityId: p.id,
      kind: 'PROFIT_PAYOUT',
      filterGroup: 'PAYOUT',
      date: p.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({ date: p.date, time: p.time, createdAt: p.createdAt, timestamp: p.timestamp, id: p.id }),
      title: `Profit Payout (${locLabel})`,
      subtitle: p.description || `Owner profit withdrawal from ${locLabel}`,
      reference: locLabel,
      amount: p.amount,
      amountTone: 'outflow',
      badgeLabel: 'Payout',
      locationLabel: locLabel,
      notes: p.description,
      searchText: `payout profit ${locLabel} ${p.description || ''}`.toLowerCase(),
      payout: p,
    });
  }

  for (const tx of input.cashTransactions) {
    if (tx.type !== 'PROFIT_PAYOUT') continue;
    if (tx.relatedEntityId && seenPayoutIds.has(tx.relatedEntityId)) continue;
    const loc = tx.fromLocation || channelToLocation(tx.paymentMode);
    const locLabel = MONEY_LOCATION_LABELS[loc];
    const timeDisplay = formatTime24h(tx);
    entries.push({
      uid: `PAYOUT_TX:${tx.id}`,
      entityId: tx.relatedEntityId || tx.id,
      kind: 'PROFIT_PAYOUT',
      filterGroup: 'PAYOUT',
      date: tx.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({ date: tx.date, time: tx.time, createdAt: tx.createdAt, timestamp: tx.timestamp, id: tx.id }),
      title: `Profit Payout (${locLabel})`,
      subtitle: tx.description,
      reference: locLabel,
      amount: tx.amount,
      amountTone: 'outflow',
      badgeLabel: 'Payout',
      locationLabel: locLabel,
      notes: tx.description,
      searchText: `payout profit ${locLabel} ${tx.description}`.toLowerCase(),
      cashTx: tx,
      payout: {
        id: tx.relatedEntityId || tx.id,
        date: tx.date,
        time: tx.time,
        createdAt: tx.createdAt,
        timestamp: tx.timestamp,
        location: loc,
        amount: tx.amount,
        description: tx.description,
      },
    });
  }

  // 8. Standalone Loans & Loan Cash Movements
  for (const loan of input.loans || []) {
    const timeDisplay = formatTime24h(loan);
    entries.push({
      uid: `LOAN:${loan.id}`,
      entityId: loan.id,
      kind: 'LOAN',
      filterGroup: 'LOANS',
      date: loan.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({
        date: loan.date,
        time: loan.time,
        createdAt: loan.createdAt,
        timestamp: loan.timestamp,
        id: loan.id,
      }),
      title: `Loan · ${loan.lenderName}`,
      subtitle: `Total ${formatRupees(loan.totalAmount)} · Unallocated ${formatRupees(loan.unallocatedBalance)} · Remaining ${formatRupees(loan.remainingBalance)}`,
      reference: loan.status === 'SETTLED' ? 'Settled' : 'Active Loan',
      amount: loan.totalAmount,
      amountTone: 'neutral',
      badgeLabel: 'Loan',
      locationLabel: loan.status === 'SETTLED' ? 'Settled' : 'Unallocated Pool',
      notes: loan.notes,
      searchText: `loan ${loan.lenderName} ${loan.status} ${loan.notes || ''}`.toLowerCase(),
      loan,
    });
  }

  const seenLoanMovIds = new Set<string>();
  for (const mov of input.loanMovements || []) {
    seenLoanMovIds.add(mov.id);
    const timeDisplay = formatTime24h(mov);
    const locLabel = MONEY_LOCATION_LABELS[mov.location];
    const shortLocLabel = mov.location === 'BANK' ? 'Bank' : locLabel;
    const isAlloc = mov.kind === 'ALLOCATE_TO_LOCATION';
    const snapshotLine =
      typeof mov.locationBefore === 'number' && typeof mov.locationAfter === 'number'
        ? `${shortLocLabel}: ${formatRupees(mov.locationBefore)} → ${formatRupees(mov.locationAfter)}`
        : undefined;

    entries.push({
      uid: `LOAN_MOV:${mov.id}`,
      entityId: mov.id,
      kind: isAlloc ? 'LOAN_ALLOCATION' : 'LOAN_REPAYMENT',
      filterGroup: 'LOANS',
      date: mov.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({
        date: mov.date,
        time: mov.time,
        createdAt: mov.createdAt,
        timestamp: mov.timestamp,
        id: mov.id,
      }),
      title: isAlloc
        ? `Loan → ${locLabel} (${mov.lenderName})`
        : `Loan Repaid · ${mov.lenderName}`,
      subtitle:
        mov.notes ||
        (isAlloc
          ? `Sent loan funds from ${mov.lenderName} to ${locLabel}`
          : `Repaid ${mov.lenderName} from ${locLabel}`),
      reference: isAlloc ? 'Loan to Location' : 'Loan Repayment',
      amount: mov.amount,
      amountTone: isAlloc ? 'inflow' : 'outflow',
      badgeLabel: isAlloc ? 'Loan In' : 'Loan Repay',
      locationLabel: locLabel,
      snapshotLine,
      notes: mov.notes,
      searchText: `loan ${mov.lenderName} ${locLabel} ${mov.notes || ''} ${snapshotLine || ''}`.toLowerCase(),
      loanMovement: mov,
    });
  }

  for (const tx of input.cashTransactions) {
    if (tx.type !== 'LOAN_ALLOCATION' && tx.type !== 'LOAN_REPAYMENT') continue;
    if (tx.relatedEntityId && seenLoanMovIds.has(tx.relatedEntityId)) continue;
    const isAlloc = tx.type === 'LOAN_ALLOCATION';
    const loc = isAlloc
      ? tx.toLocation || channelToLocation(tx.paymentMode)
      : tx.fromLocation || channelToLocation(tx.paymentMode);
    const locLabel = MONEY_LOCATION_LABELS[loc];
    const timeDisplay = formatTime24h(tx);
    entries.push({
      uid: `LOAN_TX:${tx.id}`,
      entityId: tx.relatedEntityId || tx.id,
      kind: isAlloc ? 'LOAN_ALLOCATION' : 'LOAN_REPAYMENT',
      filterGroup: 'LOANS',
      date: tx.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({
        date: tx.date,
        time: tx.time,
        createdAt: tx.createdAt,
        timestamp: tx.timestamp,
        id: tx.id,
      }),
      title: isAlloc ? `Loan → ${locLabel}` : `Loan Repayment (${locLabel})`,
      subtitle: tx.description,
      reference: isAlloc ? 'Loan to Location' : 'Loan Repayment',
      amount: tx.amount,
      amountTone: isAlloc ? 'inflow' : 'outflow',
      badgeLabel: isAlloc ? 'Loan In' : 'Loan Repay',
      locationLabel: locLabel,
      notes: tx.description,
      searchText: `loan ${locLabel} ${tx.description}`.toLowerCase(),
      cashTx: tx,
    });
  }

  // 9. Money Lent Out ("Held Up") Movements
  const seenLentMovIds = new Set<string>();
  const lentLoanById = new Map<string, LentLoanRecord>();
  for (const ll of input.lentLoans || []) {
    lentLoanById.set(ll.id, ll);
  }
  for (const lmov of input.lentLoanMovements || []) {
    seenLentMovIds.add(lmov.id);
    const timeDisplay = formatTime24h(lmov);
    const locLabel = MONEY_LOCATION_LABELS[lmov.location];
    const shortLocLabel = lmov.location === 'BANK' ? 'Bank' : locLabel;
    const isGive = lmov.kind === 'GIVE_LOAN';
    const isWriteOff = lmov.kind === 'WRITE_OFF_LOAN';
    const snapshotLine = isWriteOff
      ? typeof lmov.heldUpBefore === 'number' && typeof lmov.heldUpAfter === 'number'
        ? `Held Up: ${formatRupees(lmov.heldUpBefore)} → ${formatRupees(lmov.heldUpAfter)} (No Cash Added)`
        : undefined
      : typeof lmov.locationBefore === 'number' && typeof lmov.locationAfter === 'number'
      ? `${shortLocLabel}: ${formatRupees(lmov.locationBefore)} → ${formatRupees(lmov.locationAfter)} | Held Up: ${formatRupees(lmov.heldUpBefore ?? 0)} → ${formatRupees(lmov.heldUpAfter ?? 0)}`
      : undefined;
    entries.push({
      uid: `LENT_MOV:${lmov.id}`,
      entityId: lmov.id,
      kind: isWriteOff ? 'LENT_WRITE_OFF' : isGive ? 'LENT_OUT' : 'LENT_REPAYMENT',
      filterGroup: 'LOANS',
      date: lmov.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({
        date: lmov.date,
        time: lmov.time,
        createdAt: lmov.createdAt,
        timestamp: lmov.timestamp,
        id: lmov.id,
      }),
      title: isWriteOff
        ? `Held-Up Write-Off · ${lmov.borrowerName}`
        : isGive
        ? `Lent Out → ${lmov.borrowerName}`
        : `Recovered Lent · ${lmov.borrowerName}`,
      subtitle: isWriteOff
        ? lmov.notes
          ? `Never Received (${lmov.notes}) · No Cash Added`
          : `Never Received — written off from Held Up (No Cash Added)`
        : lmov.notes ||
          (isGive
            ? `Lent from ${locLabel} to ${lmov.borrowerName} (Held Up)`
            : `Recovered from ${lmov.borrowerName} into ${locLabel}`),
      reference: isWriteOff ? 'Never Received' : isGive ? 'Held Up Out' : 'Held Up Recovered',
      amount: lmov.amount,
      amountTone: isWriteOff ? 'loss' : isGive ? 'outflow' : 'inflow',
      badgeLabel: isWriteOff ? 'Held-Up Write-Off' : isGive ? 'Lent Out' : 'Lent In',
      locationLabel: isWriteOff ? 'Held Up' : locLabel,
      snapshotLine,
      notes: lmov.notes,
      searchText: `lent held up ${isWriteOff ? 'never received write off' : ''} ${lmov.borrowerName} ${isWriteOff ? 'held up' : locLabel} ${lmov.notes || ''}`.toLowerCase(),
      lentLoan: lentLoanById.get(lmov.lentLoanId),
      lentLoanMovement: lmov,
    });
  }

  for (const tx of input.cashTransactions) {
    if (tx.type !== 'LENT_OUT' && tx.type !== 'LENT_REPAYMENT') continue;
    if (tx.relatedEntityId && seenLentMovIds.has(tx.relatedEntityId)) continue;
    const isGive = tx.type === 'LENT_OUT';
    const loc = isGive
      ? tx.fromLocation || channelToLocation(tx.paymentMode)
      : tx.toLocation || channelToLocation(tx.paymentMode);
    const locLabel = MONEY_LOCATION_LABELS[loc];
    const timeDisplay = formatTime24h(tx);
    entries.push({
      uid: `LENT_TX:${tx.id}`,
      entityId: tx.relatedEntityId || tx.id,
      kind: isGive ? 'LENT_OUT' : 'LENT_REPAYMENT',
      filterGroup: 'LOANS',
      date: tx.date,
      timeDisplay,
      timestamp: computeSortableTimestamp({
        date: tx.date,
        time: tx.time,
        createdAt: tx.createdAt,
        timestamp: tx.timestamp,
        id: tx.id,
      }),
      title: isGive ? `Lent Out (${locLabel})` : `Lent Recovered (${locLabel})`,
      subtitle: tx.description,
      reference: isGive ? 'Held Up Out' : 'Held Up Recovered',
      amount: tx.amount,
      amountTone: isGive ? 'outflow' : 'inflow',
      badgeLabel: isGive ? 'Lent Out' : 'Lent In',
      locationLabel: locLabel,
      notes: tx.description,
      searchText: `lent held up ${locLabel} ${tx.description}`.toLowerCase(),
      cashTx: tx,
    });
  }

  return sortRecordsNewestFirst(entries);
}

export function filterUnifiedRecords(
  entries: UnifiedRecordEntry[],
  tab: RecordsFilterTab,
  query?: string
): UnifiedRecordEntry[] {
  const cleanQuery = (query || '').trim().toLowerCase();
  return entries.filter((entry) => {
    if (tab !== 'ALL' && entry.filterGroup !== tab) return false;
    if (cleanQuery && !entry.searchText.includes(cleanQuery)) return false;
    return true;
  });
}
