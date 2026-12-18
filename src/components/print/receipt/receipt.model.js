import dayjs from "dayjs";

/* บรรทัดรายการสูงสุดต่อหน้า 9x11 นิ้ว (เว้นที่หัวและท้ายฟอร์มไว้แล้ว) */
export const LINES_PER_PAGE = 20;
const NAME_CHARS_PER_LINE = 30;

/* วันที่แบบ dd/mm/ปี พ.ศ. สองหลัก เช่น 16/12/69 */
export const formatBE = (value) => {
  const date = dayjs(value);
  if (!value || !date.isValid()) return "-";
  return date.format("DD/MM/") + String((date.year() + 543) % 100).padStart(2, "0");
};

export const itemName = ({ stname, stnameEN }) => {
  const thai = String(stname || "").trim();
  const english = String(stnameEN || "").trim();
  return !english || thai.toLowerCase().includes(english.toLowerCase()) ? thai : `${thai} (${english})`;
};

/* ขายเงินสด = ใบส่งของใบเดียว แจกแจงสินค้าได้เลย
   ลูกค้าเครดิตรวมหลายใบ (บางบิลเกิน 300 รายการ) เริ่มที่สรุปตามใบวางบิล */
export const defaultView = (items) =>
  items.length && new Set(items.map((row) => row.dncode)).size === 1 ? "items" : "bills";

/* สระบน/ล่างและวรรณยุกต์ไทยไม่กินความกว้าง */
const nameLines = (name) =>
  Math.max(1, Math.ceil(name.replace(/[ัิ-ฺ็-๎]/g, "").length / NAME_CHARS_PER_LINE));

export function paginate(rows) {
  const pages = [[]];
  let used = 0;
  rows.forEach((row, index) => {
    const lines = nameLines(row.name);
    if (used && used + lines > LINES_PER_PAGE) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push({ ...row, no: index + 1 });
    used += lines;
  });
  return pages;
}
