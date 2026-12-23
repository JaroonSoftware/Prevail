import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Modal } from "antd";
import { MemoryRouter } from "react-router-dom";
import { requestService } from "../../service/Request.service";
import CatalogManage from "./MyManage";

jest.mock("../../service/Request.service", () => ({
  requestService: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
  getParmeter: (p) => Object.keys(p).map((n) => `${n}=${p[n]}`).join("&"),
}));
jest.mock("../../components/button", () => ({ ButtonBack: () => null }));
jest.mock("../../components/modal/items/modal-items", () => ({ ModalItems: () => null }));
jest.mock("../../components/modal/customerbyCL/modal-cusCL", () => ({ ModalCusCL: () => null }));

test.each([
  ["an active catalog with a zero price is blocked", "Y", "0.00", false],
  ["a catalog with a zero price can be switched off", "N", "0.00", true],
  ["a fully priced catalog is saved", "Y", "18.00", true],
])("%s", async (_, active_status, price, saved) => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  const error = jest.spyOn(Modal, "error").mockImplementation(() => {});
  error.mockClear();
  requestService.put.mockReset().mockResolvedValue({ data: { data: {} } });
  requestService.get.mockReset().mockImplementation(async (url) => ({ data: { data: url.includes("/catalog/manage")
    ? { header: { catalog_code: "CL1", catalog_name: "ANR", start_date: "2026-12-01", stop_date: "2026-12-31", active_status },
        detail: [{ stcode: "1659", stname: "กะหล่ำปลีขาว", unit: "KG", price }],
        customer: [{ cuscode: "ANR1", cusname: "Test", prename: "" }], pending: [] }
    : [] } }));
  render(<MemoryRouter initialEntries={[{ pathname: "/x", state: { config: { action: "edit", code: "CL1" } } }]}><CatalogManage /></MemoryRouter>);
  await screen.findByText("กะหล่ำปลีขาว");
  fireEvent.click(screen.getAllByText("Save")[0]);
  await waitFor(() => expect(saved ? requestService.put : error).toHaveBeenCalledTimes(1));
  expect(saved ? error : requestService.put).not.toHaveBeenCalled();
});
