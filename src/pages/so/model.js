import { saleTypeColumn } from "../../components/SaleTypeTag";
import { isCashSale } from "../../utils/saleType";
import { docCodeCompare } from "../../utils/docCode";
import DocumentLink from "../../components/DocumentLink";
import { Button,Space,Badge,Tag,Tooltip } from "antd"; 

// import { EditOutlined, QuestionCircleOutlined, DeleteOutlined } from "@ant-design/icons"; 
import { EditableRow, EditableCell, RowDrag } from "../../components/table/TableEditAble";
import dayjs from 'dayjs';
import { EditOutlined,ExclamationCircleOutlined,PrinterOutlined } from "@ant-design/icons";
import { TfiTruck } from "react-icons/tfi";
import { comma,formatMoney } from '../../utils/util';
import { TagsCreateBy } from "../../components/badge-and-tag/";
import { TagSalesOrderStatus } from "../../components/badge-and-tag";

const calTotalDiscount = (rec) => {
  const total =  Number(rec?.qty ||  0) * Number(rec?.price ||  0);

  return total ;
}
/** export component for edit table */
export const componentsEditable = {
  body: { row: EditableRow, cell: EditableCell },
};

/** export component for edit table with drag-and-drop row sorting */
export const componentsEditableWithDrag = {
  body: { row: RowDrag, cell: EditableCell },
};

/** get sample column */
export const accessColumn = ({handleEdit, handleView, handlePrintsData, handleCreateDN}) => [
  {render: (value) => <DocumentLink type="socode" code={value} />,
    title: "รหัสใบขายสินค้า",
    key: "socode",
    dataIndex: "socode",
    align: "left",
    sorter: (a, b) => docCodeCompare(a.socode, b.socode),
    width:140,
  },
  {
    title: "วันที่ใบขายสินค้า",
    dataIndex: "sodate",
    key: "sodate",
    width: 140,
    sorter: (a, b) => (a.sodate).localeCompare(b.sodate),
    render: (v) => dayjs(v).format("DD/MM/YYYY"),
  },
  {
    title: "วันที่นัดส่ง",
    dataIndex: "deldate",
    key: "deldate",
    width: 130,
    sorter: (a, b) => String(a.deldate || "").localeCompare(String(b.deldate || "")),
    render: (v) => (v && !String(v).startsWith("0000") && dayjs(v).isValid() ? dayjs(v).format("DD/MM/YYYY") : "-"),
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
  saleTypeColumn,
  {
    title: "สถานะปริ้น",
    dataIndex: "print_status",
    key: "print_status", 
    width: '13%',
    sorter: (a, b) => a.print_status.localeCompare(b.print_status),
    sortDirections: ["descend", "ascend"],
    render: (data) => <TagSalesOrderStatus result={data} />,
  },
  {
    title: "สถานะ",
    dataIndex: "doc_status",
    key: "doc_status", 
    width: '13%',
    sorter: (a, b) => a.doc_status.localeCompare(b.doc_status),
    sortDirections: ["descend", "ascend"],
    /* บิลเงินสดไม่ผ่านใบวางบิล จึงแสดงขั้นตอนถัดไปให้ตรง */
    render: (data, row) => isCashSale(row.sale_type) && data === "รอออกใบวางบิล"
      ? <Tag color="orange">รอออกบิลเงินสด</Tag> : <TagSalesOrderStatus result={data} />,
  },
  { 
    title: "จัดทำโดย",
    dataIndex: "created_name",
    key: "created_name", 
    sorter: (a, b) => (a.created_name).localeCompare(b.created_name),
    width: '15%',
    ellipsis: {
      showTitle: false,
    },
    render: (data,role) => <TagsCreateBy result={data} role={role} />, 
  },
  {
    title: "Action",
    key: "operation", 
    fixed: 'right',
    width: 80,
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
        {/* ซ่อนปุ่มแก้ไข เมื่อออกใบส่งของแล้ว */}
        {/* "รอยืนยันใบขายสินค้า" = ร่างจาก PO ด้วย AI ต้องเข้าไปตรวจ/จับคู่สินค้า/กดยืนยันในหน้าแก้ไข */}
        {(record?.doc_status === "รอออกใบส่งของ" || record?.doc_status === "รอยืนยันใบขายสินค้า") && (
          <Button
            icon={<EditOutlined />}
            className='bn-primary-outline'
            style={{ cursor: "pointer", display: 'flex', alignItems: 'center', justifyContent: 'center'}}
            onClick={(e) => handleEdit(record) }
            size="small"
          />
        )}

        {/* เพิ่มไปส่งของ (สร้างใบส่งของทันที) เฉพาะใบที่ยังไม่ออกใบส่งของ */}
        {record?.doc_status === "รอออกใบส่งของ" && (
          <Tooltip title="เพิ่มไปส่งของ">
            <Button
              icon={<TfiTruck style={{ fontSize: '0.9rem' }} />}
              className='bn-success-outline'
              style={{ cursor: "pointer", display: 'flex', alignItems: 'center', justifyContent: 'center'}}
              onClick={(e) => handleCreateDN(record)}
              size="small"
            />
          </Tooltip>
        )}

        <Button
          icon={<PrinterOutlined />} 
          className='bn-warning-outline'
          style={{ cursor: "pointer", display: 'flex', alignItems: 'center', justifyContent: 'center'}}
          onClick={(e) => handlePrintsData(record.socode) }
          size="small"
        />
      </Space>
    ),
  }, 
];

export const soViewColumns = [
      {
        title: "ลำดับ",
        key: "__no",
        width: 80,
        align: "center",
        render: (_, __, index) => index + 1,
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
        render: (v) => formatMoney(Number(v || 0), 3),
      },
      {
        title: "ราคาขาย",
        dataIndex: "price",
        key: "price",
        align: "right",
        width: 140,
        className: "!pe-3",
        render: (v) => formatMoney(Number(v || 0), 3),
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
          formatMoney(Number(rec?.qty || 0) * Number(rec?.price || 0), 2),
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
          return formatMoney(net, 2);
        },
      },
    ];

export const productColumn = ({handleRemove,handleSelectChange}) => [
  {
    title: "ลำดับ",
    dataIndex: "ind",
    key: "ind",
    width: 80, 
    render: (im, rc, index) => <>{index + 1}</>,
  },
  {
    title: "รหัสสินค้า",
    dataIndex: "stcode",
    key: "stcode",
    width: 160, 
    align: "left",
    /* แก้รหัสสินค้าได้ (เช่น AI จับคู่ผิด) — เลือกแล้วชื่อ/ราคา/หน่วย/ขนาดต่อถุง เปลี่ยนตาม */
    editable: true,
    type: 'select-stcode',
  },
  {
    title: "ชื่อสินค้า",
    dataIndex: "stname",
    key: "stname", 
    editable: true,
    required: true,
    align: "left", 
    type:'select-stcode',    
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
    render: (_, rec) => <>{ comma(Number(rec?.qty || 0), 3, 3)}</>,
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
    render: (_, rec) => <>{ comma(Number(rec?.price || 0), 3, 3)}</>,
  },
  {
    title: "หน่วยสินค้า",
    dataIndex: "unit",
    key: "unit", 
    align: "right", 
    width: "8%",
    editable: true,
    type:'select',    
  },
  {
    title: "ราคารวม",
    dataIndex: "total",
    key: "total",
    width: "10%",
    align: "right",
    className: "!pe-3",
    render: (_, rec) => <>{ comma( calTotalDiscount(rec),  2, 2 )}</>,
  },
  {
    title: "VAT (%)",
    dataIndex: "vat",
    key: "vat", 
    width: "8%",
    align: "right",
    className: "!pe-3",
    editable: true,
    required: true,
    type: 'so-last',
  },  
  {
    title: "ราคารวมสุทธิ",
    dataIndex: "totalnet",
    key: "totalnet",
    width: "8%",
    align: "right",
    className: "!pe-3",
    render: (_, rec) => <>{ comma( calTotalDiscount(rec)+calTotalDiscount(rec)*(rec.vat/100),  2, 2 )}</>,
  },   
  { title: "ขนาดต่อถุง", key: "packing_weight", width: 140, render: (_, r) => r.packing_weight == null ? "-" : `${r.packing_weight} ${r.unit}/ถุง` },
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

export const columnsParametersEditableWithDrag = (handleEditCell, optionsItems, optionsStcode, { handleRemove, handleAddRow }) => {
  const dragCol = {
    key: "sort",
    align: "center",
    width: 40,
    render: () => null, // RowDrag จะ inject ไอคอนลากเองผ่าน child.key === "sort"
  };
  const col = [dragCol, ...productColumn({ handleRemove })];
  return col.map((colItem) => {
    if (!colItem.editable) return colItem;

    return {
      ...colItem,
      onCell: (record) => {
        return {
          record,
          editable: colItem.editable,
          dataIndex: colItem.dataIndex,
          title: colItem.title,
          type: colItem?.type || "input",
          handleEditCell,
          optionsItems,
          optionsStcode,
          childProps: {
            ...(colItem.dataIndex === "qty" ? { precision: 3, step: 0.001 } : {}),
            ...(["qty", "price", "vat"].includes(colItem.dataIndex) ? { min: 0 } : {}),
            handleAddRow,
          },
        };
      },
    };
  });
};

export const columnsParametersEditable = (handleEditCell, optionsItems, optionsStcode, { handleRemove, handleAddRow }) => {
  const col = productColumn({ handleRemove });
  return col.map((colItem) => {
    if (!colItem.editable) return colItem;

    return {
      ...colItem,
      onCell: (record) => {
        return {
          record,
          editable: colItem.editable,
          dataIndex: colItem.dataIndex,
          title: colItem.title,
          type: colItem?.type || "input",
          handleEditCell,
          optionsItems,
          optionsStcode,
          childProps: {
            ...(colItem.dataIndex === "qty" ? { precision: 3, step: 0.001 } : {}),
            ...(["qty", "price", "vat"].includes(colItem.dataIndex) ? { min: 0 } : {}),
            handleAddRow, // ส่งไปให้ EditableCell ผ่าน childProps
          },
        };
      },
    };
  });
};
export const NO_CANCEL_PERMISSION = "ยังไม่มีสิทธิ์ ลบ/ยกเลิก ในเมนูใบขายสินค้า";

export const soForm = {
  socode: null,
  sodate: null,
  cuscode: null,
  cusname: null,
  contact: null,
  cuscontact: null,
  cusaddress: null,
  tel: null,
  remark: null,
  active_status:null,
  total_price: 0,
  vat: 7,
  grand_total_price: 0,
  sale_type: "credit",
}

export const quotationDetailForm = {  
  qtcode : null,
  stcode : null,
  stname : null,  
  discount : 0,
  qty : 0,
  price : 0,
  unit: null,
}


