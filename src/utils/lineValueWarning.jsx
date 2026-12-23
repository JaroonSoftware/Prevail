import React from "react";
import { Modal, message } from "antd";

const labels = { qty: "จำนวน", price: "ราคา", buyprice: "ราคาซื้อ" };

export function needsLineValue(value) {
  const number = Number(String(value ?? "").replace(/,/g, "").trim());
  return !Number.isFinite(number) || number === 0;
}

export function warnLineValue(field, value) {
  if (labels[field] && needsLineValue(value)) {
    message.error({ key: "line-value", content: `กรุณากรอก${labels[field]}ให้มากกว่า 0` });
  }
}

export function lineInputProps(field, value) {
  return {
    status: needsLineValue(value) ? "error" : undefined,
    onBlur: (event) => warnLineValue(field, event.target.value),
  };
}

/** เลขอ้างอิงแถวใหม่: ห้ามใช้จำนวนแถว + 1 เพราะซ้ำกับแถวเดิมได้หลังลบแถว */
export const nextRowId = (rows) => Math.max(0, ...rows.map((row) => Number(row._rid) || 0)) + 1;

/** ใบขาย ใบส่งของ ใบวางบิล และแคตตาล็อก: จำนวนและราคาต้องมากกว่า 0 ถ้าไม่ใช่จะบันทึกไม่ได้ ไม่มีปุ่มข้าม (server ตรวจซ้ำใน sales-quantity.php) */
export function blockInvalidLines(rows, fields = ["qty", "price"], title = "บันทึกไม่ได้ มีราคาหรือจำนวนเป็น 0") {
  const toNumber = (value) => Number(String(value ?? "").replace(/,/g, "").trim());
  // Smaller values are rounded to zero when stored: prices keep 2 decimals, quantities 3.
  const errors = rows.flatMap((row, index) => {
    const bad = fields.filter((field) => !(toNumber(row[field]) >= (field === "price" ? 0.005 : 0.0005))).map((field) => `${labels[field]}ต้องมากกว่า 0`);
    if (!bad.length) return [];
    return [<li key={index}>แถวที่ {index + 1} {[row.dncode, row.stcode, row.stname].filter(Boolean).join(" ")} — <b>{bad.join(" และ")}</b></li>];
  });
  if (!errors.length) return false;
  Modal.error({
    title: <span style={{ color: "#cf1322" }}>{title}</span>,
    content: <ul style={{ maxHeight: 260, overflowY: "auto", paddingLeft: 18, color: "#cf1322" }}>{errors}</ul>,
    width: 560,
    okText: "กลับไปแก้ไข",
  });
  return true;
}

export function confirmLineValues(rows, fields = ["qty", "price"], action = "บันทึกต่อ") {
  const warnings = [];
  rows.forEach((row, index) => {
    const missing = fields.filter((field) => needsLineValue(row[field]));
    if (!missing.length) return;
    const item = [row.dncode, row.stcode || row.chosen, row.stname || row.name || row.doc?.name]
      .filter(Boolean).join(" ");
    const names = missing.map((field) =>
      field === "price" && fields.includes("buyprice") ? "ราคาขาย" : labels[field]
    );
    warnings.push(<li key={index}>แถวที่ {index + 1} {item} — กรุณากรอก{names.join("และ")}</li>);
  });
  if (!warnings.length) return true;
  return new Promise((resolve) => {
    Modal.confirm({
      title: "พบราคาหรือจำนวนที่เป็น 0 หรือยังไม่ได้กรอก",
      content: <ul style={{ maxHeight: 260, overflowY: "auto", paddingLeft: 18 }}>{warnings}</ul>,
      width: 560,
      okText: action,
      cancelText: "กลับไปกรอก",
      autoFocusButton: "cancel",
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}
