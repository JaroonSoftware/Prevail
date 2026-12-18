<?php
ob_start();
include_once(dirname(__FILE__, 2) . "/onload.php");
include_once(dirname(__FILE__, 2) . "/common/fnc-code.php");

require_once dirname(__DIR__) . "/receipt/cash.php";

/* บิลเงินสดรับชำระเต็มยอดตอนออกบิลแล้ว แก้รายการรับเงินแยกไม่ได้ */
function payment_not_cash(PDO $conn, string $recode): void {
    if (re_is_cash($conn, $recode)) throw new Exception("$recode เป็นบิลเงินสด รับชำระเต็มยอดแล้ว หากต้องการแก้ไขให้ยกเลิกบิลเงินสดทั้งใบ");
}
$db = new DbConnect;
$conn = $db->connect();
$conn->beginTransaction();
http_response_code(400);
try {
    $action_date = date("Y-m-d H:i:s");
    $action_user = $token->userid;
    // echo $action_user;

    if ($_SERVER["REQUEST_METHOD"] == "POST") {
        $rest_json = file_get_contents("php://input");
        $_POST = json_decode($rest_json, true);
        extract($_POST, EXTR_OVERWRITE, "_");

        // var_dump($_POST);
        $sql = "insert receipt_payment (`paydate`,recode, `paid_amount`, `payment_type`,
        `bank_code`,`bank_name`,branch,reference_no,remark,created_by,updated_by) 
        values (:paydate,:recode,:paid_amount,:payment_type,
        :bank_code,:bank_name,:branch,:reference_no,:remark,:action_user,:action_user)";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $res = (object)$res;
        re_lock_active($conn, $res->recode);
        payment_not_cash($conn, (string)$res->recode);
        $stmt->bindParam(":recode", $res->recode, PDO::PARAM_STR);
        $stmt->bindParam(":paydate", $res->paydate, PDO::PARAM_STR);
        $stmt->bindParam(":paid_amount", $res->paid_amount, PDO::PARAM_STR);
        $stmt->bindParam(":payment_type", $res->payment_type, PDO::PARAM_STR);
        $stmt->bindParam(":bank_code", $res->bank_code, PDO::PARAM_STR);
        $stmt->bindParam(":bank_name", $res->bank_name, PDO::PARAM_STR);
        $stmt->bindParam(":branch", $res->branch, PDO::PARAM_STR);
        $stmt->bindParam(":reference_no", $res->reference_no, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $res->remark, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        $sql = "
            update receipt set created_date=created_date,
            doc_status = CASE 
                WHEN (total_paid + :paid_amount) >= grand_total_price THEN 'ชำระเงินครบแล้ว' 
                ELSE 'ชำระเงินไม่ครบ' 
            END,
            total_paid = total_paid + :paid_amount,
            updated_date = CURRENT_TIMESTAMP(),
            updated_by = :action_user
            where recode = :recode";

        $stmt2 = $conn->prepare($sql);
        if (!$stmt2) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $stmt2->bindParam(":action_user", $action_user, PDO::PARAM_INT);
        $stmt2->bindParam(":paid_amount", $res->paid_amount, PDO::PARAM_STR);
        $stmt2->bindParam(":recode", $res->recode, PDO::PARAM_STR);

        if (!$stmt2->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("code" => $code)));
    } else  if ($_SERVER["REQUEST_METHOD"] == "PUT") {
        $rest_json = file_get_contents("php://input");
        $_PUT = json_decode($rest_json, true);
        extract($_PUT, EXTR_OVERWRITE, "_");
        // var_dump($_POST);
        $sql = "
        update receipt_payment 
        set
        redate = :redate,
        cuscode = :cuscode,
        remark = :remark,
        updated_date = CURRENT_TIMESTAMP(),
        updated_by = :action_user
        where recode = :recode";


        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $header = (object)$header;
        re_lock_active($conn, $header->recode);

        $stmt->bindParam(":redate", $header->redate, PDO::PARAM_STR);
        $stmt->bindParam(":cuscode", $header->cuscode, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $header->remark, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_INT);
        $stmt->bindParam(":recode", $header->recode, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("code" => $code)));
    } else  if ($_SERVER["REQUEST_METHOD"] == "DELETE") {
        $code = $_GET["code"];

        $stmt_get = $conn->prepare("SELECT recode FROM receipt_payment WHERE code = :code");
        if (!$stmt_get->execute(['code' => $code])) throw new PDOException("Record not found");
        $row = $stmt_get->fetch(PDO::FETCH_ASSOC);
        $recode = $row['recode'] ?? null;
        if (!$recode) throw new PDOException("Payment record not found");

        re_lock_active($conn, $recode);
        payment_not_cash($conn, (string)$recode);
        $sql = "DELETE FROM receipt_payment WHERE code = :code";
        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            throw new PDOException("Remove data error => $error");
        }

        $stmt_sum = $conn->prepare("SELECT COALESCE(SUM(paid_amount), 0) AS new_total FROM receipt_payment WHERE recode = :recode FOR UPDATE");
        $stmt_sum->execute(['recode' => $recode]);
        $new_total = (float)$stmt_sum->fetchColumn();

        $stmt_grand = $conn->prepare("SELECT grand_total_price FROM receipt WHERE recode = :recode FOR UPDATE");
        $stmt_grand->execute(['recode' => $recode]);
        $grand_total = (float)($stmt_grand->fetchColumn() ?? 0);

        if ($new_total <= 0) {
            $new_status = 'รอชำระเงิน';
        } elseif ($new_total >= $grand_total) {
            $new_status = 'ชำระเงินครบแล้ว';
        } else {
            $new_status = 'ชำระเงินไม่ครบ';
        }

        $stmt_update = $conn->prepare("UPDATE receipt SET created_date=created_date, total_paid = :new_total, doc_status = :new_status, updated_date = CURRENT_TIMESTAMP(), updated_by = :action_user WHERE recode = :recode");
        if (!$stmt_update->execute(['new_total' => $new_total, 'new_status' => $new_status, 'action_user' => $action_user, 'recode' => $recode])) {
            $error = $conn->errorInfo();
            throw new PDOException("Update receipt status error => $error");
        }

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("status" => 1));
    } else  if ($_SERVER["REQUEST_METHOD"] == "GET") {
        $code = $_GET["code"];
        $sql = "SELECT a.*,c.* ";
        $sql .= " FROM `receipt_payment` ";
        $sql .= " where a.recode = :code";

        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }
        $header = $stmt->fetch(PDO::FETCH_ASSOC);

        $conn->commit();
        http_response_code(200);
        echo json_encode(array('status' => 1, 'data' => array("header" => $header)));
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
