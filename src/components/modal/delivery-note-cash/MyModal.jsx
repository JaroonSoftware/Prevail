import React, { useEffect, useState } from "react";
import { message } from "antd";
import ReceiptService from "../../../service/Receipt.service";
import DnSummaryModal from "../delivery-note-for-billing/DnSummaryModal";

const reservice = ReceiptService();

/** เลือกใบส่งของที่ยังไม่วางบิลและยังไม่ออกบิลเงินสด (ใช้ตอนออกบิลเงินสด) */
export default function ModalCashDelivery({ show, close, cuscode, values, selected }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    reservice.cashNotes(cuscode)
      .then((res) => { if (active) setNotes(res.data.data || []); })
      .catch((err) => { if (active) message.error(err.response?.data?.message || "โหลดใบส่งของไม่สำเร็จ"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [cuscode]);

  return (
    <DnSummaryModal show={show} close={close} title="เลือกใบส่งของที่จะออกบิลเงินสด"
      values={(chosen) => { values(chosen); close(false); }}
      selected={selected} dnData={notes} loading={loading} />
  );
}
