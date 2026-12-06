<?php
require_once __DIR__ . '/../api/common/packing.php';

function verify_quantity($ok, $label) {
    if (!$ok) throw new LogicException($label);
    echo "PASS $label\n";
}
verify_quantity(sales_quantity_milli('1234.567') === 1234567, 'three decimals');
verify_quantity(sales_quantity_milli(0.3 - 0.299) === 1, 'fractional remainder');
verify_quantity(packing_split('2.005', '1.00') === [2, 0.005], 'keep final 0.005 bag');
verify_quantity(packing_split('0.001', '0.001') === [1, 0.0], 'single small bag');
verify_quantity(packing_split(0.1 + 0.2, 0.1) === [3, 0.0], 'no phantom bag');
try {
    sales_quantity_milli('1.2345');
    throw new LogicException('four decimals accepted');
} catch (RuntimeException $e) {
    verify_quantity(str_contains($e->getMessage(), '3'), 'reject extra decimals');
}

// Read-only metadata fixture. No application database is used.
class QuantitySchema extends PDO {
    public function __construct() { parent::__construct('sqlite::memory:'); }
    public function query(string $query, ?int $fetchMode=null, mixed ...$args): PDOStatement|false {
        return parent::query("SELECT 'sodetail.qty'");
    }
}
$db = new QuantitySchema();
check_sales_quantities($db, [['qty'=>1.25]], ['dndetail.qty']);
check_sales_quantities($db, [['qty'=>1.005]], ['sodetail.qty']);
try {
    check_sales_quantities($db, [['qty'=>1.005]], ['dndetail.qty']);
    throw new LogicException('old schema accepted a third decimal');
} catch (RuntimeException $e) {
    verify_quantity(str_contains($e->getMessage(), 'dndetail.qty'), 'prevent silent rounding on old schema');
}
