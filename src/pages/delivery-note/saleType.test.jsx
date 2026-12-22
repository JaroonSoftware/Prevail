import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { requestService } from "../../service/Request.service";
import DeliveryNoteManage from "./MyManage";
import DeliveryNoteView from "./MyPageView";
import SalesOrderManage from "../so/MyManage";
import SalesOrderView from "../so/MyPageView";

jest.mock("../../service/Request.service", () => ({
  requestService: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
  getParmeter: (p) => Object.keys(p).map((n) => `${n}=${p[n]}`).join("&"),
}));
jest.mock("../../components/button", () => ({ ButtonBack: () => null }));
jest.mock("../items/MyManage", () => () => null);
jest.mock("../../components/modal/customers/ModalCustomers", () => ({ values, fetchOptions }) => (
  <button onClick={() => { fetchOptions?.(); values({ cuscode: "C1", cusname: "Test" }); }}>Test customer</button>));

const urls = () => requestService.get.mock.calls.map(([url]) => url);
const open = (Page, config) => render(
  <MemoryRouter initialEntries={[{ pathname: "/x", state: { config } }]}><Page /></MemoryRouter>);

beforeEach(() => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  requestService.get.mockReset().mockImplementation(async (url) => ({ status: 200, data: { data: url.includes("/so/manage")
    ? { header: { socode: "IV1", cuscode: "C1", sodate: "2026-12-18", deldate: "2026-12-18", active_status: "Y", doc_status: "รอออกใบวางบิล", sale_type: "credit" }, detail: [], delivery_notes: [] }
    : [] } }));
  requestService.post.mockReset().mockResolvedValue({ data: { data: {} } });
});

test("delivery note offers only customers and sales orders of the chosen type", async () => {
  open(DeliveryNoteManage, { action: "create" });
  fireEvent.click(await screen.findByText("บิลเงินสด"));
  fireEvent.click(screen.getByLabelText("search", { selector: ".anticon-search" }));
  fireEvent.click(screen.getByText("Test customer"));
  expect(urls()).toContain("/common/options-customer-pending-dn.php?sale_type=cash");
  fireEvent.click(screen.getByText("เลือกใบขายสินค้า"));
  await waitFor(() => expect(urls()).toContain("/common/options-so.php?cuscode=C1&sale_type=cash"));
  fireEvent.click(screen.getByText("วางบิล (เครดิต)"));
  expect(screen.queryByDisplayValue("C1")).toBeNull();
});

test("sales order form defaults to billing and can be set to cash", async () => {
  open(SalesOrderManage, { action: "create" });
  const cash = await screen.findByLabelText("บิลเงินสด");
  expect(screen.getByLabelText("วางบิล (เครดิต)").checked).toBe(true);
  fireEvent.click(cash);
  expect(cash.checked).toBe(true);
});

test("sales order view changes the type after confirmation", async () => {
  open(SalesOrderView, { code: "IV1" });
  await screen.findAllByText("IV1"); // loaded; the button is disabled before that
  fireEvent.click(screen.getByText("เปลี่ยนเป็นบิลเงินสด"));
  // Modal.confirm mounts its own React root, which testing-library v11 does not flush while polling.
  await new Promise((resolve) => setTimeout(resolve, 300));
  fireEvent.click(screen.getByText("เปลี่ยนประเภท"));
  await waitFor(() => expect(requestService.post).toHaveBeenCalledWith("/so/sale-type.php", { socode: "IV1", sale_type: "cash" }, expect.anything()));
  expect(await screen.findByText("เปลี่ยนเป็นวางบิล (เครดิต)")).toBeTruthy();
});

test("cash delivery note view prints the cash bill directly", async () => {
  const opened = { location: {} };
  jest.spyOn(window, "open").mockReturnValue(opened);
  requestService.get.mockImplementation(async (url) => ({ status: 200, data: url.includes("/deliverynote/manage")
    ? { header: { dncode: "DN1", cuscode: "C1", dndate: "2026-12-18", doc_status: "จัดเตรียมสินค้าแล้ว", sale_type: "cash" }, detail: [] }
    : { data: [] } }));
  open(DeliveryNoteView, { code: "DN1" });
  fireEvent.click(await screen.findByText("พิมพ์บิลเงินสด"));
  expect(opened.location.href).toContain("dn-print/DN1");
});
