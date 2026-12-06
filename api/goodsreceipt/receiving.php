<?php
const GR_LABEL_USED = "(b.barcode_status <> 'ยังไม่ออก barcode' OR COALESCE(b.barcode_id,0)<>0
    OR b.barcode_date IS NOT NULL OR COALESCE(b.unit_weight,0)<>0)";

// Both receiving and cancellation hold the PO locks until the caller commits.
function gr_query(PDO $db, string $sql, array $params): PDOStatement
{
    $stmt = $db->prepare($sql);
    if (!$stmt || !$stmt->execute($params)) {
        throw new RuntimeException('บันทึกการรับสินค้าไม่สำเร็จ');
    }
    return $stmt;
}

function gr_lock_orders(PDO $db, array $lines): array
{
    if (!$db->inTransaction()) throw new LogicException('Receiving requires a transaction');
    $orders = array_unique(array_column($lines, 'pocode'));
    if (!$orders) throw new RuntimeException('ไม่พบใบสั่งซื้อที่อ้างอิง');
    sort($orders, SORT_STRING);
    foreach ($orders as $po) {
        $row = gr_query($db, 'SELECT active_status,doc_status FROM pomaster WHERE pocode=? FOR UPDATE', [$po])->fetch(PDO::FETCH_ASSOC);
        if (!$row || $row['active_status'] !== 'Y' || $row['doc_status'] === 'ยกเลิก') {
            throw new RuntimeException("ไม่พบใบสั่งซื้อที่ใช้งานได้ $po");
        }
    }
    return $orders;
}

function gr_refresh_orders(PDO $db, array $orders, $user): void
{
    foreach ($orders as $po) {
        $rows = gr_query($db, 'SELECT qty,recamount FROM podetail WHERE pocode=? FOR UPDATE', [$po]);
        $received = false;
        $complete = true;
        foreach ($rows->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $qty = (float)$row['recamount'];
            if ($qty > 0) $received = true;
            if ($qty < (float)$row['qty']) $complete = false;
        }
        $status = !$received ? 'ยังไม่ได้รับของ' : ($complete ? 'รับของครบแล้ว' : 'ยังรับของไม่ครบ');
        gr_query($db, 'UPDATE pomaster SET doc_status=?, updated_by=?, updated_date=CURRENT_TIMESTAMP WHERE pocode=?', [$status, $user, $po]);
    }
}

function gr_cancel(PDO $db, string $code, $user): void
{
    if (!$db->inTransaction()) throw new LogicException('Cancellation requires a transaction');
    $gr = gr_query($db, 'SELECT active_status,doc_status FROM grmaster WHERE grcode=? FOR UPDATE', [$code])->fetch(PDO::FETCH_ASSOC);
    if (!$gr) throw new RuntimeException('ไม่พบใบรับสินค้า');
    if ($gr['active_status'] !== 'Y') throw new RuntimeException('ใบรับสินค้านี้ถูกยกเลิกแล้ว');
    if ($gr['doc_status'] !== 'รอชั่งสินค้า') throw new RuntimeException('เริ่มชั่งสินค้าแล้ว ไม่สามารถยกเลิกได้');
    if (gr_query($db, 'SELECT barcode_id FROM items_barcode WHERE grcode=? LIMIT 1 FOR UPDATE', [$code])->fetch(PDO::FETCH_ASSOC)) {
        throw new RuntimeException('ใบรับสินค้านี้มีบาร์โค้ดสินค้าแล้ว ไม่สามารถยกเลิกได้');
    }
    $labels = gr_query($db, 'SELECT ' . GR_LABEL_USED . ' AS used_label FROM grbarcode b WHERE b.grcode=? FOR UPDATE', [$code]);
    foreach ($labels->fetchAll(PDO::FETCH_ASSOC) as $label) {
        if ($label['used_label']) {
            throw new RuntimeException('มีการชั่งสินค้าหรือออกบาร์โค้ดแล้ว ไม่สามารถยกเลิกได้');
        }
    }
    $lines = gr_query($db, 'SELECT pocode,stcode,qty FROM grdetail WHERE grcode=? ORDER BY code FOR UPDATE', [$code])->fetchAll(PDO::FETCH_ASSOC);
    $orders = gr_lock_orders($db, $lines);
    $totals = [];
    foreach ($lines as $line) {
        $po = $line['pocode'];
        $sku = $line['stcode'];
        $qty = (float)$line['qty'];
        if ($qty < 0) throw new RuntimeException("จำนวนรับไม่ถูกต้อง $po / $sku");
        $key = serialize([$po, $sku]);
        if (!isset($totals[$key])) $totals[$key] = [$po, $sku, 0];
        $totals[$key][2] += $qty;
    }
    foreach ($totals as [$po, $sku, $qty]) {
        if ($qty == 0) continue;
        // The original receipt increments every matching PO/product row.
        $rows = gr_query($db, 'SELECT code,recamount FROM podetail WHERE pocode=? AND stcode=? FOR UPDATE', [$po,$sku])->fetchAll(PDO::FETCH_ASSOC);
        if (!$rows) throw new RuntimeException("ไม่พบสินค้า $sku ในใบสั่งซื้อ $po");
        foreach ($rows as $row) {
            // Both quantities are FLOAT in legacy databases. Ignore storage noise only.
            $remaining = (float)$row['recamount'] - $qty;
            $tolerance = max(abs($qty), abs((float)$row['recamount'])) * 1e-7;
            if ($remaining < -$tolerance) throw new RuntimeException("ยอดรับสะสมไม่พอคืนสินค้า $sku ในใบสั่งซื้อ $po");
            gr_query($db, 'UPDATE podetail SET recamount=? WHERE code=? AND pocode=?',
                [abs($remaining) <= $tolerance ? 0 : $remaining, $row['code'], $po]);
        }
    }
    gr_refresh_orders($db, $orders, $user);
    gr_query($db, 'DELETE FROM grbarcode WHERE grcode=?', [$code]);
    // doc_status is a weighing-only ENUM. Keep the original details for history.
    gr_query($db, "UPDATE grmaster SET active_status='N', updated_by=?, updated_date=CURRENT_TIMESTAMP WHERE grcode=?", [$user,$code]);
}
