import { remainingQuantity } from "../../../utils/deliveryAmounts";
/* eslint-disable react-hooks/exhaustive-deps */
import React, {useState, useEffect} from 'react';
import { Modal, Card, Table, message, Form, Spin } from "antd";
import { Row, Col, Space } from "antd";
import { Input, Button } from "antd";
import { SearchOutlined } from "@ant-design/icons"

import { columns } from "./model"; 
// import ItemService from "../../service/ItemService";
import OptionService from "../../../service/Options.service"

const opnService = OptionService();
export default function ModalDN({show, close,cuscode, saleType, values, selected}) {
    const [form] = Form.useForm();
    /** handle state */
    const [soData, setSOData] = useState([]);
    const [soDataWrap, setSODataWrap] = useState([]);
    
    const [itemsList, setItemsList] = useState(selected || []);
    const [itemsRowKeySelect, setItemsRowKeySelect] = useState([]);
    const [loading,  setLoading] = useState(true);
    /** handle logic component */
    const handleClose = () =>{ 
        close(false);
    }
 
    const handleSearch = (value) => {
        if(!!value){    
            const f = soData.filter( d => ( (d.stcode?.includes(value)) || (d.socode?.includes(value)) ) );
             
            setSODataWrap(f);            
        } else { 
            setSODataWrap(soData);            
        }

    }

    const handleSelectItems = (record) => {
        const newData = {
            ...record, 
            qty: 1, 
            percent: 0,
            totalpercent: 0,
        };
        // console.log(newData);

        setItemsList([...itemsList, newData]);
    };

    const handleCheckDuplicate = (itemCode) => !!selected.find( (item) =>  item?.socode === itemCode ) ; 

    const handleConfirm = () => { 
        const choosed = selected.map( m => m.socode );
        const itemsChoose = (soData.filter( f => itemsRowKeySelect.includes(f.socode) && !choosed.includes(f.socode) )).map( (m, i) => (
        {
             code:m.code,
            stcode:m.stcode,
            stname:m.stname,
            socode:m.socode,
            sodate:m.sodate,
            kind_name:m.kind_name,
            price: Number(m?.price || 0),
            cost: Number(m?.amtprice || 0),
            qty: remainingQuantity(m),
            delamount:m.delamount,
            unit:m.unit,
            discount:m.discount,
        }));
        
        // const trans = selected.filter( (item) =>  item?.socode === "" );
        // const rawdt = selected.filter( (item) =>  item?.socode !== "" );
        // console.log(itemsChoose, rawdt, trans); 

        // 1 SO : 1 DN — ส่งเฉพาะใบขายสินค้าที่เลือก (แทนที่รายการเดิมทั้งหมด)
        values([...itemsChoose]);

        setItemsList([]);
        close(false);
    }

    /** Config Conponent */

    // เลือกได้ 1 ใบขายสินค้า ต่อ 1 ใบส่งของ เท่านั้น
    const itemSelection = {
        selectedRowKeys : itemsRowKeySelect,
        type: "radio",
        fixed: true,
        onChange: (selectedRowKeys) => {
            setItemsRowKeySelect(selectedRowKeys);
        },
        getCheckboxProps: (record) => {
            return {
                disabled: handleCheckDuplicate(record.socode),
                name: record.socode,
            }
        },
    };

    /** End Config Component */

    /** setting initial component */ 
    const column = columns( { handleSelectItems, handleCheckDuplicate } );

    useEffect( () => {
        const onload = () =>{
            setLoading(true);
            opnService.optionsSO({cuscode:cuscode, ...(saleType ? {sale_type:saleType} : {})}).then((res) => {
                let { status, data } = res;
                if (status === 200) {
                    setSOData(data.data);
                    setSODataWrap(data.data);

                    const keySeleted = selected.map( m => m.socode );

                    setItemsRowKeySelect([...keySeleted]);
                    // console.log(selected);

                }
            })
            .catch((err) => { 
                message.error("Request error!");
            })
            .finally( () => setTimeout( () => { setLoading(false) }, 400));
        }

        if( !!show ){
            onload();
            // console.log("modal-select-items");          
        } 
    }, [selected,show]);

    /** setting child component */
    const ButtonModal = (
        <Space direction="horizontal" size="middle" >
            
            <Button onClick={() => handleClose() }>ปิด</Button>
            <Button type='primary' onClick={() => handleConfirm() }>ยืนยันการเลือกใบขายสินค้า</Button>
        </Space>
    )
    /** */
    return (
        <>
        <Modal
            open={show}
            title="เลือกใบขายสินค้า"
            onCancel={() => handleClose() } 
            footer={ButtonModal}
            maskClosable={false}
            style={{ top: 20 }}
            width={1200}
            className='sample-request-modal-items'
        >
            <Spin spinning={loading} >
                <Space direction="vertical" size="middle" style={{ display: 'flex', position: 'relative'}}  >
                    <Card style={{backgroundColor:'#f0f0f0' }}>
                        <Form form={form} layout="vertical" autoComplete="off" >
                            <Row gutter={[{xs:32, sm:32, md:32, lg:12, xl:12}, 8]} className='m-0'>
                                <Col span={24}>
                                    <Form.Item label="ค้นหา"  >
                                        <Input suffix={<SearchOutlined />} onChange={ (e) => { handleSearch(e.target.value) } } placeholder='ค้นหาชื่อ หรือ รหัสใบส่งสินค้า'/>
                                    </Form.Item>                        
                                </Col> 
                            </Row> 
                        </Form>
                    </Card>
                    <Card>
                        <Table  
                            bordered
                            dataSource={soDataWrap}
                            columns={column} 
                            rowSelection={itemSelection}
                            rowKey="socode"
                            pagination={{ 
                                total:soDataWrap.length, 
                                showTotal:(_, range) => `${range[0]}-${range[1]} of ${soData.length} items`,
                                defaultPageSize:10,
                                pageSizeOptions:[10,25,35,50,100]
                            }}
                            scroll={{ x: 'max-content' }} size='small'
                        /> 
                    </Card>
                </Space>                
            </Spin> 
        </Modal>    
        </>
    )
}