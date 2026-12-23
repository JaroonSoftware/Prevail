/* ภาพรวม: ลูกค้าแต่ละรายใช้แคตตาล็อกชุดไหนในช่วงไหน และราคาในวันนั้นเท่าไร */
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, Card, DatePicker, Drawer, Empty, Input, Pagination, Segmented, Space, Spin, Table, Tag } from "antd";
import { EditOutlined, LeftOutlined, RightOutlined, SearchOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import CatalogService from "../../service/Catalog.Service";
import { comma } from "../../utils/util";
import { addDays, addMonths, bangkokToday, isLive, pctChange, pctText, position, stackCatalogs, thaiDate, thaiMonth } from "./timeline";
import "./CustomerOverview.css";

const service = CatalogService();
const PAGE_SIZE = 15;
const has = (text, query) => String(text || "").toLowerCase().includes(query.trim().toLowerCase());
const errorText = (e, fallback) => e?.response?.data?.message || fallback;

export default function CustomerOverview() {
  const navigate = useNavigate();
  const today = bangkokToday();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [from, setFrom] = useState(addMonths(today, -2));
  const [date, setDate] = useState(today);
  const [query, setQuery] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    service.overview()
      .then((r) => alive && setData(r.data.data))
      .catch((e) => alive && setError(errorText(e, "โหลดภาพรวมแคตตาล็อกไม่สำเร็จ")));
    return () => { alive = false; };
  }, []);

  const byCustomer = useMemo(() => {
    const map = new Map();
    for (const c of data?.catalogs || []) for (const code of c.customers) {
      if (!map.has(code)) map.set(code, []);
      map.get(code).push(c);
    }
    return map;
  }, [data]);

  if (error) return <Alert type="error" showIcon message={error} />;
  if (!data) return <Card><div className="cat-ov-center"><Spin /></div></Card>;

  const to = addMonths(from, 6);
  const months = [0, 1, 2, 3, 4, 5].map((n) => addMonths(from, n));
  const missing = (c, d) => !(byCustomer.get(c.cuscode) || []).some((x) => isLive(x, d));

  const found = data.customers.filter((c) => (has(c.cuscode, query) || has(c.cusname, query)) && (!onlyMissing || missing(c, date)));
  const missingCount = data.customers.filter((c) => missing(c, date)).length;
  const current = Math.min(page, Math.max(1, Math.ceil(found.length / PAGE_SIZE)));
  const shown = found.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const customer = data.customers.find((c) => c.cuscode === picked);

  const pick = (c) => {
    setPicked(c.cuscode);
    setOpen(true);
  };
  const pickBar = (c, catalog) => {
    pick(c);
    // Outside its own period a bar opens on its first day, so its prices are the ones shown.
    setDate(catalog.start_date <= today && catalog.stop_date >= today ? today : catalog.start_date);
  };
  const bar = (c, catalog) => {
    const start = catalog.start_date < from ? from : catalog.start_date;
    const end = catalog.stop_date >= to ? to : addDays(catalog.stop_date, 1);
    const off = catalog.active_status !== "Y";
    const cls = off ? " off" : isLive(catalog, date) ? " live" : "";
    const title = `${catalog.catalog_name} (${catalog.catalog_code}) ${thaiDate(catalog.start_date)} – ${thaiDate(catalog.stop_date)}${off ? " ปิดใช้งาน" : ""}`;
    return <button type="button" key={catalog.catalog_code} className={"cat-ov-bar" + cls} title={title}
      style={{ left: `${position(start, from)}%`, width: `${position(end, from) - position(start, from)}%` }} onClick={() => pickBar(c, catalog)}>
      {catalog.catalog_name}
    </button>;
  };

  return <Card className="cat-ov">
    <div className="cat-ov-head">
      <div>
        <h2>แต่ละเดือนลูกค้าใช้แคตตาล็อกไหน</h2>
        <p>กดชื่อลูกค้าหรือแถบเพื่อดูราคา กดเดือนเพื่อเปลี่ยนวันที่ตรวจ</p>
      </div>
      <Space size={6}>
        <Button aria-label="เดือนก่อนหน้า" icon={<LeftOutlined />} onClick={() => setFrom(addMonths(from, -1))} />
        <Button onClick={() => { setFrom(addMonths(today, -2)); setDate(today); }}>วันนี้</Button>
        <Button aria-label="เดือนถัดไป" icon={<RightOutlined />} onClick={() => setFrom(addMonths(from, 1))} />
      </Space>
    </div>
    <div className="cat-ov-filter">
      <Input allowClear prefix={<SearchOutlined />} placeholder="ค้นหารหัสหรือชื่อลูกค้า" value={query}
        onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
      <Segmented value={onlyMissing ? "missing" : "all"} onChange={(v) => { setOnlyMissing(v === "missing"); setPage(1); }} options={[
        { value: "all", label: `ทั้งหมด ${data.customers.length}` },
        { value: "missing", label: `ไม่มีแคตตาล็อก ${missingCount}` },
      ]} />
      <span className="cat-ov-date">ณ {thaiDate(date)}</span>
      <div className="cat-ov-legend">
        <span><i className="live" />ใช้ในวันที่ตรวจ</span><span><i />ช่วงอื่น</span><span><i className="off" />ปิดใช้งาน</span><span><i className="now" />วันนี้</span>
      </div>
    </div>

    {!shown.length ? <Empty description="ไม่พบลูกค้า" /> : <>
      <div className="cat-ov-scroll"><div className="cat-ov-grid">
        <div className="cat-ov-line head"><div className="cat-ov-corner">ลูกค้า</div>
        <div className="cat-ov-months">{months.map((m) => <button type="button" key={m} aria-pressed={date.slice(0, 7) === m.slice(0, 7)}
          onClick={() => setDate(today.slice(0, 7) === m.slice(0, 7) ? today : m)}>{thaiMonth(m)}</button>)}</div></div>
        {shown.map((c) => {
          const rows = stackCatalogs(byCustomer.get(c.cuscode) || [], from, to);
          return <div key={c.cuscode} className={"cat-ov-line" + (open && c.cuscode === picked ? " selected" : "")}>
            <button type="button" className="cat-ov-name" title={c.cusname} onClick={() => pick(c)}>
              <b>{c.cusname || c.cuscode}</b>
              <small>{c.cuscode}{missing(c, today) && <span className="cat-ov-missing"> · วันนี้ไม่มีแคตตาล็อก</span>}</small>
            </button>
            <div className="cat-ov-lane">
              {rows.map((row) => <div className="cat-ov-row" key={row[0].catalog_code}>{row.map((catalog) => bar(c, catalog))}</div>)}
              {today >= from && today < to && <i className="cat-ov-now" style={{ left: `${position(today, from)}%` }} />}
            </div>
          </div>;
        })}
      </div></div>
      <Pagination className="cat-ov-pages" size="small" current={current} pageSize={PAGE_SIZE} total={found.length}
        showSizeChanger={false} showTotal={(n, [a, b]) => `${a}–${b} จาก ${n} ราย`} onChange={setPage} />
    </>}
    <Drawer open={open} onClose={() => setOpen(false)} width="min(1200px, 100vw)" destroyOnClose
      title={customer && <div className="cat-ov-title"><b>{customer.cusname || customer.cuscode}</b><small>{customer.cuscode}</small></div>}>
      {customer && <CustomerPrices cuscode={customer.cuscode} date={date} today={today} onDate={setDate}
        catalogs={(byCustomer.get(customer.cuscode) || []).filter((c) => isLive(c, date))}
        openCatalog={(code) => navigate("manage/edit", { state: { config: { title: "แก้ไขแคตตาล๊อก", action: "edit", code } } })} />}
    </Drawer>
  </Card>;
}

function CustomerPrices({ cuscode, date, today, onDate, catalogs, openCatalog }) {
  const [result, setResult] = useState({});
  const [query, setQuery] = useState("");
  const key = `${cuscode}|${date}`;

  useEffect(() => {
    let alive = true;
    service.overview({ params: { cuscode, date }, ignoreLoading: true })
      .then((r) => alive && setResult({ key, rows: r.data.data }))
      .catch((e) => alive && setResult({ key, rows: [], error: errorText(e, "โหลดราคาไม่สำเร็จ") }));
    return () => { alive = false; };
  }, [key, cuscode, date]);

  const loading = result.key !== key;
  const rows = loading ? [] : result.rows;
  const changes = rows.map(pctChange).filter((v) => v !== null);
  const zero = rows.filter((r) => !(Number(r.price) > 0)).length;
  const count = (test) => changes.filter(test).length;
  const name = (code) => catalogs.find((c) => c.catalog_code === code)?.catalog_name || code;
  const tone = (v) => (v > 0 ? "cat-ov-up" : v < 0 ? "cat-ov-down" : undefined);

  return <div className="cat-ov-detail">
    <div className="cat-ov-tools">
      <span>ราคา ณ วันที่</span>
      <DatePicker aria-label="ดูราคา ณ วันที่" allowClear={false} format="DD/MM/YYYY" value={dayjs(date)} onChange={(d) => d && onDate(d.format("YYYY-MM-DD"))} />
      {date === today ? <Tag color="green">วันนี้</Tag> : <Button type="link" className="cat-ov-link" onClick={() => onDate(today)}>กลับไปวันนี้</Button>}
    </div>
    {catalogs.length ? <div className="cat-ov-cards">{catalogs.map((c) => <button type="button" key={c.catalog_code} title="เปิดแก้ไขแคตตาล็อก" onClick={() => openCatalog(c.catalog_code)}>
      <span><b>{c.catalog_name}</b><small>{thaiDate(c.start_date)} – {thaiDate(c.stop_date)}</small></span><EditOutlined />
    </button>)}</div> : <Alert type="warning" showIcon message={`ไม่มีแคตตาล็อกที่ใช้ได้ ณ ${thaiDate(date)}`} />}
    {!loading && result.error && <Alert type="error" showIcon message={result.error} />}
    {zero > 0 && <Alert type="warning" showIcon message={`มี ${zero} รายการราคา 0 ใบขายที่ส่งวันที่ ${thaiDate(date)} จะได้ราคา 0 ไปด้วย`} />}
    <div className="cat-ov-tools">
      <Input allowClear prefix={<SearchOutlined />} placeholder="ค้นหารหัสหรือชื่อสินค้า" value={query} onChange={(e) => setQuery(e.target.value)} />
      {changes.length > 0 && <span className="cat-ov-changes">เทียบชุดก่อน <b className="cat-ov-up">ขึ้น {count((v) => v > 0)}</b> <b className="cat-ov-down">ลง {count((v) => v < 0)}</b> <b>เท่าเดิม {count((v) => v === 0)}</b></span>}
    </div>
    <Table rowKey="stcode" size="small" loading={loading} scroll={{ x: catalogs.length > 1 ? 800 : 560 }} locale={{ emptyText: "ไม่มีรายการราคา" }}
      dataSource={rows.filter((r) => has(r.stcode, query) || has(r.stname, query))}
      pagination={{ defaultPageSize: 20, hideOnSinglePage: true, showSizeChanger: false }}
      columns={[
        { title: "สินค้า", key: "item", render: (_, r) => <div className="cat-ov-item"><b>{r.stname}</b><small>{r.stcode}</small></div> },
        ...(catalogs.length > 1 ? [{ title: "จากแคตตาล็อก", key: "catalog", width: "28%", render: (_, r) => name(r.catalog_code) }] : []),
        { title: "หน่วย", dataIndex: "unit", width: "10%" },
        { title: "ราคาชุดก่อน", key: "previous", align: "right", width: 120, render: (_, r) => (r.previous_price === null ? "-" : comma(Number(r.previous_price), 3, 2)) },
        { title: "%", key: "pct", align: "right", width: 90, render: (_, r) => { const v = pctChange(r); return <span className={tone(v)}>{pctText(v)}</span>; } },
        { title: "ราคาขาย", key: "price", align: "right", fixed: "right", width: 110, render: (_, r) => <b className={Number(r.price) > 0 ? undefined : "cat-ov-missing"}>{comma(Number(r.price || 0), 3, 2)}</b> },
      ]} />
  </div>;
}
