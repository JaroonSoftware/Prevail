<?php
// Ignore binary floating-point noise from subtracting previously delivered quantities.
function sales_quantity_milli($value): int
{
    if (!is_numeric($value) || !is_finite((float)$value)) {
        throw new RuntimeException('กรุณาตรวจสอบจำนวนสินค้า');
    }
    $scaled = (float)$value * 1000;
    if (abs($scaled) >= 1e15 || abs($scaled - round($scaled)) > max(0.000001, abs($scaled) * PHP_FLOAT_EPSILON * 2)) {
        throw new RuntimeException('กรุณาระบุจำนวนสินค้าไม่เกิน 3 ตำแหน่งทศนิยม');
    }
    return (int)round($scaled);
}

/** ต่ำกว่า 0.01 ถือเป็น 0 เพราะราคาแบบ 2 ตำแหน่งจะถูกปัดเหลือ 0.00 */
function sales_price_is_zero($price): bool
{
    return !is_numeric($price) || round((float)$price, 2) <= 0;
}

/** ใบขาย ใบส่งของ และใบวางบิล: จำนวนและราคาต้องมากกว่า 0 */
function check_sales_lines(array $rows): void
{
    foreach (array_values($rows) as $i => $row) {
        $row = (array)$row;
        $qty = $row['qty'] ?? null;
        $price = $row['price'] ?? null;
        $name = 'บันทึกไม่ได้ แถวที่ ' . ($i + 1) . ' ' . trim(($row['dncode'] ?? '') . ' ' . ($row['stcode'] ?? '') . ' ' . ($row['stname'] ?? ''));
        if (!is_numeric($qty) || $qty <= 0) throw new RuntimeException("$name: จำนวนต้องมากกว่า 0");
        if (sales_price_is_zero($price)) throw new RuntimeException("$name: ราคาต้องมากกว่า 0");
    }
}

/** แคตตาล็อก: ทุกสินค้าต้องมีราคามากกว่า 0 */
function check_catalog_prices(array $rows): void
{
    $zero = [];
    foreach ($rows as $row) {
        $row = (array)$row;
        $price = $row['price'] ?? null;
        if (sales_price_is_zero($price)) $zero[] = trim(($row['stcode'] ?? '') . ' ' . ($row['stname'] ?? ''));
    }
    if ($zero) throw new RuntimeException('บันทึกไม่ได้ มีสินค้าราคา 0 จำนวน ' . count($zero) . ' รายการ: '
        . implode(', ', array_slice($zero, 0, 5)) . (count($zero) > 5 ? ' ...' : ''));
}

// Older installations silently round DECIMAL(...,2) even in strict SQL mode.
function check_sales_quantities(PDO $db, array $rows, array $columns): void
{
    $needsThird = false;
    foreach ($rows as $row) {
        $qty = ((array)$row)['qty'] ?? null;
        if ($qty === null || $qty === '') continue;
        if (sales_quantity_milli($qty) % 10 !== 0) $needsThird = true;
    }
    if (!$needsThird) return;
    static $ready = [];
    $key = spl_object_id($db);
    if (!isset($ready[$key])) {
        $stmt = $db->query("SELECT CONCAT(TABLE_NAME,'.',COLUMN_NAME) FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA=DATABASE() AND NUMERIC_SCALE>=3
            AND TABLE_NAME IN ('sodetail','dndetail','bl_detail','items_stock','package_barcode','ai_so_pending')");
        $ready[$key] = $stmt->fetchAll(PDO::FETCH_COLUMN);
    }
    $missing = array_diff($columns, $ready[$key]);
    if ($missing) {
        throw new RuntimeException('ฐานข้อมูลยังไม่รองรับจำนวน 3 ตำแหน่งใน ' . implode(', ', $missing)
            . ' กรุณาให้ผู้ดูแลรัน sql/2026-12-06_quantity_3_decimals.sql ก่อนบันทึก');
    }
}
