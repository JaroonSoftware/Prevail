<?php
/* คำค้นของรายงานประวัติการขายแยกตามลูกค้า / รายงานขายแยกตามสินค้า ใช้ร่วมกันระหว่าง search.php (แสดงบนจอ) และ export.php (Excel)
   ตรวจค่าที่ส่งมา แล้วคืน SQL + parameter ที่ผูกค่าแล้ว */

/* จำนวนบรรทัดสูงสุดต่อการค้นหนึ่งครั้ง ทั้งบนจอและ Excel */
const SALES_HISTORY_ROW_LIMIT = 100000;

function sales_history_query(PDO $conn, $input, $mode = 'customer') {
    if (!is_array($input)) throw new InvalidArgumentException('รูปแบบคำค้นหาไม่ถูกต้อง');
    $params = [];
    foreach (['date_from', 'date_to'] as $name) {
        $value = $input[$name] ?? '';
        if (!is_string($value)) throw new InvalidArgumentException('กรุณาระบุช่วงวันที่');
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        if (!$date || $date->format('Y-m-d') !== $value) throw new InvalidArgumentException('วันที่ไม่ถูกต้อง');
        $params[$name] = $value;
    }
    if ($params['date_from'] > $params['date_to']) throw new InvalidArgumentException('วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด');
    $params['date_until'] = (new DateTimeImmutable($params['date_to']))->modify('+1 day')->format('Y-m-d');
    unset($params['date_to']);
    $where = ["a.doc_status <> 'ยกเลิก'", 'a.dndate >= :date_from', 'a.dndate < :date_until'];
    foreach (['customer' => 'a.cuscode', 'item' => 'b.stcode'] as $prefix => $column) {
        foreach (['from' => '>=', 'to' => '<='] as $suffix => $operator) {
            $key = $prefix . '_' . $suffix;
            $value = $input[$key] ?? '';
            if (!is_string($value) || strlen($value) > 160) throw new InvalidArgumentException('รหัสค้นหาไม่ถูกต้อง');
            $value = trim($value);
            if ($value !== '') { $params[$key] = $value; $where[] = "$column $operator :$key"; }
        }
    }
    /* ชื่อสินค้า ไทยหรืออังกฤษ พิมพ์บางส่วนได้ หลายคำเว้นวรรคต้องพบครบทุกคำ */
    $name = $input['item_name'] ?? '';
    if (!is_string($name) || strlen($name) > 400) throw new InvalidArgumentException('ชื่อสินค้าที่ค้นหาไม่ถูกต้อง');
    foreach (preg_split('/\s+/u', trim($name), -1, PREG_SPLIT_NO_EMPTY) ?: [] as $i => $word) {
        $params["name_th$i"] = $params["name_en$i"] = '%' . addcslashes($word, '\\%_') . '%';
        $where[] = "(COALESCE(i.stname, b.stcode) LIKE :name_th$i OR i.stnameEN LIKE :name_en$i)";
    }
    require_once dirname(__DIR__, 2) . '/common/discount.php';
    $discountJoin = dn_report_discount_join($conn);
    $order = $mode === 'product'
        ? 'b.stcode, b.unit, a.dndate, a.cuscode, a.dncode, b.code'
        : 'a.cuscode, b.stcode, b.unit, a.dndate, a.dncode, b.code';
    $sql = "SELECT b.code AS detail_code, a.dncode, a.dndate, a.cuscode,
        COALESCE(c.cusname, a.cuscode) AS cusname, b.socode, b.stcode,
        COALESCE(i.stname, b.stcode) AS stname, i.stnameEN, b.qty, b.price, b.unit,
        COALESCE(i.vat, 0) AS vat, a.remark,
        ROUND(COALESCE(b.qty,0) * COALESCE(b.price,0), 2) AS line_subtotal,
        COALESCE(allocation.line_discount,0) AS line_discount,
        ROUND((COALESCE(b.qty,0) * COALESCE(b.price,0) - COALESCE(allocation.line_discount,0)) * (1 + COALESCE(i.vat,0)/100), 2) AS line_net_total
        FROM dnmaster a JOIN dndetail b ON b.dncode = a.dncode
        $discountJoin
        LEFT JOIN customer c ON c.cuscode = a.cuscode
        LEFT JOIN items i ON i.stcode = b.stcode
        WHERE " . implode(' AND ', $where) . "
        ORDER BY $order LIMIT " . (SALES_HISTORY_ROW_LIMIT + 1);
    return [$sql, $params];
}

function sales_history_too_many_message() {
    return 'รายการเกิน ' . number_format(SALES_HISTORY_ROW_LIMIT) . ' บรรทัด กรุณาลดช่วงวันที่หรือลูกค้า โดยระบบยังไม่แสดงรายงานที่ไม่ครบ';
}
