import React, { useEffect, useState } from "react";
import { Alert, Button, Modal, Radio, Space, Spin, Table, Typography, message } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import DocumentLink from "../../components/DocumentLink";
import { isCashBill } from "../../utils/cashBill";
import ModalCustomers from "../../components/modal/customers/ModalCustomers";
import DeliveryNoteService from "../../service/DeliveryNote.service";
import { deliveryAmounts } from "../../utils/deliveryAmounts";
import dayjs from "dayjs";

const service = DeliveryNoteService();
const unavailable = "ระบบเปลี่ยนลูกค้ายังไม่พร้อม กรุณาให้ผู้ดูแลอัปเดตไฟล์ระบบใบส่งสินค้า";
const money = (value) => Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

export function BillingSteps({ plan }) {
  return <Alert type="warning" showIcon message="ยังเปลี่ยนลูกค้าไม่ได้" description={
    <>
      {plan.bills.map((bill) => isCashBill(bill.blcode) ? (
        <div key={bill.blcode}>
          ยกเลิกบิลเงินสด <DocumentLink type="recode" code={bill.blcode} /> ก่อน หากรับเงินจริงแล้วให้ฝ่ายบัญชีตรวจสอบก่อนดำเนินการ
        </div>
      ) : (
        <div key={bill.blcode}>
          <strong>ใบวางบิล <DocumentLink type="blcode" code={bill.blcode} /></strong>
          <ol style={{ listStyle: "decimal", paddingInlineStart: 20 }}>
            {bill.receipts.map((receipt) => (
              <React.Fragment key={receipt.recode}>
                {receipt.paid && <li>ใบเสร็จ <DocumentLink type="recode" code={receipt.recode} /> มีการรับชำระแล้ว ให้ฝ่ายบัญชีเปิดแท็บ “รายการชำระเงิน” ตรวจสอบและย้อนรายการที่บันทึกผิดก่อน หากรับเงินจริงให้ฝ่ายบัญชีตรวจสอบก่อนดำเนินการต่อ ยกเลิกใบเสร็จได้เมื่อไม่มีรายการชำระและยอดรับเป็นศูนย์</li>}
                <li>ยกเลิกใบเสร็จรับเงิน <DocumentLink type="recode" code={receipt.recode} /> ก่อนแก้ใบวางบิล</li>
              </React.Fragment>
            ))}
            {bill.missingReceipt && <li>ใบวางบิลระบุว่าออกใบเสร็จแล้ว แต่ไม่พบใบเสร็จที่ใช้งาน ให้ฝ่ายบัญชีตรวจสอบสถานะก่อน</li>}
            <li>{bill.shared
              ? <>เปิดแก้ไขใบวางบิล {bill.blcode} นำเฉพาะ {plan.code} ออก แล้วบันทึกเพื่อคงรายการอื่นไว้</>
              : <>ใบวางบิล {bill.blcode} มีใบส่งสินค้าใบนี้ใบเดียว ให้เปิดหน้าแก้ไขใบวางบิลแล้วกด “ยกเลิกใบวางบิล”</>}</li>
          </ol>
        </div>
      ))}
      กลับมาเปลี่ยนลูกค้าที่ {plan.code} แล้วออกใบวางบิลให้ลูกค้าใหม่
    </>
  } />;
}

function PricePreview({ plan, missing }) {
  const rows = plan.lines.filter((line) => line.kind === "dn");
  const net = (field) => deliveryAmounts(rows.map((line) => ({ qty: line.qty, price: line[field] })), Number(plan.discount)).net;
  return <>
    <Table size="small" pagination={false} scroll={{ x: 510, y: 240 }}
      rowKey={(line) => line.kind + "-" + line.document + "-" + line.code}
      dataSource={plan.lines} columns={[
        { title: "เอกสาร", dataIndex: "document" },
        { title: "รหัสสินค้า", dataIndex: "stcode" },
        { title: "หน่วย", dataIndex: "unit" },
        { title: "แคตตาล็อก", dataIndex: "catalog_code" },
        { title: "ราคาเดิม", dataIndex: "price", align: "right", render: money },
        { title: "ราคาใหม่", dataIndex: "new_price", align: "right",
          render: (value) => value == null ? <Typography.Text type="danger">ตรวจสอบ</Typography.Text> : money(value) },
      ]} />
    {missing
      ? <Alert showIcon type="error" message="บางรายการไม่มีราคาที่มากกว่าศูนย์หรือหน่วยไม่ตรง กรุณาแก้แคตตาล็อกหรือเลือกใช้ราคาเดิม" />
      : <strong>ยอดใบส่งสินค้าหลังส่วนลด {money(net("price"))} → {money(net("new_price"))} บาท</strong>}
  </>;
}

export default function CustomerChange({ master, onClose, onSaved }) {
  const [plan, setPlan] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const [customer, setCustomer] = useState("");
  const [mode, setMode] = useState("keep");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const code = master.dncode;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    service.changeCustomer({ action: "preview", code, customer, mode })
      .then(({ data }) => {
        if (!active) return;
        if (!data?.blocked && !Array.isArray(data?.orders)) {
          setPlan(null);
          setError(unavailable);
        } else if (data.old && data.old !== master.cuscode) {
          setPlan(null);
          setError("ลูกค้าในเอกสารเปลี่ยนไปแล้ว กรุณาโหลดใบส่งสินค้าใหม่");
        } else setPlan(data);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || (err.response?.status === 404 ? unavailable : "ตรวจสอบเอกสารไม่สำเร็จ กรุณาลองใหม่"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [code, master.cuscode, customer, mode]);

  const missing = plan?.lines?.some((line) => line.new_price == null);
  const canSave = !error && !loading && !saving && plan?.revision && !missing &&
    plan.customer?.cuscode === customer && plan.mode === mode;
  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const { data } = await service.changeCustomer({ action: "save", code, customer, mode, revision: plan.revision });
      if (data.blocked) setPlan(data);
      else if (data.saved) {
        message.success("เปลี่ยนลูกค้าในใบขายและใบส่งสินค้าแล้ว");
        if (data.printed > 0) message.warning("กรุณาพิมพ์ใบส่งสินค้าใหม่ และเปลี่ยนใบปะหน้าถุงที่พิมพ์ไว้แล้ว", 8);
        onSaved(data);
      }
      else setError("ไม่พบผลการบันทึก กรุณาโหลดเอกสารใหม่");
    } catch (err) {
      setError(err.response?.data?.message || "บันทึกไม่สำเร็จ กรุณาโหลดเอกสารใหม่");
    } finally {
      setSaving(false);
    }
  };

  return <>
    <Modal open width={680} title={<>เปลี่ยนลูกค้า · {code}</>}
      onCancel={onClose} maskClosable={false} closable={!saving} keyboard={!saving}
      footer={<Space>
        <Button onClick={onClose} disabled={saving}>ปิด</Button>
        {plan && !plan.blocked && <Button type="primary" disabled={!canSave} loading={saving} onClick={save}>ยืนยันเปลี่ยนลูกค้า</Button>}
      </Space>}>
      <Space direction="vertical" size="middle" style={{ width: "100%" }}>
        {error && <Alert showIcon type="error" message={error} />}
        {loading && <Spin />}
        {plan?.blocked && <BillingSteps plan={plan} />}
        {plan && !plan.blocked && <>
          <div>ลูกค้าเดิม <strong>{master.cuscode} · {master.cusname}</strong></div>
          <Space wrap>
            <Button icon={<SearchOutlined />} disabled={loading || saving} onClick={() => setChoosing(true)}>เลือกลูกค้าใหม่</Button>
            {plan.customer && <strong>{plan.customer.cuscode} · {plan.customer.cusname}</strong>}
          </Space>
          <div>เอกสารที่จะเปลี่ยนพร้อมกัน <strong>{code}</strong>{plan.orders.map((order) =>
            <div key={order.socode}>ใบขาย <strong>{order.socode}</strong> · วันที่อ้างอิงราคา {dayjs(order.date).format("DD/MM/YYYY")} · ส่วนลด {Number(order.discount)}%</div>)}</div>
          <Alert showIcon type="warning" message={plan.printed > 0
            ? "พิมพ์ใบส่งสินค้าแล้ว " + plan.printed + " ครั้ง กรุณาพิมพ์ใหม่หลังเปลี่ยนลูกค้า"
            : "กรุณาตรวจสอบราคาและส่วนลดก่อนยืนยัน"}
            description={<>คงส่วนลดใบส่งสินค้า {Number(plan.discount)}% จำนวนสินค้า ขนาดถุง และเลขที่เอกสารเดิม หากพิมพ์ใบขายหรือใบปะหน้าถุงแล้ว กรุณาพิมพ์ใหม่</>} />
          {plan.issued ? <Alert type="info" showIcon message="ตัดสต๊อกแล้ว เปลี่ยนได้เฉพาะลูกค้า ใช้ราคาเดิมและไม่ตัดสต๊อกซ้ำ" />
            : <Radio.Group value={mode} disabled={loading || saving || !customer} onChange={(event) => setMode(event.target.value)}>
              <Radio value="keep">ใช้ราคาสินค้าเดิม</Radio>
              <Radio value="catalog">ใช้ราคาจากแคตตาล็อกลูกค้าใหม่ทั้งใบขายและใบส่งสินค้า</Radio>
            </Radio.Group>}
          {!loading && !error && plan.mode === "catalog" && <PricePreview plan={plan} missing={missing} />}
        </>}
      </Space>
    </Modal>
    {choosing && <ModalCustomers show close={() => setChoosing(false)} values={(value) => {
      setChoosing(false);
      setMode("keep");
      setCustomer(value.cuscode === master.cuscode ? "" : value.cuscode);
      if (value.cuscode === master.cuscode) setError("กรุณาเลือกลูกค้าที่ต่างจากลูกค้าเดิม");
    }} />}
  </>;
}
