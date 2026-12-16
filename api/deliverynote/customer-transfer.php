<?php
require_once dirname(__DIR__) . '/common/catalog-items.php';
require_once dirname(__DIR__) . '/common/discount.php';

function dn_transfer_query(PDO $db, string $sql, array $params): PDOStatement {
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    return $stmt;
}

function dn_transfer_paid($status): bool {
    return in_array($status, ['ชำระเงินไม่ครบ','ชำระเงินครบแล้ว','ชำระเงินยังไม่ครบ','ชำระครบแล้ว'], true);
}

// Include every active bill, even if an older document has an inconsistent status.
function dn_transfer_bills(PDO $db, string $code): array {
    $bills = dn_transfer_query($db, "SELECT b.blcode, b.doc_status FROM bl_master b
        JOIN bl_detail d ON b.blcode=d.blcode WHERE d.dncode=? AND b.active_status='Y'
        AND COALESCE(b.doc_status,'') <> 'ยกเลิก' ORDER BY b.blcode FOR UPDATE", [$code])
        ->fetchAll(PDO::FETCH_UNIQUE | PDO::FETCH_ASSOC);
    $result = [];
    foreach ($bills as $bill => $data) {
        $other = dn_transfer_query($db, "SELECT 1 FROM bl_detail WHERE blcode=? AND dncode<>? LIMIT 1 FOR UPDATE",
            [$bill, $code])->fetchColumn();
        $receipts = dn_transfer_query($db, "SELECT r.recode,r.doc_status,r.total_paid
            FROM receipt_detail rd JOIN receipt r ON r.recode=rd.recode
            WHERE rd.blcode=? AND r.active_status='Y' AND r.doc_status<>'ยกเลิก' ORDER BY r.recode FOR UPDATE",
            [$bill])->fetchAll(PDO::FETCH_UNIQUE | PDO::FETCH_ASSOC);
        $linked = [];
        foreach ($receipts as $receipt => $row) {
            $paid = dn_transfer_paid($row['doc_status']) || (float)$row['total_paid'] != 0 ||
                dn_transfer_query($db, 'SELECT 1 FROM receipt_payment WHERE recode=? LIMIT 1 FOR UPDATE', [$receipt])->fetchColumn();
            $linked[] = ['recode'=>$receipt, 'paid'=>$paid];
        }
        $result[] = ['blcode'=>$bill, 'shared'=>(bool)$other, 'receipts'=>$linked,
            'missingReceipt'=>!$linked && $data['doc_status']==='ออกใบเสร็จแล้ว'];
    }
    return $result;
}

function dn_transfer_prices(array $lines, array $catalog): array {
    $prices = array_column($catalog, null, 'stcode');
    foreach ($lines as &$line) {
        $item = $prices[$line['stcode']] ?? null;
        if (!$item || packing_unit_key($item['unit']) !== packing_unit_key($line['unit'])
            || !is_numeric($item['price']) || (float)$item['price'] <= 0) {
            $line['new_price'] = null;
            continue;
        }
        $line['new_price'] = $item['price'];
        $line['catalog_code'] = $item['catalog_code'];
    }
    return $lines;
}

// Both preview and save run the same checks. A preview never holds locks across user interaction.
function dn_transfer_plan(PDO $db, string $code, string $target, string $mode): array {
    if (!$db->inTransaction()) throw new LogicException('Transaction required');
    if (!in_array($mode, ['keep','catalog'], true)) throw new RuntimeException('กรุณาเลือกวิธีคิดราคา');
    $dn = dn_transfer_query($db, 'SELECT * FROM dnmaster WHERE dncode=? FOR UPDATE', [$code])->fetch(PDO::FETCH_ASSOC);
    if (!$dn) throw new RuntimeException('ไม่พบใบส่งสินค้า กรุณาตรวจสอบเลขที่เอกสาร');
    $code = $dn['dncode'];
    if ($dn['doc_status']==='ยกเลิก') {
        throw new RuntimeException("ใบส่งสินค้า $code ถูกยกเลิกแล้ว กรุณาตรวจสอบใบขายต้นทางและสร้างเอกสารใหม่");
    }
    $bills = dn_transfer_bills($db, $code);
    if ($bills) return ['blocked'=>true, 'bills'=>$bills, 'code'=>$code];
    if (dn_transfer_paid($dn['doc_status'])) {
        throw new RuntimeException("ใบส่งสินค้า $code มีสถานะรับชำระแล้ว แต่ไม่พบใบวางบิลที่ใช้งาน กรุณาให้ฝ่ายบัญชีตรวจสอบประวัติรับชำระก่อน");
    }
    $issued = $dn['issue_status'] !== 'ยังไม่ตัดสต๊อก';
    if ($issued && $mode !== 'keep') throw new RuntimeException('ตัดสต๊อกแล้ว เปลี่ยนได้เฉพาะลูกค้า กรุณาเลือกใช้ราคาเดิม');
    if ($target !== '') {
        $customer = dn_transfer_query($db, "SELECT cuscode,cusname FROM customer WHERE cuscode=? AND active_status='Y' FOR UPDATE",
            [$target])->fetch(PDO::FETCH_ASSOC);
        if (!$customer) throw new RuntimeException('ไม่พบลูกค้าที่เปิดใช้งาน กรุณาเลือกลูกค้าใหม่อีกครั้ง');
        if ($customer['cuscode'] === $dn['cuscode']) throw new RuntimeException('กรุณาเลือกลูกค้าที่ต่างจากลูกค้าเดิม');
        $target = $customer['cuscode'];
    }
    $details = dn_transfer_query($db, 'SELECT code,socode,stcode,unit,qty,price FROM dndetail WHERE dncode=? ORDER BY code FOR UPDATE',
        [$code])->fetchAll(PDO::FETCH_ASSOC);
    $sources = array_unique(array_column($details, 'socode'));
    if (!$sources || in_array('', array_map('trim', $sources), true)) {
        throw new RuntimeException("ไม่พบใบขายต้นทางครบทุกรายการ กรุณาตรวจสอบใบส่งสินค้า $code");
    }
    sort($sources, SORT_STRING);
    $orders = [];
    $lines = [];
    foreach ($sources as $so) {
        $order = dn_transfer_query($db, 'SELECT * FROM somaster WHERE socode=? FOR UPDATE', [$so])->fetch(PDO::FETCH_ASSOC);
        if (!$order || $order['active_status']!=='Y' || $order['doc_status']==='ยกเลิก') {
            throw new RuntimeException("ใบขายสินค้า $so ไม่พบหรือยกเลิกแล้ว กรุณาตรวจสอบใบขายต้นทางก่อนสร้างเอกสารใหม่");
        }
        if ($order['cuscode'] !== $dn['cuscode']) throw new RuntimeException("ลูกค้าในใบขาย $so และใบส่งสินค้า $code ไม่ตรงกัน กรุณาให้ผู้ดูแลตรวจสอบก่อน");
        if (dn_transfer_paid($order['doc_status']) || $order['doc_status']==='รอชำระเงิน') {
            throw new RuntimeException("ใบขายสินค้า $so มีสถานะเกี่ยวกับการชำระเงิน กรุณาให้ฝ่ายบัญชีตรวจสอบใบเสร็จและการรับชำระก่อน");
        }
        // Lock only the linked deliveries and the former IV-numbered DN, not the whole DN list.
        $other = dn_transfer_query($db, "SELECT m.dncode FROM dndetail x JOIN dnmaster m ON m.dncode=x.dncode
            WHERE x.socode=? AND m.dncode<>? AND COALESCE(m.doc_status,'')<>'ยกเลิก' LIMIT 1 FOR UPDATE",
            [$so, $code])->fetchColumn();
        if (!$other && $code !== $so) {
            $other = dn_transfer_query($db, "SELECT m.dncode FROM dnmaster m WHERE m.dncode=?
                AND COALESCE(m.doc_status,'')<>'ยกเลิก' FOR UPDATE", [$so])->fetchColumn();
        }
        if ($other) throw new RuntimeException("ใบขาย $so ใช้ร่วมกับใบส่งสินค้า $other กรุณาให้ผู้ดูแลตรวจสอบและแยกรายการก่อน ห้ามยกเลิกใบส่งสินค้าเพื่อแก้ลูกค้าเพราะจะกระทบใบขาย");
        $date = substr((string)$order['deldate'], 0, 10);
        if (!$date || $date === '0000-00-00') $date = substr($dn['dndate'], 0, 10);
        $orders[] = ['socode'=>$so, 'date'=>$date, 'discount'=>$order['discount_pct'] ?? 0, 'updated'=>$order['updated_date']];
        if ($mode === 'catalog' && $target !== '') {
            $items = dn_transfer_query($db, 'SELECT code,socode,stcode,unit,qty,price FROM sodetail WHERE socode=? ORDER BY code FOR UPDATE',
                [$so])->fetchAll(PDO::FETCH_ASSOC);
            if (!$items) throw new RuntimeException("ไม่พบรายการในใบขาย $so กรุณาตรวจสอบใบขายต้นทาง");
            $catalog = catalog_items($db, $target, $date);
            $dnLines = array_values(array_filter($details, function ($row) use ($so) { return $row['socode'] === $so; }));
            foreach (['so'=>$items, 'dn'=>$dnLines] as $kind=>$rows) {
                foreach (dn_transfer_prices($rows, $catalog) as $row) {
                    $row['document'] = $kind === 'so' ? $so : $code;
                    $row['kind'] = $kind;
                    $lines[] = $row;
                }
            }
        }
    }
    $plan = ['code'=>$code, 'old'=>$dn['cuscode'], 'issued'=>$issued, 'orders'=>$orders,
        'printed'=>(int)($dn['print_count'] ?? 0), 'discount'=>$dn['discount_pct'] ?? 0, 'mode'=>$mode, 'lines'=>$lines];
    if ($target === '') return $plan;
    $plan['customer'] = $customer;
    $plan['revision'] = hash('sha256', serialize([$plan, $details, $dn['updated_date']]));
    return $plan;
}

function dn_transfer_save(PDO $db, array $plan, string $revision, int $user): void {
    if (!$db->inTransaction() || !isset($plan['revision']) || !hash_equals($plan['revision'], $revision)) {
        throw new RuntimeException('ข้อมูลเอกสารหรือราคาเปลี่ยนไป กรุณาปิดหน้าต่างแล้วเปิดตรวจสอบอีกครั้ง');
    }
    $code = $plan['code'];
    $target = $plan['customer']['cuscode'];
    $reprice = $plan['mode'] === 'catalog';
    if ($reprice) {
        foreach ($plan['lines'] as $line) {
            if ($line['new_price'] === null) throw new RuntimeException("ไม่พบราคาที่ใช้ได้ของ {$line['stcode']} กรุณาตรวจสอบแคตตาล็อกหรือเลือกใช้ราคาเดิม");
        }
        foreach ($plan['lines'] as $line) {
            $sql = $line['kind'] === 'so' ? 'UPDATE sodetail SET price=? WHERE socode=? AND code=?'
                : 'UPDATE dndetail SET price=? WHERE dncode=? AND code=?';
            dn_transfer_query($db, $sql, [$line['new_price'], $line['document'], $line['code']]);
        }
    }
    foreach ($plan['orders'] as $order) {
        $so = $order['socode'];
        // Removing a DN from billing can leave the previous waiting-for-receipt status behind.
        dn_transfer_query($db, "UPDATE somaster SET cuscode=?, created_date=created_date,
            doc_status=CASE WHEN doc_status<>'รอออกใบเสร็จรับเงิน' THEN doc_status
                WHEN EXISTS (SELECT 1 FROM sodetail d WHERE d.socode=somaster.socode AND d.qty>COALESCE(d.delamount,0))
                    THEN 'รอจัดเตรียมสินค้า' ELSE 'รอออกใบวางบิล' END,
            updated_date=CURRENT_TIMESTAMP, updated_by=? WHERE socode=?", [$target,$user,$so]);
        if ($reprice) dn_transfer_query($db, 'UPDATE somaster SET created_date=created_date, total_price=
            (SELECT SUM(qty * price * (1 + COALESCE(vat,0)/100)) FROM sodetail WHERE socode=?) WHERE socode=?', [$so,$so]);
    }
    dn_transfer_query($db, 'UPDATE dnmaster SET cuscode=?,created_date=created_date,updated_date=CURRENT_TIMESTAMP,updated_by=? WHERE dncode=?',
        [$target,$user,$code]);
    if ($reprice) {
        if (so_discount_ready($db)) dn_apply_discount($db, $code, $plan['discount']);
        else dn_transfer_query($db, 'UPDATE dnmaster SET created_date=created_date,total_price=
            (SELECT SUM(qty*price) FROM dndetail WHERE dncode=?) WHERE dncode=?', [$code,$code]);
    }
    dn_transfer_query($db, 'INSERT INTO delivery_customer_change (dncode,sales_orders,old_customer,new_customer,price_mode,changed_by)
        VALUES (?,?,?,?,?,?)', [$code,implode(', ',array_column($plan['orders'],'socode')),$plan['old'],$target,$plan['mode'],$user]);
}
