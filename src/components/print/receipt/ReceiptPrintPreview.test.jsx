import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ReceiptPrintPreview from "./ReceiptPrintPreview";
import { LINES_PER_PAGE, defaultView, formatBE, itemName, paginate } from "./receipt.model";

const mockGet = jest.fn();
jest.mock("../../../service/Receipt.service", () => () => ({ get: (...args) => mockGet(...args) }));
jest.mock("../../../service/Authenticate.service", () => ({ Authenticate: () => ({ getUserInfo: () => ({ firstname: "YUI" }) }) }));

const item = (name, qty, price, dncode = "DN1") => ({ stname: name, stnameEN: "", qty, price, unit: "Kg.", dncode });
const receipt = (items, extra = {}) => ({ data: { data: {
  header: { recode: "RE691200001", cuscode: "เงินสด", cusname: "ลูกค้าซื้อเงินสดหน้าร้าน", redate: "2026-12-16",
    total_price: "745.00", total_discount: "0.00", grand_total_price: "745.00", remark: "มารับเอง", created_by: "MOOK", ...extra },
  detail: [{ blcode: "BI691200001", total_price: "745.00" }], items,
} } });
const open = () => render(<MemoryRouter><ReceiptPrintPreview /></MemoryRouter>);
beforeEach(() => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
});

test("cash sale prints its products, amounts and total in words", async () => {
  mockGet.mockResolvedValue(receipt([item("มะนาวเหลือง", "5.00", "65.00"), item("พริกยักษ์เขียว", "6.00", "70.00")]));
  open();
  await screen.findByText("มะนาวเหลือง");
  ["โทร : 098 192 9391", "16/12/69", "5.000", "325.00", "420.00", "745.00", "(เจ็ดร้อยสี่สิบห้าบาทถ้วน).", "มารับเอง"]
    .forEach((text) => expect(screen.getByText(text)).toBeTruthy());
});

test("credit receipt starts with bills and can switch to products", async () => {
  mockGet.mockResolvedValue(receipt([item("แครอท", "1", "45", "DN1"), item("แตงกวา", "1", "700", "DN2")]));
  open();
  await screen.findByText("ใบวางบิลเลขที่ BI691200001");
  fireEvent.click(screen.getByText("แสดงรายการสินค้า"));
  expect(screen.getByText("แครอท")).toBeTruthy();
});

test("cancelled receipt cannot be printed", async () => {
  mockGet.mockResolvedValue(receipt([], { active_status: "N" }));
  open();
  await screen.findByText(/ถูกยกเลิกแล้ว/);
});

test("form helpers", () => {
  expect(formatBE("2026-12-16")).toBe("16/12/69");
  expect(itemName({ stname: "แครอท", stnameEN: "Carrot" })).toBe("แครอท (Carrot)");
  expect(itemName({ stname: "แครอท (Carrot)", stnameEN: "carrot" })).toBe("แครอท (Carrot)");
  expect(defaultView([])).toBe("bills");
  const pages = paginate(Array.from({ length: LINES_PER_PAGE + 1 }, () => ({ name: "แครอท" })));
  expect(pages.map((page) => page.length)).toEqual([LINES_PER_PAGE, 1]);
  expect(pages[1][0].no).toBe(LINES_PER_PAGE + 1);
});

test("cash bill is titled as cash and lists products even across delivery notes", async () => {
  mockGet.mockResolvedValue(receipt([item("กะเพรา", 1, 100, "DN1"), item("โหระพา", 2, 50, "DN2")], { is_cash: true }));
  render(<MemoryRouter><ReceiptPrintPreview /></MemoryRouter>);
  expect(await screen.findByText("ใบเสร็จรับเงิน (เงินสด)")).toBeTruthy();
  expect(screen.getByText("โหระพา")).toBeTruthy();
  expect(screen.getByText("แสดงตามใบส่งของ")).toBeTruthy();
});
