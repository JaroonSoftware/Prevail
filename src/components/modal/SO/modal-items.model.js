import DocumentLink from "../../DocumentLink";
/** get items column */
import { TagItemTypes } from "../../badge-and-tag";
import { Image } from "antd";
import { comma } from '../../../utils/util';
export const columns = ()=>{
  return [
    {
      key: "code",
      dataIndex: "code",
      align: "left",
      hidden: true,
    },
    {
      title: "รหัสสินค้า",
      key: "stcode",
      dataIndex: "stcode", 
    },
    {render: (value) => <DocumentLink type="socode" code={value} />,
      title: "รหัสใบขายสินค้า",
      key: "socode",
      dataIndex: "socode", 
    },
    {
      title: "ชื่อสินค้า",
      dataIndex: "stname",
      key: "stname",
    },
    {
      title: "จำนวนที่ขาย",
      dataIndex: "qty",
      key: "qty",
      render: (v) => comma(Number(v || 0), 3, 3),
    },
      {
        title: "จำนวนที่ส่งแล้ว",
        dataIndex: "delamount",
        key: "delamount",
        render: (v) => comma(Number(v || 0), 3, 3),
      },
    {      
      title: "หน่วย",
      dataIndex: "unit",
      key: "unit",
      render: (h)=><TagItemTypes data={h} />,
    },
  ]
};