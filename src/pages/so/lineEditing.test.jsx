/* eslint-disable testing-library/no-node-access, testing-library/no-render-in-setup */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Modal } from "antd";
import { MemoryRouter } from "react-router-dom";
import { requestService } from "../../service/Request.service";
import SalesOrderManage from "./MyManage";

jest.mock("../../service/Request.service", () => ({
  requestService: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
  getParmeter: (p) => Object.keys(p).map((n) => `${n}=${p[n]}`).join("&"),
}));
jest.mock("../../components/button", () => ({ ButtonBack: () => null }));
jest.mock("../items/MyManage", () => () => null);
jest.mock("../../components/modal/customers/ModalCustomers", () => () => null);

const line = (stcode, qty) => ({ code: qty, stcode, stname: stcode, qty, price: 10, unit: "KG", vat: 0 });
const cells = (key) => [...document.querySelectorAll(`td[data-col="${key}"]`)].map((td) => td.textContent);
const edit = async (key, row, value) => {
  fireEvent.click(document.querySelectorAll(`td[data-col="${key}"]`)[row].querySelector(".editable-cell-value-wrap"));
  const input = document.querySelector(`td[data-col="${key}"] input`);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
  await waitFor(() => expect(document.querySelector(`td[data-col="${key}"] input`)).toBeNull());
};

beforeEach(async () => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  requestService.put.mockReset().mockResolvedValue({ data: { data: {} } });
  requestService.get.mockReset().mockImplementation(async (url) => ({ status: 200, data: { data: url.includes("/so/manage")
    ? { header: { socode: "IV1", cuscode: "C1", cusname: "Test", sodate: "2026-12-18", deldate: "2026-12-18", active_status: "Y", doc_status: "รอออกใบส่งของ", sale_type: "credit" },
        detail: [line("A", 1), line("B", 2), line("C", 3)], delivery_notes: [] }
    : [] } }));
  render(<MemoryRouter initialEntries={[{ pathname: "/x", state: { config: { action: "edit", code: "IV1" } } }]}><SalesOrderManage /></MemoryRouter>);
  await waitFor(() => expect(cells("qty")).toEqual(["1.000", "2.000", "3.000"]));
});

test("a row added after a delete is edited on its own", async () => {
  fireEvent.click(document.querySelector("tbody .bt-icon"));
  await waitFor(() => expect(cells("qty")).toEqual(["2.000", "3.000"]));
  fireEvent.click(screen.getByText("เพิ่มสินค้า"));
  await waitFor(() => expect(cells("qty")).toEqual(["2.000", "3.000", "1.000"]));
  await edit("qty", 2, "9");
  expect(cells("qty")).toEqual(["2.000", "3.000", "9.000"]);
  await edit("price", 2, "55");
  expect(cells("price")).toEqual(["10.000", "10.000", "55.000"]);
});

test("negative values never reach the order and zero quantity or price is not saved", async () => {
  const error = jest.spyOn(Modal, "error").mockImplementation(() => {});
  const confirm = jest.spyOn(Modal, "confirm").mockImplementation(() => {});
  await edit("price", 1, "-5");
  expect(cells("price")[1]).not.toContain("-");
  await edit("qty", 1, "0");
  fireEvent.click(screen.getAllByText("Save")[0]);
  await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
  await edit("price", 2, "0");
  fireEvent.click(screen.getAllByText("Save")[0]);
  await waitFor(() => expect(error).toHaveBeenCalledTimes(2));
  render(error.mock.calls[1][0].content);
  expect(screen.getByText("ราคาต้องมากกว่า 0").closest("li").textContent).toContain("แถวที่ 3 C C");
  // The rejected -5 was clamped to 0, so row 2 is missing both values.
  expect(screen.getByText("จำนวนต้องมากกว่า 0 และราคาต้องมากกว่า 0")).toBeTruthy();
  expect(confirm).not.toHaveBeenCalled();
  expect(requestService.put).not.toHaveBeenCalled();
});

test("a quantity with too many decimals is rounded and kept", async () => {
  await edit("qty", 1, "1.23456");
  expect(cells("qty")).toEqual(["1.000", "1.235", "3.000"]);
});
