<?php 
include_once(dirname(__FILE__, 2)."/onload.php");
$db = new DbConnect;
$conn = $db->connect(); 
require_once __DIR__ . "/sale-type.php";

if ($_SERVER["REQUEST_METHOD"] == "GET"){
    extract($_GET, EXTR_OVERWRITE, "_"); 
    // $type_code = !empty($type) ? "and i.typecode = '$type'" : "";
    try { 
        $res = null;
        $saleType = so_sale_type_filter($conn, 'i', $sale_type ?? '');
        $saleTypeColumn = so_sale_type_column($conn, 'i');
        
        $sql = "SELECT i.socode, i.sodate, i.customer_po, c.cuscode, c.cusname, c.prename, c.idno, c.road, c.subdistrict, c.district, c.province, c.zipcode, i.doc_status $saleTypeColumn
         FROM somaster as i inner join `customer` as c on (i.cuscode=c.cuscode) where c.cuscode= '$cuscode' and i.doc_status != 'ยกเลิก' and i.doc_status = 'รอออกใบส่งของ' $saleType
         order by CHAR_LENGTH(i.socode) DESC, i.socode DESC";
            // $type_code
            $stmt = $conn->prepare($sql); 
            $stmt->execute();
            $res = $stmt->fetchAll(PDO::FETCH_ASSOC); 
        http_response_code(200);
        echo json_encode(array("data"=>$res));
    } catch (mysqli_sql_exception $e) { 
        http_response_code(400);
        echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
        //throw $exception;
    } catch (Exception $e) { 
        http_response_code(400);
        echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
    } finally{
        // Ignore
        
    }    
} else {
    http_response_code(400);
    echo json_encode(array('status' => '0', 'message' => 'request method fail.'));
}

exit;
?>