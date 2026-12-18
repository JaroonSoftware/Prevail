<?php

// The caller owns the transaction: all linked orders and the DN succeed or roll back together.
function cancel_delivery_with_sales(PDO $conn, string $dncode, int $user): array {
    if (!$conn->inTransaction()) throw new LogicException('Cancellation requires a transaction');
    $stmt = $conn->prepare('SELECT doc_status FROM dnmaster WHERE dncode = :d FOR UPDATE');
    $stmt->execute(['d' => $dncode]);
    $dn = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$dn) throw new RuntimeException('ไม่พบใบส่งสินค้า');
    if ($dn['doc_status'] === 'ยกเลิก') return [];
    $paidStatuses = ['ชำระเงินไม่ครบ', 'ชำระเงินครบแล้ว', 'ชำระเงินยังไม่ครบ', 'ชำระครบแล้ว'];
    if (in_array($dn['doc_status'], $paidStatuses, true)) throw new RuntimeException('ไม่สามารถยกเลิกเอกสารที่มีการชำระเงินแล้ว');

    $stmt = $conn->prepare("SELECT b.blcode FROM bl_master b
        WHERE b.active_status = 'Y' AND COALESCE(b.doc_status, '') <> 'ยกเลิก'
        AND EXISTS (SELECT 1 FROM bl_detail d WHERE d.blcode = b.blcode AND d.dncode = :d)
        ORDER BY b.blcode FOR UPDATE");
    $stmt->execute(['d' => $dncode]);
    $bill = $stmt->fetch(PDO::FETCH_ASSOC);
    if ($bill && strpos($bill['blcode'], 'RE') === 0) throw new RuntimeException("กรุณายกเลิกบิลเงินสด {$bill['blcode']} ก่อน");
    if ($bill) throw new RuntimeException('กรุณานำใบส่งสินค้าออกจากใบวางบิลหรือยกเลิกใบวางบิลก่อน');

    $stmt = $conn->prepare('SELECT socode FROM dndetail WHERE dncode = :d ORDER BY socode, code FOR UPDATE');
    $stmt->execute(['d' => $dncode]);
    $orders = array_values(array_unique(array_filter($stmt->fetchAll(PDO::FETCH_COLUMN), function ($code) {
        return $code !== null && trim((string)$code) !== '';
    })));
    if (!$orders) throw new RuntimeException('ไม่พบใบขายสินค้าที่อ้างอิง กรุณาตรวจสอบรายการใบส่งสินค้า');

    foreach ($orders as $socode) {
        $stmt = $conn->prepare('SELECT doc_status FROM somaster WHERE socode = :s FOR UPDATE');
        $stmt->execute(['s' => $socode]);
        $so = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$so) throw new RuntimeException("ไม่พบใบขายสินค้า $socode จึงไม่สามารถยกเลิกพร้อมกันได้");
        if (in_array($so['doc_status'], $paidStatuses, true)) throw new RuntimeException("ใบขายสินค้า $socode มีการชำระเงินแล้ว ไม่สามารถยกเลิกได้");

        $stmt = $conn->prepare("SELECT m.dncode FROM dnmaster m
            WHERE m.dncode <> :d AND COALESCE(m.doc_status, '') <> 'ยกเลิก'
            AND (m.dncode = :legacy OR EXISTS (SELECT 1 FROM dndetail x WHERE x.dncode = m.dncode AND x.socode = :s))
            ORDER BY m.dncode FOR UPDATE");
        $stmt->execute(['d' => $dncode, 'legacy' => $socode, 's' => $socode]);
        if ($stmt->fetch(PDO::FETCH_ASSOC)) throw new RuntimeException("ใบขายสินค้า $socode ยังถูกใช้งานในใบส่งสินค้าอื่น กรุณาตรวจสอบก่อนยกเลิก");
    }

    foreach ($orders as $socode) {
        $conn->prepare("UPDATE somaster SET active_status = 'N', doc_status = 'ยกเลิก',
            updated_date = CURRENT_TIMESTAMP(), updated_by = :u WHERE socode = :s")
            ->execute(['u' => $user, 's' => $socode]);
        $conn->prepare('UPDATE sodetail SET delamount = 0 WHERE socode = :s')->execute(['s' => $socode]);
    }
    $conn->prepare("UPDATE dnmaster SET doc_status = 'ยกเลิก',
        updated_date = CURRENT_TIMESTAMP(), updated_by = :u WHERE dncode = :d")
        ->execute(['u' => $user, 'd' => $dncode]);
    return $orders;
}
