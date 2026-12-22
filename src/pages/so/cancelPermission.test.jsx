/* eslint-disable testing-library/no-node-access */
import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { requestService } from "../../service/Request.service";
import SalesOrderManage from "./MyManage";
import SalesOrderView from "./MyPageView";

jest.mock("../../service/Request.service", () => ({
  requestService: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
  getParmeter: (p) => Object.keys(p).map((n) => `${n}=${p[n]}`).join("&"),
}));
jest.mock("../../components/button", () => ({ ButtonBack: () => null }));
jest.mock("../items/MyManage", () => () => null);
jest.mock("../../components/modal/customers/ModalCustomers", () => () => null);

const cancelButton = async (Page, name, can_cancel) => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  requestService.get.mockReset().mockImplementation(async (url) => ({ status: 200, data: { data: url.includes("/so/manage")
    ? { header: { socode: "IV1", cuscode: "C1", cusname: "Test", sodate: "2026-12-18", deldate: "2026-12-18", active_status: "Y", doc_status: "รอออกใบส่งของ", sale_type: "credit", can_cancel },
        detail: [], delivery_notes: [] }
    : [] } }));
  render(<MemoryRouter initialEntries={[{ pathname: "/x", state: { config: { action: "edit", code: "IV1" } } }]}><Page /></MemoryRouter>);
  await waitFor(() => expect(screen.getAllByText(/IV1/).length).toBeGreaterThan(0));
  return (await screen.findByText(name)).closest("button");
};

test.each([
  ["edit", SalesOrderManage, "ยกเลิกใบขายสินค้า"],
  ["view", SalesOrderView, "ยกเลิกใบขาย"],
])("%s page allows cancelling only with the delete permission", async (_, Page, name) => {
  const denied = await cancelButton(Page, name, false);
  expect(denied.disabled).toBe(true);
  expect(denied.title).toContain("ยังไม่มีสิทธิ์");
});

test.each([
  ["edit", SalesOrderManage, "ยกเลิกใบขายสินค้า"],
  ["view", SalesOrderView, "ยกเลิกใบขาย"],
])("%s page enables cancelling when permitted", async (_, Page, name) => {
  const allowed = await cancelButton(Page, name, true);
  await waitFor(() => expect(allowed.disabled).toBe(false));
});
