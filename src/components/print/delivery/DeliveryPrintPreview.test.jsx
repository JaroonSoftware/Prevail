import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import DeliveryPrintPreview from "./DeliveryPrintPreview";

const mockGet = jest.fn();
jest.mock("../../../service/DeliveryNote.service", () => () => ({ getPrint: (...args) => mockGet(...args) }));
jest.mock("../../../service/Authenticate.service", () => ({ Authenticate: () => ({ getUserInfo: () => "{}" }) }));

const open = async (sale_type) => {
  mockGet.mockResolvedValue({ data: { data: {
    header: { dncode: "DN1", cuscode: "C1", dndate: "2026-12-18", ivdate: "2026-12-18", credit_day: 30, county_name: "ป่าตอง", sale_type },
    detail: [{ code: 1, socode: "IV1", stcode: "P1", stname: "กะเพรา", qty: 1, price: 100, unit: "KG" }],
  } } });
  render(<MemoryRouter><DeliveryPrintPreview /></MemoryRouter>);
  await screen.findByText("กะเพรา");
};

test("cash delivery note prints without credit days or due date", async () => {
  await open("cash");
  expect(screen.queryByText(/เครดิต|ครบกำหนด/)).toBeNull();
  expect(screen.getByText("ป่าตอง")).toBeTruthy();
  expect(screen.getByText("ใบเสร็จรับเงิน")).toBeTruthy();
  expect(screen.getByText(/ผู้รับเงิน/)).toBeTruthy();
});

test("credit delivery note keeps credit days and due date", async () => {
  await open("credit");
  expect(screen.getByText(/เครดิต 30 วัน\s+ครบกำหนด/)).toBeTruthy();
  expect(screen.getByText("ใบส่งสินค้า/ใบแจ้งหนี้")).toBeTruthy();
  expect(screen.queryByText(/ผู้รับเงิน/)).toBeNull();
});
