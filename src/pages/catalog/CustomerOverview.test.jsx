import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { requestService } from "../../service/Request.service";
import CustomerOverview from "./CustomerOverview";
import { addDays, bangkokToday, pctChange, pctText, position, stackCatalogs } from "./timeline";

jest.mock("../../service/Request.service", () => ({ requestService: { get: jest.fn() } }));

const catalog = (catalog_code, start_date, stop_date, active_status = "Y", customers = ["C1"]) =>
  ({ catalog_code, catalog_name: `ชุด ${catalog_code}`, start_date, stop_date, active_status, customers });

test("overlapping catalogs get their own rows and disabled ones come last", () => {
  const rows = stackCatalogs([
    catalog("OFF", "2026-11-01", "2026-11-30", "N"), catalog("A", "2026-11-01", "2026-11-15"),
    catalog("B", "2026-11-16", "2026-11-30"), catalog("O", "2026-11-18", "2026-11-20"), catalog("OLD", "2026-01-01", "2026-01-31"),
  ], "2026-10-01", "2027-04-01");
  expect(rows.map((r) => r.map((c) => c.catalog_code))).toEqual([["A", "B"], ["O"], ["OFF"]]);
});

test("month boundaries land on the grid lines", () => {
  expect(position("2026-10-01", "2026-10-01")).toBe(0);
  expect(position("2027-01-01", "2026-10-01")).toBe(50);
  expect(position("2027-04-01", "2026-10-01")).toBe(100);
});

test("price change is compared with the previous catalog only when there is one", () => {
  expect(pctText(pctChange({ price: "22", previous_price: "20" }))).toBe("+10%");
  expect(pctText(pctChange({ price: "18", previous_price: "20" }))).toBe("−10%");
  expect(pctText(pctChange({ price: "18", previous_price: null }))).toBe("-");
  expect(pctText(pctChange({ price: "0.00", previous_price: "20" }))).toBe("-");
});

test("shows each customer, flags missing catalogs and loads prices for the picked bar", async () => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  const today = bangkokToday(), next = addDays(today, 5);
  requestService.get.mockImplementation(async (url, config) => ({ data: { data: config?.params
    ? [{ stcode: "S1", stname: "ผักกาด", unit: "KG", price: 22, previous_price: 20, catalog_code: "A" }]
    : { customers: [{ cuscode: "C1", cusname: "ร้านหนึ่ง" }, { cuscode: "C2", cusname: "ร้านสอง" }],
        catalogs: [catalog("A", addDays(today, -5), addDays(today, 4)), catalog("B", next, addDays(next, 10), "Y", ["C2"])] } } }));
  render(<MemoryRouter><CustomerOverview /></MemoryRouter>);
  expect(await screen.findAllByText(/วันนี้ไม่มีแคตตาล็อก/)).toHaveLength(1);
  expect(requestService.get).toHaveBeenCalledTimes(1); // prices load only once a customer is opened
  fireEvent.click(screen.getByText("ร้านหนึ่ง"));
  await screen.findByText("+10%");
  fireEvent.click(screen.getByTitle(/^ชุด B/));
  await waitFor(() => expect(requestService.get).toHaveBeenLastCalledWith("/catalog/overview.php",
    expect.objectContaining({ params: { cuscode: "C2", date: next } })));
  fireEvent.click(screen.getByText("กลับไปวันนี้"));
  fireEvent.click(screen.getByText("ไม่มีแคตตาล็อก 1"));
  expect(screen.queryByText("ร้านหนึ่ง")).toBeNull();
});
