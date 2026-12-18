import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import dayjs from "dayjs";
import BillingAccess from "./MyAccess";
import { clearMyAccessSearchCookie, saveMyAccessSearchCookie } from "../../utils/myaccessSearchCookie";

const mockSearch = jest.fn();
jest.mock("../../service/BillingNote.Service", () => () => ({ search: (...args) => mockSearch(...args) }));

const DUE = "31/12/2026";
const open = async () => {
  render(<MemoryRouter><BillingAccess /></MemoryRouter>);
  await screen.findByText("30 วัน");
};
beforeEach(() => {
  localStorage.clear();
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  mockSearch.mockResolvedValue({ data: { data: [{ blcode: "BI1", bldate: "2026-12-01", cuscode: "A", cusname: "ลูกค้า A",
    payment: "30 วัน", duedate: "2026-12-31", doc_status: "ยกเลิก", created_name: "MOOK" }] } });
});

test("hides a column, remembers it, and restores all columns", async () => {
  await open();
  expect(screen.getByText(DUE)).toBeTruthy();
  fireEvent.click(screen.getByText("แสดง/ซ่อนคอลัมน์"));
  expect((await screen.findByLabelText("เลขที่ใบวางบิล", { selector: "[type=checkbox]" })).disabled).toBe(true);
  fireEvent.click(screen.getByLabelText("วันครบกำหนดชำระเงิน", { selector: "[type=checkbox]" }));
  expect(screen.queryByText(DUE)).toBeNull();

  cleanup();
  await open();
  expect(screen.queryByText(DUE)).toBeNull();
  fireEvent.click(screen.getByText("แสดง/ซ่อนคอลัมน์"));
  fireEvent.click(await screen.findByText("แสดงทั้งหมด"));
  expect(screen.getByText(DUE)).toBeTruthy();
});

test("broken saved settings do not break the page", async () => {
  localStorage.setItem("prevail-billing-hidden-columns", "{bad");
  await open();
  expect(screen.getByText(DUE)).toBeTruthy();
});

test("searches by payment terms and restores the due date range", async () => {
  saveMyAccessSearchCookie("billing", { searchValues: { payment: "30 วัน", duedate: [dayjs("2026-12-01"), dayjs("2026-12-31")] } });
  await open();
  expect(mockSearch.mock.calls.pop()[0]).toMatchObject({ payment: "30 วัน", duedate_form: "2026-12-01", duedate_to: "2026-12-31" });
  clearMyAccessSearchCookie("billing");
});
