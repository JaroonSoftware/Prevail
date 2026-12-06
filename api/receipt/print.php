<?php
ob_start();
include_once(dirname(__FILE__, 2) . "/onload.php");
include_once(dirname(__FILE__, 2) . "/common/fnc-code.php");

$db = new DbConnect;
$conn = $db->connect();
$conn->beginTransaction();
http_response_code(400);
try {
    $action_date = date("Y-m-d H:i:s");
    $action_user = $token->userid;
    // echo $action_user;

    if ($_SERVER["REQUEST_METHOD"] == "GET") {
        $code = $_GET["code"];
        $sql = "SELECT i.* ,a.*,c.* ";
        $sql .= " FROM `receipt` as a left outer join customer as c on (a.cuscode=c.cuscode) ";
        $sql .= " inner join ivmaster as i on (a.ivcode=i.ivcode) ";
        $sql .= " where a.active_status='Y' AND a.doc_status<>'ยกเลิก' AND a.recode = :code";

        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }
        $header = $stmt->fetch(PDO::FETCH_ASSOC);

        $sql = "SELECT d.* ,s.*";
        $sql .= " FROM `receipt` as a  ";
        $sql .= " inner join ivmaster as i on (a.ivcode=i.ivcode) ";
        $sql .= " inner join ivdetail as d on (a.ivcode=d.ivcode) ";
        $sql .= " inner join items as s on (d.stcode=s.stcode) ";
        $sql .= " where a.active_status='Y' AND a.doc_status<>'ยกเลิก' AND a.recode = :code";
        $sql .= " order by s.seq";

        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }
        $detail = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $conn->commit();
        http_response_code(200);
        echo json_encode(array('status' => 1, 'data' => array("header" => $header, "detail" => $detail)));
    }
} catch (PDOException $e) {
    $conn->rollback();
    http_response_code(400);
    echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
} catch (Exception $e) {
    $conn->rollback();
    http_response_code(400);
    echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
} finally {
    $conn = null;
}
ob_end_flush();
exit;
