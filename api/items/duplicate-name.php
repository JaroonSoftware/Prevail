<?php

function item_name_key(string $name): string {
    // Spaces, invisible pasted separators and English case do not make a new item.
    return mb_strtolower(preg_replace('/[\s\p{Z}\x{200B}\x{FEFF}]+/u', '', $name), 'UTF-8');
}

function item_name_duplicates(PDO $conn, string $name, ?string $excludeCode = null): array {
    $key = item_name_key($name);
    if ($key === '') throw new InvalidArgumentException('กรุณาระบุชื่อสินค้า');
    $stmt = $conn->query('SELECT stcode, stname, unit, active_status FROM items ORDER BY stcode');
    $duplicates = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        if ($excludeCode !== null && (string)$row['stcode'] === $excludeCode) continue;
        if (item_name_key((string)$row['stname']) === $key) $duplicates[] = $row;
    }
    return $duplicates;
}

class DuplicateItemNameException extends RuntimeException {
    public $duplicates;
    public function __construct(array $duplicates) {
        parent::__construct('ชื่อสินค้าซ้ำกับสินค้าที่มีอยู่แล้ว กรุณาตรวจสอบก่อนยืนยันบันทึก');
        $this->duplicates = $duplicates;
    }
}

class DuplicateItemCodeException extends RuntimeException {}

function require_item_name_confirmation(array $duplicates, $confirmedCodes): void {
    $confirmedCodes = is_array($confirmedCodes) ? array_values(array_filter($confirmedCodes, 'is_string')) : [];
    foreach ($duplicates as $row) {
        // A newly saved duplicate must be shown even if an older warning was confirmed.
        if (!in_array((string)$row['stcode'], $confirmedCodes, true)) {
            throw new DuplicateItemNameException($duplicates);
        }
    }
}

function lock_item_writes(PDO $conn): string {
    $name = 'prevail-items-' . sha1((string)$conn->query('SELECT DATABASE()')->fetchColumn());
    $stmt = $conn->prepare('SELECT GET_LOCK(:name, 15)');
    $stmt->execute(['name' => $name]);
    if ((int)$stmt->fetchColumn() !== 1) {
        throw new RuntimeException('มีผู้ใช้อื่นกำลังบันทึกสินค้า กรุณาลองบันทึกอีกครั้ง');
    }
    return $name;
}
