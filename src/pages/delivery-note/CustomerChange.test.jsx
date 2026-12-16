import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import CustomerChange, { BillingSteps } from "./CustomerChange";

const mockChange = jest.fn();
jest.mock("../../service/DeliveryNote.service", () => () => ({ changeCustomer: (...args) => mockChange(...args) }));
jest.mock("../../components/DocumentLink", () => ({ code }) => code);
jest.mock("../../components/modal/customers/ModalCustomers", () => ({ values }) =>
  <button onClick={() => values({ cuscode: "NEW" })}>เลือก NEW</button>);

const master = { dncode: "DN1", cuscode: "OLD", cusname: "ลูกค้าก่อนเปลี่ยน" };
const plan = { code: "DN1", mode: "keep", old: "OLD", orders: [{ socode: "IV1", date: "2026-12-15", discount: 0 }],
  printed: 1, discount: 5, lines: [] };
const selected = { ...plan, revision: "checked", customer: { cuscode: "NEW", cusname: "ลูกค้าใหม่" } };
const blocked = { blocked: true, code: "DN1", bills: [
  { blcode: "BI1", shared: true, receipts: [{ recode: "RE1", paid: true }] },
  { blcode: "BI2", shared: false, receipts: [] },
] };

beforeEach(() => {
  mockChange.mockReset();
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
});

test("payment, receipt and bill steps appear in order and distinguish a shared bill", () => {
  const { container } = render(<BillingSteps plan={blocked} />);
  const steps = Array.from(container.querySelectorAll("li"), (li) => li.textContent);
  expect(steps[0]).toContain("RE1 มีการรับชำระแล้ว");
  expect(steps[1]).toContain("ยกเลิกใบเสร็จรับเงิน RE1");
  expect(steps[2]).toContain("BI1 นำเฉพาะ DN1 ออก");
  expect(steps[3]).toContain("BI2 มีใบส่งสินค้าใบนี้ใบเดียว");
});

async function choose() {
  fireEvent.click(await screen.findByText("เลือกลูกค้าใหม่"));
  fireEvent.click(await screen.findByText("เลือก NEW"));
  await screen.findByText(/NEW · ลูกค้าใหม่/);
}

test("defaults to keeping prices, warns about reprinting and handles a bill added during confirmation", async () => {
  mockChange.mockResolvedValueOnce({ data: plan }).mockResolvedValueOnce({ data: selected }).mockResolvedValueOnce({ data: blocked });
  const saved = jest.fn();
  render(<CustomerChange master={master} onSaved={saved} />);
  await choose();
  expect(screen.getByText(/พิมพ์ใบส่งสินค้าแล้ว 1/)).toBeTruthy();
  fireEvent.click(screen.getByText("ยืนยันเปลี่ยนลูกค้า"));
  await screen.findByText("ยังเปลี่ยนลูกค้าไม่ได้");
  expect(mockChange).toHaveBeenLastCalledWith({ action: "save", code: "DN1", mode: "keep", customer: "NEW", revision: "checked" });
  expect(saved).not.toHaveBeenCalled();
  expect(screen.queryByText("ยืนยันเปลี่ยนลูกค้า")).toBeNull();
});

test("issued stock only allows transfer with unchanged prices", async () => {
  mockChange.mockResolvedValueOnce({ data: { ...plan, issued: true } })
    .mockResolvedValueOnce({ data: { ...selected, issued: true } }).mockResolvedValueOnce({ data: { saved: true } });
  const saved = jest.fn();
  render(<CustomerChange master={master} onSaved={saved} />);
  await choose();
  expect(screen.queryByRole("radio")).toBeNull();
  fireEvent.click(screen.getByText("ยืนยันเปลี่ยนลูกค้า"));
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
});

test("catalog without a matching price cannot be confirmed", async () => {
  mockChange.mockResolvedValueOnce({ data: plan }).mockResolvedValueOnce({ data: selected })
    .mockResolvedValueOnce({ data: { ...selected, mode: "catalog", lines: [
      { kind: "dn", document: "DN1", code: 1, price: "15", new_price: null, qty: 2 },
    ] } });
  render(<CustomerChange master={master} />);
  await choose();
  fireEvent.click(screen.getByText(/ใช้ราคาจากแคตตาล็อก/));
  await screen.findByText(/บางรายการไม่มีราคา/);
  expect(screen.getByText("ยืนยันเปลี่ยนลูกค้า").closest("button").disabled).toBe(true);
});
