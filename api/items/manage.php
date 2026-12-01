<?php
ob_start();
include_once(dirname(__FILE__, 2) . "/onload.php");
include_once(dirname(__FILE__, 2) . "/common/fnc-code.php");
require_once __DIR__ . '/duplicate-name.php';

/* ชื่อย่อย (ชื่อเรียกอื่น) ของสินค้า เพิ่มได้ไม่จำกัด เก็บในตาราง items_alias
   บันทึกแบบลบของเดิมแล้วใส่ใหม่ทั้งชุด ลำดับตามที่กรอกในหน้าจอ
   ถ้ายังไม่ได้รัน SQL (ไม่มีตาราง) จะข้ามไปเงียบๆ ไม่ให้บันทึกสินค้าพัง */
function save_item_aliases(PDO $conn, string $stcode, $aliases): void
{
    if (!is_array($aliases)) return;
    $has = $conn->query("SHOW TABLES LIKE 'items_alias'")->fetch();
    if (!$has) return;

    $conn->prepare("DELETE FROM items_alias WHERE stcode = :s")->execute(array('s' => $stcode));

    $ins = $conn->prepare("INSERT INTO items_alias (stcode, alias_name, seq) VALUES (:s, :a, :q)");
    $seen = array();
    $seq = 0;
    foreach ($aliases as $a) {
        $a = is_string($a) ? trim($a) : '';
        if ($a === '' || isset($seen[mb_strtolower($a)])) continue;
        $seen[mb_strtolower($a)] = true;
        $ins->execute(array('s' => $stcode, 'a' => mb_substr($a, 0, 255), 'q' => ++$seq));
    }
}

function load_item_aliases(PDO $conn, string $stcode): array
{
    $has = $conn->query("SHOW TABLES LIKE 'items_alias'")->fetch();
    if (!$has) return array();
    $st = $conn->prepare("SELECT alias_name FROM items_alias WHERE stcode = :s ORDER BY seq, alias_id");
    $st->execute(array('s' => $stcode));
    return $st->fetchAll(PDO::FETCH_COLUMN);
}

/* หมวดแคตตาล็อก (items.catalog_group_id) — ถ้ายังไม่ได้รัน SQL 2026-11-03_catalog_group.sql ข้ามไปเงียบๆ */
function save_item_catalog_group(PDO $conn, string $stcode, $groupId): void
{
    if (!$conn->query("SHOW COLUMNS FROM items LIKE 'catalog_group_id'")->fetch()) return;
    $gid = (is_numeric($groupId) && (int)$groupId > 0) ? (int)$groupId : null;
    $st = $conn->prepare("UPDATE items SET catalog_group_id = :g WHERE stcode = :s");
    $st->bindValue(':g', $gid, $gid === null ? PDO::PARAM_NULL : PDO::PARAM_INT);
    $st->bindValue(':s', $stcode, PDO::PARAM_STR);
    $st->execute();
}

$db = new DbConnect;
$conn = $db->connect();
$conn->beginTransaction();
$itemWriteLock = null;
http_response_code(400);
try {
    $action_date = date("Y-m-d H:i:s");
    $action_user = $token->userid;

    if ($_SERVER["REQUEST_METHOD"] == "POST") {
        $rest_json = file_get_contents("php://input");
        $_POST = json_decode($rest_json, true);
        extract($_POST, EXTR_OVERWRITE, "_");
        /* หน่วยสินค้าบังคับกรอก (ใช้กับขนาดต่อถุง/ราคาแคตตาล็อก) */
        if (trim((string)($unit ?? '')) === '') throw new Exception('กรุณาเลือกหน่วยสินค้า');
        $stcode = trim((string)($stcode ?? ''));
        if ($stcode === '') throw new Exception('กรุณาระบุรหัสสินค้า');
        $itemWriteLock = lock_item_writes($conn);
        $checkCode = $conn->prepare("SELECT 1 FROM items WHERE stcode = :code LIMIT 1");
        $checkCode->execute(array('code' => $stcode));
        if ($checkCode->fetchColumn()) {
            throw new DuplicateItemCodeException('รหัสสินค้านี้มีอยู่แล้ว กรุณาใช้รหัสสินค้าอื่น');
        }

        require_item_name_confirmation(item_name_duplicates($conn, (string)($stname ?? '')),
            $_POST['confirmed_duplicate_codes'] ?? []);

        // var_dump($_POST);

        // ดึง seq ล่าสุด
        $sql_seq = "SELECT COUNT(stcode) as max_seq FROM items";
        $stmt_seq = $conn->prepare($sql_seq);
        $stmt_seq->execute();
        $row_seq = $stmt_seq->fetch(PDO::FETCH_ASSOC);
        $next_seq = ($row_seq['max_seq'] ?? 0) + 1;

        $sql = "INSERT INTO items (stcode, stname, stnameEN, typecode,unit,remark, price,buyprice,weight_stable, weight, vat,packing_weight,seq,created_by,created_date) 
        values (:stcode,:stname,:stnameEN,:typecode,:unit,:remark,:price,:buyprice,:weight_stable, :weight, :vat,:packing_weight,:seq,:action_user,:action_date)";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");


        $stmt->bindParam(":stcode", $stcode, PDO::PARAM_STR);
        $stmt->bindParam(":stname", $stname, PDO::PARAM_STR);
        $stmt->bindParam(":stnameEN", $stnameEN, PDO::PARAM_STR);
        $stmt->bindParam(":typecode", $typecode, PDO::PARAM_STR);
        $stmt->bindParam(":unit", $unit, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $remark, PDO::PARAM_STR);
        $stmt->bindParam(":price", $price, PDO::PARAM_STR);
        $stmt->bindParam(":buyprice", $buyprice, PDO::PARAM_STR);
        $stmt->bindParam(":weight_stable", $weight_stable, PDO::PARAM_STR);
        $stmt->bindParam(":weight", $weight, PDO::PARAM_STR);
        $stmt->bindParam(":vat", $vat, PDO::PARAM_STR);
        $stmt->bindParam(":packing_weight", $packing_weight, PDO::PARAM_STR);
        $stmt->bindParam(":seq", $next_seq, PDO::PARAM_INT);
        $stmt->bindParam(":action_date", $action_date, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_INT);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        $sql = "INSERT INTO items_stock (stcode,price,amtprice,qty,places,created_by,created_date) 
        values (:stcode,0,0,0,'1',:action_user,:action_date)";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        
        $stmt->bindParam(":stcode", $stcode, PDO::PARAM_STR);
        $stmt->bindParam(":action_date", $action_date, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }    

        save_item_aliases($conn, (string)$stcode, $aliases ?? null);
        save_item_catalog_group($conn, (string)$stcode, $catalog_group_id ?? null);

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("id" => "ok")));
    } else  if ($_SERVER["REQUEST_METHOD"] == "PUT") {
        $rest_json = file_get_contents("php://input");
        $_PUT = json_decode($rest_json, true);
        extract($_PUT, EXTR_OVERWRITE, "_");
        /* หน่วยสินค้าบังคับกรอก (ใช้กับขนาดต่อถุง/ราคาแคตตาล็อก) */
        if (trim((string)($unit ?? '')) === '') throw new Exception('กรุณาเลือกหน่วยสินค้า');
        $itemWriteLock = lock_item_writes($conn);
        require_item_name_confirmation(item_name_duplicates($conn, (string)($stname ?? ''), (string)$stcode),
            $_PUT['confirmed_duplicate_codes'] ?? []);
        // var_dump($_POST);

        $sql = "
        update items 
        set
        stname = :stname,
        stnameEN = :stnameEN,
        typecode = :typecode,
        unit = :unit,
        remark = :remark,
        price = :price,
        buyprice=:buyprice,        
        weight_stable=:weight_stable,
        weight=:weight,
        vat=:vat,
        packing_weight=:packing_weight,
        active_status = :active_status,
        updated_date = CURRENT_TIMESTAMP(),
        updated_by = :action_user
        where stcode = :stcode";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");


        $stmt->bindParam(":stname", $stname, PDO::PARAM_STR);
        $stmt->bindParam(":stnameEN", $stnameEN, PDO::PARAM_STR);
        $stmt->bindParam(":typecode", $typecode, PDO::PARAM_STR);
        $stmt->bindParam(":unit", $unit, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $remark, PDO::PARAM_STR);
        $stmt->bindParam(":price", $price, PDO::PARAM_STR);        
        $stmt->bindParam(":buyprice", $buyprice, PDO::PARAM_STR);
        $stmt->bindParam(":weight_stable", $weight_stable, PDO::PARAM_STR);
        $stmt->bindParam(":weight", $weight, PDO::PARAM_STR);
        $stmt->bindParam(":vat", $vat, PDO::PARAM_STR);
        $stmt->bindParam(":packing_weight", $packing_weight, PDO::PARAM_STR);
        $stmt->bindParam(":active_status", $active_status, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_INT);
        $stmt->bindParam(":stcode", $stcode, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        save_item_aliases($conn, (string)$stcode, $aliases ?? null);
        save_item_catalog_group($conn, (string)$stcode, $catalog_group_id ?? null);

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("id" => $_PUT)));
    } else  if ($_SERVER["REQUEST_METHOD"] == "GET") {
        $code = $_GET["code"];
        $sql = " SELECT a.*, t.typename, TRIM(CONCAT(IFNULL(uc.firstname,''),' ',IFNULL(uc.lastname,''))) AS created_name,
                 TRIM(CONCAT(IFNULL(uu.firstname,''),' ',IFNULL(uu.lastname,''))) AS updated_name ";
        $sql .= " FROM `items` as a ";
        $sql .= " left join `user` as uc on (a.created_by = uc.code) left join `user` as uu on (a.updated_by = uu.code) ";
        $sql .= " left join `itemtype` as t on (a.typecode = t.typecode) ";
        $sql .= " where a.stcode = :code";

        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }
        $res = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($res) $res['aliases'] = load_item_aliases($conn, (string)$code);

        $sql2 = "SELECT * FROM `items_img` ";
        $sql2 .= " where stcode = :code ";
        $stmt2 = $conn->prepare($sql2);
        if (!$stmt2->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }

        $dataFile = array();
        while ($row2 = $stmt2->fetch(PDO::FETCH_ASSOC)) {
            $dataFile[] = $row2;
        }

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => $res,"file" => $dataFile));
    }
} catch (DuplicateItemCodeException $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    http_response_code(409);
    echo json_encode(['status' => '0', 'code' => 'DUPLICATE_ITEM_CODE', 'message' => $e->getMessage()]);
} catch (DuplicateItemNameException $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    http_response_code(409);
    echo json_encode(['status' => '0', 'code' => 'DUPLICATE_ITEM_NAME',
        'message' => $e->getMessage(), 'duplicates' => $e->duplicates]);
} catch (PDOException $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    $duplicate = $_SERVER["REQUEST_METHOD"] === 'POST' && (int)($e->errorInfo[1] ?? 0) === 1062;
    http_response_code($duplicate ? 409 : 400);
    echo json_encode(array('status' => '0',
        'code' => $duplicate ? 'DUPLICATE_ITEM_CODE' : 'ITEM_SAVE_ERROR',
        'message' => $duplicate ? 'รหัสสินค้านี้มีอยู่แล้ว กรุณาใช้รหัสสินค้าอื่น' : $e->getMessage()));
} catch (Exception $e) {
    $conn->rollback();
    http_response_code(400);
    echo json_encode(array('status' => '0', 'message' => $e->getMessage()));
} finally {
    if ($itemWriteLock !== null) {
        if ($conn->inTransaction()) $conn->rollBack();
        try {
            $conn->prepare('SELECT RELEASE_LOCK(:name)')->execute(['name' => $itemWriteLock]);
        } catch (Throwable $e) {
            // Closing the connection also releases its advisory locks.
            error_log('Item write lock cleanup failed');
        }
    }
    $conn = null;
}
ob_end_flush();
exit;
