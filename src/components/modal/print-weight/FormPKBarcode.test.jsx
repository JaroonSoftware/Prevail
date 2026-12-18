import { render, screen } from "@testing-library/react";
import FormPKBarcode from "./FormPKBarcode";

const bag = { package_id: "0000000001", cuscode: "CYC", stname: "ใบโหระพา", sup_weight: "0.200", unit: "KG", socode: "IV69122172",
  trip: "14.ป่าหล่าย-ฉลอง", trip_no: "14", trip_name: "ป่าหล่าย-ฉลอง", deldate: "2026-12-22" };

test("sticker shows the delivery route and delivery date", () => {
  render(<FormPKBarcode printData={[[bag]]} />);
  expect(screen.getByText("สาย 14")).toBeTruthy();
  expect(screen.getByText("ป่าหล่าย-ฉลอง")).toBeTruthy();
  expect(screen.getByText("วันที่ส่ง 22/12/2026")).toBeTruthy();
  expect(screen.getByText("เลขที่ IV69122172")).toBeTruthy();
});

test("sticker without a route or date leaves them out", () => {
  render(<FormPKBarcode printData={[[{ ...bag, trip: "", trip_no: "", trip_name: "", deldate: "" }]]} />);
  expect(screen.queryByText(/^สาย/)).toBeNull();
  expect(screen.queryByText(/วันที่ส่ง/)).toBeNull();
  expect(screen.getByText("ถุงที่ 1/1")).toBeTruthy();
});
