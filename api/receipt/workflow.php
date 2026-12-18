<?php
function re_query(PDO $db, string $sql, array $params): PDOStatement
{
    $stmt = $db->prepare($sql);
    if (!$stmt || !$stmt->execute($params)) throw new RuntimeException('บันทึกข้อมูลใบเสร็จไม่สำเร็จ');
    return $stmt;
}

function re_lock_active(PDO $db, string $code): array
{
    if (!$db->inTransaction()) throw new LogicException('Receipt changes require a transaction');
    $row = re_query($db, 'SELECT active_status,doc_status,total_paid FROM receipt WHERE recode=? FOR UPDATE', [$code])->fetch(PDO::FETCH_ASSOC);
    if (!$row) throw new RuntimeException('ไม่พบใบเสร็จรับเงิน');
    if ($row['active_status'] !== 'Y' || $row['doc_status'] === 'ยกเลิก') {
        throw new RuntimeException('ใบเสร็จรับเงินนี้ถูกยกเลิกแล้ว');
    }
    return $row;
}

function re_cancel(PDO $db, string $code, $user): void
{
    // Lock bills before receipts, in the same order as delivery-note edits.
    // Receipt-to-bill links are immutable after issue.
    $bills = re_query($db, 'SELECT DISTINCT blcode FROM receipt_detail WHERE recode=? ORDER BY blcode', [$code])->fetchAll(PDO::FETCH_COLUMN);
    foreach ($bills as $bill) {
        re_query($db, 'SELECT blcode FROM bl_master WHERE blcode=? FOR UPDATE', [$bill]);
    }
    $row = re_lock_active($db, $code);
    $lockedBills = re_query($db, 'SELECT DISTINCT blcode FROM receipt_detail WHERE recode=? ORDER BY blcode FOR UPDATE', [$code])->fetchAll(PDO::FETCH_COLUMN);
    if ($lockedBills !== $bills) throw new RuntimeException('ข้อมูลใบเสร็จเปลี่ยนแปลง กรุณาโหลดใหม่');
    if ($row['doc_status'] !== 'รอชำระเงิน' || (float)$row['total_paid'] != 0 ||
        re_query($db, 'SELECT code FROM receipt_payment WHERE recode=? LIMIT 1 FOR UPDATE', [$code])->fetch(PDO::FETCH_ASSOC)) {
        throw new RuntimeException('มีรายการชำระเงินแล้ว ไม่สามารถยกเลิกใบเสร็จได้');
    }
    // created_date auto-updates on older installations unless explicitly preserved.
    re_query($db, "UPDATE receipt SET active_status='N',doc_status='ยกเลิก',created_date=created_date,
        updated_date=CURRENT_TIMESTAMP,updated_by=? WHERE recode=?", [$user,$code]);
    foreach ($bills as $bill) {
        re_query($db, "UPDATE bl_master SET doc_status='รอออกใบเสร็จรับเงิน',created_date=created_date,
            updated_date=CURRENT_TIMESTAMP,updated_by=?
            WHERE blcode=? AND active_status='Y' AND doc_status='ออกใบเสร็จแล้ว'
            AND NOT EXISTS (SELECT 1 FROM receipt_detail rd JOIN receipt r ON r.recode=rd.recode
                WHERE rd.blcode=? AND r.active_status='Y' AND r.doc_status<>'ยกเลิก')", [$user,$bill,$bill]);
        // Only restore actual sales orders, skipping imported balances and orders
        // that are still covered by another active receipt.
        re_query($db, "UPDATE somaster s JOIN bl_detail d ON d.socode=s.socode
            JOIN bl_master b ON b.blcode=d.blcode AND b.active_status='Y' AND b.doc_status='รอออกใบเสร็จรับเงิน'
            JOIN dnmaster dn ON dn.dncode=d.dncode AND dn.cuscode=s.cuscode
            SET s.doc_status='รอออกใบเสร็จรับเงิน',s.created_date=s.created_date,
                s.updated_date=CURRENT_TIMESTAMP,s.updated_by=?
            WHERE d.blcode=? AND s.active_status='Y' AND s.doc_status='รอชำระเงิน'
            AND NOT EXISTS (SELECT 1 FROM bl_detail other_line
                JOIN receipt_detail rd ON rd.blcode=other_line.blcode JOIN receipt r ON r.recode=rd.recode
                WHERE other_line.socode=s.socode AND r.active_status='Y' AND r.doc_status<>'ยกเลิก')", [$user,$bill]);
    }
}

/** รายการสินค้าจากทุกใบวางบิลในใบเสร็จ สำหรับพิมพ์ (ยอดยกมาจากระบบเก่าไม่มีรหัสสินค้า) */
function re_items(PDO $db, string $code): array
{
    return re_query($db, "SELECT d.code,d.blcode,d.dncode,d.stcode,d.qty,d.price,d.unit,i.stnameEN,
            COALESCE(i.stname, IF(IFNULL(d.stcode,'')='', CONCAT('ยอดขายตามใบ ',d.dncode), d.stcode)) AS stname
        FROM receipt_detail rd JOIN bl_detail d ON d.blcode=rd.blcode
        LEFT JOIN items i ON i.stcode=d.stcode
        LEFT JOIN dnmaster dn ON dn.dncode=d.dncode
        WHERE rd.recode=? ORDER BY rd.code,dn.dndate IS NULL,dn.dndate,d.socode,d.code", [$code])->fetchAll(PDO::FETCH_ASSOC);
}

function re_uploads(array $files, int $expected): array
{
    if ($expected < 1 || empty($files['name']) || !is_array($files['name'])) {
        throw new RuntimeException('กรุณาแนบไฟล์อย่างน้อย 1 ไฟล์ก่อนสร้างใบเสร็จ หากเลือกไฟล์แล้วโปรดตรวจสอบขนาดไฟล์');
    }
    if (count($files['name']) !== $expected) throw new RuntimeException('ไฟล์แนบส่งมาไม่ครบ กรุณาลองใหม่');
    $uploads = [];
    foreach ($files['name'] as $i => $name) {
        $tmp = $files['tmp_name'][$i] ?? '';
        if (($files['error'][$i] ?? -1) !== UPLOAD_ERR_OK || !is_uploaded_file($tmp) || !filesize($tmp)) {
            throw new RuntimeException('อัปโหลดไม่สำเร็จ กรุณาตรวจสอบไฟล์และขนาดไฟล์');
        }
        $parts = explode('/', str_replace(chr(92), '/', $name));
        $name = trim(end($parts));
        if ($name === '') throw new RuntimeException('ชื่อไฟล์ไม่ถูกต้อง');
        $uploads[] = [$tmp,$name,filesize($tmp)];
    }
    return $uploads;
}

function re_store_files(PDO $db, string $code, array $uploads, $user, array &$saved): void
{
    if (!$uploads || !preg_match('/^RE[0-9]+$/D', $code)) throw new RuntimeException('ข้อมูลไฟล์แนบหรือเลขใบเสร็จไม่ถูกต้อง');
    $dir = UPLOAD_ROOT . '/receipt/' . $code;
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) throw new RuntimeException('สร้างโฟลเดอร์ไฟล์แนบไม่ได้');
    foreach ($uploads as $i => [$tmp,$name,$size]) {
        $uuid = bin2hex(random_bytes(16));
        // Only serve known preview formats inline. Other formats download under their original names.
        $mime = mime_content_type($tmp);
        $ext = ['application/pdf'=>'pdf','image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp','image/gif'=>'gif'][$mime] ?? 'bin';
        $path = $dir . '/' . $uuid . '.' . $ext;
        if (!@move_uploaded_file($tmp,$path)) throw new RuntimeException('จัดเก็บไฟล์แนบไม่สำเร็จ');
        $saved[] = $path;
        re_query($db, "INSERT INTO attachments_control
            (refcode,ref,ref_doc,seq,file_name,file_path,file_size,title_name,file_uuid,created_date,created_by,updated_date,updated_by)
            VALUES (?,'receipt',?,?,?,?,?,?,?,CURRENT_TIMESTAMP,?,CURRENT_TIMESTAMP,?)",
            [$code,$code,$i+1,$name,$path,$size,$name,$uuid,$user,$user]);
    }
}
