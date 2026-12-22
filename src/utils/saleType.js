/* ประเภทการขาย ระบุที่ใบขายสินค้า แล้วใบส่งของ/ใบวางบิล/ใบเสร็จใช้ตาม (ตรงกับ api/common/sale-type.php) */
export const SALE_TYPES = [
  { value: "credit", label: "วางบิล (เครดิต)" },
  { value: "cash", label: "บิลเงินสด" },
];
export const isCashSale = (type) => type === "cash";
export const saleTypeLabel = (type) => SALE_TYPES[isCashSale(type) ? 1 : 0].label;
