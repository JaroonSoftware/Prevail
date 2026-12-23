import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Modal, message } from "antd";
import { EditableCell, EditableRow } from "../components/table/TableEditAble";
import { blockInvalidLines, confirmLineValues, needsLineValue } from "./lineValueWarning";

afterEach(() => jest.restoreAllMocks());

test("warns for numeric and formatted zero but accepts a thousandth", () => {
  for (const value of [0, "0", "0.000", " 0.00 ", "", null]) expect(needsLineValue(value)).toBe(true);
  for (const value of [0.001, "0.001", "1,000.001"]) expect(needsLineValue(value)).toBe(false);
  expect(confirmLineValues([{ qty: 0.001, price: "0.001", vat: 0, discount: 0 }])).toBe(true);
  expect(confirmLineValues([{ price: "0.001" }], ["price"])).toBe(true);
});

test("zero, empty or negative lines are blocked with no way to continue", () => {
  const error = jest.spyOn(Modal, "error").mockImplementation(() => {});
  const confirm = jest.spyOn(Modal, "confirm").mockImplementation(() => {});
  expect(blockInvalidLines([{ qty: "1.000", price: "0.5" }])).toBe(false);
  for (const price of [0, "0.00", "", null, undefined, -5, 0.001]) expect(blockInvalidLines([{ qty: 1, price }])).toBe(true);
  error.mockClear();
  expect(blockInvalidLines([{ qty: 1, price: 5 }, { stcode: "P02", stname: "คะน้า", qty: 2, price: 0 }])).toBe(true);
  render(error.mock.calls[0][0].content);
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByRole("listitem").textContent).toBe("แถวที่ 2 P02 คะน้า — ราคาต้องมากกว่า 0");
  expect(confirm).not.toHaveBeenCalled();
});

test("reports the row and purchase price, and waits for the user's decision", async () => {
  const confirm = jest.spyOn(Modal, "confirm").mockImplementation(() => {});
  const rows = [{ qty: 1, buyprice: 5 }, { stcode: "P02", qty: 1, buyprice: 0 }];
  const result = confirmLineValues(rows, ["qty", "buyprice"]);
  const dialog = confirm.mock.calls[0][0];
  render(dialog.content);
  expect(screen.getByText(/แถวที่ 2 P02.*ราคาซื้อ/)).toBeTruthy();
  dialog.onCancel();
  expect(await result).toBe(false);
  const accepted = confirmLineValues(rows, ["qty", "buyprice"]);
  confirm.mock.calls[1][0].onOk();
  expect(await accepted).toBe(true);
});

test.each([["qty", "0", true], ["price", "0.001", false], ["discount", "0", false]])(
  "editing %s checks the new number on blur", async (field, value, warn) => {
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    const warning = jest.spyOn(message, "error").mockImplementation(() => {});
    const edit = jest.fn();
    render(<table><tbody><EditableRow>
      <EditableCell editable type="number" dataIndex={field} record={{ [field]: 4 }} handleEditCell={edit}>
        4
      </EditableCell>
    </EditableRow></tbody></table>);
    fireEvent.click(screen.getByText("4"));
    const input = screen.getByRole("spinbutton");
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
    await waitFor(() => expect(edit).toHaveBeenCalledWith(expect.objectContaining({ [field]: Number(value) })));
    expect(warning).toHaveBeenCalledTimes(warn ? 1 : 0);
  }
);
