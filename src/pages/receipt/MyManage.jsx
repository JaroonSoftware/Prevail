import { CancelReceipt, CancelledNotice, ReceiptFiles, isCancelled } from "./ReceiptActions";
import DocumentNumberPreview from "../../components/DocumentNumberPreview";
/* eslint-disable react-hooks/exhaustive-deps */
import React, { useEffect, useState } from "react";
import {
  Button,
  DatePicker,
  Form,
  Input,
  Typography,
  message,
} from "antd";
import { Alert, Card, Col, Divider, Flex, Modal, Row, Space, Table, Tabs, InputNumber } from "antd";

import OptionService from "../../service/Options.service";
import ReceiptService from "../../service/Receipt.service";
import BillingNoteService from "../../service/BillingNote.Service";
import {
  SaveFilled,
  SearchOutlined,
  CreditCardOutlined,
} from "@ant-design/icons";
import ModalCustomers from "../../components/modal/customers/ModalCustomers";
import ModalBilling from "../../components/modal/billing/MyModal";
import ModalCashDelivery from "../../components/modal/delivery-note-cash/MyModal";
import ModalPayment from "../../components/modal/payment/MyModal";

import {
  DEFALUT_CHECK_RECEIPT,
  cashColumns,
  componentsEditable,
  columnsParametersEditable,
} from "./model";

import dayjs from "dayjs";
import { delay, formatMoney } from "../../utils/util";
import { ButtonBack } from "../../components/button";
import { useLocation, useNavigate } from "react-router-dom";

import { RiDeleteBin5Line } from "react-icons/ri";
import { LuPackageSearch } from "react-icons/lu";
import AuditInfo from "../../components/AuditInfo";
const opservice = OptionService();
const reservice = ReceiptService();
const blservice = BillingNoteService();

/* ลูกค้าที่มีใบส่งของประเภทบิลเงินสดค้างออกบิล (ไม่รวมลูกค้าที่มีแต่ยอดยกมาจากระบบเก่า ซึ่งต้องออกใบวางบิล) */
const fetchCashCustomers = () => opservice.optionsCustomerPendingBL({}, "cash").then((res) => ({
  ...res, data: { ...res.data, data: (res.data.data || []).filter((row) => Number(row.pending_dn_count) > 0) },
}));

const gotoFrom = "/receipt";
const dateFormat = "DD/MM/YYYY";

function ReceiptManage() {
  const navigate = useNavigate();
  const location = useLocation();

  const { config } = location.state || { config: null };
  const [form] = Form.useForm();

  /** Modal handle */
  const [openCustomers, setOpenCustomers] = useState(false);
  const [openBilling, setOpenBilling] = useState(false);
  const [openDelivery, setOpenDelivery] = useState(false);
  const [openPayment, setOpenPayment] = useState(false);

  /** Receipt state */
  const creating = config?.action === "create";
  /* "billing" = ออกจากใบวางบิล, "cash" = บิลเงินสดจากใบส่งของ รับชำระเต็มยอดทันที */
  const [receiptType, setReceiptType] = useState("billing");
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const [reCode, setRECode] = useState(null);

  /** Detail Data State */
  const [listDetail, setListDetail] = useState([]);

  const [formDetail, setFormDetail] = useState(DEFALUT_CHECK_RECEIPT);
  const isCash = creating ? receiptType === "cash" : !!formDetail.is_cash;

  /** ส่วนลดท้ายบิล เลือกได้ทั้ง % และจำนวนเงิน (บาท) */
  const [discountValue, setDiscountValue] = useState(0);

  const cardStyle = {
    backgroundColor: "#f0f0f0",
    height: "calc(100% - (25.4px + 1rem))",
  };

  useEffect(() => {
    const initial = async () => {
      if (config?.action !== "create") {
        const res = await reservice
          .get(config?.code)
          .catch((error) => message.error("get Receipt data fail."));
        const {
          data: { header, detail },
        } = res.data;
        const { recode, redate } = header;
        setFormDetail(header);
        setListDetail(detail);
        setRECode(recode);

        // แยกส่วนลดท้ายบิลออกจากส่วนลดของใบวางบิล (init เป็นจำนวนเงินบาท)
        const billDiscount = (detail || []).reduce(
          (a, v) => a + Number(v?.discount || 0), 0
        );
        setDiscountValue(
          Math.max(Number(header?.discount || 0) - billDiscount, 0)
        );
        form.setFieldsValue({
          ...header,
          redate: dayjs(redate),
        });

        // setTimeout( () => {  handleCalculatePrice(head?.valid_price_until, head?.dated_price_until) }, 200);
        // handleChoosedCustomers(head);
      } else {
        const { data: code } = (
          await reservice.code().catch((e) => {
            message.error("get Receipt code fail.");
          })
        ).data;
        setRECode(code);

        const ininteial_value = {
          ...formDetail,
          recode: code,
          redate: dayjs(new Date()),
        };

        setFormDetail(ininteial_value);
        form.setFieldValue("redate", ininteial_value.redate);

      }
    };

    initial();
    return () => {};
  }, []);

  useEffect(() => {
    if (listDetail) handleSummaryPrice();
  }, [listDetail, discountValue]);

  const handleSummaryPrice = () => {
    const newData = [...listDetail];

    const total_price = newData.reduce(
      (a, v) => (a += Number(v?.total_price || 0)),
      0
    );

    // ส่วนลดจากใบวางบิลแต่ละใบ
    const billDiscount = newData.reduce(
      (a, v) => (a += Number(v?.discount || 0)),
      0
    );

    const extraDiscount = Number(discountValue || 0);

    const discount = billDiscount + extraDiscount;
    const grand_total_price = total_price - discount;

    setFormDetail((state) => ({
      ...state,
      total_price,
      discount,
      grand_total_price,
    }));
    // console.log(formDetail)
  };

  const handleCalculatePrice = (day, date) => {
    const newDateAfterAdding = dayjs(date || new Date()).add(
      Number(day),
      "day"
    );
    const nDateFormet = newDateAfterAdding.format("YYYY-MM-DD");

    setFormDetail((state) => ({ ...state, dated_price_until: nDateFormet }));
    form.setFieldValue("dated_price_until", nDateFormet);
  };

  const handleQuotDate = (e) => {
    const { valid_price_until } = form.getFieldsValue();
    if (!!valid_price_until && !!e) {
      handleCalculatePrice(valid_price_until || 0, e || new Date());
    }
  };

  /** Function modal handle */
  const handleChoosedCustomers = (val) => {
    // console.log(val)
    const fvalue = form.getFieldsValue();
    const addr = [
      !!val?.idno ? `${val.idno} ` : "",
      !!val?.road ? `${val?.road} ` : "",
      !!val?.subdistrict ? `${val.subdistrict} ` : "",
      !!val?.district ? `${val.district} ` : "",
      !!val?.province ? `${val.province} ` : "",
      !!val?.zipcode ? `${val.zipcode} ` : "",
      !!val?.country ? `(${val.country})` : "",
    ];
    const cusname = [
      !!val?.prename ? `${val.prename} ` : "",
      !!val?.cusname ? `${val.cusname} ` : "",
    ];
    const customers = {
      ...val,
      ivcode: "",
      cusname: cusname.join(""),
      address: addr.join(""),
      contact: val.contact,
      tel: val?.tel?.replace(/[^(0-9, \-, \s, \\,)]/g, "")?.trim(),
    };
    // console.log(val.contact)
    setFormDetail((state) => ({ ...state, ...customers }));
    form.setFieldsValue({ ...fvalue, ...customers });
    setListDetail([]);
  };

  const handleChoosedBilling = async (val) => {
    const res = await blservice.getlist(val);
    const {
      data: { header },
    } = res.data;
    setListDetail(header);
    handleSummaryPrice();
    // console.log(header.balance)
  };

  /* ลูกค้าและรายการของสองแบบมาจากคนละชุด จึงเริ่มเลือกใหม่เมื่อเปลี่ยนแท็บ */
  const handleChangeType = (type) => {
    setReceiptType(type);
    setListDetail([]);
    setFormDetail((state) => ({ ...DEFALUT_CHECK_RECEIPT, recode: state.recode, redate: state.redate }));
    form.setFieldsValue({ cuscode: undefined, cusname: undefined });
  };

  const handleOpenDetail = () => {
    if (!isCash) return setOpenBilling(true);
    if (!formDetail.cuscode) return message.warning("กรุณาเลือกลูกค้าก่อน");
    setOpenDelivery(true);
  };

  const handleChoosedPayment = async (val) => {
    handleSummaryPrice();
    console.log(val);
  };

  const handleConfirm = async () => {
    if (saving || isCancelled(formDetail)) return;
    if (creating && !files.length) return message.warning("กรุณาแนบไฟล์อย่างน้อย 1 ไฟล์");
    if (!listDetail.length) return message.warning(isCash ? "กรุณาเลือกใบส่งของ" : "กรุณาเลือกใบวางบิล");
    setSaving(true);
    try {
      await form.validateFields();
      const header = { ...formDetail, recode: reCode, receipt_type: isCash ? "cash" : "billing",
        redate: dayjs(form.getFieldValue("redate")).format("YYYY-MM-DD"),
        remark: form.getFieldValue("remark") };
      const payload = { header, detail: listDetail };
      const res = creating ? await reservice.create(payload, files) : await reservice.update(payload);
      const saved = res.data.data.document_code || reCode;
      if (creating && isCash) {
        Modal.success({
          title: `ออกบิลเงินสด ${saved} แล้ว`,
          content: `รับชำระเงินสดเต็มยอด ${formatMoney(Number(formDetail.grand_total_price || 0), 2)} บาท`,
          okText: "พิมพ์บิลเงินสด",
          cancelText: "กลับหน้ารายการ",
          okCancel: true,
          onOk: () => { window.open(`/re-print/${saved}`, "_blank"); handleClose(); },
          onCancel: handleClose,
        });
        return;
      }
      message.success("บันทึกใบเสร็จ " + saved + " สำเร็จ");
      await handleClose();
    } catch (err) {
      message.error(err.response?.data?.message || err.thaiMessage || "บันทึกใบเสร็จไม่สำเร็จ กรุณาตรวจสอบข้อมูลและไฟล์แนบ");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = async () => {
    navigate(gotoFrom, { replace: true });
    await delay(300);
    // console.clear();
  };


  const rowKey = isCash ? "dncode" : "blcode";
  const handleDelete = (code) => {
    const itemDetail = [...listDetail];
    const newData = itemDetail.filter((item) => item?.[rowKey] !== code);
    setListDetail([...newData]);
  };

  const handleRemove = (record) => {
    const itemDetail = [...listDetail];
    return itemDetail.length >= 1 ? (
      <Button
        className="bt-icon"
        size="small"
        danger
        icon={
          <RiDeleteBin5Line style={{ fontSize: "1rem", marginTop: "3px" }} />
        }
        onClick={() => handleDelete(record?.[rowKey])}
        disabled={!record?.[rowKey] || config.action !== "create"}
      />
    ) : null;
  };

  const handleEditCell = (row) => {
    const newData = (r) => {
      const itemDetail = [...listDetail];
      const newData = [...itemDetail];

      const ind = newData.findIndex((item) => r?.stcode === item?.stcode);
      if (ind < 0) return itemDetail;
      const item = newData[ind];
      newData.splice(ind, 1, {
        ...item,
        ...row,
      });

      handleSummaryPrice();
      return newData;
    };
    setListDetail([...newData(row)]);
  };

  /** setting column table */
  const prodcolumns = isCash
    ? cashColumns({ handleRemove })
    : columnsParametersEditable(handleEditCell, { handleRemove });

  const SectionCustomers = (
    <>
      <Space size="small" direction="vertical" className="flex gap-2">
        <Row gutter={[8, 8]} className="m-0">
          <Col xs={24} sm={24} md={6} lg={6}>
            <Form.Item
              name="cuscode"
              htmlFor="cuscode-1"
              label="รหัสลูกค้า"
              className="!mb-1"
              rules={[{ required: true, message: "Missing Customer" }]}
            >
              <Space.Compact style={{ width: "100%" }}>
                <Input
                  readOnly
                  placeholder="เลือกลูกค้า"
                  id="cuscode-1"
                  value={formDetail.cuscode}
                  className="!bg-white"
                />
                {config?.action !== "create" ? (
                  ""
                ) : (
                  <Button
                    type="primary"
                    icon={<SearchOutlined />}
                    aria-label="เลือกลูกค้า"
                    onClick={() => setOpenCustomers(true)}
                    style={{ minWidth: 40 }}
                  ></Button>
                )}
              </Space.Compact>
            </Form.Item>
          </Col>
          <Col xs={24} sm={24} md={18} lg={18}>
            <Form.Item name="cusname" label="ชื่อลูกค้า" className="!mb-1">
              <Input placeholder="ชื่อลูกค้า" readOnly />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={[8, 8]} className="m-0">
          <Col
            xs={24}
            sm={24}
            md={6}
            lg={6}
            // style={
            //   config.action === "edit"
            //     ? { display: "inline" }
            //     : { display: "none" }
            // }
          >
            <Form.Item
              name="price"
              label={
                "( ยอดคงเหลือ " +
                formatMoney(formDetail.balance, 2, 2) +
                " บาท)"
              }
              // className="!mb-1"
            >
              <InputNumber
                className="width-100 input-30 text-end"
                style={{ height: 40 }}
                placeholder="ยอดเงินทั้งหมด"
                disabled
              />
            </Form.Item>
          </Col>
        </Row>
      </Space>
    </>
  );

  // const SectionPayment = (
  //   <>
  //     <Flex className="width-100" vertical gap={4}>
  //       <Table
  //         title={() => TitleTablePayment}
  //         components={componentsEditable}
  //         rowClassName={() => "editable-row"}
  //         bordered
  //         dataSource={listPayment}
  //         columns={prodcolumns}
  //         pagination={false}
  //         rowKey="ivcode"
  //         scroll={{ x: "max-content" }}
  //         locale={{
  //           emptyText: <span>No data available, please add some data.</span>,
  //         }}
  //       />
  //     </Flex>
  //   </>
  // );

  const TitleTable = (
    <Flex className="width-100" align="center">
      <Col span={12} className="p-0">
        <Flex gap={4} justify="start" align="center">
          <Typography.Title className="m-0 !text-zinc-800" level={3}>
            รายการสินค้า
          </Typography.Title>
        </Flex>
      </Col>
      <Col span={12} style={{ paddingInline: 0 }}>
        <Flex justify="end">
          <Button
            disabled={!creating}
            icon={<LuPackageSearch style={{ fontSize: "1.2rem" }} />}
            className="bn-center justify-center bn-primary-outline"
            onClick={handleOpenDetail}
          >
            {isCash ? "เลือกใบส่งของ" : "เลือกใบวางบิล"}
          </Button>
        </Flex>
      </Col>
    </Flex>
  );

  const TitleTablePayment = (
    <Flex className="width-100" align="center">
      <Col span={12} className="p-0">
        <Flex gap={4} justify="start" align="center">
          <Typography.Title className="m-0 !text-zinc-800" level={3}>
            รายการชำระเงิน
          </Typography.Title>
        </Flex>
      </Col>
      <Col span={12} style={{ paddingInline: 0 }}>
        <Flex justify="end">
          <Button
            icon={<CreditCardOutlined style={{ fontSize: "1.2rem" }} />}
            className="bn-center justify-center bn-primary-outline"
            onClick={() => {
              setOpenPayment(true);
            }}
          >
            Add Payment
          </Button>
        </Flex>
      </Col>
    </Flex>
  );

  const SectionProduct = (
    <>
      <Flex className="width-100" vertical gap={4}>
        <Table
          title={() => TitleTable}
          components={componentsEditable}
          rowClassName={() => "editable-row"}
          bordered
          dataSource={listDetail}
          columns={prodcolumns}
          pagination={false}
          rowKey={rowKey}
          scroll={{ x: "max-content" }}
          locale={{
            emptyText: <span>No data available, please add some data.</span>,
          }}
          summary={(record) => {
            return (
              <>
                {listDetail.length > 0 && (
                  <>
                    <Table.Summary.Row>
                      <Table.Summary.Cell
                        index={0}
                        colSpan={4}
                      ></Table.Summary.Cell>
                      <Table.Summary.Cell
                        index={4}
                        align="end"
                        className="!pe-4"
                      >
                        Total
                      </Table.Summary.Cell>
                      <Table.Summary.Cell
                        className="!pe-4 text-end border-right-0"
                        style={{ borderRigth: "0px solid" }}
                      >
                        {formatMoney(Number(formDetail?.total_price || 0), 2)}
                      </Table.Summary.Cell>
                      <Table.Summary.Cell>Baht</Table.Summary.Cell>
                    </Table.Summary.Row>
                    <Table.Summary.Row>
                      <Table.Summary.Cell
                        index={0}
                        colSpan={4}
                      ></Table.Summary.Cell>
                      <Table.Summary.Cell
                        index={4}
                        align="end"
                        className="!pe-4"
                      >
                        ส่วนลด
                      </Table.Summary.Cell>
                      <Table.Summary.Cell
                        className="!pe-4 text-end"
                        style={{ borderRigth: "0px solid" }}
                      >
                        {formatMoney(Number(formDetail?.discount || 0), 2)}
                      </Table.Summary.Cell>
                      <Table.Summary.Cell>Baht</Table.Summary.Cell>
                    </Table.Summary.Row>
                    <Table.Summary.Row>
                      <Table.Summary.Cell
                        index={0}
                        colSpan={4}
                      ></Table.Summary.Cell>
                      <Table.Summary.Cell
                        index={4}
                        align="end"
                        className="!pe-4"
                      >
                        Grand Total
                      </Table.Summary.Cell>
                      <Table.Summary.Cell
                        className="!pe-4 text-end"
                        style={{ borderRigth: "0px solid" }}
                      >
                        <Typography.Text type="danger">
                          {formatMoney(Number(formDetail?.grand_total_price || 0), 2)}
                        </Typography.Text>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell className="!pe-4 text-end">
                        Baht
                      </Table.Summary.Cell>
                    </Table.Summary.Row>
                  </>
                )}
              </>
            );
          }}
        />
      </Flex>
    </>
  );

  const SectionOther = (
    <>
      <Space size="small" direction="vertical" className="flex gap-2">
        <Row gutter={[8, 8]} className="m-0">
          <Col xs={24} sm={24} md={24} lg={24} xl={24} xxl={24}>
            <Form.Item className="" name="remark" label="หมายเหตุ">
              <Input.TextArea placeholder="Enter Remark" rows={4} />
            </Form.Item>
          </Col>
        </Row>
      </Space>
    </>
  );

  ///** button */

  const actions = (top) => (
    <Flex justify="space-between" align="center" wrap gap={8}>
      <ButtonBack target={gotoFrom} />
      <Space wrap>
        {top && !creating && <CancelReceipt receipt={formDetail} onCancelled={handleClose} />}
        {!isCancelled(formDetail) && (
          <Button aria-label="บันทึก" type="primary" icon={<SaveFilled />} loading={saving}
            disabled={creating && !files.length} onClick={handleConfirm}>{creating && isCash ? "บันทึกและรับชำระเงิน" : "บันทึก"}</Button>
        )}
      </Space>
    </Flex>
  );

  return (
    <div className="goodsreceipt-manage">
      <div id="goodsreceipt-manage" className="px-0 sm:px-0 md:px-8 lg:px-8">
        <Space direction="vertical" className="flex gap-4">
          {actions(true)}
          <CancelledNotice receipt={formDetail} />
          {creating && (
            <Tabs type="card" activeKey={receiptType} onChange={handleChangeType} tabBarStyle={{ marginBottom: 0 }}
              items={[
                { key: "billing", label: "ออกจากใบวางบิล", disabled: saving },
                { key: "cash", label: "ออกบิลเงินสด", disabled: saving },
              ]} />
          )}
          {creating && isCash && (
            <Alert type="info" showIcon message="บิลเงินสด: แสดงเฉพาะใบส่งของที่ใบขายระบุเป็นบิลเงินสด เมื่อบันทึกระบบจะรับชำระเป็นเงินสดเต็มยอดให้ทันที" />
          )}
          {creating && <ReceiptFiles files={files} onChange={setFiles} disabled={saving} />}
          <Form disabled={saving || isCancelled(formDetail)}
            form={form}
            layout="vertical"
            className="width-100"
            autoComplete="off"
          >
            <Card
              title={
                <>
                  <AuditInfo data={formDetail} style={{ paddingTop: 8 }} />
<Row className="m-0 py-3 sm:py-0" gutter={[12, 12]}>
                    <Col xs={24} sm={24} md={12} lg={12} xl={12} xxl={12}>
                      <Typography.Title level={3} className="m-0">
                        เลขที่ใบเสร็จรับเงิน : {reCode}
                      </Typography.Title>
                      <DocumentNumberPreview visible={config?.action === "create"} />
                    </Col>
                    <Col xs={24} sm={24} md={12} lg={12} xl={12} xxl={12}>
                      <Flex
                        gap={10}
                        align="center"
                        className="justify-start sm:justify-end"
                      >
                        <Typography.Title level={3} className="m-0">
                          วันที่ใบเสร็จรับเงิน :{" "}
                        </Typography.Title>
                        <Form.Item name="redate" className="!m-0">
                          <DatePicker
                            className="input-40"
                            allowClear={false}
                            onChange={handleQuotDate}
                            format={dateFormat}
                          />
                        </Form.Item>
                      </Flex>
                    </Col>
                  </Row>
                </>
              }
            >
              <Row className="m-0" gutter={[12, 12]}>
                <Col xs={24} sm={24} md={24} lg={24} xl={24} xxl={24}>
                  <Divider orientation="left" className="!mb-3 !mt-1">
                    {" "}
                    ข้อมูลใบเสร็จรับเงิน{" "}
                  </Divider>
                  <Card style={cardStyle}>{SectionCustomers}</Card>
                </Col>
                <Col xs={24} sm={24} md={24} lg={24} xl={24} xxl={24}>
                  <Divider orientation="left" className="!mb-3 !mt-1">
                    รายการใบเสร็จรับเงิน
                  </Divider>
                  <Card style={cardStyle}>{SectionProduct}</Card>
                </Col>
                {/* <Col
                  xs={24}
                  sm={24}
                  md={24}
                  lg={24}
                  xl={24}
                  xxl={24}
                  style={
                    config.action === "edit"
                      ? { display: "inline" }
                      : { display: "none" }
                  }
                >
                  <Divider orientation="left" className="!mb-3 !mt-1">
                    {" "}
                    บันทึกการชำระเงิน{" "}
                  </Divider>
                  <Card style={cardStyle}>{SectionPayment}</Card>
                </Col> */}
                <Col xs={24} sm={24} md={24} lg={24} xl={24} xxl={24}>
                  <Divider orientation="left" className="!mb-3 !mt-1">
                    {" "}
                    ข้อมูลเพิ่มเติม{" "}
                  </Divider>
                  <Card style={cardStyle}>{SectionOther}</Card>
                </Col>
              </Row>
            </Card>
          </Form>
          {actions(false)}
        </Space>
      </div>

      {openCustomers && (
        <ModalCustomers
          show={openCustomers}
          close={() => setOpenCustomers(false)}
          values={(v) => {
            handleChoosedCustomers(v);
          }}
          fetchOptions={isCash ? fetchCashCustomers : opservice.optionsCustomerPendingRE}
          showPendingBL={!isCash}
          showPendingDN={isCash}
        ></ModalCustomers>
      )}

      {openBilling && (
        <ModalBilling
          show={openBilling}
          close={() => setOpenBilling(false)}
          values={(v) => {
            handleChoosedBilling(v);
          }}
          selected={listDetail}
          cuscode={formDetail.cuscode}
        ></ModalBilling>
      )}

      {openDelivery && (
        <ModalCashDelivery
          show={openDelivery}
          close={() => setOpenDelivery(false)}
          values={setListDetail}
          selected={listDetail}
          cuscode={formDetail.cuscode}
        />
      )}

      {openPayment && (
        <ModalPayment
          show={openPayment}
          close={() => setOpenPayment(false)}
          values={(v) => {
            handleChoosedPayment(v);
          }}
          selected={listDetail}
        ></ModalPayment>
      )}
    </div>
  );
}

export default ReceiptManage;
