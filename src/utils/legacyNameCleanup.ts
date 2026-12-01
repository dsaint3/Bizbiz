import { BuyerContact, CashTransaction } from '../types';
import type { PersistedLedgerSnapshot } from './ledgerStorage';

export const LEGACY_FARMER_REPLACEMENT = 'Market Supplier';
export const LEGACY_BUYER_REPLACEMENT = 'Walk-in Cash';

const LEGACY_FARMER_TOKENS = new Set(['random', 'c']);
const LEGACY_BUYER_TOKENS = new Set(['random', 'r']);

export function isLegacyFarmerName(name?: string | null): boolean {
  if (typeof name !== 'string') return false;
  return LEGACY_FARMER_TOKENS.has(name.trim().toLowerCase());
}

export function isLegacyBuyerName(name?: string | null): boolean {
  if (typeof name !== 'string') return false;
  return LEGACY_BUYER_TOKENS.has(name.trim().toLowerCase());
}

export function normalizeLegacyFarmerName(name?: string | null): string {
  if (typeof name !== 'string') return '';
  return isLegacyFarmerName(name) ? LEGACY_FARMER_REPLACEMENT : name;
}

export function normalizeLegacyBuyerName(name?: string | null): string {
  if (typeof name !== 'string') return '';
  return isLegacyBuyerName(name) ? LEGACY_BUYER_REPLACEMENT : name;
}

export function normalizeLotLabelFarmer(lotLabel?: string | null): string {
  if (typeof lotLabel !== 'string') return '';
  const separator = ' · ';
  const sepIndex = lotLabel.lastIndexOf(separator);
  if (sepIndex === -1) return lotLabel;

  const prefix = lotLabel.slice(0, sepIndex);
  const farmerPart = lotLabel.slice(sepIndex + separator.length);
  if (isLegacyFarmerName(farmerPart)) {
    return `${prefix}${separator}${LEGACY_FARMER_REPLACEMENT}`;
  }
  return lotLabel;
}

function normalizeCashTxDescription(tx: CashTransaction): CashTransaction {
  if (typeof tx.description !== 'string' || !tx.description) return tx;

  let nextDesc = tx.description;

  if (tx.type === 'FARMER_PAYOUT') {
    nextDesc = nextDesc.replace(
      /\b(to|for)\s+(random|c)(?=\s*\(|\s+for\b|\s+on\b|\s*$)/gi,
      (_m, prep: string) => `${prep} ${LEGACY_FARMER_REPLACEMENT}`
    );
  } else if (tx.type === 'BUYER_CASH_SALE' || tx.type === 'CREDIT_COLLECTION') {
    nextDesc = nextDesc.replace(
      /\b(from)\s+(random|r)(?=\s+for\b|\s*\(|\s*$)/gi,
      (_m, prep: string) => `${prep} ${LEGACY_BUYER_REPLACEMENT}`
    );
  }

  return nextDesc === tx.description ? tx : { ...tx, description: nextDesc };
}

function normalizeAndMergeBuyerContacts(contacts: BuyerContact[]): BuyerContact[] {
  const result: BuyerContact[] = [];
  let mergedWalkInIndex = -1;

  for (const contact of contacts) {
    const normalizedName = normalizeLegacyBuyerName(contact.name);
    const key = normalizedName.trim().toLowerCase();

    if (key === LEGACY_BUYER_REPLACEMENT.toLowerCase()) {
      const normalizedContact: BuyerContact =
        normalizedName === contact.name ? contact : { ...contact, name: normalizedName };

      if (mergedWalkInIndex === -1) {
        mergedWalkInIndex = result.length;
        result.push(normalizedContact);
      } else {
        const existing = result[mergedWalkInIndex];
        const existingPhone = existing.phone && existing.phone !== 'Not provided' ? existing.phone : '';
        const candidatePhone =
          normalizedContact.phone && normalizedContact.phone !== 'Not provided'
            ? normalizedContact.phone
            : '';
        const mergedPhone = existingPhone || candidatePhone || existing.phone || normalizedContact.phone || '';
        const mergedTown = existing.town || normalizedContact.town;
        const mergedNotes = existing.notes || normalizedContact.notes;
        const earlierCreatedAt =
          existing.createdAt && normalizedContact.createdAt
            ? existing.createdAt <= normalizedContact.createdAt
              ? existing.createdAt
              : normalizedContact.createdAt
            : existing.createdAt || normalizedContact.createdAt;

        result[mergedWalkInIndex] = {
          ...existing,
          phone: mergedPhone,
          town: mergedTown,
          notes: mergedNotes,
          createdAt: earlierCreatedAt,
        };
      }
      continue;
    }

    result.push(
      normalizedName === contact.name ? contact : { ...contact, name: normalizedName }
    );
  }

  return result;
}

export function normalizeLegacyNamesInSnapshot(
  snapshot: PersistedLedgerSnapshot
): PersistedLedgerSnapshot {
  const farmerPurchases = (snapshot.farmerPurchases || []).map((purchase) => {
    const nextFarmer = normalizeLegacyFarmerName(purchase.farmerName);
    return nextFarmer === purchase.farmerName
      ? purchase
      : { ...purchase, farmerName: nextFarmer };
  });

  const stockLots = (snapshot.stockLots || []).map((lot) => {
    const nextFarmer = normalizeLegacyFarmerName(lot.farmerName);
    return nextFarmer === lot.farmerName ? lot : { ...lot, farmerName: nextFarmer };
  });

  const buyerSales = (snapshot.buyerSales || []).map((sale) => {
    const nextBuyer = normalizeLegacyBuyerName(sale.buyerName);
    let itemsChanged = false;
    const nextItems = sale.items?.map((item) => {
      if (!item.lotAllocations || item.lotAllocations.length === 0) return item;
      let allocChanged = false;
      const nextAllocs = item.lotAllocations.map((alloc) => {
        const nextLabel = normalizeLotLabelFarmer(alloc.lotLabel);
        if (nextLabel !== alloc.lotLabel) {
          allocChanged = true;
          return { ...alloc, lotLabel: nextLabel };
        }
        return alloc;
      });
      if (allocChanged) {
        itemsChanged = true;
        return { ...item, lotAllocations: nextAllocs };
      }
      return item;
    });

    if (nextBuyer === sale.buyerName && !itemsChanged) return sale;
    return {
      ...sale,
      buyerName: nextBuyer,
      ...(itemsChanged ? { items: nextItems } : {}),
    };
  });

  const buyerContacts = normalizeAndMergeBuyerContacts(snapshot.buyerContacts || []);
  const cashTransactions = (snapshot.cashTransactions || []).map(normalizeCashTxDescription);

  return {
    ...snapshot,
    farmerPurchases,
    stockLots,
    buyerSales,
    buyerContacts,
    cashTransactions,
  };
}
