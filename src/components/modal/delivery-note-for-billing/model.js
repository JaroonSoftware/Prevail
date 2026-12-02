import DocumentLink from "../../DocumentLink";
/** get items column */
import { TagSalesOrderStatus, TagDeliveryNoteStatus } from "../../badge-and-tag";
import dayjs from "dayjs";
import { formatBillingNumber } from "../../../utils/billingNumber";
export const columns = ()=>{
  return [
    {
      title: "Code",
      dataIndex: "code",
      key: "code",
      hidden: "true",
    },
    {render: (value) => <DocumentLink type="socode" code={value} />,
      title: "เลขที่ใบขายสินค้า",
      key: "socode",
      width: "15%",
      dataIndex: "socode",         
    },
    {
      title: "วันที่ใบขายสินค้า",
      key: "sodate",
      width: "15%",
      dataIndex: "sodate", 
    },
    {
      title: "PO ลูกค้า",
      key: "customer_po",
      width: "15%",
      dataIndex: "customer_po", 
    },
    {
      title: "รหัสลูกค้า",
      key: "cuscode",
      width: "15%",
      dataIndex: "cuscode", 
    },
    {
      title: "ชื่อลูกค้า",
      dataIndex: "cusname",
      width: "35%",
      key: "cusname",
    },
    {
      title: "สถานะ",
      dataIndex: "doc_status",
      key: "doc_status", 
      width: '20%',
      align: "center",
      render: (data) => <TagSalesOrderStatus result={data} />,
    },
  ]
};

export const dnSummaryColumns = () => {
  // ใบส่งของ + ใบขายข้อมูลเก่า (legacy=1) แสดงรวมกัน
  return [
    {
      title: "เลขที่เอกสาร",
      key: "dncode",
      dataIndex: "dncode",
      width: "30%",
      render: (value, r) => (Number(r.legacy) ? value : <DocumentLink type="dncode" code={value} />),
    },
    {
      title: "วันที่",
      key: "dndate",
      width: "20%",
      dataIndex: "dndate",
      render: (v) => (v ? dayjs(v).format("DD/MM/YYYY") : "-"),
    },
    {
      title: "ส่วนลด",
      dataIndex: "discount",
      key: "discount",
      width: "20%",
      align: "right",
      render: (v) => (Number(v) > 0 ? formatBillingNumber(v) : "-"),
    },
    {
      title: "ยอดสุทธิ",
      key: "net",
      width: "30%",
      align: "right",
      render: (_, r) => formatBillingNumber(Number(r.total_price || 0) - Number(r.discount || 0)),
    },
  ];
};

export const shippingColumns = () => {
  return [
    {render: (value) => <DocumentLink type="dncode" code={value} />,
      title: "เลขที่ใบส่งของ",
      key: "dncode",
      width: "14%",
      dataIndex: "dncode",
    },
    {render: (value) => <DocumentLink type="socode" code={value} />,
      title: "เลขที่ใบขายสินค้า",
      key: "socode",
      width: "14%",
      dataIndex: "socode",
    },
    {
      title: "รหัสสินค้า",
      key: "stcode",
      width: "14%",
      dataIndex: "stcode",
    },
    {
      title: "ชื่อสินค้า",
      dataIndex: "stname",
      width: "30%",
      key: "stname",
    },
    {
      title: "จำนวน",
      dataIndex: "qty",
      width: "10%",
      key: "qty",
      render: formatBillingNumber,
      align: "right",
    },
    {
      title: "หน่วย",
      dataIndex: "unit",
      width: "8%",
      key: "unit",
      align: "center",
    },
    {
      title: "ราคาขาย",
      dataIndex: "price",
      width: "10%",
      key: "price",
      render: formatBillingNumber,
      align: "right",
    },
  ];
};