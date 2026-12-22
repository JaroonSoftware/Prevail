<?php
/**
 * ยอดของรายงานยอดขายตามลูกค้า ที่ไม่ได้มาจากรายการสินค้าในใบส่งของ
 * วันที่ = วันที่ของใบส่งของ/ใบขายข้อมูลเก่า (เดือน Statement) แบบเดียวกับรายงานลูกค้ารอออกใบวางบิล
 * ไม่ใช่วันที่ใบวางบิล เพราะของเดือนนี้มักวางบิลเดือนถัดไป
 */
function customer_report_filter(array $filter, string $date, string $cuscode): array
{
    $where = '';
    $params = [];
    if (!empty($filter['from']) && !empty($filter['to'])) {
        $where .= " AND $date BETWEEN ? AND ?";
        array_push($params, $filter['from'], $filter['to']);
    }
    foreach (['cuscode' => $cuscode, 'cusname' => 'c.cusname'] as $key => $column) {
        if (empty($filter[$key])) continue;
        $where .= " AND $column LIKE ?";
        $params[] = '%' . $filter[$key] . '%';
    }
    return [$where, $params];
}

function legacy_sales_ready(PDO $db): bool
{
    return (bool)$db->query("SHOW TABLES LIKE 'legacy_sales'")->fetch();
}

/** ใบขายข้อมูลเก่าที่นำเข้า ใช้รวมเป็นยอดขาย (มีแต่ยอดรวมต่อใบ ไม่มีรายการสินค้าและไม่แยก VAT) */
function customer_legacy_sales(PDO $db, array $filter): array
{
    [$where, $params] = customer_report_filter($filter, 'COALESCE(DATE(l.doc_date), DATE(l.created_date))', 'l.cuscode');
    if (!empty($filter['doc'])) {
        $where .= ' AND l.doc_no LIKE ?';
        $params[] = '%' . $filter['doc'] . '%';
    }
    $st = $db->prepare("SELECT l.doc_no AS socode, l.doc_no AS dncode,
            COALESCE(DATE(l.doc_date), DATE(l.created_date)) AS sodate, l.cuscode, c.cusname,
            0 AS qty, 0 AS price, 0 AS vat, l.total AS line_subtotal, 0 AS line_discount, l.total AS line_net_total, 1 AS legacy
        FROM legacy_sales l LEFT JOIN customer c ON c.cuscode = l.cuscode
        WHERE l.active_status = 'Y' $where ORDER BY l.cuscode, l.doc_no");
    $st->execute($params);
    return $st->fetchAll(PDO::FETCH_ASSOC);
}

/**
 * ยอดวางบิลและยอดจ่ายจริงแยกตามลูกค้า
 *   ยอดวางบิล  : ยอดล่าสุดของแต่ละใบในใบวางบิล/บิลเงินสดที่ไม่ยกเลิก หลังหักส่วนลด (แก้บิลแล้วยอดเปลี่ยนตาม)
 *   ยอดจ่ายจริง : เงินที่รับแล้วของใบชุดเดียวกัน ไม่ว่าจะรับเงินวันไหน
 *                ใบเสร็จที่รวมหลายบิล และบิลที่รวมหลายใบ แบ่งเงินตามสัดส่วนยอด
 */
function customer_billing_totals(PDO $db, array $filter, bool $hasLegacy, bool $hasDiscount): array
{
    $discount = $hasDiscount ? 'COALESCE(MAX(m.discount), 0)' : '0';
    $legacyDate = $hasLegacy ? 'l.doc_date' : 'NULL';
    $legacyJoin = $hasLegacy ? "LEFT JOIN (
            SELECT cuscode, doc_no, MAX(COALESCE(DATE(doc_date), DATE(created_date))) AS doc_date
            FROM legacy_sales WHERE active_status = 'Y' GROUP BY cuscode, doc_no
        ) l ON l.doc_no = x.dncode AND l.cuscode = x.cuscode" : '';
    $docs = "SELECT d.blcode, d.dncode, b.cuscode, b.bldate, MAX(m.dndate) AS dndate,
            SUM(COALESCE(d.qty,0) * COALESCE(d.price,0)) - $discount AS amount
        FROM bl_master b
        JOIN bl_detail d ON d.blcode = b.blcode
        LEFT JOIN dnmaster m ON m.dncode = d.dncode
        WHERE COALESCE(b.active_status,'Y') <> 'N' AND COALESCE(b.doc_status,'') <> 'ยกเลิก'
        GROUP BY d.blcode, d.dncode, b.cuscode, b.bldate";
    [$where, $params] = customer_report_filter($filter, 'y.doc_date', 'y.cuscode');
    $st = $db->prepare("SELECT y.cuscode, c.cusname, COUNT(*) AS doc_count,
            ROUND(SUM(y.amount), 2) AS billed_total,
            ROUND(SUM(CASE WHEN s.total = 0 THEN COALESCE(p.paid,0) / s.docs
                ELSE COALESCE(p.paid,0) * y.amount / s.total END), 2) AS paid_total
        FROM (SELECT x.blcode, x.cuscode, x.amount, COALESCE(DATE(x.dndate), $legacyDate, DATE(x.bldate)) AS doc_date
            FROM ($docs) x $legacyJoin) y
        JOIN (SELECT z.blcode, SUM(z.amount) AS total, COUNT(*) AS docs FROM ($docs) z GROUP BY z.blcode) s ON s.blcode = y.blcode
        LEFT JOIN customer c ON c.cuscode = y.cuscode
        LEFT JOIN (
            SELECT d.blcode, SUM(CASE WHEN t.total = 0 THEN r.total_paid * 1.0 / t.bills
                ELSE r.total_paid * d.grand_total_price / t.total END) AS paid
            FROM receipt r
            JOIN receipt_detail d ON d.recode = r.recode
            JOIN (SELECT recode, SUM(grand_total_price) AS total, COUNT(*) AS bills FROM receipt_detail GROUP BY recode) t ON t.recode = r.recode
            WHERE r.active_status = 'Y' AND r.doc_status <> 'ยกเลิก' AND r.total_paid <> 0
            GROUP BY d.blcode
        ) p ON p.blcode = y.blcode
        WHERE 1 = 1 $where
        GROUP BY y.cuscode, c.cusname ORDER BY y.cuscode");
    $st->execute($params);
    return $st->fetchAll(PDO::FETCH_ASSOC);
}
