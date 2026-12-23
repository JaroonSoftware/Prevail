<?php
require_once dirname(__DIR__) . "/common/sales-quantity.php";
require_once dirname(__DIR__) . "/common/discount.php";
require_once dirname(__DIR__) . "/common/sale-type.php";
ob_start();
include_once(dirname(__FILE__, 2) . "/onload.php");
include_once(dirname(__FILE__, 2) . "/common/fnc-code.php");

// A billing form can stay open while another user transfers a delivery.
function billing_check_delivery_customer(PDO $db, array $detail, string $customer): void {
    $codes = [];
    foreach ($detail as $line) {
        if (trim((string)($line['stcode'] ?? '')) === '') continue; // imported balances
        $codes[] = $line['dncode'];
    }
    sort($codes, SORT_STRING);
    $owner = $db->prepare("SELECT cuscode FROM dnmaster WHERE dncode=? AND doc_status<>'ยกเลิก' FOR UPDATE");
    // Cash bills reuse the receipt number as an internal bill; never bill those deliveries again.
    $cash = $db->prepare("SELECT b.blcode FROM bl_detail d JOIN bl_master b ON b.blcode=d.blcode
        WHERE d.dncode=? AND b.blcode LIKE 'RE%' AND b.active_status='Y' LIMIT 1 FOR UPDATE");
    foreach (array_unique($codes) as $code) {
        $owner->execute([$code]);
        if ($owner->fetchColumn() !== $customer) {
            throw new RuntimeException("ใบส่งสินค้า $code ถูกยกเลิกหรือลูกค้าไม่ตรงกับใบวางบิล กรุณาโหลดและเลือกรายการใหม่");
        }
        $cash->execute([$code]);
        if ($paid = $cash->fetchColumn()) throw new RuntimeException("ใบส่งสินค้า $code ออกบิลเงินสด $paid แล้ว วางบิลซ้ำไม่ได้");
        dn_assert_sale_type($db, (string)$code, 'credit');
    }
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
        lock_document_numbers($conn);
        $rest_json = file_get_contents("php://input");
        $_POST = json_decode($rest_json, true);
        extract($_POST, EXTR_OVERWRITE, "_");
        // ยอดยกมาจากระบบเก่าไม่มีรหัสสินค้า จึงไม่ตรวจราคา
        check_sales_lines(array_filter($detail, function ($d) { return trim((string)($d['stcode'] ?? '')) !== ''; }));
        check_sales_quantities($conn, $detail, ['bl_detail.qty']);
        billing_check_delivery_customer($conn, $detail, $header['cuscode']);

        // var_dump($_POST);
        $sql = "insert bl_master (`blcode`, `bldate`, `cuscode`,`payment`,`duedate`, `total_price`,`discount`,`grand_total_price`,`remark`,created_by,updated_by)
        values (:blcode,:bldate,:cuscode,:payment,:duedate,:total_price,:discount,0,
        :remark,:action_user,:action_user)";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $header = (object)$header;
        $header->blcode = document_number($conn, 'blcode', true);
        $stmt->bindParam(":blcode", $header->blcode, PDO::PARAM_STR);
        $stmt->bindParam(":bldate", $header->bldate, PDO::PARAM_STR);
        $stmt->bindParam(":cuscode", $header->cuscode, PDO::PARAM_STR);
        $stmt->bindParam(":payment", $header->payment, PDO::PARAM_STR);
        $stmt->bindParam(":duedate", $header->duedate, PDO::PARAM_STR);
        $stmt->bindParam(":total_price", $header->total_price, PDO::PARAM_STR);
        $stmt->bindParam(":discount", $header->discount, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $header->remark, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        $code = $conn->lastInsertId();
        // var_dump($master); exit;

        $sql = "insert into bl_detail (blcode,socode,dncode,stcode,qty,price,unit)
        values (:blcode,:socode,:dncode,:stcode,:qty,:price,:unit)";
        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        // $detail = $detail;  
        foreach ($detail as $ind => $val) {
            $val = (object)$val;
            $stmt->bindParam(":blcode", $header->blcode, PDO::PARAM_STR);
            $stmt->bindParam(":socode", $val->socode, PDO::PARAM_STR);
            $stmt->bindParam(":dncode", $val->dncode, PDO::PARAM_STR);
            $stmt->bindParam(":stcode", $val->stcode, PDO::PARAM_STR);
            $stmt->bindParam(":qty", $val->qty, PDO::PARAM_STR);
            $stmt->bindParam(":price", $val->price, PDO::PARAM_STR);
            $stmt->bindParam(":unit", $val->unit, PDO::PARAM_STR);

            if (!$stmt->execute()) {
                $error = $conn->errorInfo();
                throw new PDOException("Insert data error => $error");
            }


                $sql = "
                        update somaster 
                        set
                        doc_status = 'รอออกใบเสร็จรับเงิน',
                        updated_date = CURRENT_TIMESTAMP(),
                        updated_by = :action_user
                        where socode = :socode ";

                $stmt3 = $conn->prepare($sql);
                if (!$stmt3) throw new PDOException("Insert data error => {$conn->errorInfo()}");

                $stmt3->bindParam(":action_user", $action_user, PDO::PARAM_INT);
                $stmt3->bindValue(":socode", $val->socode, PDO::PARAM_STR);

                if (!$stmt3->execute()) {
                    $error = $conn->errorInfo();
                    throw new PDOException("Insert data error => $error");
                    die;
                }
        }

        /* ส่วนลด = ผลรวมส่วนลดของใบส่งของในบิล (มาจาก % ที่ใบขาย แก้ที่บิลไม่ได้) */
        bill_apply_discount($conn, (string)$header->blcode);
        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("code" => $code, "document_code" => $header->blcode)));
    } else  if ($_SERVER["REQUEST_METHOD"] == "PUT") {
        $rest_json = file_get_contents("php://input");
        $_PUT = json_decode($rest_json, true);
        extract($_PUT, EXTR_OVERWRITE, "_");
        // ยอดยกมาจากระบบเก่าไม่มีรหัสสินค้า จึงไม่ตรวจราคา
        check_sales_lines(array_filter($detail, function ($d) { return trim((string)($d['stcode'] ?? '')) !== ''; }));
        check_sales_quantities($conn, $detail, ['bl_detail.qty']);
        billing_check_delivery_customer($conn, $detail, $header['cuscode']);
        $header = (object)$header;
        $lock = $conn->prepare("SELECT doc_status FROM bl_master WHERE blcode = :b FOR UPDATE");
        $lock->execute(array('b' => $header->blcode));
        $status = $lock->fetchColumn();
        if ($status === false || in_array($status, array('ออกใบเสร็จแล้ว', 'ยกเลิก'), true)) {
            throw new Exception("ไม่สามารถแก้ไขใบวางบิลนี้ได้");
        }
        // var_dump($_POST);
        $sql = "
        update bl_master 
        set
        bldate = :bldate,
        cuscode = :cuscode,
        payment = :payment,
        duedate = :duedate,
        total_price = :total_price,    
        remark = :remark,
        updated_date = CURRENT_TIMESTAMP(),
        updated_by = :action_user
        where blcode = :blcode";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $stmt->bindParam(":bldate", $header->bldate, PDO::PARAM_STR);
        $stmt->bindParam(":cuscode", $header->cuscode, PDO::PARAM_STR);
        $stmt->bindParam(":payment", $header->payment, PDO::PARAM_STR);
        $stmt->bindParam(":duedate", $header->duedate, PDO::PARAM_STR);
        $stmt->bindParam(":total_price", $header->total_price, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $header->remark, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_INT);
        $stmt->bindParam(":blcode", $header->blcode, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        $sql = "delete from bl_detail where blcode = :blcode";
        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['blcode' => $header->blcode])) {
            $error = $conn->errorInfo();
            throw new PDOException("Remove data error => $error");
        }

        $sql = "insert into bl_detail (blcode,socode,dncode,stcode,unit,qty,price)
        values (:blcode,:socode,:dncode,:stcode,:unit,:qty,:price)";
        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        // $detail = $detail;
        foreach ($detail as $ind => $val) {
            $val = (object)$val;
            $stmt->bindParam(":blcode", $header->blcode, PDO::PARAM_STR);
            $stmt->bindParam(":socode", $val->socode, PDO::PARAM_STR);
            $stmt->bindParam(":dncode", $val->dncode, PDO::PARAM_STR);
            $stmt->bindParam(":stcode", $val->stcode, PDO::PARAM_STR);
            $stmt->bindParam(":unit", $val->unit, PDO::PARAM_STR);
            $stmt->bindParam(":qty", $val->qty, PDO::PARAM_STR);
            $stmt->bindParam(":price", $val->price, PDO::PARAM_STR);
            if (!$stmt->execute()) {
                $error = $conn->errorInfo();
                throw new PDOException("Insert data error => $error");
            }
        }

        /* ส่วนลด = ผลรวมส่วนลดของใบส่งของในบิล (มาจาก % ที่ใบขาย แก้ที่บิลไม่ได้) */
        bill_apply_discount($conn, (string)$header->blcode);
        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("code" => $header->blcode)));
    } else  if ($_SERVER["REQUEST_METHOD"] == "DELETE") {
        // $code = $_DELETE["code"];
        $blcode = $_GET["code"];

        $lock = $conn->prepare("SELECT doc_status FROM bl_master WHERE blcode=? FOR UPDATE");
        $lock->execute([$blcode]);
        if ($lock->fetchColumn() !== "รอออกใบเสร็จรับเงิน") throw new RuntimeException("กรุณาตรวจสอบสถานะหรือยกเลิกใบเสร็จก่อนยกเลิกใบวางบิล");
        $sql = "update bl_master set active_status = 'N',doc_status = 'ยกเลิก', updated_date = CURRENT_TIMESTAMP(), updated_by = " . (int)($action_user ?? 0) . " where blcode = :blcode";
        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['blcode' => $blcode])) {
            $error = $conn->errorInfo();
            throw new PDOException("Remove master data error => $error");
        }

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("status" => 1));
    } else  if ($_SERVER["REQUEST_METHOD"] == "GET") {
        $code = $_GET["code"];
        $sql = "SELECT a.blcode,a.bldate,a.duedate,a.cuscode,CONCAT(c.prename,' ',c.cusname) as cusname,CONCAT(COALESCE(c.idno, '') ,' ', COALESCE(c.road, ''),' ', COALESCE(c.subdistrict, ''),' ', COALESCE(c.district, ''),' ',COALESCE(c.zipcode, '') ) as address
        ,c.zipcode,c.contact,c.tel,c.fax,a.payment,a.total_price,a.discount,a.remark,a.doc_status,a.created_date, a.updated_date,
        concat(IFNULL(u.firstname, ''), ' ', IFNULL(u.lastname, '')) as created_by,concat(IFNULL(u2.firstname, ''), ' ', IFNULL(u2.lastname, '')) as updated_by ";
        $sql .= " FROM `bl_master` as a ";
        $sql .= " inner join `customer` as c on (a.cuscode)=(c.cuscode)";
        $sql .= " left join user u on a.created_by = u.code";
        $sql .= " left join user u2 on a.updated_by = u2.code";
        $sql .= " where a.blcode = :code";

        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }
        $header = $stmt->fetch(PDO::FETCH_ASSOC);

        /* LEFT JOIN: บรรทัด "ใบขายข้อมูลเก่า" ไม่มีสินค้า/ใบส่งของ (stcode ว่าง) */
        $dnDiscount = so_discount_ready($conn) ? "COALESCE(d.discount,0)" : "0";
        $sql = "SELECT a.code,a.blcode,a.socode,a.dncode,COALESCE(d.dndate,l.doc_date) AS dndate,a.qty,a.stcode, a.price,a.unit,$dnDiscount AS dn_discount,";
        $sql .= " COALESCE(i.stname, CONCAT('ยอดขายตามใบ ', a.dncode)) AS stname, IF(l.id IS NULL, 0, 1) AS legacy ";
        $sql .= " FROM `bl_detail` as a left join `items` as i on (a.stcode=i.stcode)  ";
        $sql .= " left join `dnmaster` as d on (a.dncode=d.dncode)";
        $sql .= " left join `bl_master` as m on (m.blcode=a.blcode)";
        $sql .= " left join `legacy_sales` as l on (l.doc_no=a.dncode and l.cuscode=m.cuscode and IFNULL(a.stcode,'')='' and l.active_status='Y')";
        $sql .= " where a.blcode = :code";
        $sql .= " ORDER BY COALESCE(d.dndate, l.doc_date) IS NULL, dndate ASC, a.socode ASC, a.code ASC";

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
