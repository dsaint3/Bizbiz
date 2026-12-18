import {
  AuditMoneyLocation,
  BuyerAdvanceCashByLocation,
  LoanCashByLocation,
  LocationHistorySourceType,
  MoneyLocation,
  MoneyLocationHistoryEntry,
} from '../types';
import {
  ALL_MONEY_LOCATIONS,
  formatRupees,
  getLocationSplitBreakdown,
  roundMoney,
} from './treasuryMath';

export const ALL_AUDIT_MONEY_LOCATIONS: AuditMoneyLocation[] = [
  'DRAWER',
  'BANK',
  'WALLET',
  'HELD_UP',
];

export const AUDIT_LOCATION_LABELS: Record<AuditMoneyLocation, string> = {
  DRAWER: 'Drawer',
  BANK: 'Bank Account',
  WALLET: 'Wallet',
  HELD_UP: 'Held Up',
};

export interface LocationBucketSnapshot {
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  heldUpBalance: number;
  loanCashByLocation: LoanCashByLocation;
  buyerAdvanceCashByLocation: BuyerAdvanceCashByLocation;
}

export interface LocationSplitSnapshot {
  total: number;
  ownCash: number;
  loanMoney: number;
  buyerAdvance: number;
}

export function captureBucketSnapshot(state: {
  drawerCash: number;
  bankBalance: number;
  walletBalance: number;
  heldUpBalance: number;
  loanCashByLocation?: Partial<LoanCashByLocation>;
  buyerAdvanceCashByLocation?: Partial<BuyerAdvanceCashByLocation>;
}): LocationBucketSnapshot {
  const balances = {
    DRAWER: roundMoney(state.drawerCash || 0),
    BANK: roundMoney(state.bankBalance || 0),
    WALLET: roundMoney(state.walletBalance || 0),
  };
  const split = getLocationSplitBreakdown(
    balances,
    state.loanCashByLocation,
    state.buyerAdvanceCashByLocation
  );
  return {
    drawerCash: balances.DRAWER,
    bankBalance: balances.BANK,
    walletBalance: balances.WALLET,
    heldUpBalance: roundMoney(Math.max(0, state.heldUpBalance || 0)),
    loanCashByLocation: split.loanCash,
    buyerAdvanceCashByLocation: split.advanceCash,
  };
}

export function getAuditLocationSplit(
  snapshot: LocationBucketSnapshot,
  location: AuditMoneyLocation
): LocationSplitSnapshot {
  if (location === 'HELD_UP') {
    const held = roundMoney(Math.max(0, snapshot.heldUpBalance || 0));
    return {
      total: held,
      ownCash: 0,
      loanMoney: 0,
      buyerAdvance: 0,
    };
  }

  const total =
    location === 'DRAWER'
      ? roundMoney(snapshot.drawerCash || 0)
      : location === 'BANK'
      ? roundMoney(snapshot.bankBalance || 0)
      : roundMoney(snapshot.walletBalance || 0);

  const split = getLocationSplitBreakdown(
    {
      DRAWER: snapshot.drawerCash,
      BANK: snapshot.bankBalance,
      WALLET: snapshot.walletBalance,
    },
    snapshot.loanCashByLocation,
    snapshot.buyerAdvanceCashByLocation
  );

  return {
    total,
    ownCash: split.ownCash[location],
    loanMoney: split.loanCash[location],
    buyerAdvance: split.advanceCash[location],
  };
}

export function formatSignedRupees(amount: number): string {
  const rounded = roundMoney(amount);
  if (Math.abs(rounded) < 0.005) return 'Rs. 0';
  const sign = rounded > 0 ? '+' : '-';
  return `${sign}${formatRupees(Math.abs(rounded))}`;
}

export function buildCashSplitSummary(input: {
  location: AuditMoneyLocation;
  actionType?: LocationHistorySourceType;
  ownCashDelta: number;
  loanMoneyDelta: number;
  buyerAdvanceDelta: number;
}): string {
  if (input.location === 'HELD_UP') {
    if (input.actionType === 'HELD_UP_WRITE_OFF') {
      return 'Held-Up Write-Off · No Cash Added';
    }
    return 'Lent Out (Held Up)';
  }
  const parts: string[] = [];
  if (Math.abs(input.ownCashDelta) >= 0.01) {
    parts.push(`Own Cash: ${formatSignedRupees(input.ownCashDelta)}`);
  }
  if (Math.abs(input.loanMoneyDelta) >= 0.01) {
    parts.push(`Loan Money: ${formatSignedRupees(input.loanMoneyDelta)}`);
  }
  if (Math.abs(input.buyerAdvanceDelta) >= 0.01) {
    parts.push(`Buyer Advance: ${formatSignedRupees(input.buyerAdvanceDelta)}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'No Split Change';
}

export interface LocationHistoryTransitionMeta {
  actionType: LocationHistorySourceType;
  actionLabel: string;
  description: string;
  linkedId?: string;
  linkedLabel?: string;
  timestamp?: number;
  createdAt?: string;
  date?: string;
  time?: string;
  isEdit?: boolean;
  normalDirection?: 'INFLOW' | 'OUTFLOW';
  isTransfer?: boolean;
  perLocationActionType?: Partial<Record<AuditMoneyLocation, LocationHistorySourceType>>;
  perLocationActionLabel?: Partial<Record<AuditMoneyLocation, string>>;
  perLocationDescription?: Partial<Record<AuditMoneyLocation, string>>;
}

function getDefaultDateAndTime(ts: number): { date: string; time: string; createdAt: string } {
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return {
    date: `${yyyy}-${mm}-${dd}`,
    time: `${hh}:${min}`,
    createdAt: d.toISOString(),
  };
}

export function diffBucketSnapshotsToHistoryEntries(
  before: LocationBucketSnapshot,
  after: LocationBucketSnapshot,
  meta: LocationHistoryTransitionMeta
): MoneyLocationHistoryEntry[] {
  const baseTs = typeof meta.timestamp === 'number' && Number.isFinite(meta.timestamp) ? meta.timestamp : Date.now();
  const defaults = getDefaultDateAndTime(baseTs);
  const date = meta.date?.trim() || defaults.date;
  const time = meta.time?.trim() || defaults.time;
  const createdAt = meta.createdAt || defaults.createdAt;

  const entries: MoneyLocationHistoryEntry[] = [];

  ALL_AUDIT_MONEY_LOCATIONS.forEach((loc, idx) => {
    const bSplit = getAuditLocationSplit(before, loc);
    const aSplit = getAuditLocationSplit(after, loc);

    const amountDelta = roundMoney(aSplit.total - bSplit.total);
    const ownCashDelta = roundMoney(aSplit.ownCash - bSplit.ownCash);
    const loanMoneyDelta = roundMoney(aSplit.loanMoney - bSplit.loanMoney);
    const buyerAdvanceDelta = roundMoney(aSplit.buyerAdvance - bSplit.buyerAdvance);

    const hasChange =
      Math.abs(amountDelta) >= 0.005 ||
      Math.abs(ownCashDelta) >= 0.005 ||
      Math.abs(loanMoneyDelta) >= 0.005 ||
      Math.abs(buyerAdvanceDelta) >= 0.005;

    if (!hasChange) return;

    let resolvedType: LocationHistorySourceType =
      meta.perLocationActionType?.[loc] ?? meta.actionType;
    let resolvedLabel = meta.perLocationActionLabel?.[loc] ?? meta.actionLabel;
    const resolvedDesc = meta.perLocationDescription?.[loc] ?? meta.description;

    if (meta.isTransfer && !meta.perLocationActionType?.[loc] && !meta.isEdit) {
      if (amountDelta < 0) {
        resolvedType = 'TRANSFER_OUT';
        resolvedLabel = meta.perLocationActionLabel?.[loc] || 'Transfer Sent';
      } else if (amountDelta > 0) {
        resolvedType = 'TRANSFER_IN';
        resolvedLabel = meta.perLocationActionLabel?.[loc] || 'Transfer Received';
      }
    } else if (meta.isEdit && !meta.perLocationActionLabel?.[loc]) {
      const reversedOutflow = meta.normalDirection === 'OUTFLOW' && amountDelta > 0;
      const reversedInflow = meta.normalDirection === 'INFLOW' && amountDelta < 0;
      if (reversedOutflow || reversedInflow) {
        resolvedLabel = `Edit Reversal · ${meta.actionLabel}`;
      }
    }

    const cashSplitSummary = buildCashSplitSummary({
      location: loc,
      actionType: resolvedType,
      ownCashDelta,
      loanMoneyDelta,
      buyerAdvanceDelta,
    });

    entries.push({
      id: `mlh-${baseTs}-${idx}-${loc}`,
      timestamp: baseTs,
      createdAt,
      date,
      time,
      location: loc,
      actionType: resolvedType,
      actionLabel: resolvedLabel,
      linkedId: meta.linkedId,
      linkedLabel: meta.linkedLabel,
      description: resolvedDesc,
      amountDelta,
      balanceBefore: bSplit.total,
      balanceAfter: aSplit.total,
      ...(loc !== 'HELD_UP'
        ? {
            ownCashDelta,
            loanMoneyDelta,
            buyerAdvanceDelta,
            ownCashBefore: bSplit.ownCash,
            ownCashAfter: aSplit.ownCash,
            loanMoneyBefore: bSplit.loanMoney,
            loanMoneyAfter: aSplit.loanMoney,
            buyerAdvanceBefore: bSplit.buyerAdvance,
            buyerAdvanceAfter: aSplit.buyerAdvance,
          }
        : {}),
      cashSplitSummary,
    });
  });

  return entries;
}

export type LocationHistoryDirectionFilter = 'ALL' | 'INFLOW' | 'OUTFLOW';

export type LocationHistoryCategoryFilter =
  | 'ALL'
  | 'PURCHASES'
  | 'SALES'
  | 'EXPENSES'
  | 'TRANSFERS'
  | 'LOANS'
  | 'CAPITAL'
  | 'ADVANCES'
  | 'OVERRIDES_RESETS';

const CATEGORY_MAP: Record<LocationHistorySourceType, Exclude<LocationHistoryCategoryFilter, 'ALL'>> = {
  PURCHASE: 'PURCHASES',
  PURCHASE_BILL: 'PURCHASES',
  PURCHASE_EDIT: 'PURCHASES',
  PURCHASE_DELETE: 'PURCHASES',
  FARMER_SETTLEMENT: 'PURCHASES',
  OPENING_PAYABLE_DELETE: 'PURCHASES',
  DEV_STOCK_PURCHASE: 'PURCHASES',
  SALE: 'SALES',
  SALE_EDIT: 'SALES',
  SALE_DELETE: 'SALES',
  CREDIT_COLLECTION: 'SALES',
  OPENING_CREDIT_DELETE: 'SALES',
  EXPENSE: 'EXPENSES',
  SPOILAGE_DISPOSAL_FEE: 'EXPENSES',
  EXPENSE_EDIT: 'EXPENSES',
  EXPENSE_DELETE: 'EXPENSES',
  TRANSFER_OUT: 'TRANSFERS',
  TRANSFER_IN: 'TRANSFERS',
  TRANSFER_EDIT: 'TRANSFERS',
  TRANSFER_DELETE: 'TRANSFERS',
  LOAN_ALLOCATION: 'LOANS',
  LOAN_REPAYMENT: 'LOANS',
  LOAN_EDIT: 'LOANS',
  LOAN_DELETE: 'LOANS',
  LENT_OUT: 'LOANS',
  LENT_RECOVERY: 'LOANS',
  LENT_DELETE: 'LOANS',
  HELD_UP_WRITE_OFF: 'LOANS',
  CAPITAL_IN: 'CAPITAL',
  CAPITAL_IN_EDIT: 'CAPITAL',
  CAPITAL_IN_DELETE: 'CAPITAL',
  CAPITAL_OUT: 'CAPITAL',
  CAPITAL_OUT_EDIT: 'CAPITAL',
  CAPITAL_OUT_DELETE: 'CAPITAL',
  PROFIT_PAYOUT: 'CAPITAL',
  PROFIT_PAYOUT_EDIT: 'CAPITAL',
  PROFIT_PAYOUT_DELETE: 'CAPITAL',
  BUYER_ADVANCE_IN: 'ADVANCES',
  BUYER_ADVANCE_EDIT: 'ADVANCES',
  BUYER_ADVANCE_DELETE: 'ADVANCES',
  MANUAL_OVERRIDE: 'OVERRIDES_RESETS',
  DEMO_RESET: 'OVERRIDES_RESETS',
  FULL_RESET: 'OVERRIDES_RESETS',
};

export function getLocationHistoryCategory(
  actionType: LocationHistorySourceType
): Exclude<LocationHistoryCategoryFilter, 'ALL'> {
  return CATEGORY_MAP[actionType] || 'OVERRIDES_RESETS';
}

export function sortLocationHistoryNewestFirst(
  entries: MoneyLocationHistoryEntry[]
): MoneyLocationHistoryEntry[] {
  return [...entries].sort((a, b) => {
    if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
    return b.id.localeCompare(a.id);
  });
}

export function filterLocationHistory(
  entries: MoneyLocationHistoryEntry[],
  filters: {
    location?: AuditMoneyLocation | 'ALL';
    direction?: LocationHistoryDirectionFilter;
    category?: LocationHistoryCategoryFilter;
    searchQuery?: string;
  }
): MoneyLocationHistoryEntry[] {
  const loc = filters.location ?? 'ALL';
  const dir = filters.direction ?? 'ALL';
  const cat = filters.category ?? 'ALL';
  const q = (filters.searchQuery || '').trim().toLowerCase();

  const filtered = entries.filter((entry) => {
    if (loc !== 'ALL' && entry.location !== loc) return false;
    if (dir === 'INFLOW' && entry.amountDelta <= 0) return false;
    if (dir === 'OUTFLOW' && entry.amountDelta >= 0) return false;
    if (cat !== 'ALL' && getLocationHistoryCategory(entry.actionType) !== cat) return false;
    if (q) {
      const hay = [
        AUDIT_LOCATION_LABELS[entry.location],
        entry.actionLabel,
        entry.actionType,
        entry.linkedId || '',
        entry.linkedLabel || '',
        entry.description,
        entry.cashSplitSummary || '',
        entry.date,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return sortLocationHistoryNewestFirst(filtered);
}

export function summarizeLocationHistoryStats(
  entries: MoneyLocationHistoryEntry[]
): {
  count: number;
  totalInflow: number;
  totalOutflow: number;
  netDelta: number;
} {
  let totalInflow = 0;
  let totalOutflow = 0;
  let netDelta = 0;
  for (const e of entries) {
    if (e.amountDelta > 0) totalInflow = roundMoney(totalInflow + e.amountDelta);
    if (e.amountDelta < 0) totalOutflow = roundMoney(totalOutflow + Math.abs(e.amountDelta));
    netDelta = roundMoney(netDelta + e.amountDelta);
  }
  return {
    count: entries.length,
    totalInflow,
    totalOutflow,
    netDelta,
  };
}

export function formatLocationHistoryAsText(
  entries: MoneyLocationHistoryEntry[],
  headerLabel: string = 'All Money Locations'
): string {
  const ordered = sortLocationHistoryNewestFirst(entries);
  const stats = summarizeLocationHistoryStats(ordered);
  const lines: string[] = [
    `CHILLI LEDGER — MONEY LOCATION HISTORY (${headerLabel.toUpperCase()})`,
    `Entries: ${stats.count} | Inflows: +${formatRupees(stats.totalInflow)} | Outflows: -${formatRupees(stats.totalOutflow)} | Net: ${formatSignedRupees(stats.netDelta)}`,
    '------------------------------------------------------------------------',
  ];

  if (ordered.length === 0) {
    lines.push('No location history records match the active filter.');
    return lines.join('\n');
  }

  for (const e of ordered) {
    const locLabel = AUDIT_LOCATION_LABELS[e.location];
    const linked = e.linkedLabel || e.linkedId ? ` [${e.linkedLabel || e.linkedId}]` : '';
    const splitText = e.cashSplitSummary ? ` | Split: ${e.cashSplitSummary}` : '';
    lines.push(
      `${e.date} ${e.time} | ${locLabel} | ${e.actionLabel}${linked} | ${formatSignedRupees(
        e.amountDelta
      )} | ${formatRupees(e.balanceBefore)} -> ${formatRupees(e.balanceAfter)}${splitText}`
    );
    if (e.description) {
      lines.push(`  Note: ${e.description}`);
    }
  }

  return lines.join('\n');
}

export function exportLocationHistoryJsonString(
  entries: MoneyLocationHistoryEntry[],
  locationScope: AuditMoneyLocation | 'ALL' = 'ALL'
): string {
  const ordered = sortLocationHistoryNewestFirst(entries);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      locationScope,
      count: ordered.length,
      summary: summarizeLocationHistoryStats(ordered),
      entries: ordered,
    },
    null,
    2
  );
}

export function normalizeLocationHistoryEntries(
  raw: unknown
): MoneyLocationHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is MoneyLocationHistoryEntry =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof (item as MoneyLocationHistoryEntry).id === 'string' &&
          typeof (item as MoneyLocationHistoryEntry).location === 'string' &&
          typeof (item as MoneyLocationHistoryEntry).amountDelta === 'number' &&
          typeof (item as MoneyLocationHistoryEntry).balanceBefore === 'number' &&
          typeof (item as MoneyLocationHistoryEntry).balanceAfter === 'number'
      )
  );
}

export { ALL_MONEY_LOCATIONS };
