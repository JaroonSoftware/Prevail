import SaleTypeTag from "../../components/SaleTypeTag";
import DocumentLink from "../../components/DocumentLink";
import { isCashBill } from "../../utils/cashBill";
import { isCashSale } from "../../utils/saleType";
/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable no-unused-vars */
import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";

import { Row, Col, Space, Descriptions, Table, Collapse, Tabs, Card } from "antd";
import { Typography, Button, Form, message } from "antd";
import { ArrowLeftOutlined, PrinterOutlined, UserSwitchOutlined } from "@ant-design/icons";
import { TbBasketCheck } from "react-icons/tb";
import dayjs from "dayjs";

import DeliveryNoteService from "../../service/DeliveryNote.service";
import BillingNoteService from "../../service/BillingNote.Service";

import { TagDeliveryNoteStatus } from "../../components/badge-and-tag";
import DeliverySummary from "./DeliverySummary";
import CustomerChange from "./CustomerChange";
import { deliveryAmounts } from "../../utils/deliveryAmounts";
import { soViewColumns } from "./model";
import useConfirm from "../../store/hook/use-confirm.hook";
import AuditInfo from "../../components/AuditInfo";

import "./MyPage.css";

const dnservice = DeliveryNoteService();
const blservice = BillingNoteService();

export default function DeliveryNoteView() {
  const navigate = useNavigate();
  const location = useLocation();
  const { config } = location.state || { config: null };

  const [form] = Form.useForm();
  const [master, setMaster] = useState({});
  const [masterItems, setMasterItems] = useState([]);
  const [detailItems, setDetailItems] = useState([]);
  const [lastItems, setLastItems] = useState([]);
  const [dnCode, setDnCode] = useState(null);
  const [billingInfo, setBillingInfo] = useState(null);
  const [changingCustomer, setChangingCustomer] = useState(false);
  const [reload, setReload] = useState(0);

  const confirm = useConfirm();

  useEffect(() => {
    const initial = async () => {
      if (!config?.code) return;
      try {
        const res = await dnservice.get(config.code);
        // NOTE: DN manage.get() returns { header, detail } (based on Manage page)
        const { header, detail } = res.data;

        setMaster(header || {});
        setDnCode(header?.dncode || "");
        form.setFieldsValue({
          ...header,
          dndate: header?.dndate ? dayjs(header.dndate) : undefined,
        });

        buildMasterItems(header || {});
        buildDetailItems(detail || [], header);
        buildLastUpdateInfo(header || {});

        // ตรวจสอบสถานะการออกใบวางบิล
         checkBillingStatus(header?.dncode || "");
      } catch (err) {
        console.warn(err);
        const data = err?.response?.data;
        message.error(data?.message || "Fail to load Delivery Note");
      }
    };

    initial();
    return () => {};
  }, [config, reload]);

  useEffect(() => {
    buildMasterItems(master);
  }, [master]);

  const buildMasterItems = (h) => {
    const items = [
      { label: "เลขที่ใบส่งของ", children: <DocumentLink type="dncode" code={h?.dncode} /> },
      {
        label: "วันที่ใบส่งของ",
        children: h?.dndate ? dayjs(h.dndate).format("DD/MM/YYYY") : "",
      },
      {
        label: "สถานะ",
        children: <><SaleTypeTag type={h?.sale_type} /><TagDeliveryNoteStatus result={h?.doc_status} /></>,
      },
      { label: "รหัสลูกค้า", children: h?.cuscode || "" },
      {
        label: "ชื่อลูกค้า",
        children: h?.cusname || "",
        span: { xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 },
      },
      // {
      //   label: "วันที่นัดส่งสินค้า",
      //   children: h?.deldate ? dayjs(h.deldate).format("DD/MM/YYYY") : "",
      // },
      {
        label: "ที่อยู่",
        children: h?.address || h?.cusaddress || "",
        span: { xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 },
      },
      { label: "ผู้ติดต่อ", children: h?.contact || "" },
      { label: "เบอร์โทรลูกค้า", children: h?.tel || "" },
      {
        label: "สถานะตัดสต๊อก",
        children: <TagDeliveryNoteStatus result={h?.issue_status} />,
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

  const checkBillingStatus = async (dncode) => {
    if (!dncode) return;
    
      // console.log("Checking billing status for dncode:", dncode);
      const res = await blservice.checkBillingByDncode(dncode);

      const { data } = res.data;
      // console.log("Billing check result:", data);
      // console.log("Billing check result:", res);
      
      if (data.length > 0) {
        // alert("พบใบวางบิลที่เชื่อมโยงกับใบส่งของนี้แล้ว ระบบจะนำคุณไปยังหน้าดูใบวางบิล");
        // หากเจอ billing note ที่ active และมี dncode นี้
        const billing = data[0]; // เอาใบแรกที่เจอ
        setBillingInfo({
          blcode: billing.blcode,
          hasBilling: true
        });
      } else {
        setBillingInfo(null);
      }
  };

  const buildDetailItems = (detail, header) => {
    const percent = Number(header?.discount_pct || 0);
    const data = Array.isArray(detail) ? detail : [];

    const tableNode = (
      <Table
        style={{ backgroundColor: "#fafafa" }}
        dataSource={data}
        columns={soViewColumns}
        pagination={false}
        rowKey={(r) => r?.code ?? r?.id ?? r?.key ?? r?.seq}
        scroll={{ x: "max-content" }}
        size="small"
        summary={() => (
          <DeliverySummary amounts={deliveryAmounts(data, percent, header?.discount)} percent={percent} />
        )}
      />
    );

    const d = [
      {
        key: "1",
        label: "Delivery Note Items",
        children: tableNode,
        disabled: true,
        showArrow: false,
      },
    ];
    setDetailItems(d);
  };

  const handlePrint = () => {
    const url = `../dn-print/${dnCode}`;
    const newWindow = window.open("", url, url);
    newWindow.location.href = url;
  };

  const handleClose = () => {
    location.state?.documentReturn ? navigate(-1) : navigate("/delivery-note", { replace: true });
  };

  const handleIssue = async (data) => {
    // alert("ยังไม่สามารถใช้งานได้ในขณะนี้");
    const result = await confirm.confirm({
      content: "คุณต้องการที่จะตัดสต๊อกหรือไม่",
    });
    if (!!result) {
      await dnservice
        .issue(data?.dncode)
        .then((r) => {
          // console.log(r);
          // handleSearch();
          message.success("ตัดสต๊อกสำเร็จ");
          setReload((value) => value + 1);
        })
        .catch((err) => {
          console.log(err);
          message.error(err.response.data.message);
        });
    }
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
      wrap
      gap="small"
      align="center"
      style={{ display: "flex", justifyContent: "end" }}
    >
      {master.dncode && (
        <Button icon={<UserSwitchOutlined />} onClick={() => setChangingCustomer(true)}>เปลี่ยนลูกค้า</Button>
      )}
      {master.issue_status === "ยังไม่ตัดสต๊อก" && master.doc_status !== "ยกเลิก" && (
        <Button
                  icon={<TbBasketCheck style={{fontSize:'1rem'}}/>} 
                  className='bn-center bn-success-outline'
                  onClick={(e) => handleIssue(master)}
                >ยืนยัน/ตัดสต๊อก</Button>
      )}
      <Button icon={<PrinterOutlined />} onClick={handlePrint} className='bn-center bn-primary-outline'>
        {isCashSale(master?.sale_type) ? "พิมพ์บิลเงินสด" : "Print Delivery Note"}
      </Button>
    </Space>
  );

  return (
    <Space
      direction="vertical"
      size="middle"
      style={{
        display: "flex",
        position: "relative",
        paddingInline: "1.34rem",
      }}
      className="dn-view"
    >
      <Row
        gutter={[{ xs: 32, sm: 32, md: 32, lg: 12, xl: 12 }, 8]}
        className="m-0"
      >
        <Col xs={24} md={5} style={{ paddingInline: "0px" }}>
          {ButtonActionLeft}
        </Col>
        <Col xs={24} md={19} style={{ paddingInline: "0px" }}>
          {ButtonActionRight}
        </Col>
      </Row>

      {changingCustomer && <CustomerChange master={master} onClose={() => setChangingCustomer(false)}
        onSaved={() => {
          setChangingCustomer(false);
          setReload((value) => value + 1);
        }} />}
      <Tabs
        defaultActiveKey="1"
        items={[
          {
            key: "1",
            label: "ข้อมูลใบส่งสินค้า",
            children: (
              <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                <AuditInfo data={master} style={{ marginBottom: 8 }} />
                <Descriptions
                  bordered
                  column={{ xs: 1, sm: 2, md: 3, lg: 3, xl: 3, xxl: 3 }}
                  items={masterItems}
                />
                {!!master.customer_history?.length && <Collapse size="small" items={[{
                  key: "customer-history", label: "ประวัติการเปลี่ยนลูกค้า",
                  children: master.customer_history.map((entry, index) => (
                    <div key={index}>
                      {dayjs(entry.changed_at).format("DD/MM/YYYY HH:mm:ss")} · {entry.actor} · <strong>{entry.old_customer} → {entry.new_customer}</strong>
                      {" · "}{entry.sales_orders} · {entry.price_mode === "catalog" ? "ใช้ราคาแคตตาล็อกใหม่" : "ใช้ราคาเดิม"}
                    </div>
                  )),
                }]} />}

                <Collapse
                  size="large"
                  className="view-collapse-sp"
                  collapsible="disabled"
                  activeKey={detailItems.map((_, i) => `${i + 1}`)}
                  bordered={false}
                  style={{ backgroundColor: "transparent" }}
                  items={detailItems}
                />

                <Descriptions
                  bordered
                  column={{ xs: 1, sm: 2, md: 3, lg: 3, xl: 3, xxl: 3 }}
                  items={lastItems}
                />
              </Space>
            ),
          },
          ...(billingInfo?.hasBilling ? [{
            key: "2",
            label: "รายการรับชำระ",
            children: (
              <Card>
                <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                  <Typography.Title level={4}>
                    {isCashBill(billingInfo.blcode) ? "บิลเงินสด" : "ใบวางบิล"}: <DocumentLink type="blcode" code={billingInfo.blcode} />
                  </Typography.Title>
                  <Button
                    type="primary"
                    onClick={() => navigate(isCashBill(billingInfo.blcode) ? "/receipt/view" : "/billing/view", { state: { config: { code: billingInfo.blcode, action: 'view' } } })}                    
                  >
                    {isCashBill(billingInfo.blcode) ? "ไปยังบิลเงินสด" : "ไปยังใบวางบิล"}
                  </Button>
                </Space>
              </Card>
            ),
          }] : []),
        ]}
      />
    </Space>
  );
}
