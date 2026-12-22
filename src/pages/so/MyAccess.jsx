/* eslint-disable react-hooks/exhaustive-deps */
import { TagSalesOrderStatus } from "../../components/badge-and-tag";
import React, {useState, useEffect, useRef} from 'react';
import { useNavigate } from 'react-router-dom';

import { Card } from 'antd';
import { Collapse, Form, Flex, Row, Col, Space } from 'antd';
import { Input, Button, Table, message, DatePicker, Typography, Select } from 'antd';
import { SearchOutlined, ClearOutlined, FileAddOutlined } from '@ant-design/icons';
import { accessColumn } from "./model";
import { SALE_TYPES } from "../../utils/saleType";

import dayjs from 'dayjs';
import SOService from '../../service/SO.service';
import {
    saveMyAccessSearchCookie,
    loadMyAccessSearchCookie,
    clearMyAccessSearchCookie,
} from '../../utils/myaccessSearchCookie';


const soservice = SOService();
const mngConfig = {title:"", textOk:null, textCancel:null, action:"create", code:null};

const RangePicker = DatePicker.RangePicker;
const MyAccess = () => {
    const PAGE_COOKIE_KEY = 'so';
    const navigate = useNavigate();
    const defaultTablePagination = { current: 1, pageSize: 25, pageSizeOptions: [10,25,35,50,100,200], showSizeChanger: true };
    
    const [form] = Form.useForm();
    const isFirstLoadRef = useRef(true);

    const [accessData, setAccessData] = useState([]);
    const [activeSearch, setActiveSearch] = useState([]);
    const [tablePagination, setTablePagination] = useState(defaultTablePagination);
 
    const getIgnoreLoading = () => {
        const ignoreLoading = !isFirstLoadRef.current;
        isFirstLoadRef.current = false;
        return ignoreLoading;
    };
    
    const CollapseItemSearch = (
        <>  
        <Row gutter={[8,8]}> 
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='เลขที่ใบขายสินค้า' name='socode'>
                    <Input placeholder='ใส่เลขที่ใบขายสินค้า' />
                </Form.Item>                            
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='วันที่ใบขายสินค้า' name='sodate'>
                    <RangePicker placeholder={['เริ่มวันที่', 'ถึงวันที่']} style={{width:'100%', height:40}}  />
                </Form.Item>
            </Col>             
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='PO ลูกค้า' name='customer_po'>
                    <Input placeholder='ใส่เลข PO ลูกค้า' />
                </Form.Item>                            
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='จัดทำโดย' name='created_by'>
                    <Input placeholder='ใส่ชื่อหรือนามสกุล' />
                </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='สินค้า' name='stname'>
                    <Input placeholder='ใส่ชื่อสินค้า' />
                </Form.Item>                            
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='รหัสลูกค้า' name='cuscode'>
                    <Input placeholder='ใส่รหัสลูกค้า' />
                </Form.Item>                            
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='ชื่อลูกค้า' name='cusname'>
                    <Input placeholder='ใส่ชื่อลูกค้า' />
                </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='ประเภทการขาย' name='sale_type'>
                    <Select placeholder="-- ทั้งหมด --" allowClear style={{ width: "100%", height: 40 }} options={SALE_TYPES} />
                </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='สถานะใบขาย' name='doc_status'>
                    <Select
                        placeholder='-- ทั้งหมด --'
                        allowClear
                        style={{ width: '100%', height: 40 }}
                        options={[
                            { value: 'รอยืนยันใบขายสินค้า', label: <><TagSalesOrderStatus result='รอยืนยันใบขายสินค้า' /> <span style={{ color: "#888", fontSize: 12 }}>(สร้างจาก PO ด้วย AI)</span></> },
                            { value: 'รอจัดเตรียมสินค้า', label: <><TagSalesOrderStatus result='รอจัดเตรียมสินค้า' /></> },
                            { value: 'รอออกใบส่งของ', label: <><TagSalesOrderStatus result='รอออกใบส่งของ' /></> },
                            { value: 'รอออกใบวางบิล', label: <><TagSalesOrderStatus result='รอออกใบวางบิล' /></> },
                            { value: 'รอออกใบเสร็จรับเงิน', label: <><TagSalesOrderStatus result='รอออกใบเสร็จรับเงิน' /></> },
                            { value: 'รอชำระเงิน', label: <><TagSalesOrderStatus result='รอชำระเงิน' /></> },
                            { value: 'ชำระเงินยังไม่ครบ', label: <><TagSalesOrderStatus result='ชำระเงินยังไม่ครบ' /></> },
                            { value: 'ชำระครบแล้ว', label: <><TagSalesOrderStatus result='ชำระครบแล้ว' /></> },
                            { value: 'คืนสินค้า', label: <><TagSalesOrderStatus result='คืนสินค้า' /></> },
                            { value: 'ยกเลิก', label: <><TagSalesOrderStatus result='ยกเลิก' /></> },
                        ]}
                    />
                </Form.Item>
            </Col>
        </Row>
        <Row gutter={[8,8]}>
          <Col xs={24} sm={8} md={12} lg={12} xl={12}>
              {/* Ignore */}
          </Col>
          <Col xs={24} sm={8} md={12} lg={12} xl={12}>
              <Flex justify='flex-end' gap={8}>
                  <Button type="primary" size='small' className='bn-action' icon={<SearchOutlined />} onClick={() => handleSearch()}>
                      ค้นหา
                  </Button>
                  <Button type="primary" size='small' className='bn-action' danger icon={<ClearOutlined />} onClick={() => handleClear()}>
                      ล้าง
                  </Button>
              </Flex>
          </Col>
        </Row> 
        </>
    )

    const FormSearch = (
        <Collapse 
        size="small"                    
        onChange={(e) => { setActiveSearch(e) }}
        activeKey={activeSearch} 
        items={[
        { 
            key: '1', 
            label: <><SearchOutlined /><span> ค้นหา</span></>,  
            children: <>{CollapseItemSearch}</>,
            showArrow: false, 
        } 
        ]}
        // bordered={false}
        />         
    );

    const buildSearchPayload = (values = {}) => {
        const data = {...values}; 
        if( !!data?.sodate ) {
            const arr = data?.sodate.map( m => dayjs(m).format("YYYY-MM-DD") )
            const [sodate_form, sodate_to] = arr; 
            Object.assign(data, {sodate_form, sodate_to});
        }
        return data;
    };

    const savePageState = (searchValues, pagination = tablePagination) => {
        saveMyAccessSearchCookie(PAGE_COOKIE_KEY, {
            searchValues,
            tablePagination: {
                current: pagination?.current ?? defaultTablePagination.current,
                pageSize: pagination?.pageSize ?? defaultTablePagination.pageSize,
            },
        }, 7);
    };

    const handleSearch = (forcedValues = null, paginationOverride = null) => {
        const values = forcedValues ?? form.getFieldsValue(true);
        const nextPagination = paginationOverride ?? tablePagination;
        savePageState(values, nextPagination);
        const payload = buildSearchPayload(values);
        setTimeout( () => getData(payload), 80);
    }

    const handleClear = () => {
        clearMyAccessSearchCookie(PAGE_COOKIE_KEY);
        form.resetFields();
        setTablePagination(defaultTablePagination);
        
        handleSearch({}, defaultTablePagination)
    }
    // console.log(form);
    const hangleAdd = () => {  
        navigate("manage/create", { state: { config: {...mngConfig, title:"สร้างใบขายสินค้า", action:"create"} } }); 
    }

    const handleEdit = (data) => {
        
        navigate("manage/edit", { state: { config: {...mngConfig, title:"แก้ไขใบขายสินค้า", action:"edit", code:data?.socode} }, replace:true } );
    }; 

    const handlePrintsData = (code) => {
        const url = `/so-print/${code}`;
        const newWindow = window.open('', url, url);
        newWindow.location.href = url;
      }

    const handleCreateDN = (record) => {
        if (!record?.socode) return;
        navigate("/delivery-note/manage/create", {
            state: { config: { action: "create", salesOrder: record } },
        });
    };

      const handleView = (data) => {
        navigate("view", { state: { config: {...mngConfig, title:"View", code:data?.socode} }, replace:true } );
    };
    

    const column = accessColumn( {handleEdit, handlePrintsData, handleView, handleCreateDN });

    const handleTableChange = (pagination) => {
        const nextPagination = {
            ...defaultTablePagination,
            current: pagination?.current ?? defaultTablePagination.current,
            pageSize: pagination?.pageSize ?? defaultTablePagination.pageSize,
        };

        setTablePagination(nextPagination);
        savePageState(form.getFieldsValue(true), nextPagination);
    };

    const getData = (data) => {
        soservice.search(data, { ignoreLoading: getIgnoreLoading()}).then( res => {
            const {data} = res.data;

            setAccessData(data);
        }).catch( err => {
            console.log(err);
            message.error("Request error!");
        });
    }

    const init = async () => {
        const restored = loadMyAccessSearchCookie(PAGE_COOKIE_KEY);
        if (restored?.searchValues || restored?.tablePagination) {
            if (restored?.searchValues) {
                form.setFieldsValue(restored.searchValues);
            }

            if (restored?.tablePagination) {
                setTablePagination({
                    ...defaultTablePagination,
                    current: restored.tablePagination.current ?? defaultTablePagination.current,
                    pageSize: restored.tablePagination.pageSize ?? defaultTablePagination.pageSize,
                });
            }

            return {
                searchValues: restored.searchValues ?? null,
                tablePagination: restored.tablePagination ?? defaultTablePagination,
            };
        }

        if (restored) {
            form.setFieldsValue(restored);
        }

        return {
            searchValues: restored,
            tablePagination: defaultTablePagination,
        };
    }
            
    useEffect( () => {
        (async () => {
            const restored = await init();
            handleSearch(restored?.searchValues ?? null, restored?.tablePagination ?? defaultTablePagination);
        })();

        return  async () => { 
            //console.clear();
        }
    }, []);
    const TitleTable = (
        <Flex className='width-100' align='center'>
            <Col span={12} className='p-0'>
                <Flex gap={4} justify='start' align='center'>
                  <Typography.Title className='m-0 !text-zinc-800' level={3}>หน้าจัดการใบขายสินค้า (Sales Order)</Typography.Title>
                </Flex>
            </Col>
            <Col span={12} style={{paddingInline:0}}>
                <Flex gap={4} justify='end'>
                      <Button
                      size='small'
                      className='bn-action bn-center bn-primary-outline justify-center'
                      icon={<FileAddOutlined  style={{fontSize:'.9rem'}} />}
                      onClick={() => navigate("ai-import")} >
                          สร้างจาก PO ลูกค้า (AI)
                      </Button>
                      <Button  
                      size='small' 
                      className='bn-action bn-center bn-primary-outline justify-center'  
                      icon={<FileAddOutlined  style={{fontSize:'.9rem'}} />} 
                      onClick={() => { hangleAdd() } } >
                          เพิ่มใบขายสินค้า
                      </Button>
                </Flex>
            </Col>  
        </Flex>
    );    
    return (
    <div className='so-access' id="area">
        <Space direction="vertical" size="middle" style={{ display: 'flex', position: 'relative' }} >
            <Form form={form} layout="vertical" autoComplete="off" onValuesChange={()=>{
                const nextPagination = {
                    ...tablePagination,
                    current: defaultTablePagination.current,
                };

                setTablePagination(nextPagination);
                handleSearch(null, nextPagination)
            }}>
                {FormSearch}
            </Form> 
            <Card>
                <Row gutter={[8,8]} className='m-0'>
                    <Col xs={24} sm={24} md={24} lg={24} xl={24}>
                        <Table 
                        title={()=>TitleTable} 
                        size='small' 
                        rowKey="socode" 
                        columns={column} 
                        dataSource={accessData} 
                        pagination={tablePagination}
                        onChange={handleTableChange}
                        scroll={{ x: 'max-content' }} 
                        />
                    </Col>
                </Row>         
            </Card>
        </Space>
    </div>
    );
}

export default MyAccess;