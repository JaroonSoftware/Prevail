<?php
/* ============================================================================
   บิลเงินสด = ใบเสร็จรับเงินที่ออกจากใบส่งของโดยตรง และรับชำระเต็มยอดทันที

   ใบส่งของที่เลือกเก็บใน bl_master/bl_detail เป็น "ใบวางบิลภายใน" ที่ใช้เลขเดียวกับใบเสร็จ
   (blcode = recode = RE...) ทุกจุดที่กันวางบิลซ้ำ กันแก้/ยกเลิก/ย้ายลูกค้าใบส่งของ
   อ่านจาก bl_detail อยู่แล้ว จึงครอบคลุมบิลเงินสดด้วยโดยไม่ต้องเพิ่มคอลัมน์
   ใบวางบิลภายในไม่ใช้เลข BI และไม่แสดงในหน้าใบวางบิล
   ============================================================================ */
require_once dirname(__DIR__) . '/common/discount.php';
require_once dirname(__DIR__) . '/common/sale-type.php';
require_once __DIR__ . '/workflow.php';

const CASH_PAID_SO = 'ชำระครบแล้ว';

function re_is_cash(PDO $db, string $code): bool
{
    return (bool)re_query($db, 'SELECT 1 FROM receipt_detail WHERE recode=? AND blcode=recode LIMIT 1', [$code])->fetchColumn();
}

/** ใบวางบิลหรือบิลเงินสดที่ใช้งานอยู่และมีใบส่งของนี้ */
function re_note_bill(PDO $db, string $dncode)
{
    return re_query($db, "SELECT b.blcode FROM bl_detail d JOIN bl_master b ON b.blcode=d.blcode
        WHERE d.dncode=? AND b.active_status='Y' AND COALESCE(b.doc_status,'')<>'ยกเลิก' LIMIT 1 FOR UPDATE", [$dncode])->fetchColumn();
}

/** ใบส่งของของลูกค้าประเภทบิลเงินสดที่ยังไม่ออกบิล (ยอดคิดจากรายการสินค้า แบบเดียวกับใบวางบิล) */
function re_cash_notes(PDO $db, string $cuscode): array
{
    $discount = so_discount_ready($db) ? 'COALESCE(m.discount,0)' : '0';
    $saleType = dn_sale_type_filter($db, 'm', 'cash');
    return re_query($db, "SELECT m.dncode,m.dndate,m.cuscode,m.doc_status,c.prename,c.cusname,
            SUM(d.qty*d.price) AS total_price,$discount AS discount,0 AS legacy
        FROM dnmaster m JOIN dndetail d ON d.dncode=m.dncode JOIN customer c ON c.cuscode=m.cuscode
        WHERE m.cuscode=? AND m.doc_status<>'ยกเลิก' $saleType AND NOT EXISTS (
            SELECT 1 FROM bl_detail x JOIN bl_master b ON b.blcode=x.blcode
            WHERE x.dncode=m.dncode AND b.active_status='Y' AND COALESCE(b.doc_status,'')<>'ยกเลิก')
        GROUP BY m.dncode ORDER BY m.dndate DESC,m.dncode DESC", [$cuscode])->fetchAll(PDO::FETCH_ASSOC);
}

/** รายการใบส่งของในบิลเงินสด */
function re_cash_detail(PDO $db, string $code): array
{
    $discount = so_discount_ready($db) ? 'COALESCE(MAX(m.discount),0)' : '0';
    return re_query($db, "SELECT d.blcode,d.blcode AS recode,d.dncode,m.dndate,SUM(d.qty*d.price) AS total_price,
            $discount AS discount,SUM(d.qty*d.price)-$discount AS grand_total_price
        FROM bl_detail d LEFT JOIN dnmaster m ON m.dncode=d.dncode
        WHERE d.blcode=? GROUP BY d.dncode,m.dndate ORDER BY m.dndate,d.dncode", [$code])->fetchAll(PDO::FETCH_ASSOC);
}

function re_create_cash(PDO $db, string $code, array $header, array $detail, $user): void
{
    if (!$db->inTransaction()) throw new LogicException('Receipt changes require a transaction');
    $notes = array_values(array_unique(array_map(function ($line) { return trim((string)($line['dncode'] ?? '')); }, $detail)));
    sort($notes, SORT_STRING);
    if (!$notes || count($notes) !== count($detail) || $notes[0] === '') throw new RuntimeException('กรุณาเลือกใบส่งของใหม่');
    // Lock deliveries before bills, in the same order as billing and delivery-note edits.
    foreach ($notes as $note) {
        $row = re_query($db, 'SELECT cuscode,doc_status FROM dnmaster WHERE dncode=? FOR UPDATE', [$note])->fetch(PDO::FETCH_ASSOC);
        if (!$row || $row['cuscode'] !== $header['cuscode'] || $row['doc_status'] === 'ยกเลิก') {
            throw new RuntimeException("ใบส่งของ $note ถูกยกเลิกหรือลูกค้าไม่ตรงกัน กรุณาเลือกรายการใหม่");
        }
        dn_assert_sale_type($db, $note, 'cash');
        if ($bill = re_note_bill($db, $note)) {
            throw new RuntimeException("ใบส่งของ $note อยู่ในเอกสาร $bill แล้ว กรุณาเลือกรายการใหม่");
        }
    }
    $date = $header['redate'];
    $remark = (string)($header['remark'] ?? '');
    re_query($db, "INSERT INTO bl_master (blcode,bldate,cuscode,payment,duedate,total_price,discount,grand_total_price,remark,doc_status,created_by,updated_by)
        VALUES (?,?,?,'เงินสด',?,0,0,0,?,'ออกใบเสร็จแล้ว',?,?)",
        [$code,$date,$header['cuscode'],$date,mb_substr($remark,0,300,'UTF-8'),$user,$user]);
    foreach ($notes as $note) {
        $lines = re_query($db, 'INSERT INTO bl_detail (blcode,socode,dncode,stcode,qty,price,unit)
            SELECT ?,socode,dncode,stcode,qty,price,unit FROM dndetail WHERE dncode=? ORDER BY code', [$code,$note])->rowCount();
        if (!$lines) throw new RuntimeException("ใบส่งของ $note ไม่มีรายการสินค้า");
        $zero = re_query($db, 'SELECT stcode FROM bl_detail WHERE blcode=? AND dncode=? AND ROUND(COALESCE(price,0),2)<=0', [$code,$note])->fetchAll(PDO::FETCH_COLUMN);
        if ($zero) throw new RuntimeException("ออกบิลเงินสดไม่ได้ ใบส่งของ $note มีสินค้าราคา 0: " . implode(', ', $zero) . ' กรุณาแก้ราคาที่ใบส่งของก่อน');
    }
    bill_apply_discount($db, $code);
    $bill = re_query($db, 'SELECT total_price,discount,total_price-discount AS net FROM bl_master WHERE blcode=?', [$code])->fetch(PDO::FETCH_ASSOC);
    $shown = 0;
    foreach ($detail as $line) $shown += (float)($line['total_price'] ?? 0) - (float)($line['discount'] ?? 0);
    if (abs($shown - $bill['net']) > 0.011) throw new RuntimeException('ยอดใบส่งของเปลี่ยนแปลง กรุณาเลือกใบส่งของใหม่ก่อนออกบิลเงินสด');
    if ($bill['net'] <= 0) throw new RuntimeException('ยอดรวมต้องมากกว่า 0 บาท จึงออกบิลเงินสดได้');

    re_query($db, "INSERT INTO receipt
        (recode,redate,cuscode,total_price,total_discount,grand_total_price,total_paid,remark,doc_status,created_by,updated_by)
        VALUES (?,?,?,?,?,?,?,?,'ชำระเงินครบแล้ว',?,?)",
        [$code,$date,$header['cuscode'],$bill['total_price'],$bill['discount'],$bill['net'],$bill['net'],$remark,$user,$user]);
    re_query($db, 'INSERT INTO receipt_detail (recode,blcode,total_price,discount,grand_total_price) VALUES (?,?,?,?,?)',
        [$code,$code,$bill['total_price'],$bill['discount'],$bill['net']]);
    re_query($db, "INSERT INTO receipt_payment (paydate,recode,paid_amount,payment_type,remark,created_by,updated_by)
        VALUES (?,?,?,'เงินสด','รับชำระอัตโนมัติจากบิลเงินสด',?,?)", [$date,$code,$bill['net'],$user,$user]);
    // ใบขายถือว่าชำระครบ เมื่อส่งของครบและใบส่งของทุกใบของใบขายนั้นออกบิลเงินสดแล้ว
    re_query($db, "UPDATE somaster s JOIN (SELECT DISTINCT socode FROM bl_detail WHERE blcode=?) x ON x.socode=s.socode
        SET s.doc_status=?,s.created_date=s.created_date,s.updated_date=CURRENT_TIMESTAMP,s.updated_by=?
        WHERE s.active_status='Y' AND s.doc_status<>'ยกเลิก'
        AND NOT EXISTS (SELECT 1 FROM sodetail l WHERE l.socode=s.socode AND l.qty>COALESCE(l.delamount,0))
        AND NOT EXISTS (SELECT 1 FROM dndetail dd JOIN dnmaster dm ON dm.dncode=dd.dncode
            WHERE dd.socode=s.socode AND dm.doc_status<>'ยกเลิก' AND NOT EXISTS (
                SELECT 1 FROM bl_detail bd JOIN bl_master bm ON bm.blcode=bd.blcode JOIN receipt_detail rd ON rd.recode=bm.blcode AND rd.blcode=bm.blcode
                WHERE bd.dncode=dm.dncode AND bm.active_status='Y' AND bm.doc_status<>'ยกเลิก'))", [$code,CASH_PAID_SO,$user]);
}

/** แก้วันที่บิลเงินสด: วันที่รับเงินเป็นวันเดียวกันเสมอ */
function re_update_cash(PDO $db, string $code, string $date, $user): void
{
    re_query($db, 'UPDATE receipt_payment SET paydate=?,updated_by=? WHERE recode=?', [$date,$user,$code]);
    re_query($db, 'UPDATE bl_master SET bldate=?,duedate=?,created_date=created_date,updated_date=CURRENT_TIMESTAMP,updated_by=? WHERE blcode=?',
        [$date,$date,$user,$code]);
}

/** ยกเลิกบิลเงินสดทั้งใบ: คืนใบส่งของให้ออกบิลเงินสดใหม่ได้ เก็บรายการรับเงินไว้ดูย้อนหลัง */
function re_cancel_cash(PDO $db, string $code, $user): void
{
    re_query($db, 'SELECT blcode FROM bl_master WHERE blcode=? FOR UPDATE', [$code]);
    re_lock_active($db, $code);
    re_query($db, "UPDATE receipt SET active_status='N',doc_status='ยกเลิก',created_date=created_date,
        updated_date=CURRENT_TIMESTAMP,updated_by=? WHERE recode=?", [$user,$code]);
    re_query($db, "UPDATE bl_master SET active_status='N',doc_status='ยกเลิก',created_date=created_date,
        updated_date=CURRENT_TIMESTAMP,updated_by=? WHERE blcode=?", [$user,$code]);
    re_query($db, "UPDATE somaster s JOIN (SELECT DISTINCT socode FROM bl_detail WHERE blcode=?) x ON x.socode=s.socode
        SET s.doc_status=IF(EXISTS (SELECT 1 FROM sodetail l WHERE l.socode=s.socode AND l.qty>COALESCE(l.delamount,0)),
            'รอจัดเตรียมสินค้า','รอออกใบวางบิล'),
            s.created_date=s.created_date,s.updated_date=CURRENT_TIMESTAMP,s.updated_by=?
        WHERE s.active_status='Y' AND s.doc_status=?", [$code,$user,CASH_PAID_SO]);
}
