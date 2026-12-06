<?php
ob_start();
include_once(dirname(__FILE__, 2) . "/onload.php");
include_once(dirname(__FILE__, 2) . "/common/fnc-code.php");

require_once __DIR__ . "/receiving.php";
require_once dirname(__DIR__) . "/common/permission.php";

$db = new DbConnect;
$conn = $db->connect();
$conn->beginTransaction();
http_response_code(400);
try {
    $action_date = date("Y-m-d H:i:s");
    $action_user = $token->userid;
    // echo $action_user;

    if ($_SERVER["REQUEST_METHOD"] == "POST") {
        lock_document_numbers($conn);
        $rest_json = file_get_contents("php://input");
        $input = json_decode($rest_json, true);
        $header = $input["header"] ?? [];
        $detail = $input["detail"] ?? [];

        $orders = gr_lock_orders($conn, $detail);
        $sql = "insert grmaster (`grcode`, `grdate`, `supcode`,
        `payment`, `total_price`, `vat`, `grand_total_price`,`remark`,created_by,updated_by) 
        values (:grcode,:grdate,:supcode,:payment,:total_price,:vat,:grand_total_price,
        :remark,:action_user,:action_user)";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $header = (object)$header;
        $header->grcode = document_number($conn, 'grcode', true);
        $stmt->bindParam(":grcode", $header->grcode, PDO::PARAM_STR);
        $stmt->bindParam(":grdate", $header->grdate, PDO::PARAM_STR);
        $stmt->bindParam(":supcode", $header->supcode, PDO::PARAM_STR);
        $stmt->bindParam(":payment", $header->payment, PDO::PARAM_STR);
        $stmt->bindParam(":total_price", $header->total_price, PDO::PARAM_STR);
        $stmt->bindParam(":vat", $header->vat, PDO::PARAM_STR);
        $stmt->bindParam(":grand_total_price", $header->grand_total_price, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $header->remark, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        $code = $conn->lastInsertId();
        // var_dump($master); exit;

        $sql = "insert into grdetail (grcode,stcode,pocode,qty,price,unit)
        values (:grcode,:stcode,:pocode,:qty,:price,:unit)";
        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        // $detail = $detail;  
        foreach ($detail as $ind => $val) {
            $val = (object)$val;
            if (!is_numeric($val->qty) || $val->qty < 0) throw new RuntimeException("จำนวนรับไม่ถูกต้อง");
            $stmt->bindParam(":grcode", $header->grcode, PDO::PARAM_STR);
            $stmt->bindParam(":stcode", $val->stcode, PDO::PARAM_STR);
            $stmt->bindParam(":pocode", $val->pocode, PDO::PARAM_STR);
            $stmt->bindParam(":qty", $val->qty, PDO::PARAM_STR);
            $stmt->bindParam(":price", $val->price, PDO::PARAM_STR);
            $stmt->bindParam(":unit", $val->unit, PDO::PARAM_STR);

            if (!$stmt->execute()) {
                $error = $conn->errorInfo();
                throw new PDOException("Insert data error => $error");
                die;
            }

            $sql2 = "insert into grbarcode (order_no,grcode,stcode,unit_weight,barcode_status)
            values (:order_no,:grcode,:stcode,0,'ยังไม่ออก barcode')";
            $stmt2 = $conn->prepare($sql2);
            if (!$stmt2) throw new PDOException("Insert data error => {$conn->errorInfo()}");

            for ($count = 1; $count <= $val->qty; $count++) {
                $stmt2->bindParam(":order_no", $count, PDO::PARAM_STR);
                $stmt2->bindParam(":grcode", $header->grcode, PDO::PARAM_STR);
                $stmt2->bindParam(":stcode", $val->stcode, PDO::PARAM_STR);

                if (!$stmt2->execute()) {
                    $error = $conn->errorInfo();
                    throw new PDOException("Insert data error => $error");
                    die;
                }
            }

            $updated = gr_query($conn, "UPDATE podetail SET recamount=COALESCE(recamount,0)+? WHERE pocode=? AND stcode=?",
                [$val->qty, $val->pocode, $val->stcode]);
            if ($val->qty > 0 && !$updated->rowCount()) throw new RuntimeException("ไม่พบรายการในใบสั่งซื้อ");
        }
        gr_refresh_orders($conn, $orders, $action_user);
        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("code" => $code, "document_code" => $header->grcode)));
    } else  if ($_SERVER["REQUEST_METHOD"] == "PUT") {
        throw new RuntimeException("ใบรับสินค้าที่บันทึกแล้วไม่สามารถแก้ไขได้");
    } else if ($_SERVER["REQUEST_METHOD"] == "DELETE") {
        assert_permission($conn, $token, "goods-receipt", "delete");
        gr_cancel($conn, trim($_GET["code"] ?? ""), $action_user);
        $conn->commit();
        http_response_code(200);
        echo json_encode(array("status" => 1));
    } else  if ($_SERVER["REQUEST_METHOD"] == "GET") {
        $code = $_GET["code"];
        $sql = "SELECT a.grcode,a.grdate,a.active_status,IF(a.active_status='N','ยกเลิก',a.doc_status) AS doc_status,
        a.updated_date, COALESCE(NULLIF(TRIM(CONCAT_WS(' ',u.firstname,u.lastname)),''),a.updated_by) AS updated_name,
        (EXISTS(SELECT 1 FROM grbarcode b WHERE b.grcode=a.grcode AND " . GR_LABEL_USED . ")
            OR EXISTS(SELECT 1 FROM items_barcode i WHERE i.grcode=a.grcode)) AS labels_used,
        a.supcode,c.prename,c.supname,CONCAT(COALESCE(c.idno, '') ,' ', COALESCE(c.road, ''),' ', COALESCE(c.subdistrict, ''),' ', COALESCE(c.district, ''),' ',COALESCE(c.zipcode, '') ) as address
        ,c.zipcode,c.contact,c.tel,c.fax,a.payment,a.total_price,a.vat,a.grand_total_price,a.remark ";
        $sql .= " FROM `grmaster` as a ";
        $sql .= " left join user u on u.code=a.updated_by left join `supplier` as c on (a.supcode)=(c.supcode)";
        $sql .= " where a.grcode = :code";

        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }
        $header = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$header) throw new RuntimeException("ไม่พบใบรับสินค้า");
        $user = prevail_current_user($conn, $token);
        $header["can_cancel"] = !empty(role_permission($conn, $user["type"])["goods-receipt"]["delete"]);

        $sql = "SELECT a.code,a.grcode,a.stcode,a.pocode,a.price,a.unit,a.qty,i.stname,p.ordered_qty,p.recamount
            FROM grdetail a LEFT JOIN items i ON i.stcode=a.stcode
            LEFT JOIN (SELECT pocode,stcode,SUM(qty) ordered_qty,SUM(recamount) recamount
                FROM podetail GROUP BY pocode,stcode) p ON p.pocode=a.pocode AND p.stcode=a.stcode
            WHERE a.grcode=:code ORDER BY a.code";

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
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    http_response_code(400);
    echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
} finally {
    $conn = null;
}
ob_end_flush();
exit;
