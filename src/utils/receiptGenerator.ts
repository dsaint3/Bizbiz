import { BuyerSale } from '../types';
import { formatCurrency, formatWeight, getSalePaymentTotals } from './tradingMath';

/**
 * Generates clean, human-readable WhatsApp formatted receipt text
 */
export function generateReceiptWhatsAppText(sale: BuyerSale, businessName: string = "Lanka Chilli Wholesale Traders"): string {
  const items = sale.items && sale.items.length > 0
    ? sale.items
    : [
        {
          varietyName: sale.varietyName,
          bagsCount: sale.bagsCount,
          netWeightKg: sale.netWeightKg,
          ratePerKg: sale.ratePerKg,
          lineTotal: sale.totalAmount,
        },
      ];

  const { totalPaid, advanceApplied, writeOffAmount, remainingCredit } = getSalePaymentTotals(sale);

  let text = `🌶️ *${businessName.toUpperCase()}*\n`;
  text += `*WHOLESALE TRADE RECEIPT / INVOICE*\n`;
  text += `──────────────────────\n`;
  text += `📄 *Invoice No:* ${sale.invoiceNo}\n`;
  text += `📅 *Date:* ${sale.date}\n`;
  text += `👤 *Buyer:* ${sale.buyerName}\n`;
  if (sale.buyerPhone) text += `📞 *Phone:* ${sale.buyerPhone}\n`;
  text += `──────────────────────\n`;
  text += `*ITEMS WEIGH-IN BREAKDOWN:*\n`;

  items.forEach((item, index) => {
    text += `${index + 1}. *${item.varietyName}*\n`;
    text += `   • ${item.bagsCount} Bags · ${formatWeight(item.netWeightKg)}\n`;
    text += `   • Rate: Rs. ${item.ratePerKg.toLocaleString('en-LK')}/kg\n`;
    text += `   • Subtotal: Rs. ${item.lineTotal.toLocaleString('en-LK')}\n`;
  });

  text += `──────────────────────\n`;
  text += `📦 *Total Sacks:* ${sale.bagsCount} bags\n`;
  text += `⚖️ *Total Net Weight:* ${formatWeight(sale.netWeightKg)}\n`;
  text += `💰 *TOTAL INVOICE AMOUNT:* Rs. ${sale.totalAmount.toLocaleString('en-LK')}\n`;
  text += `──────────────────────\n`;
  text += `💵 *Paid on Pickup / Transfer:* Rs. ${totalPaid.toLocaleString('en-LK')}\n`;
  if (advanceApplied > 0) {
    text += `🤝 *Applied from Buyer Advance:* Rs. ${advanceApplied.toLocaleString('en-LK')}\n`;
  }
  if (writeOffAmount > 0) {
    text += `🏷️ *Price Adjustment / Write-Off:* Rs. ${writeOffAmount.toLocaleString('en-LK')}\n`;
  }

  if (remainingCredit > 0) {
    text += `⏳ *Credit Balance Due:* Rs. ${remainingCredit.toLocaleString('en-LK')}\n`;
    text += `📌 *Agreed Due Date:* ${sale.dueDate}\n`;
    text += `⚠️ *Status:* PAYMENT PENDING (CREDIT)\n`;
  } else if (advanceApplied > 0) {
    text += `✅ *Status:* SETTLED VIA BUYER ADVANCE (Rs. 0 CASH DUE) ✓\n`;
  } else if (writeOffAmount > 0) {
    text += `✅ *Status:* SETTLED AFTER PRICE ADJUSTMENT ✓\n`;
  } else {
    text += `✅ *Status:* FULLY PAID IN FULL ✓\n`;
  }

  if (sale.notes) {
    text += `📝 *Notes:* ${sale.notes}\n`;
  }

  text += `──────────────────────\n`;
  text += `Thank you for your business!\n`;
  text += `_Fresh green chilli weighed and delivered on scale._`;

  return text;
}

/**
 * Opens WhatsApp with pre-filled receipt text
 */
export function sendReceiptViaWhatsApp(sale: BuyerSale, businessName?: string): void {
  const cleanPhone = sale.buyerPhone.replace(/[^0-9]/g, '');
  const text = generateReceiptWhatsAppText(sale, businessName);
  const encodedText = encodeURIComponent(text);

  let url = `https://wa.me/?text=${encodedText}`;
  if (cleanPhone.length >= 9) {
    const formattedPhone = cleanPhone.startsWith('0') ? '94' + cleanPhone.slice(1) : cleanPhone;
    url = `https://wa.me/${formattedPhone}?text=${encodedText}`;
  }

  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Draws a high-resolution 2x retina PNG receipt onto an HTML5 canvas and downloads it
 */
export function downloadReceiptPNG(
  sale: BuyerSale,
  businessName: string = 'Lanka Chilli Wholesale Traders',
  location: string = 'Wholesale Produce Hub, Sri Lanka'
): void {
  const dpr = 2; // High-resolution retina scale
  const width = 640;
  
  // Calculate dynamic height based on item count
  const items = sale.items && sale.items.length > 0
    ? sale.items
    : [
        {
          varietyName: sale.varietyName,
          bagsCount: sale.bagsCount,
          netWeightKg: sale.netWeightKg,
          ratePerKg: sale.ratePerKg,
          lineTotal: sale.totalAmount,
        },
      ];

  const estimatedHeight = 600 + items.length * 65 + (sale.notes ? 40 : 0);
  const height = estimatedHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(dpr, dpr);

  // Background - Clean premium white invoice paper
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Subtle outer border
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  // Header banner background
  ctx.fillStyle = '#0f172a'; // Deep slate
  ctx.fillRect(12, 12, width - 24, 90);

  // Business Name
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(businessName.toUpperCase(), width / 2, 45);

  // Subtitle / Location
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(`${location} · Fresh Green Chilli Trading`, width / 2, 68);

  ctx.fillStyle = '#10b981'; // Emerald accent
  ctx.font = 'bold 11px monospace';
  ctx.fillText('OFFICIAL TRADE SCALE INVOICE', width / 2, 88);

  // Invoice Details & Buyer Info Box
  let y = 125;
  ctx.textAlign = 'left';

  // Invoice No & Date
  ctx.fillStyle = '#475569';
  ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('INVOICE NO:', 32, y);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(sale.invoiceNo, 120, y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('DATE:', width - 130, y);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(sale.date, width - 32, y);

  y += 24;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('BUYER NAME:', 32, y);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(sale.buyerName, 120, y);

  if (sale.buyerPhone) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#475569';
    ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('PHONE:', width - 130, y);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(sale.buyerPhone, width - 32, y);
  }

  // Divider
  y += 20;
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(32, y);
  ctx.lineTo(width - 32, y);
  ctx.stroke();

  // Table Header
  y += 22;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(32, y - 16, width - 64, 26);
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  ctx.textAlign = 'left';
  ctx.fillText('CHILLI VARIETY', 42, y);
  ctx.textAlign = 'center';
  ctx.fillText('BAGS', 260, y);
  ctx.fillText('NET WEIGHT', 350, y);
  ctx.fillText('RATE / KG', 450, y);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT (RS.)', width - 42, y);

  // Table Line Items
  items.forEach((item) => {
    y += 32;
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${item.varietyName}`, 42, y);

    ctx.font = '12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${item.bagsCount} bags`, 260, y);
    ctx.fillText(`${item.netWeightKg} kg`, 350, y);
    ctx.fillText(`Rs. ${item.ratePerKg}`, 450, y);

    ctx.textAlign = 'right';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`Rs. ${item.lineTotal.toLocaleString('en-LK')}`, width - 42, y);
  });

  // Divider
  y += 22;
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(32, y);
  ctx.lineTo(width - 32, y);
  ctx.stroke();

  // Summary Box
  y += 24;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(width - 300, y - 15, 268, 125);
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(width - 300, y - 15, 268, 125);

  const { totalPaid, advanceApplied, remainingCredit } = getSalePaymentTotals(sale);

  // Invoice Total
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('TOTAL INVOICE:', width - 285, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 15px monospace';
  ctx.fillText(`Rs. ${sale.totalAmount.toLocaleString('en-LK')}`, width - 45, y);

  // Cash Paid on Pickup or Buyer Advance
  y += 28;
  ctx.textAlign = 'left';
  ctx.fillStyle = advanceApplied > 0 ? '#0e7490' : '#16a34a';
  ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(advanceApplied > 0 ? 'Applied Buyer Advance:' : 'Cash Paid on Pickup:', width - 285, y);
  ctx.textAlign = 'right';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(
    `Rs. ${(advanceApplied > 0 ? advanceApplied : totalPaid).toLocaleString('en-LK')}`,
    width - 45,
    y
  );

  // Balance Due
  y += 28;
  ctx.textAlign = 'left';
  ctx.fillStyle = remainingCredit > 0 ? '#dc2626' : '#16a34a';
  ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('Cash Balance Due:', width - 285, y);
  ctx.textAlign = 'right';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(`Rs. ${remainingCredit.toLocaleString('en-LK')}`, width - 45, y);

  // Due Date status if credit
  y += 22;
  ctx.textAlign = 'right';
  ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  if (remainingCredit > 0) {
    ctx.fillStyle = '#b45309';
    ctx.fillText(`Payment Due: ${sale.dueDate}`, width - 45, y);
  } else if (advanceApplied > 0) {
    ctx.fillStyle = '#0e7490';
    ctx.fillText('Settled via Buyer Advance (Rs. 0 Due) ✓', width - 45, y);
  } else {
    ctx.fillStyle = '#16a34a';
    ctx.fillText('100% Fully Settled ✓', width - 45, y);
  }

  // Left totals summary
  const totalBags = items.reduce((acc, it) => acc + it.bagsCount, 0);
  const totalWeight = items.reduce((acc, it) => acc + it.netWeightKg, 0);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(`Total Volume: ${totalBags} bags (${formatWeight(totalWeight)})`, 35, y - 60);

  // Status Stamp Badge
  ctx.save();
  ctx.translate(140, y - 10);
  ctx.rotate(-0.08);
  ctx.strokeStyle = remainingCredit > 0 ? '#f59e0b' : advanceApplied > 0 ? '#06b6d4' : '#10b981';
  ctx.lineWidth = 2;
  ctx.strokeRect(-85, -18, 170, 36);
  ctx.fillStyle = remainingCredit > 0 ? '#b45309' : advanceApplied > 0 ? '#0e7490' : '#047857';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    remainingCredit > 0
      ? 'CREDIT / UNPAID'
      : advanceApplied > 0
      ? 'ADVANCE SETTLED'
      : 'PAID IN FULL',
    0,
    5
  );
  ctx.restore();

  // Notes if available
  if (sale.notes) {
    y += 35;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = 'italic 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(`Notes: ${sale.notes}`, 32, y);
  }

  // Perforated footer line
  y += 45;
  ctx.strokeStyle = '#94a3b8';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(32, y);
  ctx.lineTo(width - 32, y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Footer text
  y += 24;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('Thank you for your business! Fresh produce weighed on certified platform scales.', width / 2, y);

  // Trigger download
  const cleanBuyer = (sale.buyerName || 'buyer').replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `receipt_${sale.invoiceNo}_${cleanBuyer}.png`;

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 'image/png');
}
