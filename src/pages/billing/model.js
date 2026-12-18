import { docCodeCompare } from "../../utils/docCode";
import DocumentLink from "../../components/DocumentLink";
import { Button, Space } from "antd"; 
import "../../assets/styles/banks.css"
// import { Typography } from "antd"; 
// import { Popconfirm, Button } from "antd";
import { Tooltip,Badge } from "antd";
// import { EditOutlined, QuestionCircleOutlined, DeleteOutlined } from "@ant-design/icons"; 
import { EditableRow, EditableCell } from "../../components/table/TableEditAble";
import { TagInvoiceStatus } from "../../components/badge-and-tag";
import { TagsCreateBy } from "../../components/badge-and-tag/";
import dayjs from 'dayjs';
import {  EditOutlined , PrinterOutlined,ExclamationCircleOutlined} from "@ant-design/icons";
import { formatMoney } from '../../utils/util';
import { formatBillingNumber } from '../../utils/billingNumber';

const calTotalDiscount = (rec) => {
  const total =  Number(rec?.qty ||  0) * Number(rec?.price ||  0);
  

  return total ;
}
/** export component for edit table */
export const componentsEditable = {
  body: { row: EditableRow, cell: EditableCell },
};

/** เงื่อนไขการชำระเงิน ใช้ทั้งหน้าสร้าง/แก้ไขและช่องค้นหา */
export const paymentOptions = ["เงินสด", "30 วัน", "45 วัน", "60 วัน", "90 วัน", "120 วัน"]
  .map((value) => ({ value, label: value }));

/** get sample column */
export const accessColumn = ({handleEdit, handleDelete, handleView, handlePrint}) => [
  {render: (value) => <DocumentLink type="blcode" code={value} />,
    title: "เลขที่ใบวางบิล",
    key: "blcode",
    dataIndex: "blcode",
    align: "left",
    sorter: (a, b) => docCodeCompare(a.blcode, b.blcode),
    width:140,
  },
  {
    title: "วันที่ใบวางบิล",
    dataIndex: "bldate",
    key: "bldate",
    width: 140,
    sorter: (a, b) => (a.qtdate).localeCompare(b.qtdate),
    render: (v) => dayjs(v).format("DD/MM/YYYY"),
  },
  {
    title: "รหัสลูกค้า",
    dataIndex: "cuscode",
    key: "cuscode",
    width: 120,
    sorter: (a, b) => (a.cuscode).localeCompare(b.cuscode),
  },
  {
    title: "ชื่อลูกค้า",
    dataIndex: "cusname",
    key: "cusname", 
    sorter: (a, b) => (a.cusname).localeCompare(b.cusname),
    ellipsis: {
      showTitle: false,
    },
    render: (v) => <Tooltip placement="topLeft" title={v}>{v}</Tooltip>, 
  },
  {
    title: "เงื่อนไขการชำระเงิน",
    dataIndex: "payment",
    key: "payment",
    width: 170,
    // เงินสด = 0 วัน แล้วเรียงตามจำนวนวันเครดิต
    sorter: (a, b) => (parseInt(a.payment, 10) || 0) - (parseInt(b.payment, 10) || 0),
    render: (v) => v || "-",
  },
  {
    title: "วันครบกำหนดชำระเงิน",
    dataIndex: "duedate",
    key: "duedate",
    width: 180,
    sorter: (a, b) => (a.duedate || "").localeCompare(b.duedate || ""),
    render: (v) => v && !v.startsWith("0000") ? dayjs(v).format("DD/MM/YYYY") : "-",
  },
  {
    title: "สถานะ",
    dataIndex: "doc_status",
    key: "doc_status", 
    width: '13%',
    sorter: (a, b) => a.doc_status.localeCompare(b.doc_status),
    sortDirections: ["descend", "ascend"],
    render: (data) => <TagInvoiceStatus result={data} />,
  },
  {
      title: "จัดทำโดย",
      dataIndex: "created_name",
      key: "created_name",
      sorter: (a, b) => a.created_name.localeCompare(b.created_name),
      width: "15%",
      ellipsis: {
        showTitle: false,
      },
      render: (data, role) => <TagsCreateBy result={data} role={role} />,
    },
  {
    title: "Action",
    key: "operation", 
    fixed: 'right',
    width: 100,
    render: (text, record) => (
      <Space >
        <Badge size="small" offset={[0, 1]}>
            <Button
              icon={<ExclamationCircleOutlined />}
              className="bn-success-outline"
              style={{
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              onClick={(e) => handleView(record)}
              size="small"
            />
        </Badge>
        <Button
          icon={<EditOutlined />} 
          className='bn-primary-outline'
          style={{ cursor: "pointer", display: 'flex', alignItems: 'center', justifyContent: 'center'}}
          onClick={(e) => handleEdit(record) }
          size="small"
        />
        <Button
          icon={<PrinterOutlined />} 
          className='bn-warning-outline'
          style={{ cursor: "pointer", display: 'flex', alignItems: 'center', justifyContent: 'center'}}
          onClick={(e) => handlePrint(record) }
          size="small"
        />        
        {/* <ButtonAttachFiles code={record.srcode} refs='Sample Request' showExpire={true} /> */}
      </Space>
    ),
  }, 
];

export const detailColumns = [
    {
      title: "ลำดับ",
      key: "__index",
      width: 80,
      align: "center",
      render: (_, __, index) => index + 1,
    },
    {render: (value) => <DocumentLink type="socode" code={value} />,
      title: "เลขที่ SO",
      dataIndex: "socode",
      key: "socode",
      width: 140,
      align: "center",
    },
    {
      title: "รหัสสินค้า",
      dataIndex: "stcode",
      key: "stcode",
      width: 140,
      align: "center",
      ellipsis: true,
    },
    {
      title: "ชื่อสินค้า",
      dataIndex: "stname",
      key: "stname",
      width: 270,
      align: "left",
      ellipsis: {
        showTitle: true,
      },
      render: (_, record) => record?.stname || record?.purdetail || "-",
    },
    {
      title: "จำนวน",
      dataIndex: "qty",
      key: "qty",
      width: 100,
      align: "right",
      className: "!pe-3",
      render: formatBillingNumber,
    },
    {
      title: "ราคาขาย",
      dataIndex: "price",
      key: "price",
      width: 110,
      align: "right",
      className: "!pe-3",
      render: formatBillingNumber,
    },
    {
      title: "มูลค่ารวม",
      key: "total_price",
      width: 120,
      align: "right",
      className: "!pe-3",
      render: (_, record) =>
        formatBillingNumber(Number(record?.qty || 0) * Number(record?.price || 0)),
    },
  ];

export const blViewColumns = [
      {
        title: "ลำดับ",
        key: "__no",
        width: 80,
        align: "center",
        render: (_, __, index) => index + 1,
      },
      {render: (value) => <DocumentLink type="socode" code={value} />,
        title: "เลขที่ใบขายสินค้า",
        dataIndex: "socode",
        key: "socode",
        width: 140,
        align: "left",
      },
    {render: (value) => <DocumentLink type="dncode" code={value} />,
        title: "เลขที่ใบส่งของ",
        dataIndex: "dncode",
        key: "dncode",
        width: 140,
        align: "left",
      },
      {
        title: "รหัสสินค้า",
        dataIndex: "stcode",
        key: "stcode",
        width: 140,
        align: "left",
      },
      {
        title: "ชื่อสินค้า",
        key: "stname",
        align: "left",
        render: (_, rec) => rec?.stname || rec?.purdetail || "-",
      },
      {
        title: "จำนวน",
        dataIndex: "qty",
        key: "qty",
        align: "right",
        width: 120,
        className: "!pe-3",
        render: formatBillingNumber,
      },
      {
        title: "ราคาขาย",
        dataIndex: "price",
        key: "price",
        align: "right",
        width: 140,
        className: "!pe-3",
        render: formatBillingNumber,
      },
      {
        title: "หน่วยสินค้า",
        dataIndex: "unit",
        key: "unit",
        align: "right",
        width: 120,
      },
      {
        title: "ราคารวม",
        key: "total",
        align: "right",
        width: 140,
        className: "!pe-3",
        render: (_, rec) =>
          formatBillingNumber(Number(rec?.qty || 0) * Number(rec?.price || 0)),
      },
      {
        title: "VAT (%)",
        dataIndex: "vat",
        key: "vat",
        align: "right",
        width: 100,
        className: "!pe-3",
        render: (v) => Number(v || 0),
      },
      {
        title: "ราคารวมสุทธิ",
        key: "totalnet",
        align: "right",
        width: 160,
        className: "!pe-3",
        render: (_, rec) => {
          const base = Number(rec?.qty || 0) * Number(rec?.price || 0);
          const net = base * (1 + Number(rec?.vat || 0) / 100);
          return formatBillingNumber(net);
        },
      },
    ];

export const prodcolumns = ({ handleRemove }) => [
  {render: (value) => <DocumentLink type="dncode" code={value} />,
    title: "เลขที่ใบส่งของ",
    dataIndex: "dncode",
    key: "dncode",
    width: 160,
    align: "center",
  },
  {
    title: "วันที่",
    dataIndex: "dndate",
    key: "dndate",
    width: 120,
    align: "center",
    render: (value) => value ? dayjs(value).format("DD/MM/YY") : "-",
  },
  {
    title: "ครบกำหนด",
    dataIndex: "duedate",
    key: "duedate",
    width: 120,
    align: "center",
    render: (value, record) => record.dndate ? dayjs(record.dndate).add(30, 'day').format("DD/MM/YY") : "-",
  },
  {
    title: "จำนวนรายการ",
    dataIndex: "itemCount",
    key: "itemCount",
    align: "right",
    className: "!pe-3",
    render: (value) => formatMoney(Number(value || 0), 0),
  },
  {
    title: "จำนวนรวม",
    dataIndex: "qty",
    key: "qty",
    width: 140,
    align: "right",
    className: "!pe-3",
    render: formatBillingNumber,
  },
  {
    title: "มูลค่ารวม",
    dataIndex: "total_price",
    key: "total_price",
    width: 160,
    align: "right",
    className: "!pe-3",
    render: formatBillingNumber,
  },
  {
    title: "ลบ",
    align: "center",
    key: "operation",
    dataIndex: "operation",
    render: (_, record) => handleRemove(record),
    width: "50px",
    fixed: "right",
  },
];

export const productColumn = ({handleRemove,handleSelectChange}) => [
  {
    title: "ลำดับ",
    dataIndex: "code",
    key: "code",
    align: "center",
    width: 80, 
    render: (im, rc, index) => <>{index + 1}</>,
  },
  // {
  //   title: "เลขที่ใบขายสินค้า",
  //   dataIndex: "socode",
  //   key: "socode",
  //   width: 120, 
  //   align: "center",
  // },
  {render: (value) => <DocumentLink type="dncode" code={value} />,
    title: "เลขที่ใบส่งของ",
    dataIndex: "dncode",
    key: "dncode",
    width: 120, 
    align: "center",
  },
  {
    title: "วันที่",
    dataIndex: "dndate",
    key: "dndate",
    width: 120, 
    align: "center",
    render: (_, rec) => rec.dndate ? dayjs(rec.dndate).format("DD/MM/YY") : "-",
  },
  {
    title: "ครบกำหนด",
    dataIndex: "duedate",
    key: "duedate",
    width: 120, 
    align: "center",
    render: (_, rec) => rec.dndate ? dayjs(rec.dndate).add(30, 'day').format("DD/MM/YY") : "-",
  },
  {
    title: "รหัสสินค้า",
    dataIndex: "stcode",
    key: "stcode",
    width: 120, 
    align: "center",
  },
  {
    title: "ชื่อสินค้า",
    dataIndex: "purdetail",
    key: "purdetail", 
    align: "left", 
    render: (_, rec) => rec.stname,
  },
  {
    title: "จำนวน",
    dataIndex: "qty",
    key: "qty", 
    width: "8%",
    align: "right",
    className: "!pe-3",
    editable: true,
    required: true,
    type:'number',
    render: formatBillingNumber,
  },
  {
    title: "ราคาขาย",
    dataIndex: "price",
    key: "price", 
    width: "8%",
    align: "right",
    className: "!pe-3",
    editable: true,
    required: true,
    type:'number',
    render: formatBillingNumber,
  },
  {
    title: "หน่วยสินค้า",
    dataIndex: "unit",
    key: "unit", 
      align: "right", 
      width: "8%",
      type:'select',    
  },
  {
    title: "ราคารวม",
    dataIndex: "total",
    key: "total",
    width: "8%",
    align: "right",
    className: "!pe-3",
    render: (_, rec) => formatBillingNumber(calTotalDiscount(rec)),
  },
  {
    title: "ตัวเลือก",
    align: "center",
    key: "operation",
    dataIndex: "operation",
    render: (_, record, idx) => handleRemove(record),
    width: '90px',
    fixed: 'right',
  },
];

export const columnsParametersEditable = (handleEditCell,optionsItems,{handleRemove} ) =>{
  const col = productColumn({handleRemove});
  return col.map((col, ind) => {
      if (!col.editable) return col; 
      
      return {
          ...col,
          onCell: (record) => {
            // console.log(record);
            return {
              record,
              editable: col.editable,
              dataIndex: col.dataIndex,
              title: col.title,
              // required: !!col?.required,
              type: col?.type || "input",
              handleEditCell,
              optionsItems,
            }
          },
      };
  }); 
}
export const DEFALUT_CHECK_INVOICE = {
  blcode: null,
  bldate: null,
  qtcode: null,  
  payment: null,
  cuscode: null,
  remark: null,
  total_price: 0,
}


