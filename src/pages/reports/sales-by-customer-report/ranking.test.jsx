import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import SalesByCustomerReport from "./MyReport";
import PrintPreview from "../../../components/print/sales-by-customer-report/MyPrintPreview";

const mockCookie = jest.fn();
jest.mock("../../../service/Report.service", () => () => ({ getSalesByCustomer: async () => ({ data: {
  data: [
    { dncode: "DN1", cuscode: "A", cusname: "ขายมาก", sodate: "2026-12-01", qty: 1, price: 900, vat: 0 },
    { dncode: "DN2", cuscode: "B", cusname: "วางบิลมาก", sodate: "2026-12-01", qty: 1, price: 500, vat: 0 },
  ],
  billing: [
    { cuscode: "B", cusname: "วางบิลมาก", billed_total: "450.00", paid_total: "400.00" },
    { cuscode: "C", cusname: "ใบส่งเดือนก่อน", billed_total: "300.00", paid_total: "0.00" },
  ],
} }) }));
jest.mock("../../../utils/myaccessSearchCookie", () => ({
  saveMyAccessSearchCookie: () => {}, clearMyAccessSearchCookie: () => {}, loadMyAccessSearchCookie: () => mockCookie(),
}));

const names = () => screen.getAllByText(/^(ขายมาก|วางบิลมาก|ใบส่งเดือนก่อน)$/).map((el) => el.textContent);
beforeEach(() => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  mockCookie.mockReturnValue(null);
});

test("ranking follows the billed total and shows the money received", async () => {
  render(<SalesByCustomerReport />);
  await screen.findByText("ขายมาก");
  expect(names()).toEqual(["ขายมาก", "วางบิลมาก"]);
  expect(screen.queryByText("ยอดวางบิล")).toBeNull();
  fireEvent.click(screen.getByText("จัดอันดับ"));
  await screen.findByText("ยอดจ่ายจริง");
  expect(names()).toEqual(["วางบิลมาก", "ใบส่งเดือนก่อน", "ขายมาก"]);
  expect(screen.getByText("750.00")).toBeTruthy();
  expect(screen.getAllByText("400.00")).toHaveLength(2);
});

test("the printed ranking matches the screen", async () => {
  mockCookie.mockReturnValue({ searchValues: { viewMode: "ranking" } });
  render(<PrintPreview />);
  await screen.findByText("ขายมาก");
  expect(names()).toEqual(["วางบิลมาก", "ใบส่งเดือนก่อน", "ขายมาก"]);
  expect(screen.getByText("750.00")).toBeTruthy();
});
