<?php
require_once __DIR__ . '/catalog-items.php';

/* แคตตาล็อกทุกชุด + ลูกค้าที่ผูกไว้ ให้หน้าจอวาดไทม์ไลน์ของลูกค้าแต่ละราย */
function catalog_overview(PDO $conn): array {
    $catalogs = [];
    $rows = $conn->query("SELECT catalog_code, catalog_name, start_date, stop_date, active_status
        FROM catalog_master WHERE start_date IS NOT NULL AND stop_date IS NOT NULL AND start_date <= stop_date
        ORDER BY start_date, catalog_code")->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as $row) {
        $row['start_date'] = substr($row['start_date'], 0, 10);
        $row['stop_date'] = substr($row['stop_date'], 0, 10);
        if ($row['start_date'] < '1900') continue;
        $catalogs[$row['catalog_code']] = $row + ['customers' => []];
    }
    $customers = [];
    $links = $conn->query("SELECT DISTINCT l.catalog_code, c.cuscode, c.prename, c.cusname
        FROM catalog_link l JOIN customer c ON c.cuscode = l.cuscode
        WHERE c.active_status = 'Y' ORDER BY c.cuscode")->fetchAll(PDO::FETCH_ASSOC);
    foreach ($links as $l) {
        $customers[$l['cuscode']] = ['cuscode' => $l['cuscode'], 'cusname' => trim($l['prename'] . ' ' . $l['cusname'])];
        if (isset($catalogs[$l['catalog_code']])) $catalogs[$l['catalog_code']]['customers'][] = $l['cuscode'];
    }
    return ['customers' => array_values($customers), 'catalogs' => array_values($catalogs)];
}

/* ราคาที่ใบขายจะหยิบไปใช้ในวันนั้น (กติกาเดียวกับ catalog_items) พร้อมราคาของชุดก่อนหน้า */
function catalog_overview_prices(PDO $conn, string $customer, string $date): array {
    $rows = catalog_items($conn, $customer, $date);
    $st = $conn->prepare("SELECT d.stcode, d.price, d.catalog_code
        FROM catalog_link a
        JOIN catalog_master m ON m.catalog_code = a.catalog_code
        JOIN catalog_detail d ON d.catalog_code = a.catalog_code
        WHERE a.cuscode = :customer AND m.active_status = 'Y' AND m.start_date <= :catalog_date
        ORDER BY m.start_date DESC, a.catalog_code DESC");
    $st->execute(['customer' => $customer, 'catalog_date' => $date]);
    $history = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $h) $history[$h['stcode']][] = $h;
    return array_map(function ($row) use ($history) {
        $previous = null;
        $passed = false;
        foreach ($history[$row['stcode']] ?? [] as $h) {
            if ($h['catalog_code'] === $row['catalog_code']) $passed = true;
            elseif ($passed) { $previous = $h['price']; break; }
        }
        return ['stcode' => $row['stcode'], 'stname' => $row['label'], 'unit' => $row['unit'],
            'price' => $row['price'], 'previous_price' => $previous, 'catalog_code' => $row['catalog_code']];
    }, $rows);
}
