import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Modal } from "antd";
import { MemoryRouter } from "react-router-dom";
import { requestService } from "../../service/Request.service";
import BillingManage from "./MyManage";

jest.mock("../../service/Request.service", () => ({
  requestService: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
  getParmeter: (p) => Object.keys(p).map((n) => `${n}=${p[n]}`).join("&"),
}));
jest.mock("../../components/button", () => ({ ButtonBack: () => null }));
jest.mock("../../components/modal/customers/ModalCustomers", () => () => null);
jest.mock("../../components/modal/delivery-note-for-billing", () => ({ ModalDeliverynoteBilling: () => null }));

test.each([
  ["a zero price is blocked", { stcode: "P1", price: "0.00" }, false],
  ["a priced line is saved", { stcode: "P1", price: "10.00" }, true],
  ["an imported balance without a product is not checked", { stcode: "", price: "0.00" }, true],
])("%s", async (_, line, saved) => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  const error = jest.spyOn(Modal, "error").mockImplementation(() => {});
  error.mockClear();
  requestService.put.mockReset().mockResolvedValue({ data: { data: {} } });
  requestService.get.mockReset().mockImplementation(async (url) => ({ data: { data: url.includes("/billing/manage")
    ? { header: { blcode: "BI1", cuscode: "C1", cusname: "Test", bldate: "2026-12-24", duedate: "2026-12-31", payment: "30", doc_status: "รอออกใบเสร็จ", active_status: "Y" },
        detail: [{ blcode: "BI1", socode: "IV1", dncode: "DN1", stname: "คะน้า", unit: "KG", qty: "2.000", ...line }] }
    : [] } }));
  render(<MemoryRouter initialEntries={[{ pathname: "/x", state: { config: { action: "edit", code: "BI1" } } }]}><BillingManage /></MemoryRouter>);
  await screen.findAllByText("DN1");
  fireEvent.click(screen.getAllByText("Save")[0]);
  await waitFor(() => expect(saved ? requestService.put : error).toHaveBeenCalledTimes(1));
  expect(saved ? error : requestService.put).not.toHaveBeenCalled();
  if (!saved) {
    render(error.mock.calls[0][0].content);
    expect(screen.getByText("ราคาต้องมากกว่า 0").parentElement.textContent).toContain("DN1 P1 คะน้า"); // eslint-disable-line testing-library/no-node-access
  }
});
