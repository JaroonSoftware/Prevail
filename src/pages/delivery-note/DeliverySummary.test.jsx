import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Form, Table } from "antd";
import DeliverySummary from "./DeliverySummary";
import { deliveryAmounts } from "../../utils/deliveryAmounts";

const rows = [{ key: 1, qty: 2, price: 154.7 }];

test("uses one document discount, including fractional rates and saved amounts", () => {
  expect(deliveryAmounts(rows, 5)).toEqual({ gross: 309.4, discount: 15.47, net: 293.93 });
  expect(deliveryAmounts(rows, 2.5).discount).toBe(7.74);
  expect(deliveryAmounts(rows, 100).net).toBe(0);
  expect(deliveryAmounts(rows, 5, "1.25").net).toBe(308.15);
  expect(deliveryAmounts(Array(2).fill({ qty: 1, price: 0.1 }), 5).discount).toBe(0.01);
});

function Example({ save }) {
  const [form] = Form.useForm();
  const percent = Form.useWatch("discount_pct", { form, preserve: true }) ?? 0;
  return (
    <Form form={form} initialValues={{ discount_pct: 5 }} onFinish={save}>
      <Table dataSource={rows} pagination={false} columns={[{ dataIndex: "qty" }]}
        summary={() => <DeliverySummary editable percent={percent} amounts={deliveryAmounts(rows, percent)} />} />
      <button type="submit">Save</button>
    </Form>
  );
}

test("shows the inherited rate and submits an explicit zero override", async () => {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  const save = jest.fn();
  render(<Example save={save} />);
  await screen.findByText("293.93");
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "0" } });
  fireEvent.click(screen.getByText("Save"));
  await waitFor(() => expect(save).toHaveBeenCalledWith({ discount_pct: 0 }));
  expect(screen.getAllByText("309.40")).toHaveLength(2);
});
