<?php
ob_start();
include_once(dirname(__FILE__, 2) . "/../onload.php");
http_response_code(400);

$db = new DbConnect;
$conn = $db->connect();
require_once dirname(__DIR__, 2) . '/common/discount.php';
require_once __DIR__ . '/billing.php';
$discountJoin = dn_report_discount_join($conn);


if ($_SERVER["REQUEST_METHOD"] == "POST") {
    $rest_json = file_get_contents("php://input");
    $_POST = json_decode($rest_json, true);

    extract($_POST, EXTR_OVERWRITE, "_");
    $billingFilter = array("from" => $sodate_form ?? "", "to" => $sodate_to ?? "", "cuscode" => $cuscode ?? "", "cusname" => $cusname ?? "", "doc" => $socode ?? "");
    $byItem = !empty($stcode) || !empty($stname); // ใบขายข้อมูลเก่าไม่มีรายการสินค้า

    // รายงานยอดขายตามลูกค้า: ใช้ข้อมูล "ใบส่งของ" (dnmaster/dndetail) + ใบขายข้อมูลเก่าที่นำเข้า · วันที่ = วันที่ใบส่งของ (เมนูบัญชี)
    $socode = !empty($socode) ? "and (a.dncode like '%$socode%' or b.socode like '%$socode%')" : "";
    $cuscode = !empty($cuscode) ? "and c.cuscode like '%$cuscode%'" : "";
    $cusname = !empty($cusname) ? "and c.cusname like '%$cusname%'" : "";
    $stcode = !empty($stcode) ? "and b.stcode like '%$stcode%'" : "";
    $stname = !empty($stname) ? "and i.stname like '%$stname%'" : "";
    $sodate = "";

    if (!empty($sodate_form) && !empty($sodate_to)) {
        $sodate = "and date_format(a.dndate, '%Y-%m-%d') >= '$sodate_form' and date_format(a.dndate, '%Y-%m-%d') <= '$sodate_to'";
    }

    try {
        $sql = "
        SELECT
            IFNULL(b.socode, a.dncode) AS socode,
            a.dncode,
            a.dndate AS sodate,
            a.cuscode,
            c.cusname,
            b.stcode,
            i.stname,
            b.qty,
            b.price,
            b.unit,
            IFNULL(i.vat, 0) AS vat,
            a.remark,
            a.dndate AS deldate,
            (IFNULL(b.qty, 0) * IFNULL(b.price, 0)) AS line_subtotal,
            COALESCE(allocation.line_discount,0) AS line_discount,
            ((IFNULL(b.qty, 0) * IFNULL(b.price, 0)) - COALESCE(allocation.line_discount,0)) * (1 + (IFNULL(i.vat, 0) / 100)) AS line_net_total
        FROM dnmaster a
        LEFT JOIN dndetail b ON a.dncode = b.dncode
        $discountJoin
        LEFT JOIN items i ON b.stcode = i.stcode
        LEFT JOIN customer c ON a.cuscode = c.cuscode
        WHERE a.doc_status != 'ยกเลิก'
        $socode
        $cuscode
        $cusname
        $stcode
        $stname
        $sodate
        ORDER BY i.stname ASC, b.stcode ASC, a.dndate ASC, a.dncode ASC;";

        $stmt = $conn->prepare($sql);
        $stmt->execute();
        $res = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $hasLegacy = legacy_sales_ready($conn);
        if ($hasLegacy && !$byItem) $res = array_merge($res, customer_legacy_sales($conn, $billingFilter));
        $billing = customer_billing_totals($conn, $billingFilter, $hasLegacy, so_discount_ready($conn));

        http_response_code(200);
        echo json_encode(array("data" => $res, "billing" => $billing));
    } catch (mysqli_sql_exception $e) {
        http_response_code(400);
        echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
    } catch (Exception $e) {
        http_response_code(400);
        echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
    } finally {
        $conn = null;
    }
} else {
    http_response_code(400);
    echo json_encode(array('status' => '0', 'message' => 'request method fail.'));
}

ob_end_flush();
exit;
?>