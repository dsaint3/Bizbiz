import { DailyProfitSummary, BuyerSale, FarmerPurchase, CashTransaction, BuyerSummary, ChiliVariety, ShrinkageLog } from '../types';
import { getLocalDateString, getSalePaymentTotals } from './tradingMath';

/**
 * Clean CSV field escaper handling commas, quotes, and newlines
 */
function escapeCSV(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Triggers a browser download of a CSV file
 */
export function downloadCSV(filename: string, csvRows: (string | number)[][]): void {
  const csvContent = '\uFEFF' + csvRows.map((row) => row.map(escapeCSV).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Export Daily Profits Ledger to CSV
 */
export function exportDailyProfitsCSV(profits: DailyProfitSummary[]): void {
  const headers = [
    'Date',
    'Sales Revenue (LKR)',
    'Cost of Goods Sold (LKR)',
    'Gross Profit (LKR)',
    'Total Expenses (LKR)',
    'Cash Expenses (LKR)',
    'Moisture/Shrinkage Loss (LKR)',
    'Credit Price Adj. (LKR)',
    'Net Daily Profit (LKR)',
    'Gross Margin %',
    'Total Bags Sold',
    'Total Net Weight Sold (kg)',
    'Sales Invoices Count',
    'Wanni Sold (kg)',
    'Wanni Revenue (LKR)',
    'Wanni Profit (LKR)',
    'MICH Sold (kg)',
    'MICH Revenue (LKR)',
    'MICH Profit (LKR)',
  ];

  const rows: (string | number)[][] = [headers];

  profits.forEach((p) => {
    const shrinkageLosses = p.shrinkageLosses ?? 0;
    const writeOffLosses = p.writeOffLosses ?? 0;
    const cashExpenses = p.cashExpenses ?? Math.max(0, p.operatingExpenses - shrinkageLosses - writeOffLosses);
    rows.push([
      p.date,
      p.salesRevenue,
      p.costOfGoodsSold,
      p.grossProfit,
      p.operatingExpenses,
      cashExpenses,
      shrinkageLosses,
      writeOffLosses,
      p.netDailyProfit,
      p.profitMarginPercent.toFixed(1) + '%',
      p.totalBagsSold,
      p.totalKgSold,
      p.salesCount,
      p.varietyBreakdown?.wanniKg || 0,
      p.varietyBreakdown?.wanniRevenue || 0,
      p.varietyBreakdown?.wanniProfit || 0,
      p.varietyBreakdown?.michKg || 0,
      p.varietyBreakdown?.michRevenue || 0,
      p.varietyBreakdown?.michProfit || 0,
    ]);
  });

  const today = getLocalDateString();
  downloadCSV(`chilli-daily-profits-report-${today}.csv`, rows);
}

/**
 * Export Buyer Sales & Invoices to CSV
 */
export function exportBuyerSalesCSV(sales: BuyerSale[]): void {
  const headers = [
    'Invoice No',
    'Date',
    'Buyer Name',
    'Buyer Phone',
    'Varieties Traded',
    'Total Bags',
    'Total Net Weight (kg)',
    'Average Selling Rate / kg (LKR)',
    'Total Invoice Amount (LKR)',
    'Gross Profit (LKR)',
    'Cash Received on Spot (LKR)',
    'Remaining Credit Balance (LKR)',
    'Payment Due Date',
    'Payment Status',
    'Notes',
  ];

  const rows: (string | number)[][] = [headers];

  sales.forEach((s) => {
    const varietyList = s.items?.length
      ? s.items.map((it) => `${it.varietyName} (${it.netWeightKg}kg @ Rs.${it.ratePerKg})`).join(' + ')
      : `${s.varietyName} (${s.netWeightKg}kg @ Rs.${s.ratePerKg})`;

    const avgRate = s.netWeightKg > 0 ? (s.totalAmount / s.netWeightKg).toFixed(1) : s.ratePerKg;

    rows.push([
      s.invoiceNo,
      s.date,
      s.buyerName,
      s.buyerPhone,
      varietyList,
      s.bagsCount,
      s.netWeightKg,
      avgRate,
      s.totalAmount,
      s.grossProfit,
      s.cashReceivedNow,
      s.creditAmount,
      s.dueDate,
      s.status,
      s.notes || '',
    ]);
  });

  const today = getLocalDateString();
  downloadCSV(`chilli-buyer-sales-ledger-${today}.csv`, rows);
}

/**
 * Export Farmer Purchases & Scale Tickets to CSV (including Pay Later)
 */
export function exportFarmerPurchasesCSV(purchases: FarmerPurchase[]): void {
  const headers = [
    'Scale Voucher No',
    'Date',
    'Farmer Name',
    'Phone',
    'Village / Farm Location',
    'Chilli Variety',
    'Bags Count',
    'Gross Scale Weight (kg)',
    'Tare per Bag (kg)',
    'Net Weight (kg)',
    'Purchase Rate / kg (LKR)',
    'Total Gross Value (LKR)',
    'Labor / Unloading Fee (LKR)',
    'Scale Platform Fee (LKR)',
    'Cash Paid Now (LKR)',
    'Pay Later Owed (LKR)',
    'Payment Status',
    'Payment Due Date',
    'Settled Date',
    'Notes',
  ];

  const rows: (string | number)[][] = [headers];

  purchases.forEach((p) => {
    rows.push([
      p.invoiceNo,
      p.date,
      p.farmerName,
      p.phone,
      p.village,
      p.varietyName,
      p.bagsCount,
      p.grossWeightKg,
      p.tarePerBagKg,
      p.netWeightKg,
      p.ratePerKg,
      p.totalGrossAmount,
      p.unloadingLaborFee,
      p.weighScaleFee,
      p.netCashPaidToFarmer,
      p.unpaidPayableToFarmer || 0,
      p.paymentStatus || 'PAID',
      p.paymentDueDate || '',
      p.paymentSettledDate || '',
      p.notes || '',
    ]);
  });

  const today = getLocalDateString();
  downloadCSV(`chilli-farmer-purchases-${today}.csv`, rows);
}

/**
 * Export Outstanding Buyer Credits & Aging to CSV
 */
export function exportBuyerCreditsCSV(sales: BuyerSale[]): void {
  const headers = [
    'Invoice No',
    'Sale Date',
    'Buyer Name',
    'Buyer Phone',
    'Variety / Description',
    'Bags',
    'Net Weight (kg)',
    'Total Invoice (LKR)',
    'Amount Collected (LKR)',
    'Price Adjustment / Write-Off (LKR)',
    'Outstanding Credit Due (LKR)',
    'Expected Due Date',
    'Days Elapsed',
    'Credit Aging Category',
    'Payment Status',
  ];

  const rows: (string | number)[][] = [headers];
  const now = new Date();

  sales
    .filter((s) => {
      const { remainingCredit, writeOffAmount } = getSalePaymentTotals(s);
      return s.creditAmount > 0 || remainingCredit > 0 || writeOffAmount > 0;
    })
    .forEach((s) => {
      const saleDate = new Date(s.date);
      const diffDays = Math.max(0, Math.floor((now.getTime() - saleDate.getTime()) / (1000 * 3600 * 24)));

      let agingCategory = 'Current (1-3 Days)';
      if (diffDays >= 8) agingCategory = 'Severe Overdue (>7 Days)';
      else if (diffDays >= 4) agingCategory = 'Warning (4-7 Days)';

      const { totalPaid, advanceApplied, writeOffAmount, remainingCredit } = getSalePaymentTotals(s);
      const totalSettledCashAndAdvance = totalPaid + advanceApplied;

      rows.push([
        s.invoiceNo,
        s.date,
        s.buyerName,
        s.buyerPhone,
        s.varietyName,
        s.bagsCount,
        s.netWeightKg,
        s.totalAmount,
        totalSettledCashAndAdvance,
        writeOffAmount,
        remainingCredit,
        s.dueDate,
        diffDays,
        agingCategory,
        remainingCredit <= 0 ? 'PAID' : s.status,
      ]);
    });

  const today = getLocalDateString();
  downloadCSV(`chilli-buyer-credits-aging-${today}.csv`, rows);
}

/**
 * Export Wholesale Buyers Contact Directory to CSV
 */
export function exportBuyersDirectoryCSV(buyers: BuyerSummary[]): void {
  const headers = [
    'Buyer / Business Name',
    'Phone Number',
    'Market / Town Location',
    'Total Orders Count',
    'Total Sacks Bought',
    'Total Net Weight Bought (kg)',
    'Total Amount Billed (LKR)',
    'Total Payments Made (LKR)',
    'Current Outstanding Debt (LKR)',
    'Debt Status',
    'Last Trade Date',
    'Preferred Varieties',
    'Notes',
  ];

  const rows: (string | number)[][] = [headers];

  buyers.forEach((b) => {
    rows.push([
      b.name,
      b.phone,
      b.town || 'Not Specified',
      b.totalOrders,
      b.totalBagsBought,
      b.totalKgBought,
      b.totalAmountBilled,
      b.totalPaid,
      b.outstandingBalance,
      b.outstandingBalance > 0 ? 'HAS CREDIT DUE' : 'CLEAR / DEBT-FREE',
      b.lastSaleDate || 'None',
      (b.preferredVarieties || []).join(', '),
      b.notes || '',
    ]);
  });

  const today = getLocalDateString();
  downloadCSV(`chilli-wholesale-buyers-directory-${today}.csv`, rows);
}

/**
 * Export Cash Register Transactions to CSV
 */
export function exportCashRegisterCSV(transactions: CashTransaction[]): void {
  const headers = [
    'Date',
    'Time',
    'Transaction Type',
    'Category',
    'Amount (LKR)',
    'Account / Method',
    'Description / Memo',
  ];

  const rows: (string | number)[][] = [headers];

  transactions.forEach((tx) => {
    rows.push([
      tx.date,
      tx.time,
      tx.type,
      tx.category,
      tx.amount,
      tx.paymentMode === 'CASH_DRAWER'
        ? 'Shop Cash Drawer'
        : tx.paymentMode === 'WALLET'
        ? 'Wallet'
        : 'Bank Account / Transfer',
      tx.description,
    ]);
  });

  const today = getLocalDateString();
  downloadCSV(`chilli-cash-register-ledger-${today}.csv`, rows);
}

/**
 * Export Warehouse Stock & Shrinkage to CSV
 */
export function exportWarehouseStockCSV(varieties: ChiliVariety[], shrinkage: ShrinkageLog[]): void {
  const headers = [
    'Record Type',
    'Variety Name',
    'Grade',
    'Bags / Sacks',
    'Net Weight (kg)',
    'Average Cost Basis / kg (LKR)',
    'Benchmark Market Rate (LKR)',
    'Total Valuation (LKR)',
    'Date / Reason',
    'Notes',
  ];

  const rows: (string | number)[][] = [headers];

  // Stock rows
  varieties.forEach((v) => {
    rows.push([
      'CURRENT STOCK',
      v.name,
      v.grade,
      v.bagsInStock,
      v.netKgInStock,
      v.avgCostPerKg,
      v.benchmarkMarketRate,
      v.netKgInStock * v.avgCostPerKg,
      'Active Warehouse Inventory',
      v.description || '',
    ]);
  });

  // Shrinkage rows
  shrinkage.forEach((s) => {
    rows.push([
      'SHRINKAGE LOG',
      s.varietyName,
      'Moisture / Handling Loss',
      0,
      s.lostKg,
      0,
      0,
      s.estimatedCostLoss,
      `${s.date} (${s.reason})`,
      s.notes || '',
    ]);
  });

  const today = getLocalDateString();
  downloadCSV(`chilli-warehouse-stock-inventory-${today}.csv`, rows);
}
