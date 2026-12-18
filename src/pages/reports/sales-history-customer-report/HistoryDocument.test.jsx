import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import HistoryDocument, { PAGES_PER_VIEW } from "./HistoryDocument";
import { rowShapeKey, buildHistoryRows } from "./reportHelpers";

beforeEach(() => {
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
});

const line = (i, extra = {}) => ({ detail_code: i, dncode: "DN" + i, dndate: "2026-11-01", cuscode: "C" + (i % 3), cusname: "ลูกค้า " + (i % 3),
  socode: "SO" + i, stcode: "P" + (i % 5), stname: "สินค้า", qty: 1, price: 100, unit: "KG", vat: 0, remark: "", line_subtotal: 100, line_discount: 0, line_net_total: 100, ...extra });

test("rows that look the same share one shape key, different remarks do not", () => {
  const rows = buildHistoryRows([line(1), line(2), line(3, { remark: "ส่งด่วน" }), line(4, { qty: 1234567 })]).filter(r => r.type === "detail");
  const key = code => rowShapeKey(rows.find(r => r.row.dncode === code));
  expect(key("DN1")).toBe(key("DN2"));
  expect(key("DN3")).not.toBe(key("DN1"));
  const keys = rows.map(r => rowShapeKey(r));
  expect(new Set(keys).size).toBe(3);
});

test("large report shows only one batch of pages on screen", async () => {
  /* jsdom ไม่คำนวณ layout: กำหนดให้กระดาษสูง 700px บรรทัดละ 20px */
  const spy = jest.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function () {
    return { height: this.classList.contains("history-paper") ? 700 : 20 };
  });
  const data = Array.from({ length: 3000 }, (_, i) => line(i + 1));
  render(<MemoryRouter><div className="history-report"><HistoryDocument data={data} filters={{ date_from: "2026-11-01", date_to: "2026-11-30" }} generatedAt="2026-12-18" /></div></MemoryRouter>);
  expect(await screen.findByText(/จากทั้งหมด/, {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.getAllByLabelText(/^รายงานหน้า /)).toHaveLength(PAGES_PER_VIEW);
  expect(screen.getAllByText(/^DN\d+$/).length).toBeLessThan(3000);
  spy.mockRestore();
});
