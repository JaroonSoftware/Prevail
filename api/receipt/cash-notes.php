<?php
/* ใบส่งของที่ออกบิลเงินสดได้ ของลูกค้าที่เลือก: GET ?cuscode= */
ob_start();
require_once dirname(__DIR__) . '/onload.php';
require_once __DIR__ . '/cash.php';
header('Content-Type: application/json; charset=utf-8');
try {
    $cuscode = trim((string)($_GET['cuscode'] ?? ''));
    if ($cuscode === '') throw new RuntimeException('กรุณาเลือกลูกค้าก่อน');
    $data = re_cash_notes((new DbConnect)->connect(), $cuscode);
    http_response_code(200);
    echo json_encode(['data' => $data]);
} catch (Throwable $e) {
    http_response_code(400);
    echo json_encode(['status' => 0, 'message' => $e->getMessage()]);
}
