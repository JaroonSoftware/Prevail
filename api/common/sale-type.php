<?php
/* ============================================================================
   ประเภทการขาย ระบุที่ใบขายสินค้าที่เดียว (somaster.sale_type)
     credit = วางบิล   : ใบขาย -> ใบส่งของ -> ใบวางบิล -> ใบเสร็จรับเงิน
     cash   = บิลเงินสด : ใบขาย -> ใบส่งของ -> ใบเสร็จรับเงิน (เงินสด)
   ใบส่งของอ่านประเภทจากใบขายเสมอ จึงข้ามประเภทกันไม่ได้
   ยังไม่ได้รัน 2026-12-18_sales_order_sale_type.sql = ไม่กรองและไม่ล็อกประเภท (ทำงานแบบเดิม)
   ============================================================================ */
const SALE_TYPES = array('credit' => 'วางบิล (เครดิต)', 'cash' => 'บิลเงินสด');

function sale_type_ready(PDO $db): bool
{
    static $ready = null;
    if ($ready === null) $ready = (bool)$db->query("SHOW COLUMNS FROM somaster LIKE 'sale_type'")->fetch();
    return $ready;
}

function sale_type_value($value): string
{
    if (!is_string($value) || !isset(SALE_TYPES[$value])) throw new Exception('กรุณาเลือกประเภทการขาย: วางบิล หรือ บิลเงินสด');
    return $value;
}

/** SELECT ประเภทของใบขาย ใส่ต่อท้ายรายการคอลัมน์ */
function so_sale_type_column(PDO $db, string $alias): string
{
    return sale_type_ready($db) ? ", $alias.sale_type" : '';
}

/** เงื่อนไขประเภทของใบขาย $type ว่าง = ไม่กรอง */
function so_sale_type_filter(PDO $db, string $alias, $type): string
{
    if ($type === null || $type === '' || !sale_type_ready($db)) return '';
    return " AND $alias.sale_type = '" . sale_type_value($type) . "' ";
}

/** ใบส่งของ (alias) มาจากใบขายเงินสด */
function dn_is_cash_sql(string $alias): string
{
    return "EXISTS (SELECT 1 FROM dndetail std JOIN somaster sts ON sts.socode = std.socode
        WHERE std.dncode = $alias.dncode AND sts.sale_type = 'cash')";
}

function dn_sale_type_column(PDO $db, string $alias): string
{
    return sale_type_ready($db) ? ", IF(" . dn_is_cash_sql($alias) . ", 'cash', 'credit') AS sale_type" : '';
}

/** เงื่อนไขประเภทของใบส่งของ $type ว่าง = ไม่กรอง */
function dn_sale_type_filter(PDO $db, string $alias, $type): string
{
    if ($type === null || $type === '' || !sale_type_ready($db)) return '';
    return ' AND ' . (sale_type_value($type) === 'cash' ? '' : 'NOT ') . dn_is_cash_sql($alias) . ' ';
}

/** อ่านค่าล่าสุดและล็อกใบขายไว้ ไม่ให้เปลี่ยนประเภทระหว่างออกเอกสาร */
function dn_assert_sale_type(PDO $db, string $dncode, string $type): void
{
    if (!sale_type_ready($db)) return;
    $st = $db->prepare('SELECT s.sale_type FROM dndetail d JOIN somaster s ON s.socode = d.socode WHERE d.dncode = ? LOCK IN SHARE MODE');
    $st->execute(array($dncode));
    foreach (array_unique($st->fetchAll(PDO::FETCH_COLUMN)) as $actual) {
        if ($actual === $type) continue;
        throw new RuntimeException($type === 'cash'
            ? "ใบส่งของ $dncode เป็นประเภทวางบิล ออกบิลเงินสดไม่ได้"
            : "ใบส่งของ $dncode เป็นประเภทบิลเงินสด วางบิลไม่ได้ ให้ออกที่ใบเสร็จรับเงิน แท็บออกบิลเงินสด");
    }
}

/** บันทึกประเภทพร้อมใบขาย $value = null คือหน้าเว็บรุ่นเก่าไม่ได้ส่งมา ให้คงค่าเดิม */
function so_save_sale_type(PDO $db, string $socode, $value, bool $isNew): void
{
    if ($value === null) return;
    $type = sale_type_value($value);
    if (!sale_type_ready($db)) {
        if ($type === 'cash') throw new Exception('ยังเลือกบิลเงินสดไม่ได้ กรุณาให้ผู้ดูแลรันไฟล์ 2026-12-18_sales_order_sale_type.sql ก่อน');
        return;
    }
    $st = $db->prepare('SELECT sale_type FROM somaster WHERE socode = ? FOR UPDATE');
    $st->execute(array($socode));
    if ($st->fetchColumn() === $type) return;
    if ($isNew) {
        $db->prepare('UPDATE somaster SET sale_type = ? WHERE socode = ?')->execute(array($type, $socode));
        return;
    }
    so_change_sale_type($db, $socode, $type);
}

/** เปลี่ยนประเภทของใบขายเดิม ทำได้จนกว่าใบส่งของจะถูกวางบิลหรือออกบิลเงินสด */
function so_change_sale_type(PDO $db, string $socode, string $type): array
{
    /* ใบส่งของที่เพิ่มรายการจากใบขายอื่นไว้ ต้องเปลี่ยนทุกใบขายพร้อมกัน ไม่ให้ปนประเภท */
    $orders = array($socode);
    $notes = array();
    do {
        $count = count($orders);
        $in = implode(',', array_fill(0, $count, '?'));
        $db->prepare("SELECT socode FROM somaster WHERE socode IN ($in) ORDER BY socode FOR UPDATE")->execute($orders);
        $st = $db->prepare("SELECT DISTINCT m.dncode FROM dndetail d JOIN dnmaster m ON m.dncode = d.dncode
            WHERE d.socode IN ($in) AND COALESCE(m.doc_status, '') <> 'ยกเลิก'");
        $st->execute($orders);
        $notes = $st->fetchAll(PDO::FETCH_COLUMN);
        if (!$notes) break;
        $st = $db->prepare('SELECT DISTINCT socode FROM dndetail WHERE dncode IN (' . implode(',', array_fill(0, count($notes), '?')) . ')');
        $st->execute($notes);
        $orders = array_values(array_unique(array_merge($orders, $st->fetchAll(PDO::FETCH_COLUMN))));
    } while (count($orders) > $count);
    foreach ($notes as $note) {
        $st = $db->prepare("SELECT b.blcode FROM bl_detail d JOIN bl_master b ON b.blcode = d.blcode
            WHERE d.dncode = ? AND b.active_status = 'Y' AND COALESCE(b.doc_status, '') <> 'ยกเลิก' LIMIT 1 FOR UPDATE");
        $st->execute(array($note));
        if ($bill = $st->fetchColumn()) throw new Exception("เปลี่ยนประเภทไม่ได้: ใบส่งของ $note อยู่ในเอกสาร $bill แล้ว");
    }
    $in = implode(',', array_fill(0, count($orders), '?'));
    $db->prepare("UPDATE somaster SET sale_type = ?, created_date = created_date WHERE socode IN ($in)")
       ->execute(array_merge(array($type), $orders));
    return $orders;
}
