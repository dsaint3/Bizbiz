import { BuyerSale, ChiliVariety, ShrinkageLog, StockLot } from '../types';
import { formatWeight, summarizeVarietyStockFromLots } from './tradingMath';

function roundWeight3(val: number): number {
  return Number.isFinite(val) ? Math.round(val * 1000) / 1000 : 0;
}

export interface DeleteStockBatchResult {
  success: boolean;
  message: string;
  deletedWeightKg: number;
  hadPriorUsage: boolean;
  nextStockLots: StockLot[];
  nextVarieties: ChiliVariety[];
}

/**
 * Deletes an active stock batch from warehouse inventory cleanly inside Developer Mode
 * without modifying cash buckets, loans, farmer purchases, buyer sales, or profit counters.
 *
 * If partial kilos from this batch were already sold or written off, the sold/used slice
 * (`initialWeightKg - remainingWeightKg`) is preserved as a closed 0-kg historical lot so
 * past sales, FIFO references, and profit history stay intact while remaining stock becomes 0.
 */
export function deleteStockBatchSafely(input: {
  lotId: string;
  stockLots: StockLot[];
  varieties: ChiliVariety[];
  buyerSales: BuyerSale[];
  shrinkageLogs: ShrinkageLog[];
}): DeleteStockBatchResult {
  const target = input.stockLots.find((l) => l.id === input.lotId);
  if (!target) {
    return {
      success: false,
      message: 'Stock batch not found.',
      deletedWeightKg: 0,
      hadPriorUsage: false,
      nextStockLots: input.stockLots,
      nextVarieties: input.varieties,
    };
  }

  const remainingKg = roundWeight3(Math.max(0, Number(target.remainingWeightKg) || 0));
  const initialKg = roundWeight3(Math.max(0, Number(target.initialWeightKg) || 0));
  const usedKg = roundWeight3(Math.max(0, initialKg - remainingKg));
  const usedBags = Math.max(
    0,
    Math.round((Number(target.initialBags) || 0) - (Number(target.remainingBags) || 0))
  );

  const isReferencedInSales = input.buyerSales.some((sale) =>
    (sale.items || []).some((item) =>
      (item.lotAllocations || []).some((alloc) => alloc.lotId === target.id)
    )
  );
  const isReferencedInShrinkage = input.shrinkageLogs.some((log) =>
    (log.lotIds || []).includes(target.id)
  );

  const hadPriorUsage = usedKg > 0.0005 || isReferencedInSales || isReferencedInShrinkage;

  const nextStockLots =
    hadPriorUsage && usedKg > 0.0005
      ? input.stockLots.map((lot) =>
          lot.id === target.id
            ? {
                ...lot,
                initialWeightKg: usedKg,
                initialBags: usedBags,
                remainingWeightKg: 0,
                remainingBags: 0,
              }
            : lot
        )
      : input.stockLots.filter((lot) => lot.id !== target.id);

  const nextVarieties = input.varieties.map((v) =>
    summarizeVarietyStockFromLots(v, nextStockLots)
  );

  const weightLabel = formatWeight(remainingKg);
  const usageNote =
    hadPriorUsage && usedKg > 0.0005
      ? ` Prior sold/used slice (${formatWeight(usedKg)}) preserved cleanly in sales history.`
      : '';

  return {
    success: true,
    message: `Deleted ${weightLabel} of ${target.varietyName} (${target.invoiceNo}) from inventory. Cash buckets & profit counters untouched.${usageNote}`,
    deletedWeightKg: remainingKg,
    hadPriorUsage,
    nextStockLots,
    nextVarieties,
  };
}
