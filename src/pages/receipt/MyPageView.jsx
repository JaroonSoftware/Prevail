import { CancelReceipt, CancelledNotice, isCancelled } from "./ReceiptActions";
import DocumentLink from "../../components/DocumentLink";
import { FileControl } from "../file-control/file-control";
/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable no-unused-vars */
import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";

import {
  Row,
  Col,
  Space,
  Descriptions,
  Table,
  Collapse,
  Empty,
  Drawer,
  Flex,Tag,Typography, Button, message } from "antd";
import {
  ArrowLeftOutlined,
  PrinterOutlined,
  DollarOutlined,
  EditOutlined
} from "@ant-design/icons";
import dayjs from "dayjs";

import ReceiptService from "../../service/Receipt.service";
import PaymentService from "../../service/Payment.service";

import { TagReceiptStatus } from "../../components/badge-and-tag/";
import { formatMoney } from "../../utils/util";
import { cashViewColumns, reViewColumns, rePaymentViewColumns } from "./model";

import PaymentDrawer from "../../components/drawer/payment/PaymentDrawer.jsx";
import AuditInfo from "../../components/AuditInfo";

import "./MyPage.css";

const reservice = ReceiptService();
const payservice = PaymentService();

export default function ReceiptView() {
  const navigate = useNavigate();
  const location = useLocation();
  const { config } = location.state || { config: null };

  const [master, setMaster] = useState({});
  const [masterItems, setMasterItems] = useState([]);
  const [detailItems, setDetailItems] = useState([]);
  const [lastItems, setLastItems] = useState([]);
  const [reCode, setReCode] = useState(null);

  const [paymentDrawer, setPaymentDrawer] = useState(false);
  const [detailData, setDetailData] = useState([]);
  const [paymentData, setPaymentData] = useState([]);

  // Add: state for payment section
  const [paymentItems, setPaymentItems] = useState([]);

  const loadReceiptData = async () => {
    if (!config?.code) return;
    try {
      const res = await reservice.get(config.code);
      const { header, detail, payment } = res?.data?.data || {};
      setMaster(header || {});
      setReCode(header?.recode || "");
      setDetailData(detail || []);
      setPaymentData(payment || []);
      buildLastUpdateInfo(header || {});
    } catch (err) {
      console.warn(err);
      const data = err?.response?.data;
      message.error(data?.message || "Fail to load Receipt");
    }
  };

  useEffect(() => {
    loadReceiptData();
  }, [config]);

  useEffect(() => {
    buildMasterItems(master);
    buildDetailItems(detailData);
    buildPaymentItems(paymentData);
  }, [master,detailData,paymentData]);

  const buildMasterItems = (h) => {
    const items = [
      { label: "เลขที่ใบเสร็จรับเงิน", children: <DocumentLink type="recode" code={h?.recode} /> },
      {
        label: "วันที่ใบเสร็จรับเงิน",
        children: h?.redate ? dayjs(h.redate).format("DD/MM/YYYY") : "",
      },
      {
        label: "สถานะ",
        children: <>{h?.is_cash && <Tag color="green">บิลเงินสด</Tag>}<TagReceiptStatus result={h?.doc_status} /></>,
      },
      { label: "รหัสลูกค้า", children: h?.cuscode || "" },
      {
        label: "ชื่อลูกค้า",
        children: h?.cusname || "",
        span: { xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 },
      },
      {
        label: "ที่อยู่",
        children: h?.address || h?.cusaddress || "",
        span: { xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 },
      },
      { label: "ผู้ติดต่อ", children: h?.contact || "" },
      { label: "เบอร์โทรลูกค้า", children: h?.tel || "" },
      {
        label: "ยอดรวม",
        children: formatMoney(Number(h?.total_price ?? h?.price ?? 0), 2),
      },
      {
        label: "ส่วนลด",
        children: (
          <Typography.Text type={Number(h?.discount ?? h?.total_discount ?? 0) > 0 ? "danger" : "secondary"}>
            {formatMoney(Number(h?.discount ?? h?.total_discount ?? 0), 2)}
          </Typography.Text>
        ),
      },
      {
        label: "ยอดสุทธิรับเงิน",
        children: (
          <Typography.Text strong type="success">
            {formatMoney(
              Number(
                h?.grand_total_price ??
                  Number(h?.total_price ?? 0) - Number(h?.discount ?? h?.total_discount ?? 0)
              ),
              2
            )}
          </Typography.Text>
        ),
      },
      {
        label: "หมายเหตุ",
        labelStyle: { verticalAlign: "top" },
        children: <pre style={{ margin: 0 }}>{h?.remark || ""}</pre>,
        span: { xs: 1, sm: 2, md: 3, lg: 3, xl: 3, xxl: 3 },
      },
    ];
    setMasterItems(items);
  };

  const buildLastUpdateInfo = (h) => {
    const items = [
      {
        label: "สร้างโดย",
        children: h?.created_by || "",
        span: { xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 },
      },
      {
        label: "วันที่สร้าง",
        children: h?.created_date
          ? dayjs(h.created_date).format("DD/MM/YYYY HH:mm:ss")
          : "",
      },
      {
        label: "อัพเดทล่าสุด",
        children: h?.updated_by || "",
        span: { xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 },
      },
      {
        label: "วันที่อัพเดท",
        children: h?.updated_date
          ? dayjs(h.updated_date).format("DD/MM/YYYY HH:mm:ss")
          : "",
      },
    ];
    setLastItems(items);
  };

  const buildDetailItems = (detail = []) => {
    const data = Array.isArray(detail) ? detail : [];

    const tableNode = (
      <Table
        style={{ backgroundColor: "#fafafa" }}
        dataSource={data}
        columns={master?.is_cash ? cashViewColumns : reViewColumns}
        pagination={false}
        rowKey={(r) => r?.dncode ?? r?.blcode ?? r?.stcode ?? r?.id ?? r?.key ?? r?.seq}
        scroll={{ x: "max-content" }}
        size="small"
        summary={(pageData) => {
          // ยอดหลังหักส่วนลดของใบวางบิลแต่ละใบ
          const totalNet = (pageData || []).reduce((sum, r) => {
            return sum + (Number(r?.total_price || 0) - Number(r?.discount || 0));
          }, 0);
          const rowDiscount = (pageData || []).reduce(
            (sum, r) => sum + Number(r?.discount || 0), 0
          );

          // ส่วนลดท้ายบิล (จากหัวใบเสร็จ) = ส่วนลดรวม - ส่วนลดรายใบวางบิล
          const headerDiscount = Number(master?.discount ?? master?.total_discount ?? 0);
          const extraDiscount = Math.max(headerDiscount - rowDiscount, 0);
          const grandTotal = Number(
            master?.grand_total_price ?? (totalNet - extraDiscount)
          );

          return (
            <>
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={3}></Table.Summary.Cell>
                <Table.Summary.Cell index={1} align="end" className="!pe-2">
                  Total
                </Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="right" className="!pe-2">
                  {formatMoney(totalNet, 2)}
                </Table.Summary.Cell>
              </Table.Summary.Row>
              {extraDiscount > 0 && (
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0} colSpan={3}></Table.Summary.Cell>
                  <Table.Summary.Cell index={1} align="end" className="!pe-2">
                    ส่วนลดท้ายบิล
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={2} align="right" className="!pe-2">
                    <Typography.Text type="danger">
                      -{formatMoney(extraDiscount, 2)}
                    </Typography.Text>
                  </Table.Summary.Cell>
                </Table.Summary.Row>
              )}
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={3}></Table.Summary.Cell>
                <Table.Summary.Cell index={1} align="end" className="!pe-2">
                  Grand Total
                </Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="right" className="!pe-2">
                  <Typography.Text strong type="danger">
                    {formatMoney(grandTotal, 2)}
                  </Typography.Text>
                </Table.Summary.Cell>
              </Table.Summary.Row>
            </>
          );
        }}
      />
    );

    const d = [
      {
        key: "items",
        label: "รายการ",
        children: tableNode,
        disabled: true,
        showArrow: false,
      },
    ];
    setDetailItems(d);
  };

  const handleDeletePayment = async (code) => {
    try {
      await payservice.deleted(code);
      message.success("ลบรายการชำระเงินสำเร็จ");
      loadReceiptData();
    } catch (err) {
      message.error("ลบรายการชำระเงินไม่สำเร็จ");
      console.warn(err);
    }
  };

  const buildPaymentItems = (payments = []) => {
    const data = Array.isArray(payments) ? payments : [];

    const tableNode = (
      <Table
        style={{ backgroundColor: "#fafafa" }}
        dataSource={data}
        columns={rePaymentViewColumns({ handleDelete: handleDeletePayment, readOnly: !!master?.is_cash })}
        pagination={false}
        rowKey={(r) => r?.code ?? r?.id ?? r?.key}
        scroll={{ x: "max-content" }}
        size="small"
        locale={{
          emptyText: (
            <Empty
              style={{ margin: "30px" }}
              description={
                <Typography.Text type="secondary">
                  รอการชำระเงิน
                </Typography.Text>
              }
            />
          ),
        }}
        summary={(pageData) => {
          const totalPaid = (pageData || []).reduce(
            (sum, r) => sum + Number(r?.paid_amount || 0),
            0
          );
          // Show summary even when there are no rows? Keep it only when > 0.
          if (!pageData || pageData.length === 0) return null;
          return (
            <Table.Summary.Row>
              {/* rePaymentViewColumns has 6 columns; filler 4 + 2 cells */}
              <Table.Summary.Cell index={0} colSpan={4}></Table.Summary.Cell>
              <Table.Summary.Cell index={1} align="end" className="!pe-2">
                Total Paid
              </Table.Summary.Cell>
              <Table.Summary.Cell index={2} align="right" className="!pe-2">
                <Typography.Text type="success">
                  {formatMoney(totalPaid, 2)}
                </Typography.Text>
              </Table.Summary.Cell>
            </Table.Summary.Row>
          );
        }}
      />
    );

    const d = [
      {
        key: "payments",
        label: "รายการชำระเงิน",
        children: tableNode,
        disabled: true,
        showArrow: false,
      },
    ];
    setPaymentItems(d);
  };

  const handlePayment = () => {
    setPaymentDrawer(true);
    // if (!reCode) return;
    // navigate("/receipt/payment", {
    //   state: { config: { code: reCode } },
    // });
  };

  const handlePrint = () => {
    if (!reCode) return;
    const url = `/re-print/${reCode}`;
    const newWindow = window.open("", url, url);
    newWindow.location.href = url;
  };

  const handleClose = () => {
    location.state?.documentReturn ? navigate(-1) : navigate("/receipt", { replace: true });
  };

  const ButtonActionLeft = (
    <Space
      gap="small"
      align="center"
      style={{ display: "flex", justifyContent: "start" }}
    >
      <Button
        style={{ width: 120 }}
        icon={<ArrowLeftOutlined />}
        onClick={handleClose}
      >
        Back
      </Button>
    </Space>
  );

  const ButtonActionRight = (
    <Space
      gap="small"
      align="center"
      style={{ display: "flex", justifyContent: "end" }}
    >
      <CancelReceipt receipt={master} onCancelled={loadReceiptData} />
      <Button disabled={isCancelled(master)}
        icon={<PrinterOutlined />}
        onClick={handlePrint}
        className="bn-center bn-warning-outline"
      >
        Print Receipt
      </Button>
    </Space>
  );

  const handleConfirmPayment = (res) => {
    setPaymentDrawer(false);
    payservice.create({ res })
      .then(() => {
        message.success("บันทึกการชำระเงินสำเร็จ.");
        loadReceiptData();
      })
      .catch((err) => {
        message.error("บันทึกการชำระเงินไม่สำเร็จ.");
        console.warn(err);
      });
  };

  return (
    <div>
      <Space
        direction="vertical"
        size="middle"
        style={{
          display: "flex",
          position: "relative",
          paddingInline: "1.34rem",
        }}
        className="re-view"
      >
        <Row
          gutter={[{ xs: 32, sm: 32, md: 32, lg: 12, xl: 12 }, 8]}
          className="m-0"
        >
          <Col span={12} style={{ paddingInline: "0px" }}>
            {ButtonActionLeft}
          </Col>
          <Col span={12} style={{ paddingInline: "0px" }}>
            {ButtonActionRight}
          </Col>
        </Row>

        <CancelledNotice receipt={master} />
        <AuditInfo data={master} style={{ marginBottom: 8 }} />
        <Descriptions
          bordered
          column={{ xs: 1, sm: 2, md: 3, lg: 3, xl: 3, xxl: 3 }}
          items={masterItems}
        />

        {/* Fix: use actual keys so the panel opens */}
        <Collapse
          size="large"
          className="view-collapse-sp"
          collapsible="disabled"
          activeKey={detailItems.map((p) => p.key)}
          bordered={false}
          style={{ backgroundColor: "transparent" }}
          items={detailItems}
        />

        <Flex justify="end">
          <Button
            icon={<DollarOutlined />}
            onClick={handlePayment}
            className="bn-center bn-success-outline"
            disabled={
              isCancelled(master) || paymentData.reduce((s, r) => s + Number(r?.paid_amount || 0), 0) >=
              Number(master?.grand_total_price ?? master?.total_price ?? master?.price ?? 0)
            }
          >
            ชำระเงิน
          </Button>
        </Flex>

        {/* Add: Payment records section with empty message */}
        <Collapse
          size="large"
          className="view-collapse-sp"
          collapsible="disabled"
          activeKey={paymentItems.map((p) => p.key)}
          bordered={false}
          style={{ backgroundColor: "transparent" }}
          items={paymentItems}
        />

        {!!reCode && (
          <FileControl key={reCode} title="ไฟล์แนบใบเสร็จรับเงิน : " refcode={reCode} refs="receipt" noExpire readOnly={isCancelled(master)} />
        )}

        <Descriptions
          bordered
          column={{ xs: 1, sm: 2, md: 3, lg: 3, xl: 3, xxl: 3 }}
          items={lastItems}
        />
      </Space>
      {!!paymentDrawer && (
        <Drawer
          title={
            <Flex align="center" gap={4}>
              ยืนยันการชำระเงิน <DollarOutlined style={{ fontSize: "1.2rem" }} />
            </Flex>
          }
          onClose={() => setPaymentDrawer(false)}
          open={paymentDrawer}
          // footer={adjust_action}
          width={868}
          className="responsive-drawer"
          styles={{
            body: { paddingBlock: 8, paddingLeft: 18, paddingRight: 8 },
          }}
        >
          {paymentDrawer && (
            <PaymentDrawer
              data={detailData}
              submit={(data) => handleConfirmPayment(data)}
              close={() => setPaymentDrawer(false)}
            />
          )}
        </Drawer>
      )}
    </div>
  );
}
