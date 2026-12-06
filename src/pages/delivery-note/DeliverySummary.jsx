import React from "react";
import { Flex, Form, InputNumber, Table, Typography } from "antd";
import { comma } from "../../utils/util";

export default function DeliverySummary({ amounts, percent, editable = false }) {
  const discountLabel = editable ? (
    <Flex align="center" justify="end" gap={10}>
      <label htmlFor="discount_pct">หักส่วนลด</label>
      <Form.Item
        name="discount_pct"
        className="!m-0"
        rules={[{ type: "number", required: true, min: 0, max: 100, message: "กรอกส่วนลด 0–100%" }]}
      >
        <InputNumber min={0} max={100} precision={2} controls={false} addonAfter="%" style={{ width: 135 }} />
      </Form.Item>
    </Flex>
  ) : `หักส่วนลด ${percent}%`;

  const rows = [
    ["gross", "ยอดก่อนหักส่วนลด", amounts.gross],
    ["discount", discountLabel, amounts.discount],
    ["net", "ยอดสุทธิ", amounts.net],
  ];
  return rows.map(([key, label, amount]) => (
    <Table.Summary.Row key={key}>
      <Table.Summary.Cell index={0} colSpan={editable ? 7 : 8} align="right">{label}</Table.Summary.Cell>
      <Table.Summary.Cell index={editable ? 7 : 8} align="right">
        <Typography.Text strong={key === "net"} type={key === "net" ? "danger" : undefined}>
          {comma(amount, 2, 2)}{editable ? "" : " บาท"}
        </Typography.Text>
      </Table.Summary.Cell>
      {editable && <Table.Summary.Cell index={8}>บาท</Table.Summary.Cell>}
    </Table.Summary.Row>
  ));
}
