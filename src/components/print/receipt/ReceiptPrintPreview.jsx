import "../print-font.css";
import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useParams } from "react-router-dom";
import { useReactToPrint } from "react-to-print";
import "./receipt.css";
import "../delivery/delivery-form.css";
import "./receipt-form.css";
import { Authenticate } from "../../../service/Authenticate.service";
import { Button, Radio, Spin, message } from "antd";
import thaiBahtText from "thai-baht-text";
import dayjs from "dayjs";
import { comma } from "../../../utils/util";
import { roundBaht } from "../../../utils/deliveryAmounts";
import { PiPrinterFill } from "react-icons/pi";
import { LoadingOutlined } from "@ant-design/icons";
import ReceiptService from "../../../service/Receipt.service";
import { defaultView, formatBE, itemName, paginate } from "./receipt.model";

const reservice = ReceiptService();
const money = (value) => comma(Number(value || 0), 2, 2);
const customerAddress = (h) =>
  [h.idno, h.road, h.subdistrict, h.district, h.province, h.zipcode].filter(Boolean).join(" ");

function SheetHead({ header, page, total }) {
  return (
    <>
      <div className="dnf-head">
        <div className="dnf-co-th">บริษัท พรีเวล อินเตอร์เนชั่นแนล ฟู้ด จำกัด</div>
        <div>60/3 ถ.กระ ต.ตลาดใหญ่ อ.เมือง จ.ภูเก็ต 83000</div>
        <div>โทร : 098 192 9391</div>
        <div className="dnf-title">{header.is_cash ? "ใบเสร็จรับเงิน (เงินสด)" : "ใบเสร็จรับเงิน"}</div>
      </div>
      <div className="dnf-info">
        <div className="dnf-cus">
          <div>ลูกค้า<span className="dnf-gap">{header.cuscode}</span></div>
          <div>{header.prename} {header.cusname}</div>
          <div>{customerAddress(header)}</div>
          {header.remark && <div>{header.remark}</div>}
        </div>
        <div className="dnf-doc">
          <div>เลขที่</div><div>{header.recode}</div>
          <div>วันที่</div><div>{formatBE(header.redate)}</div>
          {total > 1 && <><div>หน้า</div><div>{page}/{total}</div></>}
        </div>
      </div>
    </>
  );
}

function SheetTable({ rows, itemized }) {
  return (
    <table className="dnf-table">
      <colgroup>
        <col style={{ width: "7%" }} />
        <col />
        {itemized && <col style={{ width: "12%" }} />}
        {itemized && <col style={{ width: "14%" }} />}
        {itemized && <col style={{ width: "11%" }} />}
        <col style={{ width: "15%" }} />
      </colgroup>
      <thead>
        <tr>
          <th className="dnf-c">No.</th>
          <th className="dnf-c">รายละเอียด</th>
          {itemized && <th className="dnf-c" colSpan={2}>จำนวน</th>}
          {itemized && <th className="dnf-r">หน่วยละ</th>}
          <th className="dnf-r">จำนวนเงิน</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.no}>
            <td className="dnf-c">{row.no}</td>
            <td className="dnf-l">{row.name}</td>
            {itemized && <td className="dnf-r">{comma(row.qty, 3, 3)}</td>}
            {itemized && <td className="dnf-l">{row.unit}</td>}
            {itemized && <td className="dnf-r">{money(row.price)}</td>}
            <td className="dnf-r">{money(row.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SheetFoot({ header, itemized }) {
  const discount = Number(header.total_discount || 0);
  const net = roundBaht(Number(header.grand_total_price || 0));
  return (
    <>
      <div className="dnf-rule" />
      {discount > 0 && [["รวมเงิน", header.total_price], ["ส่วนลด", discount]].map(([label, value]) => (
        <div className="dnf-total" key={label}>
          <span /><span>{label}</span><span className="dnf-total-amt">{money(value)}</span>
        </div>
      ))}
      <div className="dnf-total">
        <span>({thaiBahtText(net) || "ศูนย์บาทถ้วน"}).</span>
        <span>{discount > 0 ? "ยอดสุทธิ" : "รวมเป็นเงิน"}</span>
        <span className="dnf-total-amt">{money(net)}</span>
      </div>
      <div className="dnf-rule" />
      {itemized ? (
        <div className="dnf-cheque">ได้รับสินค้าตามรายการข้างบนนี้ไว้ถูกต้อง</div>
      ) : (
        <div className="dnf-cheque">
          {header.is_cash ? "☑" : "☐"} เงินสด &nbsp; ☐ เช็คเลขที่ ______________ ธนาคาร ______________ ลงวันที่ ___/___/___
        </div>
      )}
      <div className="dnf-sign">
        <span>{itemized ? "ผู้รับสินค้า" : "ผู้จ่ายเงิน"} ________________ วันที่ ___/___/___</span>
        <span>ผู้รับเงิน ________________ วันที่ ___/___/___</span>
      </div>
    </>
  );
}

function ReceiptPrintPreview() {
  const { code } = useParams();
  const componentRef = useRef(null);
  const [data, setData] = useState(null);
  const [view, setView] = useState(null);
  const [printedAt, setPrintedAt] = useState(() => dayjs());
  const [loading, setLoading] = useState(false);
  const [userInfo] = useState(() => Authenticate().getUserInfo());
  const handlePrint = useReactToPrint({
    documentTitle: code || "ใบเสร็จรับเงิน",
    pageStyle: "@page { size: 9in 11in; margin: 0; } html, body { margin: 0; }",
    removeAfterPrint: true,
  });

  const printCurrentReceipt = async () => {
    setLoading(true);
    try {
      const latest = (await reservice.get(code)).data.data;
      flushSync(() => {
        setData(latest);
        setPrintedAt(dayjs());
      });
      if (latest.header.active_status !== "N" && latest.header.doc_status !== "ยกเลิก") {
        handlePrint(null, () => componentRef.current);
      }
    } catch {
      message.error("ตรวจสอบสถานะใบเสร็จก่อนพิมพ์ไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    reservice.get(code)
      .then((res) => { if (active) setData(res.data.data); })
      .catch(() => { if (active) message.error("โหลดข้อมูลใบเสร็จไม่สำเร็จ กรุณาลองใหม่"); });
    return () => { active = false; };
  }, [code]);

  const header = data?.header || {};
  if (header.active_status === "N" || header.doc_status === "ยกเลิก") return <p>ใบเสร็จนี้ถูกยกเลิกแล้ว ไม่สามารถพิมพ์ได้</p>;

  const items = data?.items || [];
  const itemized = items.length > 0 && (view || (header.is_cash ? "items" : defaultView(items))) === "items";
  const pages = paginate(itemized
    ? items.map((row) => ({
      name: itemName(row), unit: row.unit, qty: Number(row.qty), price: Number(row.price),
      amount: roundBaht(Number(row.qty) * Number(row.price)),
    }))
    : (data?.detail || []).map((row) => ({ name: row.dncode ? `ใบส่งของเลขที่ ${row.dncode}` : `ใบวางบิลเลขที่ ${row.blcode}`, amount: row.total_price })));

  return (
    <div className="page-show" id="repv">
      {loading && <Spin fullscreen indicator={<LoadingOutlined />} />}
      <div className="title-preview" style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Button
          className="bn-center  bg-blue-400"
          disabled={!header.recode}
          loading={loading}
          onClick={printCurrentReceipt}
          icon={<PiPrinterFill style={{ fontSize: "1.1rem" }} />}
        >
          PRINT
        </Button>
        {items.length > 0 && (
          <Radio.Group value={itemized ? "items" : "bills"} onChange={(e) => setView(e.target.value)}>
            <Radio.Button value="items">แสดงรายการสินค้า</Radio.Button>
            <Radio.Button value="bills">{header.is_cash ? "แสดงตามใบส่งของ" : "แสดงตามใบวางบิล"}</Radio.Button>
          </Radio.Group>
        )}
      </div>
      <div className="layout-preview">
        <div ref={componentRef}>
          {pages.map((rows, index) => (
            <div className="repv-pages flex flex-col" key={index}>
              <div className="dnf">
                <SheetHead header={header} page={index + 1} total={pages.length} />
                <div className="dnf-body"><SheetTable rows={rows} itemized={itemized} /></div>
                {index === pages.length - 1 && <SheetFoot header={header} itemized={itemized} />}
                <div className="dnf-rule" />
                <div className="dnf-printed">
                  <span><span className="lb">พิมพ์โดย</span>{userInfo?.firstname}</span>
                  <span><span className="lb">วันที่</span>{formatBE(printedAt)} {printedAt.format("HH:mm:ss")}</span>
                  <span><span className="lb">บันทึกโดย</span>{header.created_by}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default ReceiptPrintPreview;
