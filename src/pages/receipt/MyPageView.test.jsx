import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { requestService } from "../../service/Request.service";
import ReceiptView from "./MyPageView";

// antd ships this locale as ESM, which jest does not transform.
jest.mock("antd/es/date-picker/locale/th_TH", () => ({}));
const mockFiles = jest.fn();
jest.mock("../../service/Request.service", () => ({ requestService: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock("../../service/FileControl.service", () => () => ({ fileGetData: (...args) => mockFiles(...args) }));

const open = async (header) => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  mockFiles.mockReset().mockResolvedValue({ data: { data: [{ file_uuid: "u1", file_name: "proof.pdf", title_name: "proof.pdf" }] } });
  requestService.get.mockResolvedValue({ data: { data: {
    header: { recode: "RE1", cuscode: "C1", redate: "2026-12-18", doc_status: "ชำระเงินครบแล้ว", grand_total_price: 100, ...header },
    detail: [], payment: [],
  } } });
  render(<MemoryRouter initialEntries={[{ pathname: "/receipt/view", state: { config: { code: "RE1" } } }]}><ReceiptView /></MemoryRouter>);
  await waitFor(() => expect(mockFiles).toHaveBeenCalledWith(expect.objectContaining({ ref: "receipt", refcode: "RE1" })));
  await waitFor(() => expect(screen.getAllByText(/proof\.pdf/).length).toBeGreaterThan(0));
};

test("cash bill view lists its files and allows uploading more", async () => {
  await open({ is_cash: true });
  expect(screen.getByText("อัพโหลดไฟล์")).toBeTruthy();
});

test("cancelled receipt view keeps files but cannot upload", async () => {
  await open({ is_cash: true, active_status: "N", doc_status: "ยกเลิก" });
  expect(screen.queryByText("อัพโหลดไฟล์")).toBeNull();
});
