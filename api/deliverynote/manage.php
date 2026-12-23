<?php
require_once dirname(__DIR__) . "/common/sales-quantity.php";
ob_start();
include_once(dirname(__FILE__, 2) . "/onload.php");
include_once(dirname(__FILE__, 2) . "/common/fnc-code.php");
require_once __DIR__ . "/source-line-map.php";
require_once __DIR__ . '/cancel-with-sales.php';
require_once dirname(__DIR__) . "/common/permission.php";
require_once dirname(__DIR__) . "/common/discount.php";
require_once dirname(__DIR__) . "/common/sale-type.php";

$db = new DbConnect;
$conn = $db->connect();
$conn->beginTransaction();
http_response_code(400);
try {
    $action_date = date("Y-m-d H:i:s");
    $action_user = $token->userid;
    $hasSourceLine = dn_has_source_line($conn);
    // echo $action_user;

    // $doc_status = "รอออกใบส่งของ";
    $doc_status = "รอออกใบวางบิล";
    
    if ($_SERVER["REQUEST_METHOD"] == "POST") {
        lock_document_numbers($conn);
        $rest_json = file_get_contents("php://input");
        $_POST = json_decode($rest_json, true);
        extract($_POST, EXTR_OVERWRITE, "_");
        check_sales_lines($detail);
        check_sales_quantities($conn, $detail, ['sodetail.qty','sodetail.delamount','dndetail.qty','bl_detail.qty']);

        // var_dump($_POST);
        // $sql = "insert dnmaster (`dncode`, `dndate`, `cuscode`,`total_price`,`remark`,doc_status,created_by,updated_by) 
        // values (:dncode,:dndate,:cuscode,:total_price,:remark,'รอจัดเตรียมสินค้า',:action_user,:action_user)";

        // เลขที่ใบส่งของ = เลขที่ใบขายสินค้า เปลี่ยนหน้าเป็น DN (IV6911017 -> DN6911017) 1 SO : 1 DN
        $socodes = array_values(array_unique(array_filter(array_map(function ($d) {
            return ((object)$d)->socode ?? null;
        }, $detail))));

        if (count($socodes) !== 1) {
            throw new PDOException("ใบส่งของ 1 ใบ ต้องมาจากใบขายสินค้าเพียง 1 ใบเท่านั้น");
        }
        $socodeSrc = (string)$socodes[0];
        $dncode = 'DN' . (strncmp($socodeSrc, 'IV', 2) === 0 ? substr($socodeSrc, 2) : $socodeSrc);

        // Incoming row codes refer to sodetail while creating a delivery note.
        // Resolve legacy callers without row codes only when the match is provable.
        $sourceQuery = $conn->prepare('SELECT code,stcode,qty,price,unit FROM sodetail WHERE socode = :s ORDER BY code FOR UPDATE');
        $sourceQuery->execute(['s' => $socodeSrc]);
        $availableSources = [];
        foreach ($sourceQuery->fetchAll(PDO::FETCH_ASSOC) as $source) {
            $availableSources[(string)$source['code']] = $source;
        }
        $createSourceMap = [];
        foreach ($detail as $index => $value) {
            $line = (array)$value;
            $sourceCode = (string)($line['code'] ?? '');
            if ($sourceCode === '') {
                $candidates = array_values(array_filter($availableSources, function ($source) use ($line) {
                    return (string)$source['stcode'] === (string)$line['stcode'];
                }));
                $legacyRow = array_merge($line, ['code' => (string)$index]);
                $matched = dn_source_line_map([$legacyRow], $candidates);
                $sourceCode = (string)($matched[(string)$index] ?? '');
            }
            if (!isset($availableSources[$sourceCode])
                || (string)$availableSources[$sourceCode]['stcode'] !== (string)$line['stcode']) {
                throw new Exception('รายการสินค้าอ้างอิงซ้ำหรือเปลี่ยนแปลง กรุณาโหลดใบขายใหม่');
            }
            $createSourceMap[$index] = $sourceCode;
            unset($availableSources[$sourceCode]);
        }

        /* ใบขายที่ยังไม่ยืนยัน ห้ามออกใบส่งของ */
        $stmtSo = $conn->prepare("SELECT doc_status, active_status, cuscode" . (sale_type_ready($conn) ? ', sale_type' : '') . " FROM somaster WHERE socode = :s FOR UPDATE");
        $stmtSo->execute(['s' => $socodeSrc]);
        $sourceOrder = $stmtSo->fetch(PDO::FETCH_ASSOC);
        if ($sourceOrder && $sourceOrder['cuscode'] !== ((object)$header)->cuscode) throw new Exception('ลูกค้าในใบขายเปลี่ยนไป กรุณาโหลดใบขายใหม่');
        if (!$sourceOrder || $sourceOrder['active_status'] !== 'Y' || $sourceOrder['doc_status'] === 'ยกเลิก') throw new PDOException("ใบขายสินค้า $socodeSrc ถูกยกเลิกหรือไม่ได้เปิดใช้งาน ไม่สามารถออกใบส่งของได้");
        if ($sourceOrder['doc_status'] === 'รอยืนยันใบขายสินค้า') throw new PDOException("ใบขายสินค้า $socodeSrc ยังไม่ได้ยืนยัน กรุณายืนยันใบขายก่อนออกใบส่งของ");

        /* หน้าเว็บเลือกประเภทก่อนเลือกใบขาย: ต้องตรงกับใบขายจริง */
        $wantType = ((array)$header)['sale_type'] ?? null;
        if ($wantType !== null && isset($sourceOrder['sale_type']) && $sourceOrder['sale_type'] !== sale_type_value($wantType)) {
            throw new Exception("ใบขายสินค้า $socodeSrc เป็นประเภท" . SALE_TYPES[$sourceOrder['sale_type']] . ' ไม่ตรงกับประเภทใบส่งของที่เลือก');
        }

        // กันออกใบส่งของซ้ำจากใบขายสินค้าเดิม (เช็คทั้งเลข DN ใหม่ และเลข IV แบบเดิมที่ยังไม่ได้แปลง)
        $stmtChk = $conn->prepare("SELECT doc_status FROM dnmaster where dncode IN (:dncode, :socode) AND COALESCE(doc_status, '') <> 'ยกเลิก' FOR UPDATE");
        $stmtChk->execute(['dncode' => $dncode, 'socode' => $socodeSrc]);
        if ($stmtChk->rowCount() > 0) {
            $chk = $stmtChk->fetch(PDO::FETCH_ASSOC);
            throw new PDOException("ใบขายสินค้า $socodeSrc ออกใบส่งของแล้ว (สถานะ: {$chk['doc_status']})");
        }

        $sql = "insert dnmaster (`dncode`, `dndate`, `cuscode`,`total_price`,`remark`,doc_status,created_by,updated_by)
        values (:dncode,:dndate,:cuscode,:total_price,:remark,'จัดเตรียมสินค้าแล้ว',:action_user,:action_user)";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $header = (object)$header;
        $stmt->bindParam(":dncode", $dncode, PDO::PARAM_STR);
        $stmt->bindParam(":dndate", $header->dndate, PDO::PARAM_STR);
        $stmt->bindParam(":cuscode", $header->cuscode, PDO::PARAM_STR);
        $stmt->bindParam(":total_price", $header->total_price, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $header->remark, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }
        
        // ไม่ต้อง update running number แล้ว เพราะใช้เลขที่ใบขายสินค้าโดยตรง
        $code = $conn->lastInsertId();

        $sql = "insert into dndetail (dncode,socode,stcode,qty,price,unit" . ($hasSourceLine ? ',source_so_detail_code' : '') . ")
        values (:dncode,:socode,:stcode,:qty,:price,:unit" . ($hasSourceLine ? ',:source_so_detail_code' : '') . ")";
        $stmt2 = $conn->prepare($sql);
        if (!$stmt2) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        // $detail = $detail;  
        foreach ($detail as $ind => $val) {
            $val = (object)$val;
            $stmt2->bindParam(":dncode", $dncode, PDO::PARAM_STR);
            if ($hasSourceLine) $stmt2->bindValue(':source_so_detail_code', $createSourceMap[$ind], PDO::PARAM_STR);
            $stmt2->bindParam(":socode", $val->socode, PDO::PARAM_STR);
            $stmt2->bindParam(":stcode", $val->stcode, PDO::PARAM_STR);
            $stmt2->bindParam(":qty", $val->qty, PDO::PARAM_STR);
            $stmt2->bindParam(":price", $val->price, PDO::PARAM_STR);
            $stmt2->bindParam(":unit", $val->unit, PDO::PARAM_STR);

            if (!$stmt2->execute()) {
                $error = $conn->errorInfo();
                throw new PDOException("Insert data error => $error");
            }            

            $sql = "update sodetail set delamount = IFNULL(delamount,0)+:qty where code = :source_code and socode = :socode and stcode = :stcode";

            $stmt3 = $conn->prepare($sql);
            if (!$stmt3) throw new PDOException("Insert data error => {$conn->errorInfo()}");

            $stmt3->bindParam(":qty", $val->qty, PDO::PARAM_STR);
            $stmt3->bindValue(":source_code", $createSourceMap[$ind], PDO::PARAM_STR);
            $stmt3->bindParam(":socode", $val->socode, PDO::PARAM_STR);
            $stmt3->bindParam(":stcode", $val->stcode, PDO::PARAM_STR);

            if (!$stmt3->execute()) {
                $error = $conn->errorInfo();
                throw new PDOException("Insert data error => $error");
                die;
            }

            $strSQL = "SELECT count(code) as count FROM `sodetail` where socode = :socode and qty>IF(delamount IS NULL,0,delamount) ";
            $stmt5 = $conn->prepare($strSQL);
            if (!$stmt5) throw new PDOException("Insert data error => {$conn->errorInfo()}");

            $stmt5->bindParam(":socode", $val->socode, PDO::PARAM_STR);

            if (!$stmt5->execute()) {
                $error = $conn->errorInfo();
                throw new PDOException("Insert data error => $error");
                die;
            }

            $res = $stmt5->fetch(PDO::FETCH_ASSOC);
            extract($res, EXTR_OVERWRITE, "_");
            if ($count == 0) {

                $sql = "
                update somaster 
                set
                doc_status = '$doc_status',
                updated_date = CURRENT_TIMESTAMP(),
                updated_by = :action_user
                where socode = :socode";
            } else {
                $sql = "
                update somaster 
                set
                doc_status = 'รอจัดเตรียมสินค้า',
                updated_date = CURRENT_TIMESTAMP(),
                updated_by = :action_user
                where socode = :socode";
            }

            $stmt4 = $conn->prepare($sql);
            if (!$stmt4) throw new PDOException("Insert data error => {$conn->errorInfo()}");

            $stmt4->bindParam(":action_user", $action_user, PDO::PARAM_INT);
            $stmt4->bindParam(":socode", $val->socode, PDO::PARAM_STR);

            if (!$stmt4->execute()) {
                $error = $conn->errorInfo();
                throw new PDOException("Insert data error => $error");
                die;
            }
        }
        dn_apply_discount($conn, (string)$dncode, $header->discount_pct ?? null);

        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("code" => $code, "document_code" => $dncode)));
    } else  if ($_SERVER["REQUEST_METHOD"] == "PUT") {
        $rest_json = file_get_contents("php://input");
        $_PUT = json_decode($rest_json, true);
        extract($_PUT, EXTR_OVERWRITE, "_");
        check_sales_lines($detail);
        check_sales_quantities($conn, $detail, ['sodetail.qty','sodetail.delamount','dndetail.qty','bl_detail.qty']);
        $header = (object)$header;
        $lockDn = $conn->prepare("SELECT * FROM dnmaster WHERE dncode = :d FOR UPDATE");
        $lockDn->execute(array('d' => $header->dncode));
        $lockedDn = $lockDn->fetch(PDO::FETCH_ASSOC);
        if (!$lockedDn) throw new Exception('ไม่พบใบส่งสินค้า');
        if ($lockedDn['cuscode'] !== $header->cuscode) throw new Exception('ลูกค้าไม่ตรงกับใบส่งสินค้า กรุณาโหลดใหม่ หรือใช้ปุ่มเปลี่ยนลูกค้าข้างรหัสลูกค้า');
        $blockedStatuses = array('ชำระเงินไม่ครบ','ชำระเงินครบแล้ว','ชำระเงินยังไม่ครบ','ชำระครบแล้ว','ยกเลิก');
        if (in_array($lockedDn['doc_status'], $blockedStatuses, true)) throw new Exception('สถานะเอกสารไม่อนุญาตให้แก้ไข');
        $linkedReceipts = array();
        $bills = $conn->prepare("SELECT b.blcode, b.cuscode FROM bl_master b
            WHERE b.active_status = 'Y' AND EXISTS (SELECT 1 FROM bl_detail d WHERE d.blcode = b.blcode AND d.dncode = :d)
            ORDER BY b.blcode FOR UPDATE");
        $bills->execute(array('d' => $header->dncode));
        $linkedBills = $bills->fetchAll(PDO::FETCH_ASSOC);
        foreach ($linkedBills as $bill) {
            $receipt = $conn->prepare("SELECT r.recode, r.doc_status FROM receipt_detail rd JOIN receipt r ON r.recode = rd.recode
                WHERE rd.blcode = :b AND r.active_status='Y' AND r.doc_status<>'ยกเลิก' ORDER BY r.recode FOR UPDATE");
            $receipt->execute(array('b' => $bill['blcode']));
            foreach ($receipt->fetchAll(PDO::FETCH_ASSOC) as $receiptRow) {
                if (in_array($receiptRow['doc_status'], $blockedStatuses, true)) {
                    throw new Exception('ไม่สามารถแก้ไขได้: ใบเสร็จชำระเงินไม่ครบ ชำระครบแล้ว หรือยกเลิก');
                }
                $linkedReceipts[$receiptRow['recode']] = true;
            }
            if ($bill['cuscode'] !== $header->cuscode) throw new Exception('กรุณานำใบส่งสินค้าออกจากใบวางบิลก่อนเปลี่ยนลูกค้า');
        }

        // var_dump($_POST);
        $sql = "
        update dnmaster 
        set
        cuscode = :cuscode,
        dndate = :dndate,
        remark = :remark,
        total_price = :total_price,
        updated_date = CURRENT_TIMESTAMP(),
        updated_by = :action_user
        where dncode = :dncode";

        $stmt = $conn->prepare($sql);
        if (!$stmt) throw new PDOException("Insert data error => {$conn->errorInfo()}");

        $header = (object)$header;

        $stmt->bindParam(":cuscode", $header->cuscode, PDO::PARAM_STR);
        $stmt->bindParam(":dndate", $header->dndate, PDO::PARAM_STR);
        $stmt->bindParam(":remark", $header->remark, PDO::PARAM_STR);
        $stmt->bindParam(":total_price", $header->total_price, PDO::PARAM_STR);
        $stmt->bindParam(":action_user", $action_user, PDO::PARAM_INT);
        $stmt->bindParam(":dncode", $header->dncode, PDO::PARAM_STR);

        if (!$stmt->execute()) {
            $error = $conn->errorInfo();
            throw new PDOException("Insert data error => $error");
            die;
        }

        $oldRows = $conn->prepare("SELECT code,socode,stcode,qty,price,unit" . ($hasSourceLine ? ',source_so_detail_code' : '') . " FROM dndetail WHERE dncode = :d ORDER BY code FOR UPDATE");
        $oldRows->execute(array('d' => $header->dncode));
        $oldByCode = array();
        $groups = array();
        foreach ($oldRows->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $oldByCode[(string)$row['code']] = $row;
            $groups[$row['socode']][$row['stcode']][] = $row;
        }
        $submittedCodes = array();
        $changedProducts = array();
        /* รายการเพิ่มเติม (_new) ที่ผู้ใช้เพิ่มในใบส่งของ -> เพิ่มเข้าใบขายที่เลือกด้วย */
        $newLines = array();
        foreach ($detail as $value) {
            $line = (array)$value;
            if (!empty($line['_new'])) { $newLines[] = $line; continue; }
            $id = (string)($line['code'] ?? '');
            if (!isset($oldByCode[$id]) || isset($submittedCodes[$id])) {
                throw new Exception('รายการสินค้าเปลี่ยนแปลงหรืออ้างอิงซ้ำ กรุณาโหลดหน้าใหม่ก่อนบันทึก');
            }
            $old = $oldByCode[$id];
            if ((string)$line['socode'] !== (string)$old['socode']) {
                throw new Exception('รายการสินค้าไม่ตรงกับใบส่งสินค้าเดิม กรุณาโหลดหน้าใหม่');
            }
            /* เปลี่ยนรหัสสินค้า: ต้องเป็นสินค้าที่ใช้งาน และยังไม่ตัดสต๊อก (ไม่อย่างนั้นสต๊อกจะเพี้ยน) */
            if ((string)$line['stcode'] !== (string)$old['stcode']) {
                if (($lockedDn['issue_status'] ?? '') === 'ตัดสต๊อกแล้ว') {
                    throw new Exception("เปลี่ยนรหัสสินค้า {$old['stcode']} ไม่ได้: ใบส่งของนี้ตัดสต๊อกแล้ว");
                }
                $chkItem = $conn->prepare("SELECT COUNT(*) FROM items WHERE stcode = :c AND active_status = 'Y'");
                $chkItem->execute(array('c' => $line['stcode']));
                if ((int)$chkItem->fetchColumn() < 1) throw new Exception("ไม่พบสินค้า {$line['stcode']} หรือปิดการใช้งานอยู่");
            }
            $submittedCodes[$id] = true;
            if (dn_line_changed($old, $line) || (string)$line['stcode'] !== (string)$old['stcode']) $changedProducts[$old['socode']][$old['stcode']] = true;
        }
        $sourceMap = array();
        ksort($groups);
        foreach ($groups as $sourceSo => $products) {
            $lockSo = $conn->prepare("SELECT socode FROM somaster WHERE socode = :s FOR UPDATE");
            $lockSo->execute(array('s' => $sourceSo));
            foreach ($products as $product => $rows) {
                if (empty($changedProducts[$sourceSo][$product])) continue;
                $sourceQuery = $conn->prepare("SELECT * FROM sodetail WHERE socode = :s AND stcode = :c ORDER BY code FOR UPDATE");
                $sourceQuery->execute(array('s' => $sourceSo, 'c' => $product));
                $sources = $sourceQuery->fetchAll(PDO::FETCH_ASSOC);
                $sourceMap += dn_source_line_map($rows, $sources);
            }
        }
        if ($hasSourceLine) {
            $saveSource = $conn->prepare('UPDATE dndetail SET source_so_detail_code = :source WHERE code = :code AND dncode = :dn');
            foreach ($sourceMap as $rowCode => $sourceCode) {
                $saveSource->execute(['source' => $sourceCode, 'code' => $rowCode, 'dn' => $header->dncode]);
            }
        }

        $updateLine = $conn->prepare("UPDATE dndetail SET stcode = :c, qty = :q, price = :p, unit = :u WHERE code = :id AND dncode = :d");
        foreach ($detail as $value) {
            $line = (array)$value;
            if (!empty($line['_new'])) continue;
            $updateLine->execute(array('c' => $line['stcode'], 'q' => $line['qty'], 'p' => $line['price'], 'u' => $line['unit'],
                'id' => $line['code'], 'd' => $header->dncode));
        }
        /* บรรทัดที่ลบออกจากใบส่งของ: คืนจำนวนที่ส่งแล้วให้บรรทัดใบขายต้นทาง (ใบขายกลับมาออกใบส่งของรายการนั้นได้) */
        foreach ($oldByCode as $id => $old) {
            if (!isset($submittedCodes[$id])) {
                $src = $hasSourceLine && !empty($old['source_so_detail_code']) ? $old['source_so_detail_code'] : null;
                if ($src !== null) {
                    $conn->prepare("UPDATE sodetail SET delamount = GREATEST(COALESCE(delamount,0) - :q, 0) WHERE code = :id AND socode = :s")
                        ->execute(array('q' => $old['qty'], 'id' => $src, 's' => $old['socode']));
                } else {
                    $conn->prepare("UPDATE sodetail SET delamount = GREATEST(COALESCE(delamount,0) - :q, 0) WHERE socode = :s AND stcode = :c ORDER BY code LIMIT 1")
                        ->execute(array('q' => $old['qty'], 's' => $old['socode'], 'c' => $old['stcode']));
                }
                $conn->prepare("DELETE FROM dndetail WHERE code = :id AND dncode = :d")
                    ->execute(array('id' => $id, 'd' => $header->dncode));
            }
        }

        // Each submitted line targets one source line, never a product-wide UPDATE.
        $changedOrders = array();
        $usedSourceCodes = array();

        /* ---- เพิ่มรายการเพิ่มเติม: เพิ่มบรรทัดในใบขายที่เลือก (ส่งครบแล้ว) แล้วผูกกับใบส่งของ ---- */
        if ($newLines) {
            if (($lockedDn['issue_status'] ?? '') === 'ตัดสต๊อกแล้ว') throw new Exception('เพิ่มรายการไม่ได้: ใบส่งของนี้ตัดสต๊อกแล้ว');
            $soChk = $conn->prepare("SELECT cuscode, doc_status FROM somaster WHERE socode = :s FOR UPDATE");
            $itemChk = $conn->prepare("SELECT stcode, vat FROM items WHERE stcode = :c AND active_status = 'Y'");
            $insSo = $conn->prepare("INSERT INTO sodetail (socode,stcode,qty,price,unit,vat,total_cost,delamount) VALUES (:s,:c,:q,:p,:u,:v,0,:d)");
            $insDn = $conn->prepare("INSERT INTO dndetail (dncode,socode,stcode,qty,price,unit" . ($hasSourceLine ? ',source_so_detail_code' : '') . ")
                VALUES (:dn,:s,:c,:q,:p,:u" . ($hasSourceLine ? ',:src' : '') . ")");
            foreach ($newLines as $n) {
                $so = (string)($n['socode'] ?? '');
                $st = (string)($n['stcode'] ?? '');
                $qty = (float)($n['qty'] ?? 0);
                $price = (float)($n['price'] ?? 0);
                if ($so === '') throw new Exception("รายการ $st: ยังไม่ได้เลือกใบขายสินค้าที่จะเพิ่มเข้าไป");
                if ($qty <= 0) throw new Exception("รายการ $st: จำนวนต้องมากกว่า 0");
                if (sales_price_is_zero($price)) throw new Exception("รายการ $st: ราคาต้องมากกว่า 0");
                $soChk->execute(array('s' => $so));
                $soRow = $soChk->fetch(PDO::FETCH_ASSOC);
                if (!$soRow) throw new Exception("ไม่พบใบขายสินค้า $so");
                if ($soRow['cuscode'] !== $header->cuscode) throw new Exception("ใบขายสินค้า $so ไม่ใช่ของลูกค้านี้");
                if (in_array($soRow['doc_status'], array('ยกเลิก', 'รอยืนยันใบขายสินค้า'), true)) throw new Exception("ใบขายสินค้า $so สถานะ {$soRow['doc_status']} เพิ่มรายการไม่ได้");
                $itemChk->execute(array('c' => $st));
                $item = $itemChk->fetch(PDO::FETCH_ASSOC);
                if (!$item) throw new Exception("ไม่พบสินค้า $st หรือปิดการใช้งานอยู่");
                $insSo->execute(array('s' => $so, 'c' => $st, 'q' => $qty, 'p' => $price, 'u' => (string)($n['unit'] ?? ''), 'v' => (float)($item['vat'] ?? 0), 'd' => $qty));
                $srcCode = $conn->lastInsertId();
                $dnParams = array('dn' => $header->dncode, 's' => $so, 'c' => $st, 'q' => $qty, 'p' => $price, 'u' => (string)($n['unit'] ?? ''));
                if ($hasSourceLine) $dnParams['src'] = $srcCode;
                $insDn->execute($dnParams);
                $changedOrders[$so] = true;
            }
            /* ใบส่งของ 1 ใบ มีได้ประเภทการขายเดียว */
            if (sale_type_ready($conn)) {
                $types = $conn->prepare('SELECT COUNT(DISTINCT s.sale_type) FROM dndetail d JOIN somaster s ON s.socode = d.socode WHERE d.dncode = ?');
                $types->execute(array($header->dncode));
                if ((int)$types->fetchColumn() > 1) throw new Exception('ใบขายที่เลือกเป็นคนละประเภทกับใบส่งของนี้ (วางบิล / บิลเงินสด) เพิ่มรายการข้ามประเภทไม่ได้');
            }
        }

        foreach ($detail as $value) {
            $line = (array)$value;
            if (!empty($line['_new'])) continue;
            $original = $oldByCode[(string)$line['code']];
            $itemChanged = (string)$line['stcode'] !== (string)$original['stcode'];
            if (!dn_line_changed($original, $line) && !$itemChanged) continue;
            $sourceCode = $sourceMap[(string)($line['code'] ?? '')] ?? null;
            if ($sourceCode === null) {
                throw new Exception('ไม่พบรายการสินค้าในใบขายต้นทาง กรุณาตรวจสอบก่อนบันทึก');
            }
            if (isset($usedSourceCodes[$sourceCode])) throw new Exception('รายการสินค้าอ้างอิงซ้ำ กรุณาโหลดหน้าใหม่');
            $usedSourceCodes[$sourceCode] = true;
            if ($line['socode'] !== $original['socode']) {
                throw new Exception('รายการสินค้าเปลี่ยนแปลง กรุณาโหลดหน้าใหม่');
            }
            /* แก้บรรทัดใบขายต้นทางตาม (รวมรหัสสินค้าที่เปลี่ยน) */
            $conn->prepare("UPDATE sodetail SET stcode = :nc, qty = :qty, price = :price, unit = :unit, delamount = :delqty
                WHERE code = :id AND socode = :s AND stcode = :c")
                ->execute(array('nc' => $line['stcode'], 'qty' => $line['qty'], 'price' => $line['price'], 'unit' => $line['unit'],
                    'delqty' => $line['qty'], 'id' => $sourceCode, 's' => $line['socode'], 'c' => $original['stcode']));
            if ($itemChanged) {
                /* ถุงหน้าถุงของบรรทัดนี้เปลี่ยนรหัสตาม */
                $pbLine = (bool)$conn->query("SHOW COLUMNS FROM package_barcode LIKE 'sodetail_code'")->fetch();
                if ($pbLine) {
                    $conn->prepare("UPDATE package_barcode SET stcode = :nc WHERE socode = :s AND sodetail_code = :id")
                        ->execute(array('nc' => $line['stcode'], 's' => $line['socode'], 'id' => $sourceCode));
                }
            }
            $changedOrders[$line['socode']] = true;
        }
        foreach (array_keys($changedOrders) as $socode) {
            $conn->prepare("UPDATE somaster SET total_price =
                (SELECT COALESCE(SUM(qty * price * (1 + COALESCE(vat,0) / 100)),0) FROM sodetail WHERE socode = :s),
                updated_date = CURRENT_TIMESTAMP(), updated_by = :u WHERE socode = :code")
                ->execute(array('s' => $socode, 'u' => $action_user, 'code' => $socode));
        }

        dn_apply_discount($conn, (string)$header->dncode, $header->discount_pct ?? $lockedDn['discount_pct'] ?? 0);

        // Refresh only affected product groups. Other lines may have billing-specific precision.
        $billProducts = $changedProducts;
        foreach ($oldByCode as $id => $old) {
            if (!isset($submittedCodes[$id])) $billProducts[$old['socode']][$old['stcode']] = true;
        }
        foreach ($detail as $value) {
            $line = (array)$value;
            if (!empty($line['_new']) || (string)$line['stcode'] !== (string)$oldByCode[$line['code']]['stcode']) {
                $billProducts[$line['socode']][$line['stcode']] = true;
            }
        }
        foreach ($linkedBills as $bill) {
            $delete = $conn->prepare("DELETE FROM bl_detail WHERE blcode = :b AND dncode = :d AND socode = :s AND stcode = :p");
            $copy = $conn->prepare("INSERT INTO bl_detail (blcode,socode,dncode,stcode,qty,price,unit)
                SELECT :b,socode,dncode,stcode,qty,price,unit FROM dndetail WHERE dncode = :d AND socode = :s AND stcode = :p");
            foreach ($billProducts as $so => $products) {
                foreach (array_keys($products) as $product) {
                    $params = array('b' => $bill['blcode'], 'd' => $header->dncode, 's' => $so, 'p' => $product);
                    $delete->execute($params);
                    $copy->execute($params);
                }
            }
            $conn->prepare("UPDATE bl_master SET updated_date = CURRENT_TIMESTAMP(), updated_by = :u WHERE blcode = :code")
                ->execute(array('u' => $action_user, 'code' => $bill['blcode']));
            bill_apply_discount($conn, (string)$bill['blcode']);
        }
        // Keep unpaid receipts consistent with the updated billing totals.
        foreach (array_keys($linkedReceipts) as $recode) {
            $extra = $conn->prepare("SELECT GREATEST(COALESCE(r.total_discount,0) -
                (SELECT COALESCE(SUM(rd.discount),0) FROM receipt_detail rd WHERE rd.recode = r.recode),0)
                FROM receipt r WHERE r.recode = :r");
            $extra->execute(['r' => $recode]);
            $extraDiscount = $extra->fetchColumn();
            $conn->prepare("UPDATE receipt_detail rd JOIN bl_master b ON b.blcode = rd.blcode
                SET rd.total_price = b.total_price, rd.discount = COALESCE(b.discount,0),
                    rd.grand_total_price = b.total_price - COALESCE(b.discount,0)
                WHERE rd.recode = :r")
                ->execute(array('r' => $recode));
            $conn->prepare("UPDATE receipt r CROSS JOIN (
                SELECT COALESCE(SUM(total_price),0) AS gross, COALESCE(SUM(discount),0) + :extra AS reduction
                FROM receipt_detail WHERE recode = :detail
            ) t SET r.total_price = t.gross, r.total_discount = t.reduction,
                r.grand_total_price = t.gross - t.reduction,
                r.updated_date = CURRENT_TIMESTAMP(), r.updated_by = :u WHERE r.recode = :code")
                ->execute(['detail' => $recode, 'extra' => $extraDiscount, 'u' => $action_user, 'code' => $recode]);
        }
        $conn->commit();
        http_response_code(200);
        echo json_encode(array("data" => array("code" => $code)));
    } else  if ($_SERVER["REQUEST_METHOD"] == "DELETE") {
        /* ยกเลิกใบส่งของจะยกเลิกใบขายที่อ้างอิงด้วย จึงต้องมีสิทธิ์ทั้งสองเมนู */
        assert_permission($conn, $token, "delivery-note", "delete");
        assert_permission($conn, $token, "sales-order", "delete");
        lock_document_numbers($conn);
        $cancelledOrders = cancel_delivery_with_sales($conn, (string)($_GET["code"] ?? ''), (int)$action_user);
        $conn->commit();
        http_response_code(200);
        echo json_encode(array("status" => 1, "cancelled_sales_orders" => $cancelledOrders));
    } else  if ($_SERVER["REQUEST_METHOD"] == "GET") {
        $code = $_GET["code"];
        $discountFields = so_discount_ready($conn) ? 'a.discount_pct, a.discount,' : '';
        $sql = "SELECT *, $discountFields a.cuscode, c.cusname,
        TRIM(CONCAT_WS(' ',c.idno,c.road,c.subdistrict,c.district,c.province,c.zipcode)) AS address,
        a.remark,co.county_name" . dn_sale_type_column($conn, 'a') . ",a.doc_status, a.issue_status,a.created_date, a.updated_date,
        concat(IFNULL(u.firstname, ''), ' ', IFNULL(u.lastname, '')) as created_by,concat(IFNULL(u2.firstname, ''), ' ', IFNULL(u2.lastname, '')) as updated_by ";
        $sql .= " FROM `dnmaster` as a ";
        $sql .= " left outer join `customer` as c on (a.cuscode)=(c.cuscode)";
        $sql .= " left outer join `county` as co on (c.county_code)=(co.county_code) ";
        $sql .= " left join user u on a.created_by = u.code";
        $sql .= " left join user u2 on a.updated_by = u2.code";
        $sql .= " where a.dncode = :code";

        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }
        $header = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($header) {
            $user = prevail_current_user($conn, $token);
            $permissions = role_permission($conn, $user["type"]);
            $header["cancel_missing"] = array_values(array_filter(array(
                empty($permissions["delivery-note"]["delete"]) ? "ใบส่งของ" : null,
                empty($permissions["sales-order"]["delete"]) ? "ใบขายสินค้า" : null,
            )));
            $header["can_cancel"] = !$header["cancel_missing"];
            $header["can_change_customer"] = !empty($permissions['delivery-note']['edit']) && !empty($permissions['sales-order']['edit']);
            if ($conn->query("SHOW TABLES LIKE 'delivery_customer_change'")->fetchColumn()) {
                $history = $conn->prepare("SELECT h.old_customer,h.new_customer,h.sales_orders,h.price_mode,h.changed_at,
                    COALESCE(u.username,h.changed_by) AS actor FROM delivery_customer_change h LEFT JOIN user u ON u.code=h.changed_by
                    WHERE h.dncode=? ORDER BY h.id DESC");
                $history->execute([$code]);
                $header['customer_history'] = $history->fetchAll(PDO::FETCH_ASSOC);
            }
        }

        $sql = "SELECT a.code,a.dncode,a.stcode,a.socode, a.price, a.unit, a.qty ,i.stname,a.del_qty";
        $sql .= " FROM `dndetail` as a";
        $sql .= " inner join `items` as i on (a.stcode=i.stcode)  ";
        $sql .= " where a.dncode = :code";
        $sql .= " order by a.code"; /* ตามลำดับรายการในใบขาย/ใบส่งของ (ไม่เรียงตามรหัสสินค้า) */

        $stmt = $conn->prepare($sql);
        if (!$stmt->execute(['code' => $code])) {
            $error = $conn->errorInfo();
            http_response_code(404);
            throw new PDOException("Geting data error => $error");
        }
        $detail = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $conn->commit();
        http_response_code(200);
        echo json_encode(array('status' => 1, "header" => $header, "detail" => $detail));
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
