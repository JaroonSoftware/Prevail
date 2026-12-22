import React from "react";
import { Tag } from "antd";
import { isCashSale, saleTypeLabel } from "../utils/saleType";

export default function SaleTypeTag({ type }) {
  return <Tag color={isCashSale(type) ? "green" : "blue"}>{saleTypeLabel(type)}</Tag>;
}

/** คอลัมน์ "ประเภท" ในหน้ารวมใบขายและใบส่งของ */
export const saleTypeColumn = {
  title: "ประเภท",
  dataIndex: "sale_type",
  key: "sale_type",
  width: 130,
  sorter: (a, b) => String(a.sale_type || "").localeCompare(String(b.sale_type || "")),
  render: (type) => <SaleTypeTag type={type} />,
};
