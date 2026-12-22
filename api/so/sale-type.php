<?php
/* เปลี่ยนประเภทการขายของใบขายที่บันทึกแล้ว: POST {socode, sale_type} */
require_once dirname(__DIR__) . '/onload.php';
require_once dirname(__DIR__) . '/common/permission.php';
require_once dirname(__DIR__) . '/common/sale-type.php';

header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') prevail_fail('Method not allowed', 405);
$db = (new DbConnect)->connect();
$user = prevail_current_user($db, $token);
if (empty(role_permission($db, $user['type'])['sales-order']['edit'])) prevail_fail('ไม่มีสิทธิ์แก้ไขใบขายสินค้า', 403);
$input = prevail_json_body();
$socode = trim((string)($input['socode'] ?? ''));
try {
    $type = sale_type_value($input['sale_type'] ?? null);
    $db->beginTransaction();
    $st = $db->prepare('SELECT active_status FROM somaster WHERE socode = ? FOR UPDATE');
    $st->execute(array($socode));
    if ($st->fetchColumn() !== 'Y') throw new Exception('ไม่พบใบขายสินค้า หรือใบขายถูกยกเลิกแล้ว');
    so_save_sale_type($db, $socode, $type, false);
    $db->prepare('UPDATE somaster SET created_date = created_date, updated_date = CURRENT_TIMESTAMP, updated_by = ? WHERE socode = ?')
       ->execute(array($user['code'], $socode));
    $db->commit();
    prevail_ok(array('status' => 1, 'data' => array('sale_type' => $type)));
} catch (Throwable $error) {
    if ($db->inTransaction()) $db->rollBack();
    if ($error instanceof PDOException) {
        error_log('Sale type change: ' . $error->getMessage());
        prevail_fail('เปลี่ยนประเภทการขายไม่สำเร็จ กรุณาลองอีกครั้ง', 500);
    }
    prevail_fail($error->getMessage());
}
