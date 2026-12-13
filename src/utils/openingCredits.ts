import { BuyerSale, FarmerPurchase } from '../types';
import { getLocalDateString } from './tradingMath';
import { roundMoney } from './treasuryMath';

function formatTime24(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function createOpeningBuyerCreditSale(input: {
  buyerName: string;
  amount: number;
  notes?: string;
  date?: string;
  now?: Date;
}): { success: boolean; message: string; sale?: BuyerSale } {
  const cleanName = (input.buyerName || '').trim();
  if (!cleanName) {
    return { success: false, message: 'Buyer name is required for an opening buyer credit.' };
  }

  const cleanAmount = roundMoney(Number(input.amount) || 0);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return { success: false, message: 'Amount owed (Rs.) must be greater than zero.' };
  }

  const nowDate = input.now || new Date();
  const baseTs = nowDate.getTime();
  const cleanDate = (input.date || '').trim() || getLocalDateString(nowDate);
  const timeLabel = formatTime24(nowDate);
  const cleanNotes = (input.notes || '').trim();
  const randSuffix = Math.floor(100 + Math.random() * 900);

  const sale: BuyerSale = {
    id: `sale-open-${baseTs}-${randSuffix}`,
    invoiceNo: `OBC-${cleanDate.replace(/-/g, '')}-${randSuffix}`,
    date: cleanDate,
    time: timeLabel,
    createdAt: nowDate.toISOString(),
    timestamp: baseTs,
    buyerName: cleanName,
    buyerPhone: 'Not provided',
    items: [],
    varietyId: '',
    varietyName: 'Opening Balance',
    bagsCount: 0,
    netWeightKg: 0,
    ratePerKg: 0,
    totalAmount: cleanAmount,
    costBasisPerKg: 0,
    grossProfit: 0,
    cashReceivedNow: 0,
    creditAmount: cleanAmount,
    dueDate: cleanDate,
    status: 'PENDING',
    paymentHistory: [],
    notes: cleanNotes || 'Opening buyer receivable balance (pre-reset)',
    isOpeningBaseline: true,
  };

  return {
    success: true,
    message: `Added opening buyer credit of Rs. ${cleanAmount.toLocaleString('en-LK')} for ${cleanName} (cash buckets untouched until collected).`,
    sale,
  };
}

export function createOpeningFarmerPayablePurchase(input: {
  farmerName: string;
  amount: number;
  notes?: string;
  date?: string;
  now?: Date;
}): { success: boolean; message: string; purchase?: FarmerPurchase } {
  const cleanName = (input.farmerName || '').trim();
  if (!cleanName) {
    return {
      success: false,
      message: 'Farmer / Supplier name is required for an opening payable.',
    };
  }

  const cleanAmount = roundMoney(Number(input.amount) || 0);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    return { success: false, message: 'Amount owed (Rs.) must be greater than zero.' };
  }

  const nowDate = input.now || new Date();
  const baseTs = nowDate.getTime();
  const cleanDate = (input.date || '').trim() || getLocalDateString(nowDate);
  const timeLabel = formatTime24(nowDate);
  const cleanNotes = (input.notes || '').trim();
  const randSuffix = Math.floor(100 + Math.random() * 900);

  const purchase: FarmerPurchase = {
    id: `pur-open-${baseTs}-${randSuffix}`,
    invoiceNo: `OFP-${cleanDate.replace(/-/g, '')}-${randSuffix}`,
    date: cleanDate,
    time: timeLabel,
    createdAt: nowDate.toISOString(),
    timestamp: baseTs,
    farmerName: cleanName,
    phone: '',
    village: '',
    varietyId: '',
    varietyName: 'Opening Balance',
    bagsCount: 0,
    grossWeightKg: 0,
    tarePerBagKg: 0,
    netWeightKg: 0,
    ratePerKg: 0,
    totalGrossAmount: cleanAmount,
    unloadingLaborFee: 0,
    weighScaleFee: 0,
    netCashPaidToFarmer: 0,
    paymentStatus: 'PAY_LATER',
    unpaidPayableToFarmer: cleanAmount,
    paymentDueDate: cleanDate,
    notes: cleanNotes || 'Opening supplier payable balance (pre-reset)',
    isOpeningBaseline: true,
  };

  return {
    success: true,
    message: `Added opening farmer payable of Rs. ${cleanAmount.toLocaleString('en-LK')} owed to ${cleanName} (cash buckets untouched until settled).`,
    purchase,
  };
}
