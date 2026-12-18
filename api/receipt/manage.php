<?php
ob_start();
require_once dirname(__DIR__) . '/onload.php';
require_once dirname(__DIR__) . '/common/fnc-code.php';
require_once dirname(__DIR__) . '/common/permission.php';
require_once __DIR__ . '/workflow.php';
require_once __DIR__ . '/cash.php';

$conn = (new DbConnect)->connect();
$user = $token->userid;
$saved = [];
header('Content-Type: application/json; charset=utf-8');
try {
    $method = $_SERVER['REQUEST_METHOD'];
    $code = trim($_GET['code'] ?? '');
    if ($method === 'DELETE') assert_permission($conn, $token, 'receipt', 'delete');
    $conn->beginTransaction();
    if ($method === 'POST') {
        $input = json_decode($_POST['payload'] ?? '', true);
        $cash = ($input['header']['receipt_type'] ?? '') === 'cash';
        // ใบเสร็จจากใบวางบิลต้องแนบไฟล์ ส่วนบิลเงินสดแนบหรือไม่แนบก็ได้
        $fileCount = (int)($_POST['file_count'] ?? 0);
        $uploads = $cash && $fileCount === 0 && empty($_FILES['files']) ? [] : re_uploads($_FILES['files'] ?? [], $fileCount);
        $header = $input['header'] ?? [];
        $detail = $input['detail'] ?? [];
        if (!$detail || empty($header['cuscode']) || empty($header['redate'])) {
            throw new RuntimeException('กรุณาระบุลูกค้า วันที่ และเลือก' . ($cash ? 'ใบส่งของ' : 'ใบวางบิล'));
        }
        $code = document_number($conn, 'recode', true);
        if ($cash) {
            re_create_cash($conn, $code, $header, $detail, $user);
        } else {
            usort($detail, function ($a,$b) { return strcmp($a['blcode'],$b['blcode']); });
            $bills = [];
            $gross = $discount = 0;
            foreach ($detail as $line) {
                $bill = $line['blcode'];
                $row = re_query($conn, 'SELECT cuscode,active_status,doc_status,total_price,discount FROM bl_master WHERE blcode=? FOR UPDATE', [$bill])->fetch(PDO::FETCH_ASSOC);
                if (!$row || isset($bills[$bill]) || $row['cuscode'] !== $header['cuscode'] ||
                    $row['active_status'] !== 'Y' || $row['doc_status'] !== 'รอออกใบเสร็จรับเงิน' ||
                    re_query($conn, "SELECT r.recode FROM receipt_detail rd JOIN receipt r ON r.recode=rd.recode
                        WHERE rd.blcode=? AND r.active_status='Y' AND r.doc_status<>'ยกเลิก' LIMIT 1 FOR UPDATE", [$bill])->fetchColumn()) {
                    throw new RuntimeException("ใบวางบิล $bill ไม่พร้อมออกใบเสร็จ กรุณาเลือกรายการใหม่");
                }
                if (abs($row['total_price'] - $line['total_price']) > 0.0005 ||
                    abs($row['discount'] - ($line['discount'] ?? 0)) > 0.0005) {
                    throw new RuntimeException('ยอดใบวางบิลเปลี่ยนแปลง กรุณาโหลดข้อมูลใหม่ก่อนออกใบเสร็จ');
                }
                $bills[$bill] = $row;
                $gross += $row['total_price'];
                $discount += $row['discount'];
            }
            re_query($conn, 'INSERT INTO receipt
                (recode,redate,cuscode,total_price,total_discount,grand_total_price,total_paid,remark,created_by,updated_by)
                VALUES (?,?,?,?,?,?,0,?,?,?)', [$code,$header['redate'],$header['cuscode'],round($gross,2),
                    round($discount,2),round($gross-$discount,2),$header['remark'] ?? '',$user,$user]);
            foreach ($bills as $bill => $row) {
                re_query($conn, 'INSERT INTO receipt_detail (recode,blcode,total_price,discount,grand_total_price)
                    VALUES (?,?,?,?,?)', [$code,$bill,$row['total_price'],$row['discount'],round($row['total_price']-$row['discount'],2)]);
                re_query($conn, "UPDATE bl_master SET doc_status='ออกใบเสร็จแล้ว',created_date=created_date,
                    updated_date=CURRENT_TIMESTAMP,updated_by=? WHERE blcode=?", [$user,$bill]);
                re_query($conn, "UPDATE somaster s JOIN bl_detail d ON d.socode=s.socode
                    JOIN dnmaster dn ON dn.dncode=d.dncode AND dn.cuscode=s.cuscode
                    SET s.doc_status='รอชำระเงิน',s.created_date=s.created_date,s.updated_date=CURRENT_TIMESTAMP,s.updated_by=?
                    WHERE d.blcode=? AND s.active_status='Y' AND s.doc_status<>'ยกเลิก'", [$user,$bill]);
            }
        }
        if ($uploads || !$cash) re_store_files($conn,$code,$uploads,$user,$saved);
        $result = ['data'=>['code'=>$code,'document_code'=>$code]];
    } elseif ($method === 'PUT') {
        $header = json_decode(file_get_contents('php://input'),true)['header'] ?? [];
        $code = $header['recode'] ?? '';
        re_lock_active($conn,$code);
        re_query($conn, 'UPDATE receipt SET redate=?,remark=?,created_date=created_date,
            updated_date=CURRENT_TIMESTAMP,updated_by=? WHERE recode=?',
            [$header['redate'],$header['remark'] ?? '',$user,$code]);
        if (re_is_cash($conn,$code)) re_update_cash($conn,$code,$header['redate'],$user);
        $result = ['data'=>['code'=>$code]];
    } elseif ($method === 'DELETE') {
        if (re_is_cash($conn,$code)) re_cancel_cash($conn,$code,$user);
        else re_cancel($conn,$code,$user);
        $result = ['status'=>1];
    } elseif ($method === 'GET') {
        $header = re_query($conn, "SELECT c.*,a.*,a.total_discount AS discount,
            CONCAT_WS(' ',u.firstname,u.lastname) AS created_by,
            COALESCE(NULLIF(TRIM(CONCAT_WS(' ',u2.firstname,u2.lastname)),''),a.updated_by) AS updated_by
            FROM receipt a LEFT JOIN customer c ON a.cuscode=c.cuscode
            LEFT JOIN user u ON a.created_by=u.code LEFT JOIN user u2 ON a.updated_by=u2.code
            WHERE a.recode=?", [$code])->fetch(PDO::FETCH_ASSOC);
        if (!$header) throw new RuntimeException('ไม่พบใบเสร็จรับเงิน');
        $actor = prevail_current_user($conn,$token);
        $header['can_cancel'] = !empty(role_permission($conn,$actor['type'])['receipt']['delete']);
        $header['is_cash'] = re_is_cash($conn,$code);
        $detail = $header['is_cash'] ? re_cash_detail($conn,$code) : re_query($conn,'SELECT blcode,recode,total_price,discount,grand_total_price FROM receipt_detail WHERE recode=?',[$code])->fetchAll(PDO::FETCH_ASSOC);
        $payment = re_query($conn,'SELECT code,paydate,recode,paid_amount,payment_type,bank_code,bank_name,reference_no,branch,remark FROM receipt_payment WHERE recode=?',[$code])->fetchAll(PDO::FETCH_ASSOC);
        $items = re_items($conn,$code);
        $header['has_payment'] = !empty($payment) || (float)$header['total_paid'] != 0;
        $result = ['status'=>1,'data'=>compact('header','detail','payment','items')];
    } else {
        throw new RuntimeException('คำสั่งไม่ถูกต้อง');
    }
    if (!$conn->commit()) throw new RuntimeException('บันทึกใบเสร็จไม่สำเร็จ');
    $saved = [];
    http_response_code(200);
    echo json_encode($result);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    foreach ($saved as $path) if (is_file($path)) unlink($path);
    http_response_code(400);
    echo json_encode(['status'=>0,'message'=>$e->getMessage()]);
}
