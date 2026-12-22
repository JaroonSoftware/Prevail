/* ============================================================================
   รายงานลูกค้ารอออกใบวางบิล — /pending-billing-report (เมนูบัญชี)
   ติ๊กเลือกเดือน Statement (ตามวันที่ใบส่งของ) -> ลูกค้าละ 1 แถว ยอดแยกตามเดือน กดดูรายการใบได้
   รวมใบขายข้อมูลเก่าที่ยังไม่วางบิล · ยอด = หลังหักส่วนลด
   ============================================================================ */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Checkbox, Col, Empty, Flex, Input, Row, Select, Space, Statistic, Table, Tag, Typography, message } from "antd";
import { LeftOutlined, PrinterOutlined, RightOutlined, SearchOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import { requestService as api } from "../../../service/Request.service";
import OptionService from "../../../service/Options.service";
import DocumentLink from "../../../components/DocumentLink";

const URL = "/reports/pending-billing/search.php";
const opservice = OptionService();
const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const monthLabel = (ym) => {
  if (ym === "older") return "ก่อนหน้านั้น";
  const [y, m] = ym.split("-").map(Number);
  return `${TH_MONTH[m - 1]} ${String(y + 543).slice(-2)}`;
};
const money = (v) => Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const thDate = (d) => (d ? dayjs(d).format("DD/MM/") + String(dayjs(d).year() + 543).slice(-2) : "-");
const H = 38;
/* จำเงื่อนไขค้นหาไว้ (ต่อแท็บ) กลับมาจากหน้าใบวางบิลแล้วแสดงรายงานเดิมให้ทันที */
const SS_KEY = "pending-billing-report";
const loadSaved = () => { try { return JSON.parse(sessionStorage.getItem(SS_KEY) || "null"); } catch (e) { return null; } };
const saveState = (v) => { try { sessionStorage.setItem(SS_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ } };

export default function PendingBillingReport() {
  const navigate = useNavigate();
  const [months, setMonths] = useState([]);
  const saved = React.useRef(loadSaved()).current;
  const [year, setYear] = useState(saved?.year || dayjs().year());
  const [years, setYears] = useState([]);
  const [monthCache, setMonthCache] = useState({}); // ym -> {docs, amount} ของทุกปีที่เคยเปิด
  const [picked, setPicked] = useState(saved?.picked || []);
  const [county, setCounty] = useState(saved?.county || null);
  const [mode, setMode] = useState(saved?.mode || "pending"); // pending | billed | all
  const [counties, setCounties] = useState([]);
  const [q, setQ] = useState(saved?.q || "");
  const [rows, setRows] = useState(null);
  const [shownMonths, setShownMonths] = useState([]);
  const [loading, setLoading] = useState(false);
  const [shownMode, setShownMode] = useState(mode);

  const firstLoad = React.useRef(true);
  useEffect(() => {
    api.get(`${URL}?action=months&year=${year}&mode=${mode}`, { ignoreLoading: true }).then((r) => {
      const d = r?.data?.data || {};
      setMonths(d.months || []);
      setYears(d.years || []);
      setMonthCache((c) => ({ ...c, ...Object.fromEntries((d.months || []).map((m) => [m.ym, m])) }));
      if (firstLoad.current) {
        firstLoad.current = false;
        if (saved?.picked?.length) return; // มีเงื่อนไขเดิม ไม่ต้องตั้งค่าเริ่มต้น
        // ค่าเริ่มต้น: เดือนปัจจุบันเท่านั้น
        setPicked([dayjs().format("YYYY-MM")]);
      }
    }).catch(() => message.error("โหลดข้อมูลเดือนไม่สำเร็จ"));
  }, [year, mode]);
  useEffect(() => {
    opservice.optionsCounty().then((r) => setCounties(r?.data?.data || [])).catch(() => {});
  }, []);

  const allBoxes = months; // ม.ค. -> เดือนล่าสุดของปีที่เลือก (เดือนที่ยังไม่ถึงไม่แสดง)

  const search = useCallback(async () => {
    if (!picked.length) return message.warning("กรุณาติ๊กเลือกอย่างน้อย 1 เดือน");
    setLoading(true);
    try {
      const r = await api.post(URL, { months: picked, county_code: county || undefined, mode }, { ignoreLoading: true });
      setRows(r?.data?.data || []);
      setShownMonths([...picked].sort());
      saveState({ year, picked, county, q, mode, searched: true });
      setShownMode(mode);
    } catch (e) {
      message.error(e?.response?.data?.message || "โหลดรายงานไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [picked, county, year, q, mode]);
  /* กลับมาจากหน้าอื่น: ค้นหาด้วยเงื่อนไขเดิมให้อัตโนมัติ */
  const autoRan = React.useRef(false);
  useEffect(() => {
    if (!autoRan.current && saved?.searched && saved?.picked?.length) { autoRan.current = true; search(); }
  }, [search, saved]);

  const bucketOf = useCallback((r) => r.ym, []);

  const customers = useMemo(() => {
    if (!rows) return [];
    const map = new Map();
    rows.forEach((r) => {
      let c = map.get(r.cuscode);
      if (!c) {
        c = { cuscode: r.cuscode, cusname: r.cusname, county_name: r.county_name, credit_day: r.credit_day, byMonth: {}, total: 0, docs: [] };
        map.set(r.cuscode, c);
      }
      const b = bucketOf(r);
      c.byMonth[b] = (c.byMonth[b] || 0) + Number(r.amount || 0);
      c.total += Number(r.amount || 0);
      c.docs.push(r);
      if (!r.blcode) c.pending = (c.pending || 0) + 1;
    });
    const ql = q.trim().toLowerCase();
    return [...map.values()]
      .filter((c) => !ql || c.cuscode.toLowerCase().includes(ql) || (c.cusname || "").toLowerCase().includes(ql))
      .sort((a, b) => b.total - a.total);
  }, [rows, q, bucketOf]);

  const totals = useMemo(() => {
    const t = { byMonth: {}, total: 0, docs: 0 };
    customers.forEach((c) => {
      t.total += c.total; t.docs += c.docs.length;
      Object.entries(c.byMonth).forEach(([k, v]) => { t.byMonth[k] = (t.byMonth[k] || 0) + v; });
    });
    return t;
  }, [customers]);

  const columns = [
    { title: "ลูกค้า", key: "cus", fixed: "left", width: 300, render: (_, c) => <span><b>{c.cuscode}</b> · {c.cusname}</span> },
    { title: "เขตขนส่ง", dataIndex: "county_name", width: 130, render: (v) => v || "-" },
    { title: "เครดิต", dataIndex: "credit_day", width: 80, render: (v) => (Number(v) > 0 ? `${v} วัน` : "-") },
    ...shownMonths.map((m) => ({ title: monthLabel(m), key: m, width: 120, align: "right", render: (_, c) => (c.byMonth[m] ? money(c.byMonth[m]) : "–") })),
    { title: "จำนวนใบ", key: "n", width: 90, align: "right", render: (_, c) => c.docs.length },
    { title: shownMode === "billed" ? "รวมวางบิลแล้ว" : shownMode === "all" ? "รวมทั้งหมด" : "รวมรอวางบิล", key: "t", width: 130, align: "right", render: (_, c) => <b>{money(c.total)}</b> },
    { title: "", key: "go", width: 130, className: "pb-noprint", render: (_, c) => !c.pending ? null : (
      <Button type="link" size="small" onClick={() => navigate("/billing/manage/create", { state: { config: { title: "สร้างใบวางบิล", action: "create", cuscode: c.cuscode, from: "/pending-billing-report" } } })}>
        ออกใบวางบิล →
      </Button>) },
  ];

  const docColumns = [
    { title: "เลขที่เอกสาร", dataIndex: "doc_no", render: (v, r) => (Number(r.legacy) ? <span>{v} <Typography.Text type="secondary">(ข้อมูลเก่า)</Typography.Text></span> : <DocumentLink type="dncode" code={v} />) },
    { title: "วันที่", dataIndex: "doc_date", width: 110, render: thDate },
    { title: "เดือน", key: "m", width: 110, render: (_, r) => monthLabel(bucketOf(r)) },
    { title: "ยอดสุทธิ", dataIndex: "amount", width: 130, align: "right", render: money },
    { title: "ใบวางบิล", dataIndex: "blcode", width: 140, render: (v) => (v ? <DocumentLink type="blcode" code={v} /> : <Tag color="orange">ยังไม่วางบิล</Tag>) },
    { title: "ค้าง", dataIndex: "age_days", width: 110, render: (v, r) => {
      if (r.blcode) return "-";
      const late = Number(v) > Math.max(30, Number(r.credit_day || 0));
      return <Tag color={late ? "red" : "default"}>{v} วัน</Tag>;
    } },
  ];

  const pickedSum = picked.reduce((s, ym) => s + Number(monthCache[ym]?.amount || 0), 0);
  const curYear = dayjs().year();
  const minYear = years.length ? Math.min(...years.map((y) => y.year)) : curYear - 1;

  return (
    <div className="pb-report" style={{ padding: 8 }}>
      <style>{`@media print{.pv-header,.pv-topnav,.ant-breadcrumb,.pb-noprint{display:none!important}.pb-report{padding:0!important}.ant-card{border:none!important}}`}</style>
      <Card className="pb-noprint" style={{ marginBottom: 16 }}>
        <Typography.Title level={3} style={{ color: "#006838", marginTop: 0 }}>รายงานลูกค้ารอออกใบวางบิล</Typography.Title>
        <Typography.Text type="secondary">ใบส่งของประเภทวางบิลที่ยังไม่ได้วางบิล (ไม่นับใบที่ยกเลิกและบิลเงินสด) รวมใบขายข้อมูลเก่าที่รอวางบิล · แยกตามเดือนของวันที่ใบส่งของ</Typography.Text>

        <Flex align="center" gap={12} wrap="wrap" style={{ marginTop: 16 }}>
          <b>สถานะ</b>
          <Select value={mode} onChange={setMode} style={{ width: 220, height: H }} options={[
            { value: "pending", label: "ยังไม่วางบิล" },
            { value: "billed", label: "ออกใบวางบิลแล้ว" },
            { value: "all", label: "ทั้งหมด" },
          ]} />
        </Flex>
        <Flex justify="space-between" align="center" wrap="wrap" gap={8} style={{ margin: "16px 0 8px" }}>
          <span><b>เลือกเดือน Statement</b> <Typography.Text type="secondary">(ติ๊กได้หลายเดือน ข้ามปีได้ · ใต้เดือน = จำนวนใบ/ยอดรอวางบิล)</Typography.Text></span>
          <Space>
            <Button type="link" size="small" onClick={() => setPicked((p) => [...new Set([...p, ...allBoxes.filter((b) => b.docs > 0).map((b) => b.ym)])])}>เลือกทุกเดือนที่มีค้าง (ปีนี้)</Button>
            <Button type="link" size="small" onClick={() => setPicked([])}>ล้างที่เลือกทั้งหมด</Button>
          </Space>
        </Flex>
        <Flex align="center" gap={8} style={{ marginBottom: 10 }} wrap="wrap">
          <Button icon={<LeftOutlined />} disabled={year <= minYear} onClick={() => setYear((y) => y - 1)} />
          <Select value={year} onChange={setYear} style={{ width: 160 }}
            options={(years.length ? years : [{ year: curYear, docs: 0 }]).map((y) => ({ value: y.year, label: `ปี ${y.year + 543}${y.docs ? ` (ค้าง ${y.docs} ใบ)` : ""}` }))} />
          <Button icon={<RightOutlined />} disabled={year >= curYear} onClick={() => setYear((y) => y + 1)} />
          {picked.some((ym) => !ym.startsWith(String(year))) && (
            <Typography.Text type="secondary">เลือกไว้จากปีอื่นด้วย: {picked.filter((ym) => !ym.startsWith(String(year))).sort().map(monthLabel).join(", ")}</Typography.Text>
          )}
        </Flex>
        {/* เก็บเดือนที่ติ๊กของปีอื่นไว้ ติ๊ก/เอาออกได้เฉพาะเดือนของปีที่แสดงอยู่ */}
        <Checkbox.Group value={picked.filter((ym) => ym.startsWith(String(year)))}
          onChange={(v) => setPicked((p) => [...p.filter((ym) => !ym.startsWith(String(year))), ...v])} style={{ width: "100%" }}>
          <Row gutter={[8, 8]} style={{ width: "100%" }}>
            {allBoxes.map((b) => {
              const on = picked.includes(b.ym);
              return (
                <Col xs={12} sm={8} md={6} lg={4} key={b.ym}>
                  <label style={{ display: "flex", gap: 10, padding: "10px 12px", borderRadius: 10, cursor: "pointer",
                    border: `1px solid ${on ? "#006838" : "#c5dfd0"}`, background: on ? "#e8f3ec" : "#fff", opacity: b.docs ? 1 : 0.45 }}>
                    <Checkbox value={b.ym} />
                    <div style={{ lineHeight: 1.3 }}>
                      <b>{monthLabel(b.ym)}</b>
                      <div style={{ fontSize: 12, color: "#6b7a70" }}>{b.docs} ใบ{b.docs ? ` · ${money(b.amount)}` : ""}</div>
                    </div>
                  </label>
                </Col>
              );
            })}
          </Row>
        </Checkbox.Group>

        <Row gutter={[12, 12]} style={{ marginTop: 16 }} align="bottom">
          <Col xs={24} md={9}>
            <Typography.Text type="secondary">ลูกค้า</Typography.Text>
            <Input allowClear placeholder="ทั้งหมด (ค้นหารหัส / ชื่อลูกค้า)" value={q} onChange={(e) => setQ(e.target.value)} style={{ height: H }} />
          </Col>
          <Col xs={24} md={9}>
            <Typography.Text type="secondary">เขตขนส่ง</Typography.Text>
            <Select allowClear showSearch optionFilterProp="label" placeholder="ทั้งหมด" value={county} onChange={setCounty}
              style={{ width: "100%", height: H }} options={counties.map((c) => ({ value: c.county_code, label: c.county_name }))} />
          </Col>
          <Col xs={24} md={6}>
            <Flex gap={8} justify="end">
              <Button type="primary" icon={<SearchOutlined />} loading={loading} onClick={search} style={{ height: H }}>แสดงรายงาน</Button>
              <Button icon={<PrinterOutlined />} disabled={!rows?.length} onClick={() => window.print()} style={{ height: H }}>พิมพ์ / PDF</Button>
            </Flex>
          </Col>
        </Row>
        {picked.length > 0 && <Typography.Text type="secondary" style={{ display: "block", marginTop: 8 }}>เลือก {picked.length} เดือน · ยอดรอวางบิลรวม {money(pickedSum)}</Typography.Text>}
      </Card>

      {rows === null ? (
        <Alert type="info" showIcon message="ติ๊กเลือกเดือน แล้วกด แสดงรายงาน" />
      ) : (
        <>
          <Typography.Title level={4} style={{ marginTop: 0 }}>
            รายงานลูกค้ารอออกใบวางบิล ({ { pending: "ยังไม่วางบิล", billed: "ออกใบวางบิลแล้ว", all: "ทั้งหมด" }[shownMode] }) · {shownMonths.map(monthLabel).join(", ")}
            <Typography.Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}> · พิมพ์ {dayjs().format("DD/MM/")}{dayjs().year() + 543}</Typography.Text>
          </Typography.Title>
          <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
            <Col xs={24} sm={8}><Card size="small"><Statistic title={shownMode === "pending" ? "ลูกค้าที่รอวางบิล" : "จำนวนลูกค้า"} value={customers.length} suffix="ราย" /></Card></Col>
            <Col xs={24} sm={8}><Card size="small"><Statistic title={shownMode === "pending" ? "ใบรอวางบิล" : shownMode === "billed" ? "ใบที่วางบิลแล้ว" : "ใบทั้งหมด"} value={totals.docs} suffix="ใบ" /></Card></Col>
            <Col xs={24} sm={8}><Card size="small"><Statistic title={shownMode === "pending" ? "ยอดรอวางบิล" : shownMode === "billed" ? "ยอดวางบิลแล้ว" : "ยอดทั้งหมด"} value={totals.total} precision={2} valueStyle={{ color: "#006838" }} /></Card></Col>
          </Row>
          <Card styles={{ body: { padding: 0 } }}>
            <Table rowKey="cuscode" size="small" columns={columns} dataSource={customers} pagination={false} scroll={{ x: 900 }}
              locale={{ emptyText: <Empty description="ไม่มีข้อมูลในเดือนที่เลือก" /> }}
              expandable={{ expandedRowRender: (c) => (
                <Table rowKey={(r) => `${r.legacy}-${r.doc_no}`} size="small" columns={docColumns} dataSource={c.docs} pagination={false} />
              ) }}
              summary={() => customers.length > 0 && (
                <Table.Summary.Row style={{ background: "#f3f6f3", fontWeight: 700 }}>
                  <Table.Summary.Cell index={0} colSpan={4}>รวม {customers.length} ราย</Table.Summary.Cell>
                  {shownMonths.map((m, i) => <Table.Summary.Cell key={m} index={4 + i} align="right">{money(totals.byMonth[m] || 0)}</Table.Summary.Cell>)}
                  <Table.Summary.Cell index={99} align="right">{totals.docs}</Table.Summary.Cell>
                  <Table.Summary.Cell index={100} align="right">{money(totals.total)}</Table.Summary.Cell>
                  <Table.Summary.Cell index={101} className="pb-noprint" />
                </Table.Summary.Row>
              )} />
          </Card>
        </>
      )}
    </div>
  );
}
