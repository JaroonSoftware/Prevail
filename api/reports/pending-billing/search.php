<?php
/* ============================================================================
   รายงานลูกค้ารอออกใบวางบิล
   GET  ?action=months            -> 12 เดือนล่าสุด: จำนวนใบ + ยอดรอวางบิลต่อเดือน (ไว้แสดงที่ checkbox)
   POST { months:[YYYY-MM], cuscode?, county_code? } -> รายการเอกสารรอวางบิล (ใบส่งของ + ใบขายข้อมูลเก่า)
   รอวางบิล = ไม่ยกเลิก และยังไม่อยู่ในใบวางบิลที่ใช้งานอยู่ · ยอด = ยอดหลังหักส่วนลด
   ============================================================================ */
ob_start();
include_once(dirname(__FILE__, 2) . "/../onload.php");
require_once dirname(__DIR__, 2) . '/common/sale-type.php';
http_response_code(400);
$db = new DbConnect;
$conn = $db->connect();

/* $mode: pending = ยังไม่วางบิล · billed = ออกใบวางบิลแล้ว · all = ทั้งหมด */
function pb_mode($v): string
{
    return in_array($v, array('pending', 'billed', 'all'), true) ? $v : 'pending';
}

function pb_union(PDO $conn, string $mode = 'pending'): string
{
    $activeBill = "bm.active_status = 'Y' AND COALESCE(bm.doc_status,'') <> 'ยกเลิก'";
    /* บิลเงินสดไม่ต้องวางบิล จึงไม่นับในรายงานนี้ */
    $saleType = dn_sale_type_filter($conn, 'a', 'credit');
    /* ใบวางบิลที่ใช้งานอยู่ของเอกสารนี้ (ถ้ามี) */
    $blOf = function ($col) use ($activeBill) {
        return "(SELECT MAX(bd.blcode) FROM bl_detail bd INNER JOIN bl_master bm ON bm.blcode = bd.blcode
                 WHERE bd.dncode = $col AND $activeBill)";
    };
    /* ยอดคำนวณจากรายการสินค้าในใบส่งของจริง (ไม่ใช้ยอดหัวเอกสาร ที่ใบเก่าบางใบอาจไม่ได้อัปเดต)
       ยอดสุทธิ = (ราคารวม - ส่วนลด) + VAT ตามอัตราสินค้า — ตรงกับรายงานยอดขาย */
    $sql = "SELECT a.dncode AS doc_no, a.dndate AS doc_date, a.cuscode,
                   CASE WHEN t.sub > 0
                        THEN (t.sub - IFNULL(a.discount,0)) * (t.sub_vat / t.sub)
                        ELSE 0 END AS amount,
                   0 AS legacy, " . $blOf('a.dncode') . " AS blcode
            FROM dnmaster a
            JOIN (SELECT d.dncode, SUM(IFNULL(d.qty,0) * IFNULL(d.price,0)) AS sub,
                         SUM(IFNULL(d.qty,0) * IFNULL(d.price,0) * (1 + IFNULL(i.vat,0) / 100)) AS sub_vat
                  FROM dndetail d LEFT JOIN items i ON i.stcode = d.stcode
                  GROUP BY d.dncode) t ON t.dncode = a.dncode
            WHERE COALESCE(a.doc_status,'') <> 'ยกเลิก' $saleType";
    $hasLegacy = (bool)$conn->query("SHOW TABLES LIKE 'legacy_sales'")->fetch();
    if ($hasLegacy) {
        $sql .= " UNION ALL
            SELECT l.doc_no, COALESCE(l.doc_date, DATE(l.created_date)) AS doc_date, l.cuscode, l.total AS amount, 1 AS legacy, /* AI อ่านวันที่ไม่ได้ -> ใช้วันที่นำเข้า */
                   " . $blOf('l.doc_no') . " AS blcode
            FROM legacy_sales l
            WHERE l.active_status = 'Y'";
    }
    $filter = $mode === 'pending' ? 'WHERE u.blcode IS NULL' : ($mode === 'billed' ? 'WHERE u.blcode IS NOT NULL' : '');
    return "SELECT * FROM ($sql) u $filter";
}

try {
    $mode = pb_mode($_GET['mode'] ?? null);
    if ($_SERVER["REQUEST_METHOD"] == "GET" && ($_GET['action'] ?? '') === 'months') {
        /* ?year=YYYY (ค.ศ.) -> เดือน ม.ค. ถึงเดือนปัจจุบัน (ปีที่ยังไม่ถึงเดือนไหน ไม่ส่งเดือนนั้น)
           years = ปีที่เลือกได้ (ปีที่มีใบค้างเก่าสุด ถึงปีปัจจุบัน) พร้อมจำนวนใบค้างต่อปี */
        $curY = (int)date('Y'); $curM = (int)date('n');
        $year = (int)($_GET['year'] ?? $curY);
        if ($year < 2000 || $year > $curY) $year = $curY;
        $st = $conn->prepare("SELECT MONTH(p.doc_date) AS m, COUNT(*) AS docs, SUM(p.amount) AS amount
                              FROM (" . pb_union($conn, $mode) . ") p WHERE YEAR(p.doc_date) = :y GROUP BY m");
        $st->execute(array('y' => $year));
        $byMonth = array();
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) $byMonth[(int)$r['m']] = $r;
        $last = $year === $curY ? $curM : 12;
        $months = array();
        for ($m = 1; $m <= $last; $m++) {
            $months[] = array('ym' => sprintf('%04d-%02d', $year, $m), 'docs' => (int)($byMonth[$m]['docs'] ?? 0), 'amount' => (float)($byMonth[$m]['amount'] ?? 0));
        }
        $yr = $conn->query("SELECT YEAR(p.doc_date) AS y, COUNT(*) AS docs FROM (" . pb_union($conn, $mode) . ") p
                            WHERE p.doc_date IS NOT NULL AND YEAR(p.doc_date) <= $curY GROUP BY y")->fetchAll(PDO::FETCH_ASSOC);
        $years = array();
        foreach ($yr as $r) $years[(int)$r['y']] = (int)$r['docs'];
        $minY = $years ? min(min(array_keys($years)), $curY - 1) : $curY - 1;
        $yearList = array();
        for ($y = $curY; $y >= $minY; $y--) $yearList[] = array('year' => $y, 'docs' => $years[$y] ?? 0);
        http_response_code(200);
        echo json_encode(array('status' => 1, 'data' => array('year' => $year, 'months' => $months, 'years' => $yearList)));
    } else if ($_SERVER["REQUEST_METHOD"] == "POST") {
        $body = json_decode(file_get_contents("php://input"), true) ?: array();
        $mode = pb_mode($body['mode'] ?? null);
        $months = array_values(array_filter((array)($body['months'] ?? array()), function ($m) {
            return is_string($m) && (preg_match('/^\d{4}-\d{2}$/', $m) || $m === 'older');
        }));
        if (!$months) throw new Exception('กรุณาติ๊กเลือกอย่างน้อย 1 เดือน');
        $params = array();
        $conds = array();
        foreach ($months as $i => $m) {
            if ($m === 'older') {
                $conds[] = "p.doc_date < :older";
                $params['older'] = date('Y-m-01', strtotime('-11 months', strtotime(date('Y-m-01'))));
            } else {
                $conds[] = "DATE_FORMAT(p.doc_date,'%Y-%m') = :m$i";
                $params["m$i"] = $m;
            }
        }
        $where = "(" . implode(" OR ", $conds) . ")";
        if (!empty($body['cuscode'])) { $where .= " AND p.cuscode = :cus"; $params['cus'] = (string)$body['cuscode']; }
        if (!empty($body['county_code'])) { $where .= " AND c.county_code = :county"; $params['county'] = (string)$body['county_code']; }
        $st = $conn->prepare("SELECT p.doc_no, p.doc_date, DATE_FORMAT(p.doc_date,'%Y-%m') AS ym, p.cuscode, p.amount, p.legacy, p.blcode,
                                     TRIM(CONCAT(IFNULL(c.prename,''),' ',IFNULL(c.cusname,''))) AS cusname,
                                     c.credit_day, ct.county_name, DATEDIFF(CURDATE(), p.doc_date) AS age_days
                              FROM (" . pb_union($conn, $mode) . ") p
                              LEFT JOIN customer c ON c.cuscode = p.cuscode
                              LEFT JOIN county ct ON ct.county_code = c.county_code
                              WHERE $where
                              ORDER BY p.cuscode, p.doc_date, p.doc_no");
        $st->execute($params);
        http_response_code(200);
        echo json_encode(array('status' => 1, 'data' => $st->fetchAll(PDO::FETCH_ASSOC)));
    } else {
        throw new Exception('request method fail.');
    }
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
} finally {
    $conn = null;
}
ob_end_flush();
exit;
