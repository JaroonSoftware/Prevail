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

/** ใบขายและใบส่งของ: จำนวนต้องมากกว่า 0 และราคาต้องไม่ติดลบ */
function check_sales_lines(array $rows): void
{
    foreach (array_values($rows) as $i => $row) {
        $row = (array)$row;
        $qty = $row['qty'] ?? null;
        $price = $row['price'] ?? 0;
        $name = 'แถวที่ ' . ($i + 1) . ' ' . ($row['stcode'] ?? '');
        if (!is_numeric($qty) || $qty <= 0) throw new RuntimeException("$name: จำนวนต้องมากกว่า 0");
        if ($price !== '' && (!is_numeric($price) || $price < 0)) throw new RuntimeException("$name: ราคาไม่ถูกต้องหรือติดลบ");
    }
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
