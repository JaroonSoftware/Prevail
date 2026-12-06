import CatalogGroupModal from "./CatalogGroupModal";
/* eslint-disable react-hooks/exhaustive-deps */
import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Card, Checkbox, Modal } from "antd";
import { Collapse, Form, Flex, Row, Col, Space } from "antd";
import { Input, Button, Table, message, Typography,Select,Badge } from "antd";
import {
  SearchOutlined,
  ClearOutlined,
  FileAddOutlined,
} from "@ant-design/icons";
import { accessColumn } from "./model";
import CatalogService from "../../service/Catalog.Service";
import {
  saveMyAccessSearchCookie,
  loadMyAccessSearchCookie,
  clearMyAccessSearchCookie,
} from "../../utils/myaccessSearchCookie";
const clService = CatalogService();
const mngConfig = {
  title: "",
  textOk: null,
  textCancel: null,
  action: "create",
  code: null,
};
const CatalogAccess = () => {
  const PAGE_COOKIE_KEY = "catalog";
  const navigate = useNavigate();
  const [groupsOpen, setGroupsOpen] = useState(false);
  const defaultTablePagination = { current: 1, pageSize: 25, pageSizeOptions: [10,25,35,50,100,200], showSizeChanger: true };
  const [form] = Form.useForm();
  const isFirstLoadRef = useRef(true);
  const latestSearch = useRef(0);
  const getIgnoreLoading = () => {
    const ignoreLoading = !isFirstLoadRef.current;
    isFirstLoadRef.current = false;
    return ignoreLoading;
  };

  const [accessData, setAccessData] = useState([]);
  const [activeSearch, setActiveSearch] = useState([]);
  const [tablePagination, setTablePagination] = useState(defaultTablePagination);
  const CollapseCatalogSearch = (
    <>
      <Row gutter={[8, 8]}>
        {/* <Col xs={24} sm={12} md={12} lg={6} xl={6}>
          <Form.Item label="รหัสแคตตาล๊อก" name="catalog_code">
            <Input placeholder="ใส่รหัส แคตตาล๊อก" />
          </Form.Item>
        </Col> */}
        <Col xs={24} sm={12} md={12} lg={6} xl={6}>
          <Form.Item label="ชื่อแคตตาล๊อก" name="catalog_name">
            <Input placeholder="ใส่ชื่อ แคตตาล๊อก" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12} md={12} lg={6} xl={6}>
          <Form.Item label="รหัสลูกค้า" name="cuscode">
            <Input placeholder="ใส่รหัสลูกค้า" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12} md={12} lg={6} xl={6}>
          <Form.Item label="ชื่อลูกค้า" name="cusname">
            <Input placeholder="ใส่ชื่อลูกค้า" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12} md={12} lg={6} xl={6}>
          <Form.Item label="สถานะการใช้งาน" name="active_status">
            <Select
                size="large"
                options={[
                  {
                    value: "Y",
                    label: <Badge status="success" text="เปิดการใช้งาน" />,
                  },
                  {
                    value: "N",
                    label: <Badge status="error" text="ปิดการใช้งาน" />,
                  },
                  {
                    value: "ALL",
                    label: <Badge status="default" text="ทั้งหมด" />,
                  },
                ]}
              />         
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={[8, 8]} align="middle">
        <Col xs={24} sm={12} lg={6}>
          <Form.Item label="รหัสสินค้า" name="stcode">
            <Input allowClear placeholder="ใส่รหัสสินค้าทั้งหมดหรือบางส่วน" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Form.Item label="ชื่อสินค้า" name="stname">
            <Input allowClear placeholder="ใส่ชื่อสินค้าไทยหรืออังกฤษ" />
          </Form.Item>
        </Col>
        <Col xs={24} lg={12}>
          <Flex justify="flex-end" gap={8}>
            <Button
              type="primary"
              size="small"
              className="bn-action"
              icon={<SearchOutlined />}
              onClick={() => handleSearch()}
            >
              ค้นหา
            </Button>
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
          </Flex>
        </Col>
      </Row>
    </>
  );
  const FormSearch = (
    <Collapse
      size="small"
      onChange={(e) => {
        setActiveSearch(e);
      }}
      activeKey={activeSearch}
      items={[
        {
          key: "1",
          label: (
            <>
              <SearchOutlined />
              <span> ค้นหา</span>
            </>
          ),
          children: <>{CollapseCatalogSearch}</>,
          showArrow: false,
        },
      ]}
      // bordered={false}
    />
  );
  const requestSearch = (payload) => {
    const request = ++latestSearch.current;
    setTimeout(() => {
        if (request !== latestSearch.current) return;
        clService
          .search(payload, { ignoreLoading: getIgnoreLoading() })
          .then((res) => {
            if (request !== latestSearch.current) return;
            const { data } = res.data;

            setAccessData(data);
          })
          .catch((err) => {
            if (request !== latestSearch.current) return;
            console.log(err);
            message.error("Request error!");
          });
    }, 180);
  };

  const savePageState = (searchValues, pagination = tablePagination) => {
    saveMyAccessSearchCookie(
      PAGE_COOKIE_KEY,
      {
        searchValues,
        tablePagination: {
          current: pagination?.current ?? defaultTablePagination.current,
          pageSize: pagination?.pageSize ?? defaultTablePagination.pageSize,
        },
      },
      7
    );
  };

  const handleSearch = (forcedValues = null, paginationOverride = null) => {
    const v = forcedValues ?? form.getFieldsValue(true);
    const nextPagination = paginationOverride ?? tablePagination;
    savePageState(v, nextPagination);
    requestSearch({ ...v });
  };
  const handleClear = () => {
    clearMyAccessSearchCookie(PAGE_COOKIE_KEY);
    form.resetFields();
    setTablePagination(defaultTablePagination);
    handleSearch({}, defaultTablePagination);
  };
  // console.log(form);
  const hangleAdd = () => {
    navigate("manage/create", {
      state: {
        config: { ...mngConfig, title: "สร้างแคตตาล๊อก", action: "create" },
      },
    });
  };

  const handleEdit = (data) => {
    navigate("manage/edit", {
      state: {
        config: {
          ...mngConfig,
          title: "แก้ไขแคตตาล๊อก",
          action: "edit",
          code: data?.catalog_code,
        },
      },
      replace: true,
    });
  };

  const handleDuplicate = (data) => {
    navigate("manage/duplicate", {
      state: {
        config: {
          ...mngConfig,
          title: "ทำสำเนาแคตตาล๊อก",
          action: "duplicate",
          code: data?.catalog_code,
        },
      },
    });
  };

  const handleDelete = (data) => {
    Modal.confirm({
      title: "ลบแคตตาล็อกถาวร",
      content: `ยืนยันลบ ${data.catalog_code} — ${data.catalog_name} พร้อมราคา รายการลูกค้า ขนาดแพ็กเฉพาะลูกค้า และรายการรอสร้างสินค้าในแคตตาล็อกนี้? เมื่อลบแล้วจะค้นหาไม่พบและกู้คืนผ่านระบบไม่ได้`,
      okText: "ลบถาวร",
      cancelText: "ยกเลิก",
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await clService.deleted(data.catalog_code);
          setAccessData((rows) => rows.filter((row) => row.catalog_code !== data.catalog_code));
          handleSearch();
          message.success("ลบแคตตาล็อกถาวรแล้ว");
        } catch (error) {
          message.error(error?.response?.data?.message || "ลบแคตตาล็อกไม่สำเร็จ");
          throw error;
        }
      },
    });
  };
  const column = accessColumn({ handleEdit, handleDuplicate, handleDelete, handlePrint: (record) => window.open("/catalog-print/" + encodeURIComponent(record.catalog_code), "_blank", "noopener,noreferrer") });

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
          current:
            restored.tablePagination.current ?? defaultTablePagination.current,
          pageSize:
            restored.tablePagination.pageSize ?? defaultTablePagination.pageSize,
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
  };

  useEffect(() => {
    (async () => {
      const restored = await init();
      handleSearch(
        restored?.searchValues ?? null,
        restored?.tablePagination ?? defaultTablePagination
      );
    })();

    return async () => {
      //console.clear();
    };
  }, []);
  const TitleTable = (
    <Flex className="width-100" align="center">
      <Col span={12} className="p-0">
        <Flex gap={4} justify="start" align="center">
          <Typography.Title className="m-0 !text-zinc-800" level={3}>
            รายการแคตตาล๊อก
          </Typography.Title>
        </Flex>
      </Col>
      <Col span={12} style={{ paddingInline: 0 }}>
        <Flex gap={4} justify="end">
          <Button
            size="small"
            className="bn-action bn-center bn-primary-outline justify-center"
            icon={<FileAddOutlined style={{ fontSize: ".9rem" }} />}
            onClick={() => navigate("ai-import")}
          >
            นำเข้าจาก Excel (AI)
          </Button>
          <Button
            size="small"
            className="bn-action bn-center bn-primary-outline justify-center"
            icon={<FileAddOutlined style={{ fontSize: ".9rem" }} />}
            onClick={() => {
              hangleAdd();
            }}
          >
            เพิ่มแคตตาล็อก
          </Button>
        </Flex>
      </Col>
    </Flex>
  );
  return (
    <div className="catalog-access" id="area">
      <CatalogGroupModal open={groupsOpen} onClose={() => setGroupsOpen(false)} />
      <Button className="mb-3" onClick={() => setGroupsOpen(true)}>จัดการหมวด</Button>
      <Space
        direction="vertical"
        size="middle"
        style={{ display: "flex", position: "relative" }}
      >
        <Form
          form={form}
          layout="vertical"
          autoComplete="off"
          onValuesChange={() => {
            const nextPagination = {
              ...tablePagination,
              current: defaultTablePagination.current,
            };

            setTablePagination(nextPagination);
            handleSearch(null, nextPagination);
          }}
        >
          {FormSearch}
        </Form>
        <Card>
          <Row gutter={[8, 8]} className="m-0">
            <Col xs={24} sm={24} md={24} lg={24} xl={24}>
              <Table
                title={() => TitleTable}
                size="small"
                rowKey="catalog_code"
                columns={column}
                dataSource={accessData}
                pagination={tablePagination}
                onChange={handleTableChange}
                scroll={{ x: "max-content" }}
              />
            </Col>
          </Row>
        </Card>
      </Space>
    </div>
  );
};

export default CatalogAccess;
