import React, { useState } from "react";
import { Alert, Button, Modal, Tooltip, Upload, message } from "antd";
import { PaperClipOutlined } from "@ant-design/icons";
import ReceiptService from "../../service/Receipt.service";

export const isCancelled = (row) => row?.active_status === "N" || row?.doc_status === "ยกเลิก";

export function ReceiptFiles({ files, onChange, disabled, optional = false }) {
  return (
    <div style={{ padding: 16, background: "#fff", border: "1px solid #d9d9d9", borderRadius: 8 }}>
      <strong>ไฟล์แนบใบเสร็จรับเงิน {!optional && <span style={{ color: "#cf1322" }}>*</span>}</strong>
      <p>{optional ? "แนบหรือไม่แนบก็ได้" : "แนบอย่างน้อย 1 ไฟล์ก่อนบันทึก"} ระบบจะอัปโหลดพร้อมสร้างใบเสร็จ</p>
      <Upload name="files" aria-label="ไฟล์แนบใบเสร็จ" multiple disabled={disabled} fileList={files}
        beforeUpload={(file) => {
          if (file.size > 0) return false;
          message.error("ไฟล์ " + file.name + " ไม่มีข้อมูล กรุณาเลือกไฟล์ใหม่");
          return Upload.LIST_IGNORE;
        }}
        onChange={({ fileList }) => onChange(fileList)}
      >
        <Button icon={<PaperClipOutlined />} disabled={disabled}>เลือกไฟล์แนบ</Button>
      </Upload>
    </div>
  );
}

export function CancelReceipt({ receipt, onCancelled }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!receipt?.recode || isCancelled(receipt) || !receipt.can_cancel) return null;
  /* บิลเงินสดรับเงินทันทีที่ออกบิล จึงยกเลิกได้ทั้งใบ */
  const cash = !!receipt.is_cash;
  const paid = !cash && (receipt.has_payment || receipt.doc_status !== "รอชำระเงิน");
  const cancel = async () => {
    if (busy || paid) return;
    setBusy(true);
    try {
      await ReceiptService().cancel(receipt.recode);
      setOpen(false);
      message.success("ยกเลิกใบเสร็จ " + receipt.recode + " แล้ว");
      onCancelled();
    } catch (err) {
      message.error(err.response?.data?.message || "ยกเลิกใบเสร็จไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Tooltip title={paid ? "ยกเลิกได้เฉพาะใบเสร็จที่ยังไม่มีการรับชำระเงิน" : undefined}>
        <Button danger type="primary" disabled={paid} onClick={() => setOpen(true)}>ยกเลิกใบเสร็จรับเงิน</Button>
      </Tooltip>
      <Modal title={"ยกเลิกใบเสร็จ " + receipt.recode + " หรือไม่"} open={open}
        okText="ยืนยันยกเลิกใบเสร็จ" cancelText="กลับ" okButtonProps={{ danger: true }}
        cancelButtonProps={{ disabled: busy }} confirmLoading={busy} onOk={cancel}
        onCancel={() => { if (!busy) setOpen(false); }}>
        {cash
          ? "บิลเงินสดนี้รับชำระเงินแล้ว ระบบจะเก็บประวัติการรับเงินไว้ดูย้อนหลัง และคืนใบส่งของให้วางบิลหรือออกบิลเงินสดใหม่ได้ กรุณาคืนเงินลูกค้าตามจริง"
          : "ระบบจะเก็บใบเสร็จและไฟล์แนบไว้ดูย้อนหลัง และคืนใบวางบิลที่เกี่ยวข้องให้พร้อมออกใบเสร็จใหม่ หากไม่มีใบเสร็จอื่นอ้างอิงอยู่"}
      </Modal>
    </>
  );
}

export function CancelledNotice({ receipt }) {
  return isCancelled(receipt) ? (
    <Alert type="warning" showIcon message="ใบเสร็จรับเงินนี้ถูกยกเลิกแล้ว"
      description={["ผู้ยกเลิก " + (receipt.updated_by || "-"), receipt.updated_date].filter(Boolean).join(" · ")} />
  ) : null;
}
