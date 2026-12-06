import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import GoodsReceiptManage from "./MyManage";

const mockCancel = jest.fn();
const mockGet = jest.fn();
jest.mock("../../service/GoodsReceipt.service", () => () => ({
  get: (...args) => mockGet(...args),
  cancel: (...args) => mockCancel(...args),
}));
jest.mock("../../service/Options.service", () => () => ({
  optionsUnit: async () => ({ data: { data: [] } }),
}));
jest.mock("../../components/button", () => ({ ButtonBack: () => null }));
jest.mock("../../components/modal/supplier/ModalSupplier", () => () => null);
jest.mock("../../components/modal/itemsbyGR/modal-items", () => ({ ModalItems: () => null }));

function open(header = {}) {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  mockGet.mockResolvedValue({ data: { data: {
    header: { grcode: "GR1", grdate: "2026-12-06", active_status: "Y", doc_status: "รอชั่งสินค้า", can_cancel: true, ...header },
    detail: [{ code: 1, pocode: "PO1", stname: "สินค้า A", qty: 2, ordered_qty: 10, recamount: 4 }],
  } } });
  const state = { config: { action: "edit", code: "GR1" } };
  render(<MemoryRouter initialEntries={[{ pathname: "/goods-receipt/manage/edit", state }]}>
    <GoodsReceiptManage />
  </MemoryRouter>);
}

test("requires confirmation and cancels the selected GR", async () => {
  open();
  fireEvent.click(await screen.findByText("ยกเลิกใบรับสินค้า"));
  expect(mockCancel).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText("ยืนยันยกเลิกใบรับสินค้า"));
  await waitFor(() => expect(mockCancel).toHaveBeenCalledWith("GR1"));
});

test("keeps cancelled details and audit information visible", async () => {
  open({ active_status: "N", updated_name: "Tester", updated_date: "2026-12-06 10:15:00" });
  await screen.findByText(/ผู้ยกเลิก Tester/);
  expect(screen.getByText("สินค้า A")).toBeTruthy();
  expect(screen.queryByText("ยกเลิกใบรับสินค้า")).toBeNull();
});

test("disables cancellation for used barcodes", async () => {
  open({ labels_used: 1 });
  const button = await screen.findByRole("button", { name: "ยกเลิกใบรับสินค้า" });
  expect(button.disabled).toBe(true);
});

test("does not offer cancellation without delete permission", async () => {
  open({ can_cancel: false });
  await screen.findByText(/ไม่มีสิทธิ์ยกเลิก/);
  expect(screen.queryByText("ยกเลิกใบรับสินค้า")).toBeNull();
});
