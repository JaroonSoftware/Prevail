const number = (value) => Number(value || 0);

/** รวมยอดวางบิลและยอดจ่ายจริงเข้ากับยอดขาย แล้วจัดอันดับตามยอดวางบิล (ยังไม่วางบิลเรียงตามยอดขาย) */
export const rankByBilling = (rows = [], billing = []) => {
  const bills = new Map(billing.map((bill) => [bill.cuscode || "-", bill]));
  const withBill = (row) => {
    const bill = bills.get(row.cuscode);
    bills.delete(row.cuscode);
    return { ...row, billedTotal: number(bill?.billed_total), paidTotal: number(bill?.paid_total) };
  };
  const merged = rows.map(withBill);
  /* มียอดวางบิล แต่ไม่มียอดขายในช่วงนี้ */
  [...bills.values()].forEach((bill) => merged.push(withBill({
    key: `${bill.cuscode || ""}__billing`,
    cuscode: bill.cuscode || "-",
    cusname: bill.cusname || "-",
    totalSubtotal: 0,
    totalVatAmount: 0,
    totalNet: 0,
  })));
  return merged.sort((a, b) => b.billedTotal - a.billedTotal || number(b.totalNet) - number(a.totalNet)
    || a.cuscode.localeCompare(b.cuscode, "th"));
};

export const billingTotals = (rows = []) => rows.reduce((total, row) => ({
  billed: total.billed + number(row.billedTotal),
  paid: total.paid + number(row.paidTotal),
}), { billed: 0, paid: 0 });
