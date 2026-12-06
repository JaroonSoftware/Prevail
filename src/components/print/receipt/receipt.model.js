import { comma } from "../../../utils/util";
export const column = [
 
  {
    title: (
      <div style={{ textAlign: "left"}}>
        ชำระค่า :
      </div>
    ),
    align: "left",
    width: "15%",
    key: "ivcode",
    dataIndex: "ivcode",
    render: (code, row) => row.blcode || code,
  },

  {
    title: (
      <div style={{ textAlign: "center" ,borderBottom: "1px solid" }}>
        จำนวนเงินก่อนหักส่วนลด
      </div>
    ),
    align: "right",
    width: "10%",
    key: "total_price",
    dataIndex: "total_price",
    render: (amount) => amount == null ? "" : comma(Number(amount), 2, 2),
    onCell: () => ({
      style: {
        borderRight: "1px solid ",
      },
    }),
  },
];
