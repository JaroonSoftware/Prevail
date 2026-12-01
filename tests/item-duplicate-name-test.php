<?php
require_once __DIR__ . '/../api/items/duplicate-name.php';

// Real SELECT/filter logic over in-memory rows; no application DB or schema changes.
class ItemDuplicateFixture extends PDO {
    public function __construct() {
        parent::__construct('sqlite::memory:');
        $this->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    }
    public function query(string $query, ?int $fetchMode = null, ...$fetchModeArgs): PDOStatement|false {
        return parent::query("WITH items(stcode,stname,unit,active_status) AS (VALUES
            ('0325188','มะนาว','KG','Y'),('09108',' มะ นาว ','KG','N'),
            ('2329','มะนาวเหลือง','KG','Y'),('EN1','Baby Corn','KG','Y')) " . $query);
    }
}
function check($actual, $expected, string $message): void {
    if ($actual !== $expected) throw new RuntimeException($message . ': ' . json_encode($actual));
    echo "PASS $message\n";
}
$db = new ItemDuplicateFixture();
$duplicates = item_name_duplicates($db, 'มะนาว');
check(array_column($duplicates, 'stcode'), ['0325188', '09108'], 'Includes active and inactive exact names, preserves leading zeroes');
check(array_column(item_name_duplicates($db, "\tมะ\u{200B}นาว\u{00A0}"), 'stcode'), ['0325188', '09108'], 'Whitespace and pasted invisible characters');
check(array_column(item_name_duplicates($db, 'BABYcorn'), 'stcode'), ['EN1'], 'English case and spacing');
check(array_column(item_name_duplicates($db, 'มะนาว', '0325188'), 'stcode'), ['09108'], 'Editing excludes own item code');
check(item_name_duplicates($db, 'มะนาวไร้เมล็ด'), [], 'Distinct names are not blocked');
foreach (['', " \t\u{200B}"] as $empty) {
    try { item_name_duplicates($db, $empty); throw new RuntimeException('Accepted empty name'); }
    catch (InvalidArgumentException $e) { echo "PASS Empty name rejected\n"; }
}
foreach ([[], true, ['0325188'], ['325188', '09108'], [['0325188']]] as $ack) {
    try { require_item_name_confirmation($duplicates, $ack); throw new RuntimeException('Missing confirmation accepted'); }
    catch (DuplicateItemNameException $e) { check($e->duplicates, $duplicates, 'Returns current duplicates before any write'); }
}
require_item_name_confirmation($duplicates, ['0325188', '09108']);
echo "PASS Explicit acknowledgement accepted\n";
try {
    require_item_name_confirmation(array_merge($duplicates, [['stcode'=>'NEW']]), ['0325188', '09108']);
    throw new RuntimeException('Unseen concurrent duplicate accepted');
} catch (DuplicateItemNameException $e) { echo "PASS Newly created duplicate needs another warning\n"; }
require_item_name_confirmation([], []);
echo "PASS Unique name saves without warning\n";
