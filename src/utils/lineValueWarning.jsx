import React from "react";
import { Modal, message } from "antd";

const labels = { qty: "จำนวน", price: "ราคา", buyprice: "ราคาซื้อ" };

export function needsLineValue(value) {
  const number = Number(String(value ?? "").replace(/,/g, "").trim());
  return !Number.isFinite(number) || number === 0;
}

export function warnLineValue(field, value) {
  if (labels[field] && needsLineValue(value)) {
    message.warning({ key: "line-value", content: `กรุณากรอก${labels[field]}ให้มากกว่า 0` });
  }
}

export function lineInputProps(field, value) {
  return {
    status: needsLineValue(value) ? "warning" : undefined,
    onBlur: (event) => warnLineValue(field, event.target.value),
  };
}

/** เลขอ้างอิงแถวใหม่: ห้ามใช้จำนวนแถว + 1 เพราะซ้ำกับแถวเดิมได้หลังลบแถว */
export const nextRowId = (rows) => Math.max(0, ...rows.map((row) => Number(row._rid) || 0)) + 1;

/** ค่าที่บันทึกไม่ได้: จำนวนต้องมากกว่า 0 และราคาต้องไม่ติดลบ */
export function invalidLineMessage(rows) {
  const toNumber = (value) => Number(String(value ?? "").replace(/,/g, "").trim());
  for (const [index, row] of rows.entries()) {
    const reason = !(toNumber(row.qty) > 0) ? "จำนวนต้องมากกว่า 0" : toNumber(row.price) < 0 ? "ราคาต้องไม่ติดลบ" : "";
    if (reason) return `แถวที่ ${index + 1} ${[row.stcode, row.stname].filter(Boolean).join(" ")}: ${reason}`;
  }
  return "";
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
