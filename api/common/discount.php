<?php
/* ============================================================================
   ใบขายสินค้าให้เปอร์เซ็นต์ตั้งต้น ใบส่งของปรับเปอร์เซ็นต์ได้แยกแต่ละใบ
     ใบส่งของ : discount = ยอดก่อน VAT ของใบส่งของ (sum qty*price) x % ของใบส่งของ
     ใบวางบิล : discount = ผลรวม discount ของใบส่งของในบิล
   ตรวจสอบคอลัมน์ส่วนลดก่อนใช้งาน หากไม่มีจะบันทึกได้เฉพาะใบส่งของที่ไม่มีส่วนลด
   ============================================================================ */
const SO_DISCOUNT_CHOICES = array(0, 3, 5);

function so_discount_ready(PDO $conn): bool
{
    static $ready = null;
    if ($ready === null) {
        $ready = (bool)$conn->query("SHOW COLUMNS FROM somaster LIKE 'discount_pct'")->fetch()
            && (bool)$conn->query("SHOW COLUMNS FROM dnmaster LIKE 'discount_pct'")->fetch()
            && (bool)$conn->query("SHOW COLUMNS FROM dnmaster LIKE 'discount'")->fetch();
    }
    return $ready;
}

/** ตรวจค่าส่วนลดจากหน้าเว็บ คืน 0/3/5 */
function so_discount_value($value): float
{
    $v = ($value === null || $value === '') ? 0.0 : (float)$value;
    foreach (SO_DISCOUNT_CHOICES as $c) if (abs($v - $c) < 0.0001) return (float)$c;
    throw new Exception('ส่วนลดรวมเลือกได้เฉพาะ 3% หรือ 5%');
}

/** ใบขายนี้ออกใบส่งของ (ที่ยังไม่ยกเลิก) แล้วหรือยัง */
function so_has_delivery_note(PDO $conn, string $socode): bool
{
    $st = $conn->prepare("SELECT COUNT(*) FROM dnmaster m
        WHERE COALESCE(m.doc_status, '') <> 'ยกเลิก'
          AND (m.dncode = :s OR EXISTS (SELECT 1 FROM dndetail d WHERE d.dncode = m.dncode AND d.socode = :s2))");
    $st->execute(array('s' => $socode, 's2' => $socode));
    return (int)$st->fetchColumn() > 0;
}

/** บันทึก % ส่วนลดของใบขาย — ถ้าออกใบส่งของแล้ว ห้ามเปลี่ยน */
function so_save_discount(PDO $conn, string $socode, $value, bool $isNew): void
{
    if (!so_discount_ready($conn)) return;
    $pct = so_discount_value($value);
    if (!$isNew) {
        $st = $conn->prepare("SELECT discount_pct FROM somaster WHERE socode = :s");
        $st->execute(array('s' => $socode));
        $old = (float)$st->fetchColumn();
        if (abs($old - $pct) < 0.0001) return;
        if (so_has_delivery_note($conn, $socode)) {
            throw new Exception("แก้ส่วนลดไม่ได้: ใบขายสินค้า $socode ออกใบส่งของแล้ว");
        }
    }
    $conn->prepare("UPDATE somaster SET discount_pct = :p WHERE socode = :s")->execute(array('p' => $pct, 's' => $socode));
}

function dn_discount_value($value): float
{
    if (!is_numeric($value) || !is_finite((float)$value) || $value < 0 || $value > 100
        || round((float)$value, 2) !== (float)$value) {
        throw new Exception('กรุณากรอกส่วนลด 0–100% ทศนิยมไม่เกิน 2 ตำแหน่ง');
    }
    return (float)$value;
}

function dn_apply_discount(PDO $conn, string $dncode, $percent): void
{
    if (!so_discount_ready($conn)) {
        if ($percent !== null && dn_discount_value($percent) > 0) {
            throw new Exception('ฐานข้อมูลยังไม่รองรับส่วนลดใบส่งของ');
        }
        return;
    }
    if ($percent === null) {
        // Older clients creating a DN omit the rate.
        $st = $conn->prepare("SELECT COALESCE(MAX(s.discount_pct), 0) FROM dndetail d JOIN somaster s ON s.socode = d.socode WHERE d.dncode = :d");
        $st->execute(array('d' => $dncode));
        $percent = $st->fetchColumn();
    }
    $pct = dn_discount_value($percent);
    $st = $conn->prepare("UPDATE dnmaster m CROSS JOIN (
        SELECT COALESCE(SUM(qty * price), 0) AS subtotal FROM dndetail WHERE dncode = :detail
    ) t SET m.total_price = t.subtotal, m.discount_pct = :pct,
        m.discount = ROUND(t.subtotal * CAST(:rate AS DECIMAL(5,2)) / 100, 2)
        WHERE m.dncode = :dn");
    $st->execute(['detail' => $dncode, 'pct' => $pct, 'rate' => $pct, 'dn' => $dncode]);
}

/** ส่วนลดของใบวางบิล = ผลรวมส่วนลดของใบส่งของในบิล (เรียกหลังบันทึก bl_detail) */
function bill_apply_discount(PDO $conn, string $blcode): void
{
    if (so_discount_ready($conn)) {
        $st = $conn->prepare("UPDATE bl_master SET discount = (
            SELECT COALESCE(SUM(m.discount), 0) FROM dnmaster m
            WHERE m.dncode IN (SELECT DISTINCT dncode FROM bl_detail WHERE blcode = :detail)
        ) WHERE blcode = :bill");
        $st->execute(array('detail' => $blcode, 'bill' => $blcode));
    }
    $st = $conn->prepare("UPDATE bl_master b CROSS JOIN (
        SELECT ROUND(COALESCE(SUM(qty * price), 0), 3) AS total FROM bl_detail WHERE blcode = :detail
    ) amounts SET b.total_price = amounts.total, b.grand_total_price = amounts.total - b.discount
    WHERE b.blcode = :bill");
    $st->execute(array('detail' => $blcode, 'bill' => $blcode));
}

/** Allocate the saved discount before report filters, including any rounding remainder. */
function dn_report_discount_join(PDO $conn): string
{
    if (!so_discount_ready($conn)) {
        return 'CROSS JOIN (SELECT 0 AS line_discount) allocation';
    }
    return "LEFT JOIN (
        SELECT dncode, code,
            ROUND(discount * running_amount / NULLIF(gross, 0), 2)
            - ROUND(discount * (running_amount - amount) / NULLIF(gross, 0), 2) AS line_discount
        FROM (
            SELECT d.dncode, d.code, m.discount, d.qty * d.price AS amount,
                SUM(d.qty * d.price) OVER (PARTITION BY d.dncode) AS gross,
                SUM(d.qty * d.price) OVER (
                    PARTITION BY d.dncode ORDER BY d.socode, d.code ROWS UNBOUNDED PRECEDING
                ) AS running_amount
            FROM dndetail d JOIN dnmaster m ON m.dncode = d.dncode
            WHERE m.discount > 0
        ) running_lines
    ) allocation ON allocation.dncode = b.dncode AND allocation.code = b.code";
}
