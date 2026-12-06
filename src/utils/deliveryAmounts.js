export function remainingQuantity(row) {
  const ordered = Math.round(Number(row?.qty || 0) * 1000);
  const delivered = Math.round(Number(row?.delamount || 0) * 1000);
  return (ordered - delivered) / 1000;
}

export function roundBaht(value) {
  return Math.round((value + Math.abs(value) * Number.EPSILON) * 100) / 100;
}

export function deliveryAmounts(rows, percent, savedDiscount) {
  const subtotal = rows.reduce(
    (sum, row) => sum + Number(row.qty || 0) * Number(row.price || 0), 0
  );
  const gross = roundBaht(subtotal);
  const discount = savedDiscount == null ? roundBaht(subtotal * percent / 100) : Number(savedDiscount);
  return { gross, discount, net: roundBaht(gross - discount) };
}
