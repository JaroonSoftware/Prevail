<?php
ob_start();
include_once dirname(__DIR__) . '/onload.php';
require_once dirname(__DIR__) . '/common/permission.php';
require_once dirname(__DIR__) . '/common/catalog-overview.php';
$conn = (new DbConnect)->connect();
try {
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') throw new InvalidArgumentException('request method fail.');
    assert_permission($conn, $token, 'catalog', 'view');
    $customer = trim((string)($_GET['cuscode'] ?? ''));
    if ($customer === '') {
        $data = catalog_overview($conn);
    } else {
        $date = catalog_date($_GET['date'] ?? null);
        if ($date === null) throw new InvalidArgumentException('กรุณาระบุวันที่');
        $data = catalog_overview_prices($conn, $customer, $date);
    }
    http_response_code(200);
    echo json_encode(['status' => 1, 'data' => $data]);
} catch (Throwable $e) {
    $known = $e instanceof InvalidArgumentException;
    if (!$known) error_log('[catalog/overview] ' . $e->getMessage());
    http_response_code($known ? 400 : 500);
    echo json_encode(['status' => 0, 'message' => $known ? $e->getMessage() : 'โหลดภาพรวมแคตตาล็อกไม่สำเร็จ กรุณาลองใหม่']);
}
$conn = null;
ob_end_flush();
