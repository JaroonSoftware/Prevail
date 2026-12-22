import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { requestService } from "../../../service/Request.service";
import SalesHistoryCustomerReport from "./MyReport";

jest.mock("../../../service/Request.service", () => ({ requestService: { post: jest.fn() } }));
jest.mock("../../../service/Options.service", () => () => ({ optionsCustomer: () => Promise.resolve({ data: { data: [] } }) }));
jest.mock("../../../service/Authenticate.service", () => ({ Authenticate: () => ({ getUserId: () => 1 }) }));
jest.mock("./HistoryDocument", () => () => null);

beforeEach(() => {
  sessionStorage.clear();
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  requestService.post.mockReset();
  requestService.post.mockResolvedValue({ data: { data: [] } });
});

test("customer report searches by product name, not by code", async () => {
  render(<SalesHistoryCustomerReport />);
  expect(screen.queryByLabelText("รหัสสินค้าจาก")).toBeNull();
  fireEvent.change(screen.getByLabelText("ชื่อสินค้า"), { target: { value: " ไข่ไก่ " } });
  fireEvent.click(screen.getByText("แสดงรายงาน"));
  await waitFor(() => expect(requestService.post).toHaveBeenCalled());
  expect(requestService.post.mock.calls[0][1]).toMatchObject({ item_name: "ไข่ไก่", item_from: "", item_to: "" });
});

test("a remembered product code range no longer filters the customer report", async () => {
  sessionStorage.setItem("prevail-sales-history-filters:customer:1",
    JSON.stringify({ date_from: "2026-12-01", date_to: "2026-12-18", item_from: "A", item_to: "B" }));
  render(<SalesHistoryCustomerReport />);
  await waitFor(() => expect(requestService.post).toHaveBeenCalled());
  expect(requestService.post.mock.calls[0][1]).toMatchObject({ date_from: "2026-12-01", item_from: "", item_to: "" });
});

test("product report keeps its code range", () => {
  render(<SalesHistoryCustomerReport mode="product" />);
  expect(screen.getByLabelText("รหัสสินค้าจาก")).toBeTruthy();
  expect(screen.queryByLabelText("ชื่อสินค้า")).toBeNull();
});
