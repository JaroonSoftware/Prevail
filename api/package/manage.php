<?php

require_once dirname(__DIR__) . "/common/packing.php";
require_once dirname(__DIR__) . "/common/sales-quantity.php";
require_once dirname(__DIR__) . "/common/permission.php";
ob_start();
include_once(dirname(__FILE__, 2) . "/onload.php");
include_once(dirname(__FILE__, 2) . "/common/fnc-code.php");

$db = new DbConnect;
$conn = $db->connect();
$packingReady = packing_schema_ready($conn);
$conn->beginTransaction();
http_response_code(400);
try {
    if ($_SERVER["REQUEST_METHOD"] == "POST") {
        lock_document_numbers($conn);
        $rest_json = file_get_contents("php://input");
        $_POST = json_decode($rest_json, true);
        extract($_POST, EXTR_OVERWRITE, "_");
        check_sales_lines($detail);
        $action_datetime = date("Y-m-d H:i:s");
        $action_user = $token->userid;
        $socode = document_number($conn, 'socode', true);
        $detail = !$packingReady ? $detail : packing_prepare_lines($conn, $detail, (string)$header['cuscode']);
        $sql = " 
        insert somaster ( 
            socode, cuscode, sodate, total_price,deldate, remark, active_status, doc_status, created_date, created_by
        ) 
        values (:socode, :cuscode, :sodate, :total_price,:deldate, :remark, 'Y', 'รอปริ้นใบปะหน้าถุง', :action_datetime,:action_user)";


        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $header = (object)$header;
        $stmt->bindParam(":socode", $socode, PDO::PARAM_STR);
        $stmt->bindParam(":sodate", $header->sodate, PDO::PARAM_STR);
        $stmt->bindParam(":cuscode", $header->cuscode, PDO::PARAM_STR);
        $stmt->bindParam(":total_price", $header->total_price, PDO::PARAM_STR);
        $stmt->bindParam(":deldate", $header->deldate, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $header->remark, PDO::PARAM_STR);
        $stmt->bindParam(":action_datetime", $action_datetime, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        $code = $conn->lastInsertId();
        // var_dump($master); exit;

        $sql = "insert into sodetail (socode,stcode,qty,price,unit" . ($packingReady ? ",packing_weight" : "") . ")
        values (:socode,:stcode,:qty,:price,:unit" . ($packingReady ? ",:packing_weight" : "") . ")";
        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        // $detail = $detail;  
        foreach ($detail as $ind => $val) {
            $val = (object)$val;
            $stmt->bindParam(":socode", $socode, PDO::PARAM_STR);
            if ($packingReady) $stmt->bindValue(":packing_weight", $val->packing_weight, $val->packing_weight === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $stmt->bindParam(":stcode", $val->stcode, PDO::PARAM_STR);
            $stmt->bindParam(":qty", $val->qty, PDO::PARAM_STR);
            $stmt->bindParam(":price", $val->price, PDO::PARAM_STR);
            $stmt->bindParam(":unit", $val->unit, PDO::PARAM_STR);
            if (!$stmt->execute()) {
                $error = $conn->errorInfo();
                throw new PDOException("Insert data error => $error");
            }
        }

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("code" => $code, "document_code" => $socode)));
    } else  if ($_SERVER["REQUEST_METHOD"] == "PUT") {
        $rest_json = file_get_contents("php://input");
        $_PUT = json_decode($rest_json, true);
        extract($_PUT, EXTR_OVERWRITE, "_");
        check_sales_lines($detail);
        $detail = !$packingReady ? $detail : packing_prepare_lines($conn, $detail, (string)$header["cuscode"], (string)$header["socode"]);
        $action_datetime = date("Y-m-d H:i:s");
        $action_user = $token->userid;

        // var_dump($action_username, $action_datetime); exit;
        $sql = "
        update somaster 
        set
        cuscode = :cuscode,
        sodate = :sodate,
        total_price = :total_price,
        deldate = :deldate,
        remark = :remark, 
        updated_date = :action_datetime,
        updated_by = :action_user
        where socode = :socode";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $header = (object)$header;
        // $master->srstatus = "Y";

        $stmt->bindParam(":cuscode", $header->cuscode, PDO::PARAM_STR);
        $stmt->bindValue(":sodate", $header->sodate, PDO::PARAM_STR);
        $stmt->bindValue(":total_price", $header->total_price, PDO::PARAM_STR);
        $stmt->bindValue(":deldate", $header->deldate, PDO::PARAM_STR);
        $stmt->bindValue(":remark", $header->remark, PDO::PARAM_STR);
        $stmt->bindParam(":action_datetime", $action_datetime, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_STR);
        $stmt->bindParam(":socode", $header->socode, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }
        // var_dump($master); exit;

        $sql = "delete from sodetail where socode = :socode";
        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['socode' => $header->socode])) {
            $error = $conn->errorInfo();
            throw new PDOException("Remove data error => $error");
        }

        $sql = "insert into sodetail (socode,stcode,unit,qty,price" . ($packingReady ? ",packing_weight" : "") . ")
        values (:socode,:stcode,:unit,:qty,:price" . ($packingReady ? ",:packing_weight" : "") . ")";
        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        // $detail = $detail;  
        foreach ($detail as $ind => $val) {
            $val = (object)$val;
            $stmt->bindParam(":socode", $header->socode, PDO::PARAM_STR);
            if ($packingReady) $stmt->bindValue(":packing_weight", $val->packing_weight, $val->packing_weight === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $stmt->bindParam(":stcode", $val->stcode, PDO::PARAM_STR);
            $stmt->bindParam(":unit", $val->unit, PDO::PARAM_STR);
            $stmt->bindParam(":qty", $val->qty, PDO::PARAM_STR);
            $stmt->bindParam(":price", $val->price, PDO::PARAM_STR);
            if (!$stmt->execute()) {
                $error = $conn->errorInfo();
                throw new PDOException("Insert data error => $error");
            }
        }

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("code" => $code)));
    } else if ($_SERVER["REQUEST_METHOD"] == "DELETE") {
        assert_permission($conn, $token, "sales-order", "delete"); // ยกเลิกใบขาย ใช้สิทธิ์เดียวกับหน้าใบขาย
        $socode = $_GET["code"];

        $sql = "update somaster set active_status = 'N',doc_status = 'ยกเลิก' where socode = :socode";
        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['socode' => $socode])) {
            $error = $conn->errorInfo();
            throw new PDOException("Remove master data error => $error");
        }


        $conn->commit();
        http_response_code(200);
        echo json_encode(array("status" => 1));
    } else  if ($_SERVER["REQUEST_METHOD"] == "GET") {
        $code = $_GET["code"];
        $sql = "SELECT a.socode,a.sodate,a.deldate,a.cuscode,CONCAT(c.prename,' ',c.cusname) as cusname,CONCAT(COALESCE(c.idno, '') ,' ', COALESCE(c.road, ''),' ', COALESCE(c.subdistrict, ''),' ', COALESCE(c.district, ''),' ', COALESCE(c.province, ''),' ',COALESCE(c.zipcode, '') ) as address
        ,c.zipcode,c.contact,c.tel,c.fax,a.total_price,a.remark,a.active_status ";
        $sql .= " FROM `somaster` as a ";
        $sql .= " left outer join `customer` as c on (a.cuscode)=(c.cuscode)";
        $sql .= " where a.socode = :code";

        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }
        $header = $stmt->fetch(PDO::FETCH_ASSOC);

        /* ต้องดึง packing_status มาด้วย: หน้าจอใช้ตัดสินว่าแถวนี้ยังไม่เคยปริ้น
           จึงจะยอมให้แก้ "น้ำหนักสูงสุดต่อถุง" เฉพาะเคสนี้ได้ */
        $sql = "SELECT a.code,a.socode,a.stcode, a.price, a.unit, a.qty,i.stname," . (packing_schema_ready($conn) ? "a.packing_weight" : "i.packing_weight") . ",a.vat,a.packing_status ";
        $sql .= " FROM `sodetail` as a inner join `items` as i on (a.stcode=i.stcode)  ";
        $sql .= " where a.socode = :code";
        $sql .= " order by a.code"; /* ตามลำดับบรรทัดในใบขาย */
        
        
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
