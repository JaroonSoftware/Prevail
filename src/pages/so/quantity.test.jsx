import { renderToStaticMarkup } from "react-dom/server";
import { columnsParametersEditableWithDrag, soViewColumns } from "./model";
import { columnsParametersEditable, soViewColumns as deliveryView } from "../delivery-note/model";
import { column as salePrint } from "../../components/print/so/so.model";
import { column as deliveryPrint } from "../../components/print/delivery/delivery.model";
import { remainingQuantity, deliveryAmounts } from "../../utils/deliveryAmounts";

const quantity = (columns) => columns.find((col) => col.key === "qty");
const row = { qty: "1234.567", unit: "KG", price: 10 };

test("sales and delivery editors accept thousandths and group thousands", () => {
  for (const columns of [
    columnsParametersEditableWithDrag(null, [], [], {}),
    columnsParametersEditable(null, [], {}),
  ]) {
    const col = quantity(columns);
    expect(col.onCell(row).childProps).toMatchObject({ precision: 3, step: 0.001 });
    expect(renderToStaticMarkup(col.render(row.qty, row))).toContain("1,234.567");
  }
});

test("views and print retain trailing zeros and the third decimal", () => {
  for (const columns of [soViewColumns, deliveryView, salePrint, deliveryPrint]) {
    expect(quantity(columns).render(row.qty, row)).toContain("1,234.567");
    expect(quantity(columns).render(2, { ...row, qty: 2 })).toContain("2.000");
  }
});

test("remaining quantities retain thousandths while document amounts stay in baht and satang", () => {
  expect(remainingQuantity({ qty: "1.001", delamount: "1.000" })).toBe(0.001);
  expect(remainingQuantity({ qty: "0.300", delamount: "0.100" })).toBe(0.2);
  expect(deliveryAmounts([row], 0).net).toBe(12345.67);
});
