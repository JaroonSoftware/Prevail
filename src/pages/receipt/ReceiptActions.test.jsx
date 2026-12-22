import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { requestService } from "../../service/Request.service";
import ReceiptManage from "./MyManage";
import { CancelReceipt, CancelledNotice } from "./ReceiptActions";

jest.mock("../../service/Request.service", () => ({ requestService: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock("../../service/Options.service", () => () => ({}));
jest.mock("../../service/BillingNote.Service", () => () => ({
  getlist: async () => ({ data: { data: { header: [{ blcode: "BL1", total_price: 250, discount: 10 }] } } }),
}));
jest.mock("../../components/button", () => ({ ButtonBack: () => null }));
jest.mock("../../components/modal/customers/ModalCustomers", () => ({ values }) =>
  <button onClick={() => values({ cuscode: "C1", cusname: "Test" })}>Test customer</button>);
jest.mock("../../components/modal/billing/MyModal", () => ({ values }) =>
  <button onClick={() => values([{ blcode: "BL1" }])}>Test bill</button>);
jest.mock("../../components/modal/payment/MyModal", () => () => null);

beforeEach(() => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
});

test("both save buttons require a file and submit the file with the selected bill", async () => {
  requestService.get.mockResolvedValue({ data: { data: "RE123" } });
  requestService.post.mockResolvedValue({ data: { data: { document_code: "RE124" } } });
  const state = { config: { action: "create" } };
  render(<MemoryRouter initialEntries={[{ pathname: "/receipt/manage/create", state }]}><ReceiptManage /></MemoryRouter>);
  await screen.findByText(/RE123/);
  const saves = screen.getAllByLabelText("บันทึก");
  expect(saves).toHaveLength(2);
  saves.forEach(button => expect(button.disabled).toBe(true));
  fireEvent.click(screen.getByLabelText("เลือกลูกค้า", { selector: "button" }));
  fireEvent.click(screen.getByText("Test customer"));
  fireEvent.click(screen.getByText("เลือกใบวางบิล"));
  fireEvent.click(screen.getByText("Test bill"));
  await screen.findByText("BL1");
  const file = new File(["example"], "proof.pdf", { type: "application/pdf" });
  fireEvent.change(screen.getByLabelText("ไฟล์แนบใบเสร็จ", { selector: "input" }), { target: { files: [file] } });
  await waitFor(() => expect(saves[0].disabled).toBe(false));
  fireEvent.click(saves[1]);
  await waitFor(() => expect(requestService.post).toHaveBeenCalledTimes(1));
  const [url, body] = requestService.post.mock.calls[0];
  expect(url).toBe("/receipt/manage.php");
  expect(body.get("files[]").name).toBe("proof.pdf");
  expect(body.get("file_count")).toBe("1");
  expect(JSON.parse(body.get("payload")).detail[0].blcode).toBe("BL1");
}, 60000);

test("a paid cash bill can still be cancelled", () => {
  render(<CancelReceipt receipt={{ recode: "RE1", can_cancel: true, is_cash: true, has_payment: true, doc_status: "ชำระเงินครบแล้ว" }} />);
  expect(screen.getByRole("button").disabled).toBe(false);
});

const receipt = { recode: "RE1", can_cancel: true, doc_status: "รอชำระเงิน" };
test("confirmation cancels only the selected receipt", async () => {
  const done = jest.fn();
  requestService.delete.mockResolvedValue({ data: { status: 1 } });
  render(<CancelReceipt receipt={receipt} onCancelled={done} />);
  fireEvent.click(screen.getByText("ยกเลิกใบเสร็จรับเงิน"));
  expect(requestService.delete).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText("ยืนยันยกเลิกใบเสร็จ"));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(requestService.delete).toHaveBeenCalledWith("/receipt/manage.php?code=RE1", {});
});

test("blocks paid receipts and preserves cancellation history", () => {
  const { rerender } = render(<CancelReceipt receipt={{ ...receipt, has_payment: true }} />);
  expect(screen.getByRole("button").disabled).toBe(true);
  const cancelled = { ...receipt, active_status: "N", updated_by: "Tester" };
  rerender(<><CancelReceipt receipt={cancelled} /><CancelledNotice receipt={cancelled} /></>);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText(/ผู้ยกเลิก Tester/)).toBeTruthy();
});

// Keep last: its result dialog stays open in the document body.
test("cash bill tab picks delivery notes, requires a file and is sent as cash", async () => {
  requestService.get.mockImplementation(async (url) => ({ data: { data: url.includes("cash-notes")
    ? [{ dncode: "DN1", dndate: "2026-12-18", total_price: 250, discount: 10, legacy: 0 }] : "RE123" } }));
  requestService.post.mockClear();
  requestService.post.mockResolvedValue({ data: { data: { document_code: "RE124" } } });
  const state = { config: { action: "create" } };
  render(<MemoryRouter initialEntries={[{ pathname: "/receipt/manage/create", state }]}><ReceiptManage /></MemoryRouter>);
  await screen.findByText(/RE123/);
  fireEvent.click(screen.getByText("ออกบิลเงินสด"));
  fireEvent.click(screen.getByLabelText("เลือกลูกค้า", { selector: "button" }));
  fireEvent.click(screen.getByText("Test customer"));
  fireEvent.click(screen.getByText("เลือกใบส่งของ"));
  await screen.findByText("DN1");
  expect(requestService.get).toHaveBeenCalledWith("/receipt/cash-notes.php?cuscode=C1", expect.anything());
  const boxes = screen.getAllByLabelText("", { selector: "[type=checkbox]" });
  fireEvent.click(boxes[boxes.length - 1]);
  fireEvent.click(screen.getByText("ยืนยันเลือกเอกสาร"));
  await waitFor(() => expect(screen.getAllByText("240.00").length).toBeGreaterThan(0));
  screen.getAllByLabelText("บันทึก").forEach((button) => expect(button.disabled).toBe(true));
  fireEvent.change(screen.getByLabelText("ไฟล์แนบใบเสร็จ", { selector: "input" }),
    { target: { files: [new File(["example"], "cash.pdf", { type: "application/pdf" })] } });
  await waitFor(() => expect(screen.getAllByLabelText("บันทึก")[0].disabled).toBe(false));
  fireEvent.click(screen.getAllByLabelText("บันทึก")[0]);
  await waitFor(() => expect(requestService.post).toHaveBeenCalledTimes(1));
  const body = requestService.post.mock.calls[0][1];
  const payload = JSON.parse(body.get("payload"));
  expect(body.get("file_count")).toBe("1");
  expect(body.get("files[]").name).toBe("cash.pdf");
  expect(payload.header).toMatchObject({ receipt_type: "cash", cuscode: "C1", grand_total_price: 240 });
  expect(payload.detail.map((row) => row.dncode)).toEqual(["DN1"]);
  expect(await screen.findByText("พิมพ์บิลเงินสด")).toBeTruthy();
}, 60000);
