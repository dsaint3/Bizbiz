import React, { useState, useEffect } from 'react';
import {
  FarmerPurchase,
  BuyerSale,
  CashTransaction,
  MoneyTransfer,
  ShrinkageLog,
  ProfitPayout,
  MoneyLocation,
  LoanRecord,
  LoanMovement,
  BuyerAdvanceRecord,
} from '../types';
import { useChili } from '../context/ChiliContext';
import { formatCurrency, formatWeight, getSalePaymentTotals } from '../utils/tradingMath';
import { splitPurchasePayments, splitSalePayments } from '../utils/ledgerEdit';
import {
  ALL_MONEY_LOCATIONS,
  EXPENSE_CATEGORIES,
  MONEY_LOCATION_LABELS,
  channelToLocation,
  computeLoanCoveredPaymentSplit,
  getOwnCashAtLocation,
  locationToChannel,
  roundMoney,
} from '../utils/treasuryMath';
import { handleFocusCenterScroll } from '../utils/scrollHelpers';
import { X, AlertCircle, Pencil, Save, Banknote, Plus, Trash2 } from 'lucide-react';

export type EditableLedgerEntry =
  | { kind: 'PURCHASE'; purchase: FarmerPurchase }
  | { kind: 'SALE'; sale: BuyerSale }
  | { kind: 'OPERATING_EXPENSE'; expense: CashTransaction }
  | { kind: 'CAPITAL_IN'; capitalTx: CashTransaction }
  | { kind: 'CAPITAL_OUT'; capitalOutTx: CashTransaction }
  | { kind: 'BUYER_ADVANCE'; buyerAdvance: BuyerAdvanceRecord }
  | { kind: 'TRANSFER'; transfer: MoneyTransfer }
  | { kind: 'MOISTURE_LOSS'; shrinkage: ShrinkageLog }
  | { kind: 'PROFIT_PAYOUT'; payout: ProfitPayout }
  | { kind: 'LOAN'; loan: LoanRecord }
  | { kind: 'LOAN_MOVEMENT'; loanMovement: LoanMovement };

interface EditEntryModalProps {
  isOpen: boolean;
  entry: EditableLedgerEntry | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

interface EditableSaleLine {
  key: string;
  varietyId: string;
  netWeightKg: string;
  bagsCount: number | '';
  ratePerKg: string;
}

const SHRINKAGE_REASON_OPTIONS: Array<{ value: ShrinkageLog['reason']; label: string }> = [
  { value: 'DRYING_MOISTURE_LOSS', label: 'Drying / Moisture Loss' },
  { value: 'SPOILAGE_LOSS', label: 'Batch Spoilage' },
  { value: 'HANDLING_DAMAGE', label: 'Handling Damage' },
  { value: 'STORAGE_INSPECTION', label: 'Storage Shrinkage' },
];

const parseNum = (val: string): number => {
  const n = parseFloat(val);
  return Number.isFinite(n) ? n : 0;
};

export const EditEntryModal: React.FC<EditEntryModalProps> = ({
  isOpen,
  entry,
  onClose,
  onSaved,
}) => {
  const {
    varieties,
    cashTransactions,
    drawerCash,
    bankBalance,
    walletBalance,
    loanCashByLocation,
    buyerAdvanceCashByLocation,
    loanUsageSummary,
    updateFarmerPurchase,
    updateBuyerSale,
    updateCashExpense,
    updateCapitalDeposit,
    updateCapitalWithdrawal,
    updateBuyerAdvance,
    updateMoneyTransfer,
    updateShrinkageLog,
    updateProfitPayout,
    updateLoan,
    updateLoanMovement,
  } = useChili();

  // Shared fields
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Purchase state
  const [farmerName, setFarmerName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState('');
  const [purchaseVarietyId, setPurchaseVarietyId] = useState('');
  const [purchaseWeightKg, setPurchaseWeightKg] = useState<string>('');
  const [purchaseBags, setPurchaseBags] = useState<number | ''>('');
  const [purchaseRate, setPurchaseRate] = useState<string>('');
  const [laborFee, setLaborFee] = useState<string>('0');
  const [scaleFee, setScaleFee] = useState<string>('0');
  const [purchasePayType, setPurchasePayType] = useState<'FULL_CASH' | 'PAY_LATER' | 'SPLIT'>('FULL_CASH');
  const [purchaseCashPaid, setPurchaseCashPaid] = useState<string>('');
  const [purchasePayMode, setPurchasePayMode] = useState<'CASH_DRAWER' | 'BANK_UPI' | 'WALLET' | ''>('');
  const [purchaseCoverFromLoan, setPurchaseCoverFromLoan] = useState(false);
  const [purchasePayFullyFromLoan, setPurchasePayFullyFromLoan] = useState(false);
  const [purchaseDueDate, setPurchaseDueDate] = useState('');

  // Sale state
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [saleLines, setSaleLines] = useState<EditableSaleLine[]>([]);
  const [salePayType, setSalePayType] = useState<'FULL_CASH' | 'FULL_CREDIT' | 'SPLIT'>('FULL_CASH');
  const [saleCashPaid, setSaleCashPaid] = useState<string>('');
  const [salePayMode, setSalePayMode] = useState<'CASH' | 'BANK_UPI' | 'WALLET' | ''>('');
  const [saleDueDate, setSaleDueDate] = useState('');

  // Expense, Capital, Payout & Loan state
  const [txCategory, setTxCategory] = useState('');
  const [txAmount, setTxAmount] = useState<string>('');
  const [txLocation, setTxLocation] = useState<MoneyLocation>('DRAWER');
  const [loanLenderName, setLoanLenderName] = useState('');

  // Transfer state
  const [trfFrom, setTrfFrom] = useState<MoneyLocation>('DRAWER');
  const [trfTo, setTrfTo] = useState<MoneyLocation>('BANK');
  const [trfAmount, setTrfAmount] = useState<string>('');

  // Moisture Loss state
  const [shrinkLostKg, setShrinkLostKg] = useState<string>('');
  const [shrinkReason, setShrinkReason] = useState<ShrinkageLog['reason']>('DRYING_MOISTURE_LOSS');

  useEffect(() => {
    if (!isOpen || !entry) return;
    setError(null);

    if (entry.kind === 'PURCHASE') {
      const p = entry.purchase;
      setDate(p.date);
      setFarmerName(p.farmerName);
      setPhone(p.phone || '');
      setVillage(p.village || '');
      setPurchaseVarietyId(p.varietyId);
      setPurchaseWeightKg(String(p.netWeightKg));
      setPurchaseBags(p.bagsCount > 0 ? p.bagsCount : '');
      setPurchaseRate(String(p.ratePerKg));
      setLaborFee(String(p.unloadingLaborFee || 0));
      setScaleFee(String(p.weighScaleFee || 0));

      const pNet = Math.max(
        0,
        roundMoney(p.totalGrossAmount - (p.unloadingLaborFee || 0) - (p.weighScaleFee || 0))
      );
      const pSplit = splitPurchasePayments(p, cashTransactions);
      const pMaxUpfront = Math.max(0, roundMoney(pNet - pSplit.subsequentPaid));
      const unpaid = p.unpaidPayableToFarmer || 0;
      if (unpaid <= 0 && pSplit.upfrontPaid >= pMaxUpfront - 0.01) {
        setPurchasePayType('FULL_CASH');
      } else if (pSplit.upfrontPaid <= 0.01) {
        setPurchasePayType('PAY_LATER');
      } else {
        setPurchasePayType('SPLIT');
      }
      setPurchaseCashPaid(String(pSplit.upfrontPaid));
      setPurchaseCoverFromLoan(false);
      setPurchasePayFullyFromLoan(false);
      if (pSplit.upfrontPaymentMode) {
        setPurchasePayMode(pSplit.upfrontPaymentMode);
      } else {
        setPurchasePayMode('');
      }
      setPurchaseDueDate(p.paymentDueDate || p.date);
      setNotes(p.notes || '');
    } else if (entry.kind === 'SALE') {
      const s = entry.sale;
      setDate(s.date);
      setBuyerName(s.buyerName);
      setBuyerPhone(s.buyerPhone || '');

      const sourceItems =
        s.items && s.items.length > 0
          ? s.items
          : [
              {
                varietyId: s.varietyId,
                varietyName: s.varietyName,
                bagsCount: s.bagsCount,
                netWeightKg: s.netWeightKg,
                ratePerKg: s.ratePerKg,
                costBasisPerKg: s.costBasisPerKg,
                lineTotal: s.totalAmount,
                lineGrossProfit: s.grossProfit,
              },
            ];

      setSaleLines(
        sourceItems.map((it, idx) => ({
          key: `${s.id}-line-${idx}`,
          varietyId: it.varietyId,
          netWeightKg: String(it.netWeightKg),
          bagsCount: it.bagsCount > 0 ? it.bagsCount : '',
          ratePerKg: String(it.ratePerKg),
        }))
      );

      const sSplit = splitSalePayments(s, cashTransactions);
      const { remainingCredit } = getSalePaymentTotals(s);
      const sMaxUpfront = Math.max(0, roundMoney(s.totalAmount - sSplit.subsequentPaid));
      if (remainingCredit <= 0.01 && sSplit.upfrontPaid >= sMaxUpfront - 0.01) {
        setSalePayType('FULL_CASH');
      } else if (sSplit.upfrontPaid <= 0.01) {
        setSalePayType('FULL_CREDIT');
      } else {
        setSalePayType('SPLIT');
      }
      setSaleCashPaid(String(sSplit.upfrontPaid));
      if (sSplit.upfrontPaymentMode) {
        setSalePayMode(sSplit.upfrontPaymentMode);
      } else {
        setSalePayMode('');
      }
      setSaleDueDate(s.dueDate || s.date);
      setNotes(s.notes || '');
    } else if (entry.kind === 'OPERATING_EXPENSE') {
      setDate(entry.expense.date);
      setTxCategory(entry.expense.category || 'Food & Tea');
      setTxAmount(String(entry.expense.amount));
      setTxLocation(channelToLocation(entry.expense.paymentMode));
      setNotes(entry.expense.description || '');
    } else if (entry.kind === 'CAPITAL_IN') {
      setDate(entry.capitalTx.date);
      setTxCategory(entry.capitalTx.category || 'Capital Addition');
      setTxAmount(String(entry.capitalTx.amount));
      setTxLocation(channelToLocation(entry.capitalTx.paymentMode));
      setNotes(entry.capitalTx.description || '');
    } else if (entry.kind === 'CAPITAL_OUT') {
      setDate(entry.capitalOutTx.date);
      setTxCategory(entry.capitalOutTx.category || 'Capital Withdrawal');
      setTxAmount(String(entry.capitalOutTx.amount));
      setTxLocation(entry.capitalOutTx.fromLocation || channelToLocation(entry.capitalOutTx.paymentMode));
      setNotes(entry.capitalOutTx.description || '');
    } else if (entry.kind === 'BUYER_ADVANCE') {
      setDate(entry.buyerAdvance.date);
      setBuyerName(entry.buyerAdvance.buyerName);
      setBuyerPhone(entry.buyerAdvance.buyerPhone || '');
      setTxAmount(String(entry.buyerAdvance.originalAmount));
      setTxLocation(entry.buyerAdvance.location);
      setNotes(entry.buyerAdvance.notes || '');
    } else if (entry.kind === 'TRANSFER') {
      setDate(entry.transfer.date);
      setTrfFrom(entry.transfer.fromLocation);
      setTrfTo(entry.transfer.toLocation);
      setTrfAmount(String(entry.transfer.amount));
      setNotes(entry.transfer.description || '');
    } else if (entry.kind === 'MOISTURE_LOSS') {
      setDate(entry.shrinkage.date);
      setShrinkLostKg(String(entry.shrinkage.lostKg));
      setShrinkReason(entry.shrinkage.reason);
      setNotes(entry.shrinkage.notes || '');
    } else if (entry.kind === 'PROFIT_PAYOUT') {
      setDate(entry.payout.date);
      setTxAmount(String(entry.payout.amount));
      setTxLocation(entry.payout.location);
      setNotes(entry.payout.description || '');
    } else if (entry.kind === 'LOAN') {
      setDate(entry.loan.date);
      setLoanLenderName(entry.loan.lenderName);
      setTxAmount(String(entry.loan.totalAmount));
      setNotes(entry.loan.notes || '');
    } else if (entry.kind === 'LOAN_MOVEMENT') {
      setDate(entry.loanMovement.date);
      setTxLocation(entry.loanMovement.location);
      setTxAmount(String(entry.loanMovement.amount));
      setNotes(entry.loanMovement.notes || '');
    }
  }, [isOpen, entry, cashTransactions]);

  if (!isOpen || !entry) return null;

  // Derived Purchase calculations (preserving subsequent pay-later settlements cleanly)
  const pPaymentSplit =
    entry.kind === 'PURCHASE' ? splitPurchasePayments(entry.purchase, cashTransactions) : null;
  const pSubsequentPaid = pPaymentSplit ? pPaymentSplit.subsequentPaid : 0;
  const pWeight = Math.round(Math.max(0, parseNum(purchaseWeightKg)) * 1000) / 1000;
  const pBags = typeof purchaseBags === 'number' && purchaseBags > 0 ? Math.round(purchaseBags) : 0;
  const pRate = roundMoney(Math.max(0, parseNum(purchaseRate)));
  const pLabor = roundMoney(Math.max(0, parseNum(laborFee)));
  const pScale = roundMoney(Math.max(0, parseNum(scaleFee)));
  const pGross = roundMoney(pWeight * pRate);
  const pNetPayable = Math.max(0, roundMoney(pGross - pLabor - pScale));
  const pMaxUpfront = Math.max(0, roundMoney(pNetPayable - pSubsequentPaid));

  const pActualPaid =
    purchasePayType === 'FULL_CASH'
      ? pMaxUpfront
      : purchasePayType === 'PAY_LATER'
      ? 0
      : Math.min(pMaxUpfront, roundMoney(Math.max(0, parseNum(purchaseCashPaid))));
  const pCombinedPaid = roundMoney(pActualPaid + pSubsequentPaid);
  const pUnpaid = Math.max(0, roundMoney(pNetPayable - pCombinedPaid));

  // Derived Sale calculations (preserving subsequent credit collections cleanly)
  const sPaymentSplit =
    entry.kind === 'SALE' ? splitSalePayments(entry.sale, cashTransactions) : null;
  const sSubsequentPaid = sPaymentSplit ? sPaymentSplit.subsequentPaid : 0;
  const saleTotalWeight =
    Math.round(
      saleLines.reduce((acc, l) => acc + Math.max(0, parseNum(l.netWeightKg)), 0) * 1000
    ) / 1000;
  const saleInvoiceTotal = roundMoney(
    saleLines.reduce((acc, l) => {
      const wt = Math.max(0, parseNum(l.netWeightKg));
      const rt = Math.max(0, parseNum(l.ratePerKg));
      return acc + roundMoney(wt * rt);
    }, 0)
  );
  const sMaxUpfront = Math.max(0, roundMoney(saleInvoiceTotal - sSubsequentPaid));
  const sActualPaid =
    salePayType === 'FULL_CASH'
      ? sMaxUpfront
      : salePayType === 'FULL_CREDIT'
      ? 0
      : Math.min(sMaxUpfront, roundMoney(Math.max(0, parseNum(saleCashPaid))));
  const sCombinedPaid = roundMoney(sActualPaid + sSubsequentPaid);
  const sRemainingCredit = Math.max(0, roundMoney(saleInvoiceTotal - sCombinedPaid));

  const handleAddSaleLine = () => {
    const defaultVar = varieties[0]?.id || '';
    setSaleLines((prev) => [
      ...prev,
      {
        key: `new-line-${Date.now()}-${prev.length}`,
        varietyId: defaultVar,
        netWeightKg: '',
        bagsCount: '',
        ratePerKg: '',
      },
    ]);
  };

  const handleRemoveSaleLine = (key: string) => {
    if (saleLines.length <= 1) return;
    setSaleLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (entry.kind === 'PURCHASE') {
      if (!date.trim()) {
        setError('Purchase date is required.');
        return;
      }
      if (pWeight <= 0) {
        setError('Weight (kg) must be greater than zero.');
        return;
      }
      if (purchaseRate.trim() === '' || !Number.isFinite(parseFloat(purchaseRate)) || pRate < 0) {
        setError('Rate per kg must be 0 or greater.');
        return;
      }

      const isBuyerAdvPurchase = Boolean(entry.purchase.buyerAdvanceId);
      if (!isBuyerAdvPurchase && pNetPayable < pSubsequentPaid - 0.01) {
        setError(
          `New net payable (${formatCurrency(pNetPayable)}) cannot be less than ${formatCurrency(pSubsequentPaid)} in subsequent pay-later settlements already paid.`
        );
        return;
      }
      if (!isBuyerAdvPurchase && pActualPaid > 0 && !purchasePayMode) {
        setError('Please select which money location paid this purchase (Drawer, Bank Account, or Wallet).');
        return;
      }

      const res = updateFarmerPurchase({
        id: entry.purchase.id,
        date,
        farmerName: farmerName.trim() || 'Market Supplier',
        phone: phone.trim(),
        village: village.trim(),
        varietyId: purchaseVarietyId,
        bagsCount: pBags,
        netWeightKg: pWeight,
        ratePerKg: pRate,
        unloadingLaborFee: pLabor,
        weighScaleFee: pScale,
        cashPaidTotal: isBuyerAdvPurchase ? pActualPaid : pCombinedPaid,
        upfrontCashPaid: isBuyerAdvPurchase ? undefined : pActualPaid,
        paymentMode: isBuyerAdvPurchase ? undefined : purchasePayMode || undefined,
        buyerAdvanceId: isBuyerAdvPurchase ? entry.purchase.buyerAdvanceId : undefined,
        coverShortfallFromLoan: purchaseCoverFromLoan,
        payFullyFromLoan: purchasePayFullyFromLoan,
        paymentDueDate: pUnpaid > 0 ? purchaseDueDate || date : date,
        notes: notes.trim(),
      });

      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'SALE') {
      if (!buyerName.trim()) {
        setError('Buyer name is required.');
        return;
      }
      if (!date.trim()) {
        setError('Sale date is required.');
        return;
      }

      const cleanedItems = saleLines.map((l) => ({
        varietyId: l.varietyId,
        bagsCount: typeof l.bagsCount === 'number' && l.bagsCount > 0 ? Math.round(l.bagsCount) : 0,
        netWeightKg: Math.round(Math.max(0, parseNum(l.netWeightKg)) * 1000) / 1000,
        ratePerKg: roundMoney(Math.max(0, parseNum(l.ratePerKg))),
      }));

      if (cleanedItems.some((it) => it.netWeightKg <= 0 || it.ratePerKg <= 0)) {
        setError('Every sale item requires weight (kg) and rate per kg greater than zero.');
        return;
      }

      const isBuyerAdvSale = Boolean(entry.sale.buyerAdvanceId && (entry.sale.buyerAdvanceAppliedAmount || 0) > 0);
      if (!isBuyerAdvSale && saleInvoiceTotal < sSubsequentPaid - 0.01) {
        setError(
          `New bill total (${formatCurrency(saleInvoiceTotal)}) cannot be less than ${formatCurrency(sSubsequentPaid)} in subsequent credit collections already received.`
        );
        return;
      }
      if (!isBuyerAdvSale && sActualPaid > 0 && !salePayMode) {
        setError('Please select which money location received this payment (Drawer, Bank Account, or Wallet).');
        return;
      }

      const res = updateBuyerSale({
        id: entry.sale.id,
        date,
        buyerName: buyerName.trim(),
        buyerPhone: buyerPhone.trim(),
        items: cleanedItems,
        cashPaidTotal: isBuyerAdvSale ? 0 : sCombinedPaid,
        upfrontCashPaid: isBuyerAdvSale ? undefined : sActualPaid,
        paymentMode: isBuyerAdvSale ? undefined : salePayMode || undefined,
        applyBuyerAdvanceId: isBuyerAdvSale ? entry.sale.buyerAdvanceId : undefined,
        dueDate: saleDueDate || date,
        notes: notes.trim(),
      });

      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'OPERATING_EXPENSE') {
      const amt = roundMoney(parseNum(txAmount));
      if (amt <= 0) {
        setError('Expense amount must be greater than zero.');
        return;
      }
      const res = updateCashExpense({
        id: entry.expense.id,
        category: txCategory.trim() || 'Other Expense',
        amount: amt,
        description: notes.trim(),
        mode: locationToChannel(txLocation),
        date: date.trim(),
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'CAPITAL_IN') {
      const amt = roundMoney(parseNum(txAmount));
      if (amt <= 0) {
        setError('Capital deposit amount must be greater than zero.');
        return;
      }
      const res = updateCapitalDeposit({
        id: entry.capitalTx.id,
        amount: amt,
        description: notes.trim(),
        mode: locationToChannel(txLocation),
        date: date.trim(),
        category: txCategory.trim() || 'Capital Addition',
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'CAPITAL_OUT') {
      const amt = roundMoney(parseNum(txAmount));
      if (amt <= 0) {
        setError('Capital withdrawal amount must be greater than zero.');
        return;
      }
      const res = updateCapitalWithdrawal({
        id: entry.capitalOutTx.id,
        amount: amt,
        location: txLocation,
        date: date.trim(),
        description: notes.trim(),
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'BUYER_ADVANCE') {
      const amt = roundMoney(parseNum(txAmount));
      if (!buyerName.trim()) {
        setError('Buyer name is required.');
        return;
      }
      if (amt <= 0) {
        setError('Buyer Advance amount must be greater than zero.');
        return;
      }
      const res = updateBuyerAdvance({
        id: entry.buyerAdvance.id,
        buyerName: buyerName.trim(),
        buyerPhone: buyerPhone.trim(),
        originalAmount: amt,
        location: txLocation,
        date: date.trim(),
        notes: notes.trim(),
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'TRANSFER') {
      const amt = roundMoney(parseNum(trfAmount));
      if (amt <= 0) {
        setError('Transfer amount must be greater than zero.');
        return;
      }
      if (trfFrom === trfTo) {
        setError('Source and destination locations must be different.');
        return;
      }
      const res = updateMoneyTransfer({
        id: entry.transfer.id,
        fromLocation: trfFrom,
        toLocation: trfTo,
        amount: amt,
        description: notes.trim(),
        date: date.trim(),
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'MOISTURE_LOSS') {
      const lost = Math.round(Math.max(0, parseNum(shrinkLostKg)) * 1000) / 1000;
      if (lost <= 0) {
        setError('Lost weight (kg) must be greater than zero.');
        return;
      }
      const res = updateShrinkageLog({
        id: entry.shrinkage.id,
        date: date.trim(),
        lostKg: lost,
        reason: shrinkReason,
        notes: notes.trim(),
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'PROFIT_PAYOUT') {
      const amt = roundMoney(parseNum(txAmount));
      if (amt <= 0) {
        setError('Payout amount must be greater than zero.');
        return;
      }
      const res = updateProfitPayout({
        id: entry.payout.id,
        location: txLocation,
        amount: amt,
        date: date.trim(),
        description: notes.trim(),
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'LOAN') {
      const amt = roundMoney(parseNum(txAmount));
      if (amt <= 0) {
        setError('Total loan amount must be greater than zero.');
        return;
      }
      const res = updateLoan({
        id: entry.loan.id,
        lenderName: loanLenderName.trim(),
        totalAmount: amt,
        date: date.trim(),
        notes: notes.trim(),
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
      return;
    }

    if (entry.kind === 'LOAN_MOVEMENT') {
      const amt = roundMoney(parseNum(txAmount));
      if (amt <= 0) {
        setError('Amount must be greater than zero.');
        return;
      }
      const res = updateLoanMovement({
        id: entry.loanMovement.id,
        location: txLocation,
        amount: amt,
        date: date.trim(),
        notes: notes.trim(),
      });
      if (!res.success) {
        setError(res.message);
        return;
      }
      onSaved?.(res.message);
      onClose();
    }
  };

  const titleLabel =
    entry.kind === 'PURCHASE'
      ? `Edit Purchase #${entry.purchase.invoiceNo}`
      : entry.kind === 'SALE'
      ? `Edit Sale #${entry.sale.invoiceNo}`
      : entry.kind === 'OPERATING_EXPENSE'
      ? 'Edit Operating Expense'
      : entry.kind === 'CAPITAL_IN'
      ? 'Edit Capital Deposit'
      : entry.kind === 'CAPITAL_OUT'
      ? 'Edit Capital Return / Withdrawal'
      : entry.kind === 'BUYER_ADVANCE'
      ? `Edit Buyer Advance (${entry.buyerAdvance.buyerName})`
      : entry.kind === 'TRANSFER'
      ? 'Edit Internal Transfer'
      : entry.kind === 'MOISTURE_LOSS'
      ? `Edit Moisture Loss (${entry.shrinkage.varietyName})`
      : entry.kind === 'LOAN'
      ? `Edit Loan (${entry.loan.lenderName})`
      : entry.kind === 'LOAN_MOVEMENT'
      ? entry.loanMovement.kind === 'ALLOCATE_TO_LOCATION'
        ? `Edit Loan Allocation (${entry.loanMovement.lenderName})`
        : `Edit Loan Repayment (${entry.loanMovement.lenderName})`
      : 'Edit Profit Payout';

  const shrinkUnitCost =
    entry.kind === 'MOISTURE_LOSS' && entry.shrinkage.lostKg > 0
      ? entry.shrinkage.estimatedCostLoss / entry.shrinkage.lostKg
      : 0;
  const previewShrinkLoss =
    entry.kind === 'MOISTURE_LOSS'
      ? roundMoney(Math.max(0, parseNum(shrinkLostKg)) * shrinkUnitCost)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start"
      role="dialog"
      aria-modal="true"
      aria-label={titleLabel}
    >
      <div
        className={`bg-slate-900 border border-slate-800 rounded-xl ${
          entry.kind === 'LOAN' ? 'max-w-3xl' : 'max-w-2xl'
        } w-full text-slate-100 shadow-2xl my-3 sm:my-6 flex flex-col max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] overflow-hidden`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-900/95 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-lg ${
                entry.kind === 'PURCHASE' || entry.kind === 'OPERATING_EXPENSE'
                  ? 'bg-red-600/20 text-red-400'
                  : entry.kind === 'TRANSFER'
                  ? 'bg-cyan-500/20 text-cyan-400'
                  : entry.kind === 'MOISTURE_LOSS' || entry.kind === 'PROFIT_PAYOUT'
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'bg-emerald-500/20 text-emerald-400'
              }`}
            >
              <Pencil className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">{titleLabel}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          id="edit-entry-form"
          onSubmit={handleSubmit}
          onFocusCapture={handleFocusCenterScroll}
          className="overflow-y-auto flex-1 p-4 sm:p-6 space-y-4"
        >
          {error && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 rounded-lg text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {entry.kind === 'PURCHASE' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Purchase Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Farmer Name (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Market Supplier"
                    value={farmerName}
                    onChange={(e) => setFarmerName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Village / Farm Area
                  </label>
                  <input
                    type="text"
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Crop / Variety *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {varieties.map((v) => {
                    const selected = purchaseVarietyId === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setPurchaseVarietyId(v.id)}
                        className={`p-2.5 rounded-lg border text-left text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'bg-red-950/40 border-red-500 text-white ring-1 ring-red-500'
                            : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="font-bold">{v.name}</div>
                        <div className="text-[11px] text-slate-400">{v.grade}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Weight (kg) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    required
                    value={purchaseWeightKg}
                    onChange={(e) => setPurchaseWeightKg(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Rate / kg (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={purchaseRate}
                    onChange={(e) => setPurchaseRate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Number of Sacks (Optional)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    placeholder="Optional"
                    value={purchaseBags}
                    onChange={(e) =>
                      setPurchaseBags(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                    }
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Unloading Labor Fee (Rs.)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={laborFee}
                    onChange={(e) => setLaborFee(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm font-bold text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Weigh-Scale Fee (Rs.)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={scaleFee}
                    onChange={(e) => setScaleFee(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm font-bold text-white font-mono"
                  />
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Banknote className="w-4 h-4 text-emerald-400" />
                  <span>Farmer Payment Settlement</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPurchasePayType('FULL_CASH')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      purchasePayType === 'FULL_CASH'
                        ? 'bg-emerald-950/70 border-emerald-500 text-emerald-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Paid in Full
                  </button>
                  <button
                    type="button"
                    onClick={() => setPurchasePayType('PAY_LATER')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      purchasePayType === 'PAY_LATER'
                        ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Pay Later (Rs. 0)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPurchasePayType('SPLIT')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      purchasePayType === 'SPLIT'
                        ? 'bg-blue-950/70 border-blue-500 text-blue-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Custom Paid Amount
                  </button>
                </div>

                {pSubsequentPaid > 0 && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/35 border border-emerald-700/50 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
                    <span>Subsequent Pay-Later Settlements Already Paid (Preserved):</span>
                    <strong className="font-mono">{formatCurrency(pSubsequentPaid)}</strong>
                  </div>
                )}

                {purchasePayType === 'SPLIT' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        {pSubsequentPaid > 0 ? 'Upfront Paid Now (Rs.)' : 'Total Amount Paid (Rs.)'}
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        max={pMaxUpfront}
                        value={purchaseCashPaid}
                        onChange={(e) => setPurchaseCashPaid(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-700 focus:border-white rounded-lg text-sm font-bold text-white font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Remaining Payable to Farmer
                      </label>
                      <div className="px-3 py-2 bg-slate-900/60 border border-slate-800 rounded-lg text-sm font-mono font-bold text-amber-400">
                        {formatCurrency(pUnpaid)}
                      </div>
                    </div>
                  </div>
                )}

                {purchasePayType !== 'PAY_LATER' && pActualPaid > 0 && (
                  entry.purchase.buyerAdvanceId ? (
                    <div className="p-2.5 rounded-lg bg-cyan-950/35 border border-cyan-700/50 text-[11px] text-cyan-200">
                      Funded from <strong>Buyer Advance Fund</strong> — Own Cash &amp; Loan buckets are not affected when updating this amount.
                    </div>
                  ) : (
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <span className="text-slate-400">Paid from:</span>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={purchasePayMode === 'CASH_DRAWER'}
                          onChange={() => {
                            setPurchasePayMode('CASH_DRAWER');
                            setPurchaseCoverFromLoan(false);
                            setPurchasePayFullyFromLoan(false);
                          }}
                        />
                        <span>Drawer</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={purchasePayMode === 'BANK_UPI'}
                          onChange={() => {
                            setPurchasePayMode('BANK_UPI');
                            setPurchaseCoverFromLoan(false);
                            setPurchasePayFullyFromLoan(false);
                          }}
                        />
                        <span>Bank Account</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={purchasePayMode === 'WALLET'}
                          onChange={() => {
                            setPurchasePayMode('WALLET');
                            setPurchaseCoverFromLoan(false);
                            setPurchasePayFullyFromLoan(false);
                          }}
                        />
                        <span>Wallet</span>
                      </label>
                    </div>

                    {!purchasePayMode && (
                      <p className="text-[11px] text-amber-300">
                        Select Drawer, Bank Account, or Wallet explicitly before saving.
                      </p>
                    )}

                    {purchasePayMode && (() => {
                      const loc = channelToLocation(purchasePayMode);
                      const oldPaid = pPaymentSplit ? pPaymentSplit.upfrontPaid : 0;
                      const oldLoc = pPaymentSplit?.upfrontPaymentMode
                        ? channelToLocation(pPaymentSplit.upfrontPaymentMode)
                        : null;
                      const netNeeded =
                        oldLoc === loc
                          ? Math.max(0, roundMoney(pActualPaid - oldPaid))
                          : pActualPaid;
                      if (netNeeded <= 0) return null;

                      const totalBal =
                        loc === 'DRAWER'
                          ? drawerCash
                          : loc === 'BANK'
                          ? bankBalance
                          : walletBalance;
                      const loanBal = loanCashByLocation[loc] || 0;
                      const advBal = buyerAdvanceCashByLocation[loc] || 0;
                      const ownBal = getOwnCashAtLocation(totalBal, loanBal, advBal);
                      const split = computeLoanCoveredPaymentSplit({
                        locationLabel: MONEY_LOCATION_LABELS[loc],
                        amount: netNeeded,
                        ownCash: ownBal,
                        loanCash: loanBal,
                        coverShortfallFromLoan: purchaseCoverFromLoan,
                        payFullyFromLoan: purchasePayFullyFromLoan,
                      });
                      const isTotalInsufficient = !split.ok && !split.needsLoanCoverPrompt;

                      if (isTotalInsufficient) {
                        return (
                          <p className="text-[11px] text-rose-300">
                            Additional Rs. {netNeeded.toLocaleString('en-LK')} exceeds available {MONEY_LOCATION_LABELS[loc]} balance (Own: {formatCurrency(ownBal)}, Loan: {formatCurrency(loanBal)}).
                          </p>
                        );
                      }

                      const hasPurchaseShortfall =
                        loanBal > 0 && !isTotalInsufficient && netNeeded > ownBal + 0.005;
                      const purchaseShortfallAmt = roundMoney(Math.max(0, netNeeded - ownBal));

                      if (loanBal > 0 && (hasPurchaseShortfall || loanBal + 0.005 >= netNeeded)) {
                        return (
                          <div className="p-2.5 rounded-lg bg-amber-950/35 border border-amber-700/50 space-y-1.5 text-[11px]">
                            <div className="text-amber-200 font-mono">
                              {MONEY_LOCATION_LABELS[loc]}: Own {formatCurrency(ownBal)} · Loan {formatCurrency(loanBal)}
                            </div>
                            {hasPurchaseShortfall && (
                              <label className="flex items-start gap-2 cursor-pointer text-amber-100">
                                <input
                                  type="checkbox"
                                  checked={purchaseCoverFromLoan}
                                  onChange={(e) => {
                                    setPurchaseCoverFromLoan(e.target.checked);
                                    if (e.target.checked) setPurchasePayFullyFromLoan(false);
                                  }}
                                  className="mt-0.5 accent-amber-500"
                                />
                                <span>
                                  Cover remaining <strong className="font-mono">{formatCurrency(purchaseShortfallAmt)}</strong> shortfall from Loan Money
                                </span>
                              </label>
                            )}
                            {loanBal + 0.005 >= netNeeded && (
                              <label className="flex items-start gap-2 cursor-pointer text-amber-200">
                                <input
                                  type="checkbox"
                                  checked={purchasePayFullyFromLoan}
                                  onChange={(e) => {
                                    setPurchasePayFullyFromLoan(e.target.checked);
                                    if (e.target.checked) setPurchaseCoverFromLoan(false);
                                  }}
                                  className="mt-0.5 accent-amber-500"
                                />
                                <span>
                                  Pay full <strong className="font-mono">{formatCurrency(netNeeded)}</strong> additional payment from Loan Money
                                </span>
                              </label>
                            )}
                          </div>
                        );
                      }

                      return null;
                    })()}
                  </div>
                  )
                )}

                {pUnpaid > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-amber-300 mb-1">
                      Agreed Due Date
                    </label>
                    <input
                      type="date"
                      value={purchaseDueDate}
                      onChange={(e) => setPurchaseDueDate(e.target.value)}
                      className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Quality, moisture, transport notes..."
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs font-mono space-y-1.5">
                <div className="flex justify-between text-slate-400">
                  <span>Gross Value ({formatWeight(pWeight)} × Rs. {pRate}):</span>
                  <span className="text-white">{formatCurrency(pGross)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm">
                  <span className="text-slate-300">Net Payable to Farmer:</span>
                  <span className="text-white">{formatCurrency(pNetPayable)}</span>
                </div>
                <div className="flex justify-between text-emerald-400">
                  <span>{pSubsequentPaid > 0 ? 'Upfront Paid Now:' : 'Paid Now:'}</span>
                  <span className="font-bold">{formatCurrency(pActualPaid)}</span>
                </div>
                {pSubsequentPaid > 0 && (
                  <div className="flex justify-between text-emerald-300">
                    <span>Subsequent Settlements Paid:</span>
                    <span className="font-bold">{formatCurrency(pSubsequentPaid)}</span>
                  </div>
                )}
                {pUnpaid > 0 ? (
                  <div className="flex justify-between text-amber-400 font-bold">
                    <span>Pay Later Balance:</span>
                    <span>{formatCurrency(pUnpaid)}</span>
                  </div>
                ) : (
                  <div className="flex justify-between text-emerald-400 font-bold">
                    <span>Payable Status:</span>
                    <span>Settled in Full (Rs. 0 Due)</span>
                  </div>
                )}
              </div>
            </>
          )}

          {entry.kind === 'SALE' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Sale Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Buyer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Buyer Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Sale Line Items
                  </span>
                  <button
                    type="button"
                    onClick={handleAddSaleLine}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>

                {saleLines.map((line, index) => {
                  const lineWt = Math.max(0, parseNum(line.netWeightKg));
                  const lineRt = Math.max(0, parseNum(line.ratePerKg));
                  const lineTotal = roundMoney(lineWt * lineRt);
                  return (
                    <div
                      key={line.key}
                      className="p-3 bg-slate-800/50 border border-slate-700/70 rounded-xl space-y-2"
                    >
                      <div className="grid grid-cols-12 gap-2 items-end">
                        <div className="col-span-12 sm:col-span-4">
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Crop / Variety
                          </label>
                          <select
                            aria-label={`Line ${index + 1} variety`}
                            value={line.varietyId}
                            onChange={(e) =>
                              setSaleLines((prev) =>
                                prev.map((item) =>
                                  item.key === line.key
                                    ? { ...item, varietyId: e.target.value }
                                    : item
                                )
                              )
                            }
                            className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white"
                          >
                            {varieties.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({v.grade})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-4 sm:col-span-3">
                          <label className="block text-[11px] font-bold text-white mb-1">
                            Weight (kg) *
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            required
                            aria-label={`Line ${index + 1} weight kg`}
                            value={line.netWeightKg}
                            onChange={(e) =>
                              setSaleLines((prev) =>
                                prev.map((item) =>
                                  item.key === line.key
                                    ? { ...item, netWeightKg: e.target.value }
                                    : item
                                )
                              )
                            }
                            className="w-full px-2.5 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-sm font-extrabold text-white font-mono focus:outline-none"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-3">
                          <label className="block text-[11px] font-bold text-white mb-1">
                            Rate / kg (Rs.) *
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            required
                            aria-label={`Line ${index + 1} rate per kg`}
                            value={line.ratePerKg}
                            onChange={(e) =>
                              setSaleLines((prev) =>
                                prev.map((item) =>
                                  item.key === line.key
                                    ? { ...item, ratePerKg: e.target.value }
                                    : item
                                )
                              )
                            }
                            className="w-full px-2.5 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-sm font-extrabold text-white font-mono focus:outline-none"
                          />
                        </div>

                        <div className="col-span-4 sm:col-span-2 flex items-end gap-1">
                          <div className="flex-1">
                            <label className="block text-[11px] text-slate-400 mb-1">
                              Sacks (Opt.)
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              placeholder="Opt."
                              aria-label={`Line ${index + 1} sacks optional`}
                              value={line.bagsCount}
                              onChange={(e) =>
                                setSaleLines((prev) =>
                                  prev.map((item) =>
                                    item.key === line.key
                                      ? {
                                          ...item,
                                          bagsCount:
                                            e.target.value === ''
                                              ? ''
                                              : parseInt(e.target.value, 10),
                                        }
                                      : item
                                  )
                                )
                              }
                              className="w-full px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                            />
                          </div>
                          {saleLines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSaleLine(line.key)}
                              aria-label={`Remove line ${index + 1}`}
                              className="p-2 bg-slate-900 hover:bg-rose-950 text-slate-400 hover:text-rose-400 border border-slate-700 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="text-right text-[11px] font-mono text-slate-400">
                        Line Total:{' '}
                        <strong className="text-emerald-400">{formatCurrency(lineTotal)}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>

              {entry.sale.buyerAdvanceId && (entry.sale.buyerAdvanceAppliedAmount || 0) > 0 ? (
                <div className="bg-cyan-950/35 border border-cyan-700/60 rounded-xl p-4 space-y-1 text-xs">
                  <div className="font-bold text-cyan-200">
                    Settled via Buyer Advance (Rs. 0 Cash Due)
                  </div>
                  <p className="text-[11px] text-cyan-300/80">
                    Editing weights or rates automatically updates the Buyer Advance delivery balance without adding or removing cash from Drawer, Bank, or Wallet.
                  </p>
                </div>
              ) : (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <Banknote className="w-4 h-4 text-emerald-400" />
                  <span>Buyer Payment Collected</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSalePayType('FULL_CASH')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      salePayType === 'FULL_CASH'
                        ? 'bg-emerald-950/70 border-emerald-500 text-emerald-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Paid in Full
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalePayType('FULL_CREDIT')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      salePayType === 'FULL_CREDIT'
                        ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Full Credit (Rs. 0)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalePayType('SPLIT')}
                    className={`p-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      salePayType === 'SPLIT'
                        ? 'bg-blue-950/70 border-blue-500 text-blue-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Custom Paid Amount
                  </button>
                </div>

                {sSubsequentPaid > 0 && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/35 border border-emerald-700/50 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
                    <span>Subsequent Credit Collections Already Received (Preserved):</span>
                    <strong className="font-mono">{formatCurrency(sSubsequentPaid)}</strong>
                  </div>
                )}

                {salePayType === 'SPLIT' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        {sSubsequentPaid > 0 ? 'Upfront Collected at Sale (Rs.)' : 'Total Amount Paid (Rs.)'}
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        max={sMaxUpfront}
                        value={saleCashPaid}
                        onChange={(e) => setSaleCashPaid(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-700 focus:border-white rounded-lg text-sm font-bold text-white font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Remaining Buyer Credit
                      </label>
                      <div className="px-3 py-2 bg-slate-900/60 border border-slate-800 rounded-lg text-sm font-mono font-bold text-amber-400">
                        {formatCurrency(sRemainingCredit)}
                      </div>
                    </div>
                  </div>
                )}

                {salePayType !== 'FULL_CREDIT' && sActualPaid > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <span className="text-slate-400">Deposited to:</span>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={salePayMode === 'CASH'}
                          onChange={() => setSalePayMode('CASH')}
                        />
                        <span>Drawer</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={salePayMode === 'BANK_UPI'}
                          onChange={() => setSalePayMode('BANK_UPI')}
                        />
                        <span>Bank Account</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          checked={salePayMode === 'WALLET'}
                          onChange={() => setSalePayMode('WALLET')}
                        />
                        <span>Wallet</span>
                      </label>
                    </div>
                    {!salePayMode && (
                      <p className="text-[11px] text-amber-300">
                        Select Drawer, Bank Account, or Wallet explicitly before saving.
                      </p>
                    )}
                  </div>
                )}

                {sRemainingCredit > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-amber-300 mb-1">
                      Credit Due Date
                    </label>
                    <input
                      type="date"
                      value={saleDueDate}
                      onChange={(e) => setSaleDueDate(e.target.value)}
                      className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                    />
                  </div>
                )}
              </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery, cheque, or trade notes..."
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs font-mono space-y-1.5">
                <div className="flex justify-between text-slate-400">
                  <span>Total Weight Sold:</span>
                  <span className="text-white">{formatWeight(saleTotalWeight)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm">
                  <span className="text-slate-300">Total Invoice Amount:</span>
                  <span className="text-white">{formatCurrency(saleInvoiceTotal)}</span>
                </div>
                {entry.sale.buyerAdvanceId && (entry.sale.buyerAdvanceAppliedAmount || 0) > 0 ? (
                  <div className="flex justify-between text-cyan-300">
                    <span>Applied via Buyer Advance:</span>
                    <span className="font-bold">{formatCurrency(saleInvoiceTotal)} (Rs. 0 Due)</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-emerald-400">
                      <span>{sSubsequentPaid > 0 ? 'Upfront Collected at Sale:' : 'Collected:'}</span>
                      <span className="font-bold">{formatCurrency(sActualPaid)}</span>
                    </div>
                    {sSubsequentPaid > 0 && (
                      <div className="flex justify-between text-emerald-300">
                        <span>Subsequent Credit Collections:</span>
                        <span className="font-bold">{formatCurrency(sSubsequentPaid)}</span>
                      </div>
                    )}
                    {sRemainingCredit > 0 ? (
                      <div className="flex justify-between text-amber-400 font-bold">
                        <span>Remaining Buyer Credit:</span>
                        <span>{formatCurrency(sRemainingCredit)}</span>
                      </div>
                    ) : (
                      <div className="flex justify-between text-emerald-400 font-bold">
                        <span>Credit Status:</span>
                        <span>Settled in Full (Rs. 0 Due)</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}

          {entry.kind === 'OPERATING_EXPENSE' && (
            <>
              <div>
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  Expense Category *
                </span>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setTxCategory(cat.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                        txCategory === cat.id
                          ? 'bg-rose-950/70 border-rose-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  aria-label="Expense category name"
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  placeholder="Expense category"
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Amount (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Expense Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Paid From Account *
                </label>
                <select
                  aria-label="Paid from account"
                  value={txLocation}
                  onChange={(e) => setTxLocation(e.target.value as MoneyLocation)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  {ALL_MONEY_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {MONEY_LOCATION_LABELS[loc]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Description / Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>
            </>
          )}

          {entry.kind === 'CAPITAL_IN' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Capital Amount (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Deposit Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Destination Account *
                </label>
                <select
                  aria-label="Destination account"
                  value={txLocation}
                  onChange={(e) => setTxLocation(e.target.value as MoneyLocation)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  {ALL_MONEY_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {MONEY_LOCATION_LABELS[loc]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Source / Note
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-400">
                Updating this deposit adjusts <strong className="text-white">Base Capital</strong>{' '}
                and <strong className="text-white">{MONEY_LOCATION_LABELS[txLocation]}</strong> by
                the safe amount difference only.
              </div>
            </>
          )}

          {entry.kind === 'CAPITAL_OUT' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Return Amount (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Returned From Account *
                </label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {ALL_MONEY_LOCATIONS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setTxLocation(loc)}
                      className={`py-2 px-2 rounded-lg border font-semibold cursor-pointer ${
                        txLocation === loc
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {MONEY_LOCATION_LABELS[loc]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Description / Note
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-400">
                Updating this Capital Return adjusts <strong className="text-white">Net Base Capital</strong>{' '}
                and <strong className="text-white">{MONEY_LOCATION_LABELS[txLocation]} Own Cash</strong> without altering Daily Profit or Profit Payouts.
              </div>
            </>
          )}

          {entry.kind === 'BUYER_ADVANCE' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Buyer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-sm font-bold text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Original Advance Amount (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Deposit Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Held In Location *
                </label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {ALL_MONEY_LOCATIONS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setTxLocation(loc)}
                      className={`py-2 px-2 rounded-lg border font-semibold cursor-pointer ${
                        txLocation === loc
                          ? 'bg-cyan-600 border-cyan-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {MONEY_LOCATION_LABELS[loc]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-400 font-mono flex flex-wrap justify-between gap-2">
                <span>Spent on Stock: {formatCurrency(entry.buyerAdvance.cashSpentOnPurchases)}</span>
                <span>Delivered Bills: {formatCurrency(entry.buyerAdvance.deliveredBilledAmount)}</span>
              </div>
            </>
          )}

          {entry.kind === 'TRANSFER' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    From Account *
                  </label>
                  <select
                    aria-label="From account"
                    value={trfFrom}
                    onChange={(e) => setTrfFrom(e.target.value as MoneyLocation)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                  >
                    {ALL_MONEY_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {MONEY_LOCATION_LABELS[loc]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    To Account *
                  </label>
                  <select
                    aria-label="To account"
                    value={trfTo}
                    onChange={(e) => setTrfTo(e.target.value as MoneyLocation)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                  >
                    {ALL_MONEY_LOCATIONS.map((loc) => (
                      <option key={loc} value={loc}>
                        {MONEY_LOCATION_LABELS[loc]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Transfer Amount (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={trfAmount}
                    onChange={(e) => setTrfAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Transfer Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Description / Note
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>
            </>
          )}

          {entry.kind === 'MOISTURE_LOSS' && (
            <>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between text-xs">
                <span className="text-slate-400">Crop Variety</span>
                <span className="font-bold text-white">{entry.shrinkage.varietyName}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Lost Weight (kg) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={shrinkLostKg}
                    onChange={(e) => setShrinkLostKg(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Loss Reason *
                </label>
                <select
                  aria-label="Loss reason"
                  value={shrinkReason}
                  onChange={(e) => setShrinkReason(e.target.value as ShrinkageLog['reason'])}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  {SHRINKAGE_REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs font-mono flex items-center justify-between">
                <span className="text-slate-400">Updated Stock Cost Loss:</span>
                <span className="text-amber-400 font-bold">{formatCurrency(previewShrinkLoss)}</span>
              </div>
            </>
          )}

          {entry.kind === 'PROFIT_PAYOUT' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Payout Amount (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Payout Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Paid From Account *
                </label>
                <select
                  aria-label="Paid from account"
                  value={txLocation}
                  onChange={(e) => setTxLocation(e.target.value as MoneyLocation)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  {ALL_MONEY_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {MONEY_LOCATION_LABELS[loc]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Description / Note
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>
            </>
          )}

          {entry.kind === 'LOAN' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Lender Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={loanLenderName}
                    onChange={(e) => setLoanLenderName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-sm font-bold text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Total Loan Amount (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                  />
                </div>
              </div>

              {(() => {
                const loanUsage = loanUsageSummary.byLoanId[entry.loan.id];
                if (!loanUsage) return null;
                return (
                  <div
                    data-testid={`edit-modal-loan-breakdown-${entry.loan.id}`}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
                      <span className="font-semibold text-slate-200">
                        Loan Money Breakdown by Location
                      </span>
                      <span className="font-mono text-[11px] text-amber-300">
                        Unallocated: {formatCurrency(entry.loan.unallocatedBalance)} · Remaining Owed:{' '}
                        {formatCurrency(entry.loan.remainingBalance)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px]">
                      <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-emerald-400 font-bold pb-1 border-b border-slate-800">
                          <span className="font-sans text-[10px] uppercase tracking-wide whitespace-nowrap">Where Sent</span>
                          <span className="whitespace-nowrap shrink-0">{formatCurrency(loanUsage.totalSent)}</span>
                        </div>
                        {ALL_MONEY_LOCATIONS.map((loc) => (
                          <div
                            key={loc}
                            className={`flex justify-between gap-2 ${
                              loanUsage.sentByLocation[loc] > 0 ? 'text-emerald-300' : 'text-slate-500'
                            }`}
                          >
                            <span>{loc === 'BANK' ? 'Bank' : MONEY_LOCATION_LABELS[loc]}:</span>
                            <span className="whitespace-nowrap">{formatCurrency(loanUsage.sentByLocation[loc])}</span>
                          </div>
                        ))}
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-rose-400 font-bold pb-1 border-b border-slate-800">
                          <span className="font-sans text-[10px] uppercase tracking-wide whitespace-nowrap">Used / Spent</span>
                          <span className="whitespace-nowrap shrink-0">{formatCurrency(loanUsage.totalUsed)}</span>
                        </div>
                        {ALL_MONEY_LOCATIONS.map((loc) => (
                          <div
                            key={loc}
                            className={`flex justify-between gap-2 ${
                              loanUsage.usedByLocation[loc] > 0 ? 'text-rose-300' : 'text-slate-500'
                            }`}
                          >
                            <span>{loc === 'BANK' ? 'Bank' : MONEY_LOCATION_LABELS[loc]}:</span>
                            <span className="whitespace-nowrap">{formatCurrency(loanUsage.usedByLocation[loc])}</span>
                          </div>
                        ))}
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-amber-300 font-bold pb-1 border-b border-slate-800">
                          <span className="font-sans text-[10px] uppercase tracking-wide whitespace-nowrap">Unused / Remaining</span>
                          <span className="whitespace-nowrap shrink-0">{formatCurrency(loanUsage.totalUnused)}</span>
                        </div>
                        {ALL_MONEY_LOCATIONS.map((loc) => (
                          <div
                            key={loc}
                            className={`flex justify-between gap-2 ${
                              loanUsage.unusedByLocation[loc] > 0 ? 'text-amber-200' : 'text-slate-500'
                            }`}
                          >
                            <span>{loc === 'BANK' ? 'Bank' : MONEY_LOCATION_LABELS[loc]}:</span>
                            <span className="whitespace-nowrap">{formatCurrency(loanUsage.unusedByLocation[loc])}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </>
          )}

          {entry.kind === 'LOAN_MOVEMENT' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-white mb-1">
                    Amount (Rs.) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-900 border-2 border-slate-600 focus:border-white rounded-lg text-base font-extrabold text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Money Location *
                </label>
                <select
                  aria-label="Loan movement location"
                  value={txLocation}
                  onChange={(e) => setTxLocation(e.target.value as MoneyLocation)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                >
                  {ALL_MONEY_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {MONEY_LOCATION_LABELS[loc]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white"
                />
              </div>
            </>
          )}
        </form>

        {/* Sticky Footer */}
        <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-900/95 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="edit-entry-form"
            className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center gap-1.5 shadow-md cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Save Changes</span>
          </button>
        </div>
      </div>
    </div>
  );
};
