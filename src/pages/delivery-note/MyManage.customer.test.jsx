import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Modal } from "antd";
import { MemoryRouter } from "react-router-dom";
import DeliveryNoteManage from "./MyManage";

const mockGet = jest.fn();
const mockChange = jest.fn();
const mockBilling = jest.fn();
const mockUpdate = jest.fn();
jest.mock("../../service/DeliveryNote.service", () => () => ({
  get: (...args) => mockGet(...args),
  update: (...args) => mockUpdate(...args),
  changeCustomer: (...args) => mockChange(...args),
}));
jest.mock("../../service/BillingNote.Service", () => () => ({ checkBillingByDncode: (...args) => mockBilling(...args) }));
jest.mock("../../service/SO.service", () => () => ({}));
jest.mock("../../service/Customer.Service", () => () => ({}));
jest.mock("../../service/Options.service", () => () => ({
  optionsUnit: async () => ({ data: { data: [] } }),
  optionsItems: async () => ({ data: { data: [] } }),
}));
jest.mock("../../components/modal/customers/ModalCustomers", () => ({ values }) =>
  <button onClick={() => values({ cuscode: "NEW" })}>เลือก NEW</button>);
jest.mock("../../components/modal/so-for-dn", () => ({ ModalSO: () => null }));
jest.mock("../../components/button", () => ({ ButtonBack: () => null }));
jest.mock("../../components/icon", () => ({ CloseCircleFilledIcon: () => null }));

const documentData = (cuscode) => ({ data: {
  header: { dncode: "DN1", cuscode, cusname: "Customer " + cuscode, address: "Address " + cuscode,
    dndate: "2026-12-16", remark: "Ref", issue_status: "ยังไม่ตัดสต๊อก", doc_status: "จัดเตรียมสินค้าแล้ว" },
  detail: [{ code: 1, socode: "IV1", stcode: "P1", stname: "สินค้าเดิม", unit: "KG", qty: "1.000", price: "10.000" }],
} });
const plan = { old: "OLD", orders: [{ socode: "IV1", date: "2026-12-16", discount: 0 }], lines: [], mode: "keep", discount: 0 };
beforeEach(() => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  mockGet.mockReset().mockResolvedValue(documentData("OLD"));
  mockBilling.mockReset().mockResolvedValue({ data: { data: [] } });
  mockChange.mockReset();
});
async function openEditor() {
  render(<MemoryRouter initialEntries={[{ pathname: "/delivery-note/manage/edit", state: { config: { action: "edit", code: "DN1" } } }]}>
    <DeliveryNoteManage />
  </MemoryRouter>);
  await screen.findByDisplayValue("OLD");
  const trigger = screen.getByText("เปลี่ยนลูกค้า").closest("button");
  await waitFor(() => expect(trigger.disabled).toBe(false));
  return trigger;
}
test("change from the code field refreshes customer and items without a second Save", async () => {
  mockGet.mockResolvedValueOnce(documentData("OLD")).mockResolvedValue(documentData("NEW"));
  mockChange.mockResolvedValueOnce({ data: plan })
    .mockResolvedValueOnce({ data: { ...plan, customer: { cuscode: "NEW", cusname: "Customer NEW" }, revision: "rev" } })
    .mockResolvedValueOnce({ data: { saved: true, printed: 0 } });
  fireEvent.click(await openEditor());
  fireEvent.click(await screen.findByText("เลือกลูกค้าใหม่"));
  fireEvent.click(screen.getByText("เลือก NEW"));
  await screen.findByText("NEW · Customer NEW");
  fireEvent.click(screen.getByText("ยืนยันเปลี่ยนลูกค้า"));
  await screen.findByDisplayValue("NEW");
  expect(screen.getByDisplayValue("Customer NEW")).toBeTruthy();
  expect(screen.getByDisplayValue("Address NEW")).toBeTruthy();
  expect(screen.getByText("สินค้าเดิม")).toBeTruthy();
  expect(mockChange).toHaveBeenLastCalledWith({ action: "save", code: "DN1", customer: "NEW", mode: "keep", revision: "rev" });
});
test("locked form lets users read the linked payment steps", async () => {
  mockBilling.mockResolvedValue({ data: { data: [{ blcode: "BI1", edit_locked: 1 }] } });
  mockChange.mockResolvedValue({ data: { blocked: true, code: "DN1", bills: [{ blcode: "BI1", receipts: [{ recode: "RE1", paid: true }] }] } });
  fireEvent.click(await openEditor());
  await screen.findByText("ยังเปลี่ยนลูกค้าไม่ได้");
  expect(screen.getAllByText("RE1").length).toBeGreaterThan(0);
  expect(screen.queryByText("ยืนยันเปลี่ยนลูกค้า")).toBeNull();
});
test("does not reload over a draft", async () => {
  const trigger = await openEditor();
  fireEvent.change(screen.getByDisplayValue("Ref"), { target: { value: "Unfinished" } });
  fireEvent.click(trigger);
  await screen.findByText(/มีข้อมูลที่ยังไม่ได้บันทึก/);
  expect(mockChange).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("Unfinished")).toBeTruthy();
});

test.each([
  [403, { message: "กรุณาตรวจสอบสิทธิ์แก้ไขเมนูใบขายสินค้า" }, /สิทธิ์แก้ไขเมนูใบขายสินค้า/],
  [404, {}, /อัปเดตไฟล์ระบบใบส่งสินค้า/],
  [400, { message: "ยังไม่มีตารางประวัติการเปลี่ยนลูกค้า" }, /ยังไม่มีตารางประวัติ/],
])("explains the blocker when the transfer service responds with %s", async (status, data, text) => {
  mockChange.mockRejectedValue({ response: { status, data } });
  fireEvent.click(await openEditor());
  await screen.findByText(text);
  expect(screen.queryByText("ยืนยันเปลี่ยนลูกค้า")).toBeNull();
  expect(screen.getByDisplayValue("OLD")).toBeTruthy();
});

test.each([
  [["ใบขายสินค้า"], /ในเมนูใบขายสินค้า \(/],
  [["ใบส่งของ", "ใบขายสินค้า"], /ในเมนูใบส่งของ และ ใบขายสินค้า \(/],
  [[], null],
])("cancelling needs the delete permission of both menus (missing %j)", async (missing, reason) => {
  const data = documentData("OLD");
  Object.assign(data.data.header, { cancel_missing: missing, can_cancel: !missing.length });
  mockGet.mockResolvedValue(data);
  await openEditor();
  const button = screen.getByText("ยกเลิกใบส่งสินค้า").closest("button");
  await waitFor(() => expect(button.disabled).toBe(!!missing.length));
  if (reason) expect(screen.getByText(reason)).toBeTruthy();
  else expect(screen.queryByText(/ยังไม่มีสิทธิ์/)).toBeNull();
});

test("a zero price cannot be saved", async () => {
  const data = documentData("OLD");
  data.data.detail[0].price = "0.00";
  mockGet.mockResolvedValue(data);
  const error = jest.spyOn(Modal, "error").mockImplementation(() => {});
  const confirm = jest.spyOn(Modal, "confirm").mockImplementation(() => {});
  await openEditor();
  fireEvent.click(screen.getAllByText("Save")[0]);
  await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
  render(error.mock.calls[0][0].content);
  expect(screen.getByText("ราคาต้องมากกว่า 0").closest("li").textContent).toContain("แถวที่ 1 P1 สินค้าเดิม");
  expect(confirm).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
});
