import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, InputNumber, Pagination, Progress, message } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import DocumentLink from '../../../components/DocumentLink';
import { COMPANY_NAME, REPORT_TITLES, money, quantity, thaiDate, buildHistoryRows, paginateHistory, rowShapeKey } from './reportHelpers';
import './history.css';

/* 10 คอลัมน์ทั้งสองแบบ — ส่วนลด = ส่วนลด % ของใบส่งของ (มาจากใบขาย) แบ่งลงรายบรรทัด, ยอดขายสุทธิหักส่วนลดแล้ว
   แยกตามลูกค้า: แนวนอน | แยกตามสินค้า: แนวตั้ง มีรหัสลูกค้าในแถว ไม่มีคอลัมน์คืน */
const COLS = 10;
const columnsFor = mode => mode === 'product'
  ? [9,13,9,13,11,5,10,12,11,7]
  : [10,16,11,5,9,5,10,11,11,12];
const headingsFor = mode => mode === 'product'
  ? ['วันที่','เลขที่เอกสาร','รหัสลูกค้า','จำนวน','ราคาต่อหน่วย','VAT','ส่วนลด','ยอดขายสุทธิ','อ้างอิง','หมายเหตุ']
  : ['สินค้า / วันที่','เลขที่เอกสาร','จำนวน','คืน','ราคาต่อหน่วย','VAT','ส่วนลด','ยอดขายสุทธิ','อ้างอิง','หมายเหตุ'];
function Header({ filters, generatedAt, number, total, mode }) {
  const REPORT_TITLE = REPORT_TITLES[mode] || REPORT_TITLES.customer;
  return <header className="history-page-header">
    <div className="history-headline"><strong>{COMPANY_NAME}</strong><span>หน้า : {number} / {total}</span></div>
    <h2>{REPORT_TITLE}</h2>
    <div className="history-headline"><span>รหัสลูกค้า {filters.customer_from || 'ทั้งหมด'} ถึง {filters.customer_to || 'ทั้งหมด'}</span><span>วันที่ : {thaiDate(generatedAt)}</span></div>
    <div>วันที่จาก {thaiDate(filters.date_from)} ถึง {thaiDate(filters.date_to)}</div>
    {mode === 'product'
      ? <div>รหัสสินค้า {filters.item_from || 'ทั้งหมด'} ถึง {filters.item_to || 'ทั้งหมด'}</div>
      : <div>ชื่อสินค้า {filters.item_name || 'ทั้งหมด'}</div>}
  </header>;
}
function ReportRow({ item, measure = false, mode, ...props }) {
  const byProduct = mode === 'product';
  if (['customer','product','note','end'].includes(item.type)) return <tr {...props} className={'history-' + item.type}><td colSpan={COLS}>{item.text}{item.continued ? ' (ต่อ)' : ''}</td></tr>;
  if (item.type === 'detail') {
    const r=item.row;
    return <tr {...props} className="history-detail">
      <td>{thaiDate(r.dndate)}</td>
      <td>{measure ? r.dncode : <DocumentLink type="dncode" code={r.dncode} />}</td>
      {byProduct && <td>{r.cuscode || '–'}</td>}
      <td className="history-number">{quantity(r.qty)} <span>{r.unit || '-'}</span></td>
      {!byProduct && <td className="history-number">–</td>}<td className="history-number">{money(r.price)}</td>
      <td className="history-number">{Number(r.vat) || 0}</td>
      <td className="history-number">{r.line_discount > 0 ? money(r.line_discount) : '–'}</td>
      <td className="history-number">{money(r.line_net_total)}</td>
      <td>{r.socode ? (measure ? r.socode : <DocumentLink type="socode" code={r.socode} />) : '–'}</td>
      <td className="history-remark">{r.remark ? (String(r.remark).length > 150 ? String(r.remark).slice(0, 150) + '…' : r.remark) : '–'}</td>
    </tr>;
  }
  const t=item.totals;
  return <tr {...props} className={'history-total history-' + item.type}>
    <td colSpan={byProduct ? 3 : 2}>{item.label}</td>
    <td className="history-number">{t.units.map(u=><div key={u.unit}>{quantity(u.qty)} {u.unit}</div>)}</td>
    <td colSpan={byProduct ? 2 : 3}></td><td className="history-number">{t.discount > 0 ? money(t.discount) : ''}</td><td className="history-number">{money(t.net)}</td><td colSpan={2}></td>
  </tr>;
}
function ReportTable({ children, mode }) {
  const headings = headingsFor(mode);
  return <table className="history-table"><colgroup>{columnsFor(mode).map((width,i)=><col key={i} style={{width:width+'%'}} />)}</colgroup>
    <thead><tr>{headings.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table>;
}

/* รายงานใหญ่ (เช่น 100,000 บรรทัด ≈ 3,000 หน้า) ไม่วาดทุกหน้าพร้อมกัน:
   - วัดความสูงเฉพาะบรรทัดตัวแทนของแต่ละแบบ ทีละชุด (ไม่ค้างระหว่างจัดหน้า)
   - บนจอแสดงทีละ PAGES_PER_VIEW หน้า
   - พิมพ์เป็นช่วงหน้า ครั้งละไม่เกิน MAX_PRINT_PAGES หน้า */
export const PAGES_PER_VIEW = 20;
export const MAX_PRINT_PAGES = 500;
const MEASURE_BATCH = 1500;

function Paper({ page, number, total, mode, filters, generatedAt, title }) {
  return <article className={"history-paper" + (mode === "product" ? " history-portrait" : "")} aria-label={'รายงานหน้า '+number}>
    <Header mode={mode} filters={filters} generatedAt={generatedAt} number={number} total={total} />
    <ReportTable mode={mode}>{page.map((item,i)=><ReportRow mode={mode} key={item.id ?? 'repeat-'+i} item={item} />)}</ReportTable>
    <footer className="history-footer">{title} · หน้า {number} / {total}</footer>
  </article>;
}

export default function HistoryDocument({ data, filters, generatedAt, onReady = () => {}, mode = 'customer', printDisabled = false }) {
  const REPORT_TITLE = REPORT_TITLES[mode] || REPORT_TITLES.customer;
  const rows=useMemo(()=>buildHistoryRows(data, mode),[data, mode]);
  const repeatRows=useMemo(()=>rows.filter(r=>['customer','product'].includes(r.type)).map(r=>({...r,continued:true})),[rows]);
  /* บรรทัดตัวแทน 1 บรรทัดต่อแบบ */
  const {samples,rowKeys}=useMemo(()=>{
    const map=new Map();
    const rowKeys=rows.map(r=>{const k=rowShapeKey(r,mode); if(!map.has(k))map.set(k,r); return k;});
    repeatRows.forEach(r=>{const k=rowShapeKey(r,mode); if(!map.has(k))map.set(k,r);});
    return {samples:[...map],rowKeys};
  },[rows,repeatRows,mode]);
  const measureRef=useRef(null);
  const heightsRef=useRef({heights:new Map(),capacity:0});
  const [fontsReady,setFontsReady]=useState(false);
  const [batch,setBatch]=useState(0);
  const [layout,setLayout]=useState({pages:[],error:null});
  /* Preview เต็มจอ: ขยายหน้ากระดาษ (zoom) ให้กว้างเท่าพื้นที่ — ขนาดจริง/การแบ่งหน้า/ตอนพิมพ์ไม่เปลี่ยน */
  const pagesRef=useRef(null);
  const [zoom,setZoom]=useState(1);
  useLayoutEffect(()=>{
    const el=pagesRef.current; if(!el||typeof ResizeObserver==='undefined') return;
    const PAPER_PX=(mode==='product'?210:297)*96/25.4; // กว้างกระดาษ A4 (px) ไม่วัดจาก DOM เพราะค่าที่วัดได้รวม zoom แล้ว
    const fit=()=>setZoom(Math.max(1,Math.round(((el.clientWidth-32)/PAPER_PX)*100)/100));
    fit(); const ro=new ResizeObserver(fit); ro.observe(el); return ()=>ro.disconnect();
  });
  useEffect(()=>{
    let active=true;
    Promise.resolve(document.fonts?.ready).then(()=>{if(active)setFontsReady(true);});
    return ()=>{active=false;};
  },[]);
  const measuring=fontsReady && !layout.pages.length && !layout.error;
  useLayoutEffect(()=>{
    if(!measuring || !measureRef.current) return;
    let timer;
    try {
      const paper=measureRef.current, store=heightsRef.current;
      if(batch===0){
        const style=getComputedStyle(paper);
        store.heights=new Map();
        store.capacity=paper.getBoundingClientRect().height-(parseFloat(style.paddingTop)||0)-(parseFloat(style.paddingBottom)||0)
          -paper.querySelector('.history-page-header').getBoundingClientRect().height
          -paper.querySelector('thead').getBoundingClientRect().height-26;
      }
      paper.querySelectorAll('[data-history-sample]').forEach(el=>store.heights.set(samples[Number(el.dataset.historySample)][0],el.getBoundingClientRect().height));
      if((batch+1)*MEASURE_BATCH<samples.length){ timer=setTimeout(()=>setBatch(b=>b+1),0); }
      else {
        const pages=paginateHistory(rows,rowKeys.map(k=>store.heights.get(k)),store.capacity,r=>store.heights.get(rowShapeKey(r,mode))||24);
        setLayout({pages,error:null}); onReady(true);
      }
    } catch(error) { setLayout({pages:[],error:error.message}); onReady(false); }
    return ()=>clearTimeout(timer);
  },[measuring,batch,samples,rowKeys,rows,mode,onReady]);

  const total=layout.pages.length;
  const [view,setView]=useState(1); // ชุดที่แสดงบนจอ (ชุดละ PAGES_PER_VIEW หน้า)
  const firstPage=(view-1)*PAGES_PER_VIEW+1, lastPage=Math.min(total,view*PAGES_PER_VIEW);
  const [jump,setJump]=useState(null);
  const [range,setRange]=useState({from:1,to:null}); // to=null = จนจบ (หรือ MAX_PRINT_PAGES)
  const [printing,setPrinting]=useState(null);
  const printTo=Math.min(total,range.to ?? Math.min(total,MAX_PRINT_PAGES));
  const goToPage=n=>{
    if(!n||n<1||n>total)return;
    setView(Math.ceil(n/PAGES_PER_VIEW));
    setTimeout(()=>pagesRef.current?.querySelector('[aria-label="รายงานหน้า '+n+'"]')?.scrollIntoView({block:'start'}));
  };
  const print=()=>{
    const from=Math.max(1,range.from||1);
    if(from>printTo){message.warning('ช่วงหน้าที่จะพิมพ์ไม่ถูกต้อง');return;}
    if(printTo-from+1>MAX_PRINT_PAGES){message.warning('พิมพ์ได้ครั้งละไม่เกิน '+MAX_PRINT_PAGES+' หน้า กรุณาแบ่งพิมพ์เป็นช่วง');return;}
    /* วาดหน้าที่จะพิมพ์ใช้เวลาหลายวินาทีเมื่อหลายร้อยหน้า: แจ้งก่อน แล้วค่อยวาดในรอบถัดไป */
    message.loading({key:'history-print',content:'กำลังเตรียม '+(printTo-from+1).toLocaleString()+' หน้าสำหรับพิมพ์…',duration:0});
    setTimeout(()=>setPrinting({from,to:printTo}),50);
  };
  useEffect(()=>{
    if(!printing)return;
    const done=()=>setPrinting(null);
    window.addEventListener('afterprint',done,{once:true});
    const timer=setTimeout(()=>{message.destroy('history-print');window.print();},50); // รอให้หน้าที่จะพิมพ์ถูกวาดก่อน
    return ()=>{clearTimeout(timer);window.removeEventListener('afterprint',done);};
  },[printing]);

  const batchSamples=samples.slice(batch*MEASURE_BATCH,(batch+1)*MEASURE_BATCH);
  const paperProps={mode,filters,generatedAt,total,title:REPORT_TITLE};
  return <>
    <style media="print">{mode === 'product' ? '@page { size: A4 portrait; margin: 0; }' : '@page { size: A4 landscape; margin: 0; }'}</style>
    {measuring && <div className={"history-measure history-paper" + (mode === "product" ? " history-portrait" : "")} ref={measureRef} aria-hidden="true">
      <Header mode={mode} filters={filters} generatedAt={generatedAt} number={1} total={999} />
      <ReportTable mode={mode}>{batchSamples.map(([key,item],i)=><ReportRow mode={mode} key={key} item={item} measure data-history-sample={batch*MEASURE_BATCH+i} />)}</ReportTable>
    </div>}
    {layout.error ? <Alert type="error" showIcon message={layout.error} /> : !total ?
      <div className="history-loading"><div>กำลังจัดหน้ารายงาน…</div><Progress percent={Math.min(99,Math.round(batch*MEASURE_BATCH*100/Math.max(1,samples.length)))} style={{maxWidth:320,margin:'12px auto'}} /></div> :
      <>
        <div className="history-pager">
          <span>แสดงหน้า {firstPage.toLocaleString()}–{lastPage.toLocaleString()} จากทั้งหมด {total.toLocaleString()} หน้า</span>
          <Pagination size="small" simple={total>PAGES_PER_VIEW*10} current={view} pageSize={PAGES_PER_VIEW} total={total} showSizeChanger={false} onChange={setView} />
          <span className="history-pager-group">ไปหน้า <InputNumber size="small" aria-label="ไปหน้า" min={1} max={total} value={jump} onChange={setJump} onPressEnter={()=>goToPage(jump)} style={{width:90}} /><Button size="small" onClick={()=>goToPage(jump)}>ไป</Button></span>
          <span className="history-pager-group history-pager-print">พิมพ์หน้า
            <InputNumber size="small" min={1} max={total} value={range.from} onChange={v=>setRange(r=>({...r,from:v}))} style={{width:90}} aria-label="พิมพ์ตั้งแต่หน้า" />
            ถึง <InputNumber size="small" min={1} max={total} value={printTo} onChange={v=>setRange(r=>({...r,to:v}))} style={{width:90}} aria-label="พิมพ์ถึงหน้า" />
            <Button size="small" onClick={()=>setRange({from:firstPage,to:lastPage})}>หน้าที่แสดงอยู่</Button>
            <Button type="primary" size="small" icon={<PrinterOutlined />} disabled={printDisabled||!!printing} onClick={print}>พิมพ์ / บันทึก PDF</Button>
          </span>
          {total>MAX_PRINT_PAGES && <span className="history-pager-note">พิมพ์ได้ครั้งละไม่เกิน {MAX_PRINT_PAGES} หน้า · ถ้าต้องการข้อมูลทั้งหมดแนะนำดาวน์โหลด Excel</span>}
        </div>
        <div className="history-pages history-screen" ref={pagesRef} style={{'--history-zoom':zoom}}>
          {layout.pages.slice(firstPage-1,lastPage).map((page,i)=><Paper key={firstPage+i} page={page} number={firstPage+i} {...paperProps} />)}
        </div>
        {printing && <div className="history-pages history-print">
          {layout.pages.slice(printing.from-1,printing.to).map((page,i)=><Paper key={printing.from+i} page={page} number={printing.from+i} {...paperProps} />)}
        </div>}
      </>}
  </>;
}
