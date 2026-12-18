<?php
// Read-only sales history, using the same delivery-note source as existing sales reports.
include_once(dirname(__FILE__, 3) . '/onload.php');
require_once __DIR__ . '/query.php';
header('Content-Type: application/json; charset=utf-8');
try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        http_response_code(405);
        echo json_encode(['message' => 'Method not allowed']);
        exit;
    }
    $input = json_decode(file_get_contents('php://input'), true);
    $conn = (new DbConnect)->connect();
    [$sql, $params] = sales_history_query($conn, $input);
    $stmt = $conn->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    if (count($rows) > SALES_HISTORY_ROW_LIMIT) {
        http_response_code(422);
        echo json_encode(['message' => sales_history_too_many_message()], JSON_UNESCAPED_UNICODE);
        exit;
    }
    echo json_encode(['data' => $rows, 'generated_at' => date('c')], JSON_UNESCAPED_UNICODE);
} catch (InvalidArgumentException $e) {
    http_response_code(422);
    echo json_encode(['message' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    error_log('Sales history report: ' . $e->getMessage());
    echo json_encode(['message' => 'โหลดรายงานไม่สำเร็จ กรุณาลองใหม่'], JSON_UNESCAPED_UNICODE);
}
