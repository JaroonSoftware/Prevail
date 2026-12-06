<?php
ob_start(); 
include_once(dirname(__FILE__, 2)."/onload.php");
http_response_code(400);
$db = new DbConnect;
$conn = $db->connect();

if ($_SERVER["REQUEST_METHOD"] == "POST"){
    $input = json_decode(file_get_contents("php://input"), true) ?: [];
    $filters = ["all" => "1=1", "cancelled" => "a.active_status='N'", "active" => "a.active_status='Y'"];
    $where = [$filters[$input["receipt_filter"] ?? "active"] ?? $filters["active"]];
    $params = [];
    foreach (["grcode"=>"a.grcode", "supcode"=>"a.supcode", "supname"=>"c.supname"] as $key=>$column) {
        if (($input[$key] ?? "") !== "") {
            $where[] = "$column LIKE ?";
            $params[] = "%" . $input[$key] . "%";
        }
    }
    if (!empty($input["created_by"])) {
        $where[] = "(u.firstname LIKE ? OR u.lastname LIKE ?)";
        array_push($params, "%" . $input["created_by"] . "%", "%" . $input["created_by"] . "%");
    }
    if (!empty($input["grdate_form"]) && !empty($input["grdate_to"])) {
        $where[] = "a.grdate BETWEEN ? AND ?";
        $params[] = $input["grdate_form"];
        $params[] = $input["grdate_to"];
    }
    try {
        $sql = "SELECT a.grcode,a.grdate,a.supcode,c.supname,a.active_status,
            IF(a.active_status='N','ยกเลิก',a.doc_status) AS doc_status,
            CONCAT_WS(' ',u.firstname,u.lastname) AS created_name
            FROM grmaster a LEFT JOIN supplier c ON a.supcode=c.supcode
            LEFT JOIN user u ON a.created_by=u.code WHERE " . implode(" AND ", $where) . " ORDER BY a.created_date DESC";
        $stmt = $conn->prepare($sql);
        $stmt->execute($params);
        echo json_encode(["data"=>$stmt->fetchAll(PDO::FETCH_ASSOC)]);
        http_response_code(200);
    } catch (Exception $e) {
        echo json_encode(["status"=>0, "message"=>$e->getMessage()]);
    }
} else {
    http_response_code(405);
}
