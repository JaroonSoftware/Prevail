<?php
ob_start(); 
include_once(dirname(__FILE__, 2)."/onload.php");
http_response_code(400);
$db = new DbConnect;
$conn = $db->connect();

if ($_SERVER["REQUEST_METHOD"] == "POST"){
    $rest_json = file_get_contents("php://input");
    $_POST = json_decode($rest_json, true);

    extract($_POST, EXTR_OVERWRITE, "_");  
    $blcode = !empty($blcode) ? "and a.blcode like '%$blcode%'" : "";
    $cuscode = !empty($cuscode) ? "and c.cuscode like '%$cuscode%'" : "";
    $cusname = !empty($cusname) ? "and c.cusname like '%$cusname%'" : "";
    $created_by = !empty($created_by) ? "and ( u.firstname like '%$created_by%' or u.lastname like '%$created_by%' )" : "";
    $socode = !empty($socode) ? "and d.socode like '%$socode%'" : "";
    $stcode = !empty($stcode) ? "and d.stcode like '%$stcode%'" : "";
    $stname = !empty($stname) ? "and i.stname like '%$stname%'" : "";
    $bldate = "";
    if( !empty($bldate_form) && !empty($bldate_to) ) {
        $bldate = "and date_format( a.bldate, '%Y-%m-%d' ) >= '$bldate_form' and date_format( a.bldate, '%Y-%m-%d' ) <= '$bldate_to' ";
    }

    /* ค่าที่ผู้ใช้กรอกส่งเป็น parameter ไม่ต่อเข้า SQL ตรงๆ */
    $params = array();
    $paymentFilter = "";
    if (!empty($payment)) {
        $paymentFilter = "and a.payment = :payment";
        $params['payment'] = $payment;
    }
    $dueFilter = "";
    if (!empty($duedate_form) && !empty($duedate_to)) {
        $dueFilter = "and a.duedate between :duedate_form and :duedate_to";
        $params['duedate_form'] = $duedate_form;
        $params['duedate_to'] = $duedate_to;
    }

    try {
        $sql = "
        select distinct
        a.*,
        c.*,
        concat(u.firstname, ' ', u.lastname) created_name
        from bl_master a
        left join customer c on a.cuscode = c.cuscode
        left join user u on a.created_by = u.code
        left join bl_detail d on a.blcode = d.blcode
        left join items i on d.stcode = i.stcode
        where 1 = 1
        $blcode
        $cuscode
        $cusname
        $created_by
        $bldate
        $socode
        $stcode
        $stname
        and a.blcode not like 'RE%' /* ใบวางบิลภายในของบิลเงินสด ดูที่หน้าใบเสร็จ */
        $paymentFilter
        $dueFilter
        order by CHAR_LENGTH(a.blcode) desc, a.blcode desc ;";


        $stmt = $conn->prepare($sql); 
        $stmt->execute($params);
        $res = $stmt->fetchAll(PDO::FETCH_ASSOC);  

        http_response_code(200);
        // echo json_encode(array("data"=>$res));
        echo json_encode(array("data" => $res,"sql" => $sql));
        
    } catch (mysqli_sql_exception $e) { 
        http_response_code(400);
        echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
        //throw $exception;
    } catch (Exception $e) { 
        http_response_code(400);
        echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
    } finally{
        $conn = null;
    }    
} else {
    http_response_code(400);
    echo json_encode(array('status' => '0', 'message' => 'request method fail.'));
}
ob_end_flush(); 
exit;
?>