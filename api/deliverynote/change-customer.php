<?php
require_once dirname(__DIR__) . '/onload.php';
require_once dirname(__DIR__) . '/common/permission.php';
require_once __DIR__ . '/customer-transfer.php';

header('Content-Type: application/json; charset=utf-8');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') prevail_fail('Method not allowed', 405);
$db = (new DbConnect)->connect();
$user = prevail_current_user($db, $token);
$permissions = role_permission($db, $user['type']);
if (empty($permissions['delivery-note']['edit']) || empty($permissions['sales-order']['edit'])) {
    $missing = [];
    if (empty($permissions['delivery-note']['edit'])) $missing[] = 'ใบส่งของ';
    if (empty($permissions['sales-order']['edit'])) $missing[] = 'ใบขายสินค้า';
    prevail_fail('ยังเปลี่ยนลูกค้าไม่ได้ กรุณาให้ผู้ดูแลตรวจสอบสิทธิ์แก้ไขเมนู'.implode(' และ ', $missing), 403);
}
$input = prevail_json_body();
$action = $input['action'] ?? '';
$code = trim((string)($input['code'] ?? ''));
$target = trim((string)($input['customer'] ?? ''));
$mode = $input['mode'] ?? 'keep';
if (!$code || !in_array($action, ['preview','save'], true)) prevail_fail('กรุณาระบุใบส่งสินค้าและการทำรายการ');
try {
    $db->beginTransaction();
    $plan = dn_transfer_plan($db, $code, $target, $mode);
    if (empty($plan['blocked'])) {
        if (!$db->query("SHOW TABLES LIKE 'delivery_customer_change'")->fetchColumn()) {
            throw new RuntimeException('ยังไม่มีตารางประวัติการเปลี่ยนลูกค้า กรุณาให้ผู้ดูแลรันไฟล์ 2026-12-15_delivery_customer_change.sql ก่อนใช้งาน');
        }
        if ($action === 'save') {
            dn_transfer_save($db, $plan, (string)($input['revision'] ?? ''), (int)$user['code']);
            $plan = ['saved'=>true, 'printed'=>$plan['printed']];
        }
    }
    $db->commit();
    prevail_ok($plan);
} catch (Throwable $error) {
    if ($db->inTransaction()) $db->rollBack();
    if ($error instanceof PDOException || !($error instanceof Exception)) {
        error_log('Delivery customer change: '.$error->getMessage());
        prevail_fail('ตรวจสอบหรือบันทึกการเปลี่ยนลูกค้าไม่สำเร็จ กรุณาโหลดเอกสารใหม่แล้วลองอีกครั้ง', 500);
    }
    prevail_fail($error->getMessage());
}
