/* วันที่ทั้งหมดเป็นข้อความ YYYY-MM-DD จึงเทียบก่อน/หลังด้วย < > ได้ตรงๆ */
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const thaiMonth = (d) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${String(Number(d.slice(0, 4)) + 543).slice(2)}`;
export const thaiDate = (d) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(0, 4)) + 543}`;
export const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const addMonths = (d, n) => {
  const [y, m] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
};
export const bangkokToday = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
/* ตำแหน่ง (%) บนแกน 6 เดือน ทุกเดือนกว้างเท่ากัน แถบสิ้นเดือนจึงจบตรงเส้นแบ่งพอดี */
export const position = (d, from) => {
  const [y, m, day] = d.split("-").map(Number);
  const months = (y - Number(from.slice(0, 4))) * 12 + m - Number(from.slice(5, 7));
  return ((months + (day - 1) / new Date(Date.UTC(y, m, 0)).getUTCDate()) / 6) * 100;
};

export const isLive = (catalog, date) =>
  catalog.active_status === "Y" && catalog.start_date <= date && catalog.stop_date >= date;

/* ชุดที่วันทับกันแยกคนละแถว จะได้เห็นครบทุกชุด ชุดที่ปิดใช้งานอยู่แถวล่างสุด */
export const stackCatalogs = (catalogs, from, to) => {
  const pack = (list) => list.reduce((rows, c) => {
    const row = rows.find((r) => r[r.length - 1].stop_date < c.start_date);
    if (row) row.push(c);
    else rows.push([c]);
    return rows;
  }, []);
  const shown = catalogs.filter((c) => c.start_date < to && c.stop_date >= from)
    .sort((a, b) => (a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : 0));
  return [...pack(shown.filter((c) => c.active_status === "Y")), ...pack(shown.filter((c) => c.active_status !== "Y"))];
};

/* % ที่เปลี่ยนจากราคาชุดก่อน (null = ไม่มีราคาก่อนหน้าให้เทียบ หรือยังไม่ใส่ราคา) */
export const pctChange = ({ price, previous_price: previous }) =>
  previous === null || previous === undefined || Number(previous) <= 0 || !(Number(price) > 0)
    ? null
    : Math.round(((Number(price) - Number(previous)) / Number(previous)) * 1000) / 10;
export const pctText = (v) => (v === null ? "-" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}%`);
