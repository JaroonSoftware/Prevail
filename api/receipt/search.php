<?php
require_once dirname(__DIR__) . '/onload.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
try {
    $conn = (new DbConnect)->connect();
    $input = json_decode(file_get_contents('php://input'), true) ?: [];
    $filters = ['all'=>'1=1','cancelled'=>"a.doc_status='ยกเลิก' OR a.active_status='N'",
        'active'=>"a.active_status='Y' AND a.doc_status<>'ยกเลิก'"];
    $where = [$filters[$input['receipt_filter'] ?? 'active'] ?? $filters['active']];
    $params = [];
    foreach (['recode'=>'a.recode','cuscode'=>'a.cuscode','cusname'=>'c.cusname'] as $key=>$column) {
        if (($input[$key] ?? '') !== '') {
            $where[] = "$column LIKE ?";
            $params[] = '%' . $input[$key] . '%';
        }
    }
    if (!empty($input['created_by'])) {
        $where[] = '(u.firstname LIKE ? OR u.lastname LIKE ?)';
        array_push($params, '%'.$input['created_by'].'%', '%'.$input['created_by'].'%');
    }
    if (!empty($input['redate_form']) && !empty($input['redate_to'])) {
        $where[] = 'a.redate BETWEEN ? AND ?';
        array_push($params, $input['redate_form'], $input['redate_to']);
    }
    $stmt = $conn->prepare("SELECT c.*,a.*,EXISTS(SELECT 1 FROM receipt_detail rd WHERE rd.recode=a.recode AND rd.blcode=a.recode) AS is_cash,CONCAT_WS(' ',u.firstname,u.lastname) created_name
        FROM receipt a LEFT JOIN customer c ON a.cuscode=c.cuscode
        LEFT JOIN user u ON a.created_by=u.code WHERE (" . implode(') AND (',$where) . ")
        ORDER BY CHAR_LENGTH(a.recode) DESC,a.recode DESC");
    $stmt->execute($params);
    echo json_encode(['data'=>$stmt->fetchAll(PDO::FETCH_ASSOC)]);
} catch (Throwable $e) {
    http_response_code(400);
    echo json_encode(['status'=>0,'message'=>$e->getMessage()]);
}
