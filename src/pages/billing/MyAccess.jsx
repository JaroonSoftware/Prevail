/* eslint-disable react-hooks/exhaustive-deps */
import React, {useState, useEffect, useRef} from 'react';
import { useNavigate } from 'react-router-dom';

import { Card } from 'antd';
import { Collapse, Form, Flex, Row, Col, Space } from 'antd';
import { Input, Button, Table, message, DatePicker, Typography, Popover, Checkbox, Select } from 'antd';
import { SearchOutlined, ClearOutlined, FileAddOutlined, SettingOutlined } from '@ant-design/icons'; 
import { accessColumn, paymentOptions } from "./model";

import dayjs from 'dayjs';
import BillingNoteService from '../../service/BillingNote.Service';
import {
    saveMyAccessSearchCookie,
    loadMyAccessSearchCookie,
    clearMyAccessSearchCookie,
} from '../../utils/myaccessSearchCookie';


const blservice = BillingNoteService(); 
const mngConfig = {title:"", textOk:null, textCancel:null, action:"create", code:null};

const COLUMN_STORAGE_KEY = 'prevail-billing-hidden-columns';
/* ซ่อนไม่ได้: ต้องมีเลขที่เอกสารและปุ่มจัดการเสมอ */
const FIXED_COLS = ['blcode', 'operation'];

const RangePicker = DatePicker.RangePicker;
const MyAccess = () => {
    const PAGE_COOKIE_KEY = 'billing';
    const navigate = useNavigate();
    const defaultTablePagination = { current: 1, pageSize: 25, pageSizeOptions: [10,25,35,50,100,200], showSizeChanger: true };
    
    const [form] = Form.useForm();
    const isFirstLoadRef = useRef(true);
    const getIgnoreLoading = () => {
        const ignoreLoading = !isFirstLoadRef.current;
        isFirstLoadRef.current = false;
        return ignoreLoading;
    };


    const [accessData, setAccessData] = useState([]);
    /* แสดง/ซ่อนคอลัมน์ (จำไว้ในเบราว์เซอร์) */
    const [hiddenColumns, setHiddenColumns] = useState(() => {
        try {
            const saved = JSON.parse(localStorage.getItem(COLUMN_STORAGE_KEY) || '[]');
            return Array.isArray(saved) ? saved.filter((key) => typeof key === 'string') : [];
        } catch {
            return [];
        }
    });
    const updateHiddenColumns = (keys) => {
        setHiddenColumns(keys);
        try { localStorage.setItem(COLUMN_STORAGE_KEY, JSON.stringify(keys)); } catch { /* ใช้ได้แม้ไม่มี storage */ }
    };
    const [activeSearch, setActiveSearch] = useState([]);
    const [tablePagination, setTablePagination] = useState(defaultTablePagination);

    
    const CollapseItemSearch = (
        <>  
        <Row gutter={[8,8]}> 
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='เลขที่ใบวางบิล' name='blcode'>
                    <Input placeholder='ใส่เลขที่ใบวางบิล' />
                </Form.Item>                            
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='วันที่ใบวางบิล' name='bldate'>
                    <RangePicker placeholder={['เริ่มวันที่', 'ถึงวันที่']} style={{width:'100%', height:40}}  />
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
                <Form.Item label='เลขที่ใบขายสินค้า' name='socode'>
                    <Input placeholder='ใส่เลขที่ใบขายสินค้า' />
                </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='รหัสสินค้า' name='stcode'>
                    <Input placeholder='ใส่รหัสสินค้า' />
                </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='ชื่อสินค้า' name='stname'>
                    <Input placeholder='ใส่ชื่อสินค้า' />
                </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='เงื่อนไขการชำระเงิน' name='payment'>
                    <Select placeholder='ทั้งหมด' allowClear options={paymentOptions} style={{height:40}} />
                </Form.Item>
            </Col>
            <Col xs={24} sm={8} md={8} lg={8} xl={8}>
                <Form.Item label='วันครบกำหนดชำระเงิน' name='duedate'>
                    <RangePicker placeholder={['เริ่มวันที่', 'ถึงวันที่']} style={{width:'100%', height:40}}  />
                </Form.Item>
            </Col>
        </Row>
        <Row gutter={[8,8]}>
          <Col xs={24} sm={8} md={12} lg={12} xl={12}>
              {/* Ignore */}
          </Col>
          <Col xs={24} sm={8} md={12} lg={12} xl={12}>
          <Flex justify="flex-end" gap={8}>
            <Button
              type="primary"
              size="small"
              className="bn-action"
              danger
              icon={<ClearOutlined />}
              onClick={() => handleClear()}
            >
              ล้าง
            </Button>
            <Button
              type="primary"
              size="small"
              className="bn-action"
              icon={<SearchOutlined />}
              onClick={() => handleSearch()}
            >
              Searchd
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
        const data = { ...values };
        if( !!data?.bldate) {
            const arr = data?.bldate.map( m => dayjs(m).format("YYYY-MM-DD") )
            const [bldate_form, bldate_to] = arr; 
            Object.assign(data, {bldate_form, bldate_to});
        }
        if( !!data?.duedate) {
            const [duedate_form, duedate_to] = data.duedate.map( m => dayjs(m).format("YYYY-MM-DD") );
            Object.assign(data, {duedate_form, duedate_to});
        }
        return data;
    };

    const requestSearch = (payload) => {
        setTimeout( () => 
            blservice.search(payload, { ignoreLoading: getIgnoreLoading()}).then( res => {
                const {data} = res.data;

                setAccessData(data);
            }).catch( err => {
                console.log(err);
                message.error("Request error!");
            })
            , 80);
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
        const v = forcedValues ?? form.getFieldsValue(true);
        const nextPagination = paginationOverride ?? tablePagination;
        savePageState(v, nextPagination);
        const payload = buildSearchPayload(v);
        requestSearch(payload);
    }

    const handleClear = () => {
        clearMyAccessSearchCookie(PAGE_COOKIE_KEY);
        form.resetFields();
        setTablePagination(defaultTablePagination);
        
        handleSearch({}, defaultTablePagination)
    }
    // console.log(form);
    const hangleAdd = () => {  
        navigate("manage/create", { state: { config: {...mngConfig, title:"สร้างใบวางบิล", action:"create"} } }); 
    }

    const handleEdit = (data) => {
        
        navigate("manage/edit", { state: { config: {...mngConfig, title:"แก้ไขใบวางบิล", action:"edit", code:data?.blcode} }, replace:true } );
    }; 

    const handleDelete = (data) => { 
        // startLoading();
        blservice.deleted(data?.quotcode).then( _ => {
            const tmp = accessData.filter( d => d.quotcode !== data?.quotcode );

            setAccessData([...tmp]); 
        })
        .catch(err => {
            console.log(err);
            message.error("Request error!");
        });
    }; 

    const handlePrint = (code) => { 
        const url = `/bl-print/${code.blcode}`;
        const newWindow = window.open('', url, url);
        newWindow.location.href = url;
      }

      const handleView = (data) => {
        navigate("view", { state: { config: {...mngConfig, title:"View", code:data?.blcode} }, replace:true } );
    };

    const column = accessColumn( {handleEdit, handleDelete, handlePrint, handleView });
    const visibleColumns = column.filter((col) => FIXED_COLS.includes(col.key) || !hiddenColumns.includes(col.key));
    const columnSettings = (
        <Flex vertical gap={8}>
            {column.filter((col) => col.key !== 'operation').map((col) => (
                <Checkbox
                    key={col.key}
                    checked={FIXED_COLS.includes(col.key) || !hiddenColumns.includes(col.key)}
                    disabled={FIXED_COLS.includes(col.key)}
                    onChange={(event) => updateHiddenColumns(event.target.checked
                        ? hiddenColumns.filter((key) => key !== col.key)
                        : [...hiddenColumns, col.key])}
                >
                    {col.title}
                </Checkbox>
            ))}
            <Button size="small" onClick={() => updateHiddenColumns([])}>แสดงทั้งหมด</Button>
        </Flex>
    );

    const handleTableChange = (pagination) => {
        const nextPagination = {
            ...defaultTablePagination,
            current: pagination?.current ?? defaultTablePagination.current,
            pageSize: pagination?.pageSize ?? defaultTablePagination.pageSize,
        };

        setTablePagination(nextPagination);
        savePageState(form.getFieldsValue(true), nextPagination);
    };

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
                  <Typography.Title className='m-0 !text-zinc-800' level={3}>หน้าจัดการใบวางบิล (Billing)</Typography.Title>
                </Flex>
            </Col>
            <Col span={12} style={{paddingInline:0}}>
                <Flex gap={4} justify='end' wrap='wrap'>
                      <Popover title="เลือกคอลัมน์ที่ต้องการแสดง" content={columnSettings} trigger="click" placement="bottomRight">
                          <Button size="small" icon={<SettingOutlined />}>แสดง/ซ่อนคอลัมน์</Button>
                      </Popover>
                      <Button  
                      size='small' 
                      className='bn-action bn-center bn-primary-outline justify-center'  
                      icon={<FileAddOutlined  style={{fontSize:'.9rem'}} />} 
                      onClick={() => { hangleAdd() } } >
                          เพิ่มใบวางบิล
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
                        rowKey="blcode" 
                        columns={visibleColumns} 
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